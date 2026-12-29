import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { normalizeBrPhoneDigits } from "@/lib/jid-utils";
import { getTeamOwnerId } from "../../_helpers";
import { recordSystemAudit } from "@/lib/system-audit";
import { z } from "zod";
import {
    canAccessDealRecord,
    DEAL_INCLUDE,
    formatCentsBRL,
    isStaffRole,
    recordDealAudit,
    triggerStageAutomationAndStock,
} from "../../_audit";

const updateDealSchema = z.object({
    stageId: z.string().optional(),
    title: z.string().min(1).optional(),
    valueCents: z.number().int().min(0).max(2_000_000_000).optional(),
    status: z.enum(["OPEN", "WON", "LOST"]).optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    followUpAt: z.string().datetime().nullable().optional(),
    contactName: z.string().nullable().optional(),
    contactPhone: z.string().nullable().optional(),
    assignedUserId: z.string().nullable().optional(),
    productId: z.string().nullable().optional(),
    lostReason: z.string().max(300).nullable().optional(),
    pauseFollowUpOnReply: z.boolean().optional(),
    restore: z.boolean().optional(),
});

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const { id } = await params;
        const deal = await prisma.deal.findUnique({
            where: { id },
            include: DEAL_INCLUDE,
        });

        if (!deal) {
            return NextResponse.json(
                { status: false, message: "Negócio não encontrado" },
                { status: 404 }
            );
        }

        const canAccess = await canAccessSession(
            user.id,
            user.role,
            deal.sessionId
        );
        if (!canAccess || !canAccessDealRecord(user, deal)) {
            return NextResponse.json(
                { status: false, message: "Sem permissão" },
                { status: 403 }
            );
        }

        return NextResponse.json({ status: true, data: deal });
    } catch (error) {
        console.error("GET /api/crm/deals/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao buscar negócio" },
            { status: 500 }
        );
    }
}

export async function PATCH(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const { id } = await params;
        const existing = await prisma.deal.findUnique({
            where: { id },
            include: {
                stage: true,
                session: { select: { id: true, sessionId: true, name: true } },
            },
        });
        if (!existing) {
            return NextResponse.json(
                { status: false, message: "Negócio não encontrado" },
                { status: 404 }
            );
        }

        const canAccess = await canAccessSession(
            user.id,
            user.role,
            existing.sessionId
        );
        if (
            !canAccess ||
            !canAccessDealRecord(user, existing) ||
            (isStaffRole(user.role) && !existing.assignedUserId && existing.stage?.adminOnly)
        ) {
            return NextResponse.json(
                { status: false, message: "Sem permissão" },
                { status: 403 }
            );
        }

        const body = await req.json();
        const parsed = updateDealSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                {
                    status: false,
                    message: "Dados inválidos",
                    error: parsed.error.flatten(),
                },
                { status: 400 }
            );
        }

        const input = parsed.data;
        const data: Record<string, unknown> = {
            lastInteractionAt: new Date(),
        };

        if (input.title !== undefined) data.title = input.title;
        if (input.priority !== undefined) data.priority = input.priority;
        if (input.valueCents !== undefined) data.valueCents = input.valueCents;
        if (input.contactName !== undefined) data.contactName = input.contactName;
        if (input.contactPhone !== undefined) {
            const normalizedPhone = normalizeBrPhoneDigits(input.contactPhone);
            data.contactPhone = normalizedPhone || null;
            if (
                normalizedPhone &&
                (existing.contactJid.endsWith("@manual") || existing.contactJid.endsWith("@s.whatsapp.net"))
            ) {
                data.contactJid = `${normalizedPhone}@s.whatsapp.net`;
            }
        }
        if (input.lostReason !== undefined) data.lostReason = input.lostReason?.trim() || null;
        if (input.pauseFollowUpOnReply !== undefined) data.pauseFollowUpOnReply = input.pauseFollowUpOnReply;
        if (input.productId !== undefined) {
            if (input.productId) {
                const ownerId = await getTeamOwnerId(user.id);
                const prod = await prisma.product.findFirst({
                    where: { id: input.productId, userId: ownerId },
                    select: { id: true, priceCents: true },
                });
                if (!prod) {
                    return NextResponse.json(
                        { status: false, message: "Produto inválido ou sem permissão." },
                        { status: 400 }
                    );
                }
                data.productId = prod.id;
                if (isStaffRole(user.role) || input.valueCents === undefined) {
                    data.valueCents = prod.priceCents;
                }
            } else {
                data.productId = null;
            }
        } else if (isStaffRole(user.role) && existing.productId && input.valueCents !== undefined) {
            const prod = await prisma.product.findUnique({
                where: { id: existing.productId },
                select: { priceCents: true },
            });
            if (prod) data.valueCents = prod.priceCents;
        }
        if (input.assignedUserId !== undefined) {
            if (input.assignedUserId) {
                const ownerId = await getTeamOwnerId(user.id);
                const targetAgent = await prisma.user.findFirst({
                    where: {
                        id: input.assignedUserId,
                        OR: [{ id: ownerId }, { ownerId }],
                    },
                    select: { id: true },
                });
                if (!targetAgent && user.role !== "SUPERADMIN") {
                    return NextResponse.json(
                        { status: false, message: "Atendente inválido para esta equipe." },
                        { status: 400 }
                    );
                }
                data.assignedUserId = input.assignedUserId;
            } else {
                data.assignedUserId = null;
            }
        }
        if (input.followUpAt !== undefined) {
            data.followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
        }
        if (input.restore === true) {
            data.archivedAt = null;
        }

        let targetStage = existing.stage;
        if (input.stageId) {
            const stage = await prisma.pipelineStage.findFirst({
                where: { id: input.stageId, pipelineId: existing.pipelineId },
            });
            if (!stage) {
                return NextResponse.json(
                    { status: false, message: "Estágio inválido" },
                    { status: 400 }
                );
            }
            targetStage = stage;
            data.stageId = stage.id;
            if (!input.status) {
                data.status = stage.isWon ? "WON" : stage.isLost ? "LOST" : "OPEN";
            }
        } else if (
            input.assignedUserId &&
            existing.stage.order === 0 &&
            !existing.stage.isWon &&
            !existing.stage.isLost &&
            existing.status === "OPEN"
        ) {
            // Ao atribuir consultor em um card na 1ª etapa ("Novo Lead"), move automaticamente para a próxima etapa ("Em Atendimento")
            const nextStage = await prisma.pipelineStage.findFirst({
                where: {
                    pipelineId: existing.pipelineId,
                    order: { gt: existing.stage.order },
                    isWon: false,
                    isLost: false,
                },
                orderBy: { order: "asc" },
            });
            if (nextStage) {
                targetStage = nextStage;
                data.stageId = nextStage.id;
            }
        }

        if (input.status !== undefined) {
            data.status = input.status;
        }

        const updated = await prisma.deal.update({
            where: { id },
            data,
            include: DEAL_INCLUDE,
        });

        // Sync saved contact name into the session Contacts book when linked to a real WhatsApp JID
        if (input.contactName !== undefined && updated.contactName && updated.contactJid.endsWith("@s.whatsapp.net")) {
            prisma.contact
                .upsert({
                    where: { sessionId_jid: { sessionId: updated.sessionId, jid: updated.contactJid } },
                    create: { sessionId: updated.sessionId, jid: updated.contactJid, name: updated.contactName },
                    update: { name: updated.contactName },
                })
                .catch(() => undefined);
        }

        const actorName = user.name || user.email;
        const stageChanged = targetStage.id !== existing.stageId;

        if (input.restore === true && existing.archivedAt) {
            await recordDealAudit({
                dealId: id,
                userId: user.id,
                actorName,
                action: "RESTORED",
                summary: "Negócio restaurado do arquivo para o funil.",
            });
        }
        if (stageChanged) {
            await recordDealAudit({
                dealId: id,
                userId: user.id,
                actorName,
                action: "STAGE_CHANGED",
                summary: `Etapa alterada de "${existing.stage.name}" para "${targetStage.name}"${input.lostReason ? ` (Motivo: ${input.lostReason})` : ""}.`,
                metadata: { fromStageId: existing.stageId, toStageId: targetStage.id, lostReason: input.lostReason || null },
            });
        }
        if (input.valueCents !== undefined && input.valueCents !== existing.valueCents) {
            await recordDealAudit({
                dealId: id,
                userId: user.id,
                actorName,
                action: "VALUE_CHANGED",
                summary: `Valor alterado de ${formatCentsBRL(existing.valueCents)} para ${formatCentsBRL(input.valueCents)}.`,
                metadata: { fromValueCents: existing.valueCents, toValueCents: input.valueCents },
            });
        }
        if (input.assignedUserId !== undefined && input.assignedUserId !== existing.assignedUserId) {
            await recordDealAudit({
                dealId: id,
                userId: user.id,
                actorName,
                action: "ASSIGNED",
                summary: updated.assignedUser
                    ? `Card transferido para ${updated.assignedUser.name || updated.assignedUser.email}.`
                    : "Responsável removido do negócio.",
                metadata: { fromAssignedUserId: existing.assignedUserId, assignedUserId: updated.assignedUserId },
            });
        }
        if (stageChanged) {
            await triggerStageAutomationAndStock({
                dealId: id,
                sessionDbId: existing.session.id,
                sessionSlug: existing.session.sessionId,
                contactJid: updated.contactJid,
                contactName: updated.contactName,
                dealTitle: updated.title,
                valueCents: updated.valueCents,
                stageName: targetStage.name,
                stageAutoMessage: targetStage.autoMessage,
                becameWon: existing.status !== "WON" && updated.status === "WON",
                productId: updated.productId,
                actorName,
                userId: user.id,
            });
        }

        const fresh = await prisma.deal.findUnique({ where: { id }, include: DEAL_INCLUDE });

        return NextResponse.json({
            status: true,
            message: "Negócio atualizado",
            data: fresh || updated,
        });
    } catch (error) {
        console.error("PATCH /api/crm/deals/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao atualizar negócio" },
            { status: 500 }
        );
    }
}

export async function DELETE(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const { id } = await params;
        const existing = await prisma.deal.findUnique({ where: { id }, include: { stage: true } });
        if (!existing) {
            return NextResponse.json(
                { status: false, message: "Negócio não encontrado" },
                { status: 404 }
            );
        }

        const canAccess = await canAccessSession(
            user.id,
            user.role,
            existing.sessionId
        );
        if (
            !canAccess ||
            !canAccessDealRecord(user, existing) ||
            (isStaffRole(user.role) && !existing.assignedUserId && existing.stage?.adminOnly)
        ) {
            return NextResponse.json(
                { status: false, message: "Sem permissão" },
                { status: 403 }
            );
        }

        if (existing.status === "WON" && isStaffRole(user.role)) {
            return NextResponse.json(
                { status: false, message: "Negócios ganhos não podem ser arquivados por atendentes." },
                { status: 403 }
            );
        }

        const forcePurge = new URL(req.url).searchParams.get("force") === "true";
        const ownerId = await getTeamOwnerId(user.id);
        const actorName = user.name || user.email;
        if (forcePurge && existing.archivedAt && !isStaffRole(user.role)) {
            await prisma.deal.delete({ where: { id } });
            await recordSystemAudit({
                ownerId,
                actorId: user.id,
                actorName,
                action: "DEAL_PURGED",
                resourceType: "DEAL",
                resourceId: id,
                resourceName: existing.title,
                summary: `Card "${existing.title}" excluído permanentemente por ${actorName}.`,
            });
            return NextResponse.json({
                status: true,
                message: "Negócio excluído permanentemente",
            });
        }

        const archived = await prisma.deal.update({
            where: { id },
            data: { archivedAt: new Date(), followUpAt: null },
            include: DEAL_INCLUDE,
        });

        await Promise.all([
            recordDealAudit({
                dealId: id,
                userId: user.id,
                actorName,
                action: "ARCHIVED",
                summary: `Negócio "${existing.title}" arquivado com histórico preservado.`,
            }),
            recordSystemAudit({
                ownerId,
                actorId: user.id,
                actorName,
                action: "DEAL_ARCHIVED",
                resourceType: "DEAL",
                resourceId: id,
                resourceName: existing.title,
                summary: `Card "${existing.title}" arquivado/enviado à Lixeira por ${actorName}.`,
            }),
        ]);

        return NextResponse.json({
            status: true,
            message: "Negócio arquivado com sucesso",
            data: archived,
        });
    } catch (error) {
        console.error("DELETE /api/crm/deals/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao remover negócio" },
            { status: 500 }
        );
    }
}
