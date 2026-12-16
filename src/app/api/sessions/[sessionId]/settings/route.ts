import { prisma } from "@/lib/prisma";
import { NextResponse, NextRequest } from "next/server";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, canAccessSession, isAdmin } from "@/lib/api-auth";
import { redactSessionConfigSecrets } from "@/lib/crypto-secrets";

// GET: Retrieve session settings
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    const { sessionId } = await params;

    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { config: true }
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        return NextResponse.json({
            status: true,
            message: "Session settings fetched successfully",
            data: { ...session, config: redactSessionConfigSecrets(session.config) },
        });
    } catch (e) {
        console.error("Get session settings error:", e);
        return NextResponse.json({ status: false, message: "Failed to get settings", error: "Failed to get settings" }, { status: 500 });
    }
}

// PATCH: Update session settings
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    const { sessionId } = await params;

    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const body = await request.json();
        const { config } = body;

        const existing = await prisma.session.findUnique({
            where: { sessionId },
            select: { config: true }
        });
        const mergedConfig = {
            ...((existing?.config as Record<string, any>) || {}),
            ...((config as Record<string, any>) || {}),
        };

        const updated = await prisma.session.update({
            where: { sessionId },
            data: { config: mergedConfig }
        });

        // Update active instance if exists
        const instance = waManager.getInstance(sessionId);
        if (instance) {
            // In a real app we might update internal instance state
        }

        return NextResponse.json({
            status: true,
            message: "Session settings updated successfully",
            data: { ...updated, config: redactSessionConfigSecrets(updated.config) },
        });

    } catch (e) {
        console.error("Update session settings error:", e);
        return NextResponse.json({ status: false, message: "Failed to update settings", error: "Failed to update settings" }, { status: 500 });
    }
}

// DELETE: Delete a session
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    const { sessionId } = await params;

    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot delete this session", error: "Forbidden - Cannot delete this session" }, { status: 403 });
        }

        const dbSession = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, sessionId: true, name: true },
        });
        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const url = new URL(request.url);
        const body = await request.json().catch(() => ({}));
        const transferTo = (url.searchParams.get("transferTo") || body?.transferTo || "").trim();
        const forceDeleteDeals =
            url.searchParams.get("forceDeleteDeals") === "true" || body?.forceDeleteDeals === true;

        const dealsCount = await prisma.deal.count({
            where: { sessionId: dbSession.id },
        });

        let transferredDeals = 0;

        if (dealsCount > 0) {
            if (transferTo) {
                const targetSession = await prisma.session.findFirst({
                    where: { OR: [{ sessionId: transferTo }, { id: transferTo }] },
                    select: { id: true, sessionId: true, name: true },
                });
                if (!targetSession || targetSession.id === dbSession.id) {
                    return NextResponse.json(
                        { status: false, message: "Sessão de destino inválida para transferir os cards." },
                        { status: 400 }
                    );
                }
                const canAccessTarget = await canAccessSession(user.id, user.role, targetSession.sessionId);
                if (!canAccessTarget) {
                    return NextResponse.json(
                        { status: false, message: "Sem permissão para transferir cards para esta sessão." },
                        { status: 403 }
                    );
                }

                const moved = await prisma.deal.updateMany({
                    where: { sessionId: dbSession.id },
                    data: { sessionId: targetSession.id },
                });
                transferredDeals = moved.count;
            } else if (!forceDeleteDeals) {
                return NextResponse.json(
                    {
                        status: false,
                        code: "HAS_CRM_DEALS",
                        dealsCount,
                        message: `Esta conexão possui ${dealsCount} card(s) no CRM. Selecione outra conexão para transferir os cards antes de excluir.`,
                    },
                    { status: 409 }
                );
            }
        }

        // Disconnect WhatsApp session first
        const instance = waManager.getInstance(sessionId);
        if (instance?.socket) {
            try {
                await instance.socket.logout();
            } catch (e) {
                console.log("Session logout error (might be already disconnected):", e);
            }
        }
        waManager.deleteSession(sessionId);

        // Delete from database
        await prisma.session.delete({
            where: { sessionId }
        });

        return NextResponse.json({
            status: true,
            transferredDeals,
            message:
                transferredDeals > 0
                    ? `${transferredDeals} card(s) do CRM transferido(s) e sessão excluída com sucesso!`
                    : "Session deleted successfully",
        });

    } catch (e) {
        console.error("Delete session error:", e);
        return NextResponse.json({ status: false, message: "Failed to delete session", error: "Failed to delete session" }, { status: 500 });
    }
}
