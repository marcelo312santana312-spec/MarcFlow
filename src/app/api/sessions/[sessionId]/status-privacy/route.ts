import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { resolveStatusPrivacySettings } from "@/lib/status-privacy";

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!(await canAccessSession(user.id, user.role, sessionId))) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, name: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const contacts = await prisma.contact.findMany({
            where: {
                sessionId: session.id,
                NOT: [
                    { jid: { endsWith: "@g.us" } },
                    { jid: { endsWith: "@newsletter" } },
                    { jid: "status@broadcast" },
                ],
            },
            select: { jid: true, name: true, notify: true },
            orderBy: [{ name: "asc" }, { notify: "asc" }],
            take: 1500,
        });

        const statusPrivacy = resolveStatusPrivacySettings((session.config as any)?.statusPrivacy);

        return NextResponse.json({
            status: true,
            data: {
                sessionName: session.name || sessionId,
                statusPrivacy,
                contacts: contacts.map((c) => ({
                    jid: c.jid,
                    label: c.name || c.notify || c.jid.split("@")[0],
                    phone: c.jid.split("@")[0],
                })),
            },
        });
    } catch (error: any) {
        console.error("[StatusPrivacy GET] Error:", error);
        return NextResponse.json({ status: false, message: "Erro ao carregar privacidade do Status" }, { status: 500 });
    }
}

export async function PUT(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!(await canAccessSession(user.id, user.role, sessionId))) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const body = await request.json().catch(() => ({}));
        const nextPrivacy = resolveStatusPrivacySettings(body?.statusPrivacy ?? body);
        const currentConfig = ((session.config as any) || {}) as Record<string, any>;

        await prisma.session.update({
            where: { id: session.id },
            data: {
                config: {
                    ...currentConfig,
                    statusPrivacy: nextPrivacy,
                } as any,
            },
        });

        return NextResponse.json({
            status: true,
            message: "Lista de privacidade do Status salva com sucesso!",
            data: nextPrivacy,
        });
    } catch (error: any) {
        console.error("[StatusPrivacy PUT] Error:", error);
        return NextResponse.json({ status: false, message: "Erro ao salvar privacidade do Status" }, { status: 500 });
    }
}
