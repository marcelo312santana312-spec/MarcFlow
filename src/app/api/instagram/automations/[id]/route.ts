import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, hasRole, isAdmin } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";

export async function PATCH(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        if (!hasRole(user.role, "OWNER")) return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });

        const { id } = await params;
        const existing = await prisma.instagramKeywordRule.findUnique({ where: { id } });
        if (!existing) return NextResponse.json({ status: false, message: "Regra não encontrada" }, { status: 404 });

        const ownerId = await getTeamOwnerId(user.id);
        if (existing.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const body = await req.json();
        const updated = await prisma.instagramKeywordRule.update({
            where: { id },
            data: {
                ...(typeof body.isActive === "boolean" && { isActive: body.isActive }),
                ...(typeof body.name === "string" && { name: body.name.trim() }),
                ...(typeof body.keyword === "string" && { keyword: body.keyword.trim() }),
                ...(typeof body.dmMessageText === "string" && { dmMessageText: body.dmMessageText.trim() }),
                ...(body.publicReplyText !== undefined && {
                    publicReplyText: body.publicReplyText ? String(body.publicReplyText).trim() : null,
                }),
            },
        });

        return NextResponse.json({ status: true, message: "Regra atualizada", data: updated });
    } catch (error) {
        console.error("PATCH /api/instagram/automations/[id] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao atualizar regra" }, { status: 500 });
    }
}

export async function DELETE(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        if (!hasRole(user.role, "OWNER")) return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });

        const { id } = await params;
        const existing = await prisma.instagramKeywordRule.findUnique({ where: { id } });
        if (!existing) return NextResponse.json({ status: false, message: "Regra não encontrada" }, { status: 404 });

        const ownerId = await getTeamOwnerId(user.id);
        if (existing.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        await prisma.instagramKeywordRule.delete({ where: { id } });
        return NextResponse.json({ status: true, message: "Regra excluída" });
    } catch (error) {
        console.error("DELETE /api/instagram/automations/[id] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao excluir regra" }, { status: 500 });
    }
}
