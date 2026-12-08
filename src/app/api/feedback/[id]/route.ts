import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set(["OPEN", "IN_REVIEW", "ANSWERED", "RESOLVED"]);

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado", error: "Unauthorized" },
                { status: 401 }
            );
        }

        const { id } = await context.params;
        const { searchParams } = new URL(request.url);
        const scope = searchParams.get("scope");
        const adminUser = isAdmin(user.role);

        const feedback = await prisma.userFeedback.findUnique({
            where: { id },
            include: {
                user: { select: { id: true, name: true, email: true, role: true } },
                messages: {
                    orderBy: { createdAt: "asc" },
                    include: {
                        sender: { select: { id: true, name: true, email: true, role: true } },
                    },
                },
            },
        });

        if (!feedback) {
            return NextResponse.json(
                { status: false, message: "Interação não encontrada." },
                { status: 404 }
            );
        }

        if (feedback.userId !== user.id && !adminUser) {
            return NextResponse.json(
                { status: false, message: "Sem permissão para visualizar esta interação." },
                { status: 403 }
            );
        }

        const viewingAsAdmin = adminUser && (scope === "admin" || feedback.userId !== user.id);
        const updateData: Record<string, boolean> = {};
        if (viewingAsAdmin && feedback.unreadByAdmin) {
            updateData.unreadByAdmin = false;
        }
        if (feedback.userId === user.id && !viewingAsAdmin && feedback.unreadByUser) {
            updateData.unreadByUser = false;
        }

        if (Object.keys(updateData).length > 0) {
            await prisma.userFeedback.update({
                where: { id },
                data: updateData,
            });
            if (updateData.unreadByAdmin === false) feedback.unreadByAdmin = false;
            if (updateData.unreadByUser === false) feedback.unreadByUser = false;
        }

        return NextResponse.json({
            status: true,
            data: feedback,
        });
    } catch (error) {
        console.error("GET /api/feedback/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao carregar conversa." },
            { status: 500 }
        );
    }
}

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado", error: "Unauthorized" },
                { status: 401 }
            );
        }

        const { id } = await context.params;
        const body = await request.json().catch(() => ({}));
        const content = String(body.message || body.content || "").trim().slice(0, 4000);
        const asAdmin = body.asAdmin === true;

        if (content.length < 1) {
            return NextResponse.json(
                { status: false, message: "Digite uma resposta antes de enviar." },
                { status: 400 }
            );
        }

        const feedback = await prisma.userFeedback.findUnique({ where: { id } });
        if (!feedback) {
            return NextResponse.json(
                { status: false, message: "Interação não encontrada." },
                { status: 404 }
            );
        }

        const adminUser = isAdmin(user.role);
        if (feedback.userId !== user.id && !adminUser) {
            return NextResponse.json(
                { status: false, message: "Sem permissão para responder esta interação." },
                { status: 403 }
            );
        }

        const isAdminReply = adminUser && (asAdmin || feedback.userId !== user.id);

        let nextStatus = feedback.status;
        if (isAdminReply && (feedback.status === "OPEN" || feedback.status === "IN_REVIEW")) {
            nextStatus = "ANSWERED";
        } else if (!isAdminReply && feedback.status === "ANSWERED") {
            nextStatus = "OPEN";
        }

        const createdMessage = await prisma.feedbackMessage.create({
            data: {
                feedbackId: id,
                senderId: user.id,
                isAdminReply,
                content,
            },
            include: {
                sender: { select: { id: true, name: true, email: true, role: true } },
            },
        });

        const updatedFeedback = await prisma.userFeedback.update({
            where: { id },
            data: {
                status: nextStatus,
                unreadByAdmin: isAdminReply ? false : true,
                unreadByUser: isAdminReply ? true : false,
            },
        });

        return NextResponse.json(
            {
                status: true,
                message: "Resposta enviada com sucesso!",
                data: {
                    message: createdMessage,
                    feedback: updatedFeedback,
                },
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/feedback/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao enviar resposta." },
            { status: 500 }
        );
    }
}

export async function PATCH(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado", error: "Unauthorized" },
                { status: 401 }
            );
        }

        const { id } = await context.params;
        const body = await request.json().catch(() => ({}));
        const nextStatus = String(body.status || "").toUpperCase();

        if (!ALLOWED_STATUSES.has(nextStatus)) {
            return NextResponse.json(
                { status: false, message: "Status inválido." },
                { status: 400 }
            );
        }

        const feedback = await prisma.userFeedback.findUnique({ where: { id } });
        if (!feedback) {
            return NextResponse.json(
                { status: false, message: "Interação não encontrada." },
                { status: 404 }
            );
        }

        const adminUser = isAdmin(user.role);
        if (!adminUser) {
            if (feedback.userId !== user.id || (nextStatus !== "RESOLVED" && nextStatus !== "OPEN")) {
                return NextResponse.json(
                    { status: false, message: "Apenas o administrador pode alterar este status." },
                    { status: 403 }
                );
            }
        }

        const updated = await prisma.userFeedback.update({
            where: { id },
            data: {
                status: nextStatus,
                ...(adminUser ? { unreadByAdmin: false } : {}),
            },
        });

        return NextResponse.json({
            status: true,
            message: "Status atualizado.",
            data: updated,
        });
    } catch (error) {
        console.error("PATCH /api/feedback/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao atualizar status." },
            { status: 500 }
        );
    }
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user || !isAdmin(user.role)) {
            return NextResponse.json(
                { status: false, message: "Acesso restrito ao administrador." },
                { status: 403 }
            );
        }

        const { id } = await context.params;
        await prisma.userFeedback.delete({ where: { id } });

        return NextResponse.json({
            status: true,
            message: "Interação removida.",
        });
    } catch (error) {
        console.error("DELETE /api/feedback/[id] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao remover interação." },
            { status: 500 }
        );
    }
}
