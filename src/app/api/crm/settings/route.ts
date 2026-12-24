import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { z } from "zod";
import { redactCrmSettings } from "@/lib/crm-settings";

const crmSettingsSchema = z.object({
    sessionId: z.string().min(1),
    autoLeadEnabled: z.boolean().optional(),
    autoLeadPipelineId: z.string().nullable().optional(),
    autoSlaMinutes: z.number().int().min(5).max(1440).optional(),
    autoSendFollowUpMessage: z.boolean().optional(),
    followUpTemplates: z.array(z.string().min(1).max(1000)).length(3).optional(),
    stalledHours: z.number().int().min(12).max(720).optional(),
    weeklyReportEnabled: z.boolean().optional(),
    weeklyReportPhone: z.string().max(32).optional(),
    weeklyReportDay: z.number().int().min(0).max(6).optional(),
    weeklyReportHour: z.number().int().min(0).max(23).optional(),
    leadRouletteEnabled: z.boolean().optional(),
    leadRouletteAgentIds: z.array(z.string().min(1)).max(50).optional(),
});

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const sessionParam = new URL(req.url).searchParams.get("sessionId");
        if (!sessionParam) {
            return NextResponse.json({ status: false, message: "sessionId obrigatório" }, { status: 400 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionParam);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ id: sessionParam }, { sessionId: sessionParam }] },
            select: { id: true, sessionId: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const crm = ((session.config as any)?.crm || {}) as Record<string, unknown>;
        return NextResponse.json({ status: true, data: redactCrmSettings(crm) });
    } catch (err) {
        console.error("GET /api/crm/settings error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar configurações" }, { status: 500 });
    }
}

export async function PUT(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Apenas proprietários/administradores podem alterar regras de CRM" }, { status: 403 });
        }

        const body = await req.json();
        const parsed = crmSettingsSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Dados inválidos", error: parsed.error.flatten() }, { status: 400 });
        }

        const input = parsed.data;
        const canAccess = await canAccessSession(user.id, user.role, input.sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ id: input.sessionId }, { sessionId: input.sessionId }] },
            select: { id: true, sessionId: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const currentConfig = ((session.config as any) || {}) as Record<string, any>;
        const prevCrm = (currentConfig.crm || {}) as Record<string, any>;

        const updatedCrm = {
            ...prevCrm,
            ...(input.autoLeadEnabled !== undefined && { autoLeadEnabled: input.autoLeadEnabled }),
            ...(input.autoLeadPipelineId !== undefined && { autoLeadPipelineId: input.autoLeadPipelineId }),
            ...(input.autoSlaMinutes !== undefined && { autoSlaMinutes: input.autoSlaMinutes }),
            ...(input.autoSendFollowUpMessage !== undefined && { autoSendFollowUpMessage: input.autoSendFollowUpMessage }),
            ...(input.followUpTemplates !== undefined && { followUpTemplates: input.followUpTemplates }),
            ...(input.stalledHours !== undefined && { stalledHours: input.stalledHours }),
            ...(input.weeklyReportEnabled !== undefined && { weeklyReportEnabled: input.weeklyReportEnabled }),
            ...(input.weeklyReportPhone !== undefined && { weeklyReportPhone: input.weeklyReportPhone.trim() }),
            ...(input.weeklyReportDay !== undefined && { weeklyReportDay: input.weeklyReportDay }),
            ...(input.weeklyReportHour !== undefined && { weeklyReportHour: input.weeklyReportHour }),
            ...(input.leadRouletteEnabled !== undefined && { leadRouletteEnabled: input.leadRouletteEnabled }),
            ...(input.leadRouletteAgentIds !== undefined && { leadRouletteAgentIds: input.leadRouletteAgentIds }),
        };

        await prisma.session.update({
            where: { id: session.id },
            data: { config: { ...currentConfig, crm: updatedCrm } as any },
        });

        return NextResponse.json({ status: true, message: "Configurações de CRM salvas", data: redactCrmSettings(updatedCrm) });
    } catch (err) {
        console.error("PUT /api/crm/settings error:", err);
        return NextResponse.json({ status: false, message: "Erro ao salvar configurações" }, { status: 500 });
    }
}
