import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";
import { runAutoPostRule } from "@/modules/autopilot/scheduler";

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.json({ status: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const existing = await prisma.autoPostRule.findUnique({ where: { id } });
    if (!existing) {
        return NextResponse.json({ status: false, error: "Regra não encontrada." }, { status: 404 });
    }
    if (existing.userId !== user.id && !isAdmin(user.role)) {
        return NextResponse.json({ status: false, error: "Sem permissão." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const rawDays = Number(body?.daysAhead);
    const daysAhead = Number.isFinite(rawDays) ? Math.min(31, Math.max(0, Math.floor(rawDays))) : 1;
    const periodLabel =
        daysAhead >= 28 ? "o mês todo (30 dias)" : daysAhead >= 6 ? "a semana toda (7 dias)" : "hoje e amanhã";

    const res = await runAutoPostRule(id, { daysAhead });
    return NextResponse.json({
        status: true,
        message:
            res.scheduledDispatches > 0
                ? `${res.scheduledDispatches} postagem(ns) programada(s) em ${res.slotsFilled} horário(s) para ${periodLabel}!`
                : `Todos os horários para ${periodLabel} já estão preenchidos (ou a biblioteca está vazia).`,
        data: res,
    });
}
