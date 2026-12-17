import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { sendWeeklyExecutiveReportForSession } from "@/modules/whatsapp/crm-weekly-report";

const sendSchema = z.object({
    sessionId: z.string().min(1),
    phone: z.string().max(32).optional(),
});

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas administradores podem enviar o relatório executivo." },
                { status: 403 }
            );
        }

        const body = await req.json().catch(() => ({}));
        const parsed = sendSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Dados inválidos" }, { status: 400 });
        }

        const canAccess = await canAccessSession(user.id, user.role, parsed.data.sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ id: parsed.data.sessionId }, { sessionId: parsed.data.sessionId }] },
            select: { id: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const cfg = await prisma.systemConfig
            .findUnique({ where: { id: "default" }, select: { timezone: true } })
            .catch(() => null);
        const tz = cfg?.timezone || process.env.TZ || "America/Sao_Paulo";

        const result = await sendWeeklyExecutiveReportForSession({
            sessionDbId: session.id,
            tz,
            customPhone: parsed.data.phone,
            markWeekKey: null, // Envio manual não bloqueia o envio agendado da semana
        });

        if (!result.ok) {
            return NextResponse.json({ status: false, message: result.error || "Falha ao enviar relatório" }, { status: 400 });
        }

        return NextResponse.json({
            status: true,
            message: `Relatório executivo enviado para ${result.targetJid?.split("@")[0]}!`,
            data: result.summary,
        });
    } catch (err) {
        console.error("POST /api/crm/weekly-report/send error:", err);
        return NextResponse.json({ status: false, message: "Erro interno ao enviar relatório" }, { status: 500 });
    }
}
