import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { recordSystemAudit } from "@/lib/system-audit";
import { z } from "zod";

const actionSchema = z.object({
    type: z.enum(["FLOW", "DEAL"]),
    id: z.string().min(1),
    mode: z.enum(["restore", "purge"]).default("restore"),
});

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas gestores/proprietários podem restaurar ou esvaziar a lixeira." },
                { status: 403 }
            );
        }

        const body = await req.json();
        const parsed = actionSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Parâmetros inválidos" }, { status: 400 });
        }

        const { type, id, mode } = parsed.data;
        const ownerId = await getTeamOwnerId(user.id);
        const actorName = user.name || user.email || "Gestor";

        if (type === "FLOW") {
            const flow = await prisma.flow.findUnique({ where: { id } });
            if (!flow) {
                return NextResponse.json({ status: false, message: "Fluxo não encontrado" }, { status: 404 });
            }
            const canAccess = await canAccessSession(user.id, user.role, flow.sessionId);
            if (!canAccess) {
                return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
            }

            if (mode === "purge") {
                await prisma.$transaction([
                    prisma.flowNodeStat.deleteMany({ where: { flowId: id } }),
                    prisma.flow.delete({ where: { id } }),
                ]);
                await recordSystemAudit({
                    ownerId,
                    actorId: user.id,
                    actorName,
                    action: "FLOW_PURGED",
                    resourceType: "FLOW",
                    resourceId: id,
                    resourceName: flow.name,
                    summary: `Fluxo "${flow.name}" excluído permanentemente da lixeira por ${actorName}.`,
                });
                return NextResponse.json({ status: true, message: "Fluxo excluído permanentemente!" });
            }

            await prisma.flow.update({
                where: { id },
                data: { deletedAt: null },
            });
            await recordSystemAudit({
                ownerId,
                actorId: user.id,
                actorName,
                action: "FLOW_RESTORED",
                resourceType: "FLOW",
                resourceId: id,
                resourceName: flow.name,
                summary: `Fluxo "${flow.name}" restaurado da Lixeira por ${actorName}.`,
            });
            return NextResponse.json({ status: true, message: `Fluxo "${flow.name}" restaurado com sucesso!` });
        }

        // DEAL
        const deal = await prisma.deal.findUnique({ where: { id } });
        if (!deal) {
            return NextResponse.json({ status: false, message: "Card não encontrado" }, { status: 404 });
        }
        const canAccess = await canAccessSession(user.id, user.role, deal.sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        if (mode === "purge") {
            await prisma.deal.delete({ where: { id } });
            await recordSystemAudit({
                ownerId,
                actorId: user.id,
                actorName,
                action: "DEAL_PURGED",
                resourceType: "DEAL",
                resourceId: id,
                resourceName: deal.title,
                summary: `Card "${deal.title}" excluído permanentemente da lixeira por ${actorName}.`,
            });
            return NextResponse.json({ status: true, message: "Card excluído permanentemente!" });
        }

        await Promise.all([
            prisma.deal.update({
                where: { id },
                data: { archivedAt: null },
            }),
            prisma.dealAuditLog.create({
                data: {
                    dealId: id,
                    userId: user.id,
                    actorName,
                    action: "RESTORED",
                    summary: `Card "${deal.title}" restaurado da Lixeira por ${actorName}.`,
                },
            }),
            recordSystemAudit({
                ownerId,
                actorId: user.id,
                actorName,
                action: "DEAL_RESTORED",
                resourceType: "DEAL",
                resourceId: id,
                resourceName: deal.title,
                summary: `Card "${deal.title}" restaurado da Lixeira para o CRM por ${actorName}.`,
            }),
        ]);

        return NextResponse.json({ status: true, message: `Card "${deal.title}" restaurado para o CRM!` });
    } catch (err) {
        console.error("POST /api/audit-trash/restore error:", err);
        return NextResponse.json({ status: false, message: "Erro ao processar ação na lixeira" }, { status: 500 });
    }
}
