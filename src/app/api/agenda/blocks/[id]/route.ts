import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/lib/crm-pipeline";

export async function DELETE(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { id } = await context.params;
        const ownerId = await getTeamOwnerId(user.id);
        const existing = await prisma.agendaBlock.findFirst({
            where: { id, userId: ownerId },
            select: { id: true },
        });
        if (!existing) {
            return NextResponse.json({ status: false, message: "Bloqueio não encontrado" }, { status: 404 });
        }

        await prisma.agendaBlock.delete({ where: { id: existing.id } });
        return NextResponse.json({ status: true, message: "Bloqueio removido" });
    } catch (err) {
        console.error("DELETE /api/agenda/blocks/[id] error:", err);
        return NextResponse.json({ status: false, message: "Erro ao remover bloqueio" }, { status: 500 });
    }
}
