import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { checkPlanFeature } from "@/lib/subscription";
import { z } from "zod";
import {
    cleanPhoneFromJid,
    ensureDefaultPipeline,
    getTeamOwnerId,
    getUserAccessibleSessionIds,
    resolveSession,
} from "../_helpers";
import {
    DEAL_INCLUDE,
    formatCentsBRL,
    isStaffRole,
    recordDealAudit,
    triggerStageAutomationAndStock,
} from "../_audit";

const createDealSchema = z.object({
    sessionId: z.string().min(1),
    contactJid: z.string().min(1),
    contactName: z.string().optional().nullable(),
    contactPhone: z.string().optional().nullable(),
    title: z.string().min(1),
    valueCents: z.number().int().min(0).max(2_000_000_000).optional().default(0),
    pipelineId: z.string().optional(),
    stageId: z.string().optional(),
    assignedUserId: z.string().optional().nullable(),
    productId: z.string().optional().nullable(),
    pauseFollowUpOnReply: z.boolean().optional().default(true),
    followUpAt: z.string().datetime().optional().nullable(),
});

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const crmCheck = await checkPlanFeature(user.id, "crm");
        if (!crmCheck.allowed) {
            return NextResponse.json(
                { status: false, message: crmCheck.reason },
                { status: 403 }
            );
        }

        const { searchParams } = new URL(req.url);
        const sessionParam = searchParams.get("sessionId");
        const pipelineId = searchParams.get("pipelineId");
        const stageId = searchParams.get("stageId");
        const status = searchParams.get("status");
        const contactJid = searchParams.get("contactJid");
        const assignedUserId = searchParams.get("assignedUserId");
        const includeArchived = searchParams.get("includeArchived") === "true";
        const search = searchParams.get("search")?.trim();

        let sessionIds = await getUserAccessibleSessionIds(user.id, user.role);

        if (sessionParam) {
            const resolved = await resolveSession(sessionParam);
            if (!resolved) {
                return NextResponse.json({ status: true, data: [] });
            }
            const canAccess = await canAccessSession(
                user.id,
                user.role,
                resolved.id
            );
            if (!canAccess) {
                return NextResponse.json(
                    { status: false, message: "Sem permissão para esta sessão" },
                    { status: 403 }
                );
            }
            sessionIds = [resolved.id];
        }

        if (sessionIds.length === 0) {
            return NextResponse.json({ status: true, data: [] });
        }

        const where: Record<string, unknown> = {
            sessionId: { in: sessionIds },
            ...(includeArchived ? {} : { archivedAt: null }),
        };

        if (isStaffRole(user.role)) {
            where.assignedUserId = user.id;
        } else if (assignedUserId === "UNASSIGNED") {
            where.assignedUserId = null;
        } else if (assignedUserId && assignedUserId !== "ALL") {
            where.assignedUserId = assignedUserId;
        }

        if (pipelineId) where.pipelineId = pipelineId;
        if (stageId) where.stageId = stageId;
        if (status && status !== "ALL") where.status = status;
        if (contactJid) where.contactJid = contactJid;
        if (search) {
            where.OR = [
                { title: { contains: search } },
                { contactName: { contains: search } },
                { contactPhone: { contains: search } },
                { contactJid: { contains: search } },
            ];
        }

        const deals = await prisma.deal.findMany({
            where,
            orderBy: [{ updatedAt: "desc" }],
            include: DEAL_INCLUDE,
        });

        return NextResponse.json({
            status: true,
            data: deals,
        });
    } catch (error) {
        console.error("GET /api/crm/deals error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao buscar negócios" },
            { status: 500 }
        );
    }
}

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const body = await req.json();
        const parsed = createDealSchema.safeParse(body);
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
        const resolvedSession = await resolveSession(input.sessionId);
        if (!resolvedSession) {
            return NextResponse.json(
                { status: false, message: "Sessão não encontrada" },
                { status: 404 }
            );
        }

        const canAccess = await canAccessSession(
            user.id,
            user.role,
            resolvedSession.id
        );
        if (!canAccess) {
            return NextResponse.json(
                { status: false, message: "Sem permissão para esta sessão" },
                { status: 403 }
            );
        }

        const ownerId = await getTeamOwnerId(user.id);
        let pipelineId = input.pipelineId;
        let stageId = input.stageId;

        if (!pipelineId || !stageId) {
            const pipelines = await ensureDefaultPipeline(ownerId);
            const targetPipeline =
                (pipelineId
                    ? pipelines.find((p) => p.id === pipelineId)
                    : pipelines[0]) || pipelines[0];
            pipelineId = targetPipeline.id;
            const targetStage =
                (stageId
                    ? targetPipeline.stages.find((s) => s.id === stageId)
                    : targetPipeline.stages[0]) || targetPipeline.stages[0];
            if (!targetStage) {
                return NextResponse.json(
                    { status: false, message: "Funil sem estágios configurados" },
                    { status: 400 }
                );
            }
            stageId = targetStage.id;
        }

        const stage = await prisma.pipelineStage.findFirst({
            where: { id: stageId, pipelineId },
        });
        if (!stage) {
            return NextResponse.json(
                { status: false, message: "Estágio inválido para este funil" },
                { status: 400 }
            );
        }

        const initialStatus = stage.isWon ? "WON" : stage.isLost ? "LOST" : "OPEN";
        let resolvedValueCents = input.valueCents;
        let resolvedProductId: string | null = input.productId || null;

        if (resolvedProductId) {
            const product = await prisma.product.findFirst({
                where: { id: resolvedProductId, userId: ownerId },
                select: { id: true, priceCents: true },
            });
            if (!product) {
                resolvedProductId = null;
            } else if (isStaffRole(user.role) || resolvedValueCents === 0) {
                resolvedValueCents = product.priceCents;
            }
        }

        const assignedUserId = isStaffRole(user.role)
            ? user.id
            : input.assignedUserId ?? null;

        const deal = await prisma.deal.create({
            data: {
                pipelineId,
                stageId,
                sessionId: resolvedSession.id,
                contactJid: input.contactJid,
                contactName: input.contactName || null,
                contactPhone:
                    input.contactPhone || cleanPhoneFromJid(input.contactJid),
                title: input.title,
                valueCents: resolvedValueCents,
                status: initialStatus,
                assignedUserId,
                productId: resolvedProductId,
                pauseFollowUpOnReply: input.pauseFollowUpOnReply,
                followUpAt: input.followUpAt ? new Date(input.followUpAt) : null,
            },
            include: DEAL_INCLUDE,
        });

        const actorName = user.name || user.email;
        await recordDealAudit({
            dealId: deal.id,
            userId: user.id,
            actorName,
            action: "CREATED",
            summary: `Negócio criado na etapa "${stage.name}" no valor de ${formatCentsBRL(deal.valueCents)}.`,
            metadata: { stageId: stage.id, valueCents: deal.valueCents, assignedUserId },
        });

        await triggerStageAutomationAndStock({
            dealId: deal.id,
            sessionDbId: resolvedSession.id,
            sessionSlug: resolvedSession.sessionId,
            contactJid: deal.contactJid,
            contactName: deal.contactName,
            dealTitle: deal.title,
            valueCents: deal.valueCents,
            stageName: stage.name,
            stageAutoMessage: stage.autoMessage,
            becameWon: initialStatus === "WON",
            productId: deal.productId,
            actorName,
            userId: user.id,
        });

        const freshDeal = await prisma.deal.findUnique({
            where: { id: deal.id },
            include: DEAL_INCLUDE,
        });

        return NextResponse.json(
            {
                status: true,
                message: "Negócio criado com sucesso",
                data: freshDeal || deal,
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/crm/deals error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao criar negócio" },
            { status: 500 }
        );
    }
}
