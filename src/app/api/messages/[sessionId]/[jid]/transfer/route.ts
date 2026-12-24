import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { chatJidFromPath } from "@/lib/jid-utils";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { notifyUserInApp } from "@/modules/whatsapp/crm-automation";
import crypto from "crypto";
import { z } from "zod";

const transferSchema = z.object({
    targetUserId: z.string().min(1),
    note: z.string().max(500).optional().default(""),
});

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { sessionId, jid: rawJid } = await params;
        const jid = chatJidFromPath(rawJid);

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ sessionId }, { id: sessionId }] },
            select: { id: true, sessionId: true, name: true, userId: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const body = await req.json();
        const parsed = transferSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Selecione o atendente de destino" }, { status: 400 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const targetUser = await prisma.user.findFirst({
            where: {
                id: parsed.data.targetUserId,
                OR: [{ id: ownerId }, { ownerId }],
            },
            select: { id: true, name: true, email: true },
        });

        if (!targetUser) {
            return NextResponse.json(
                { status: false, message: "Atendente não encontrado nesta equipe" },
                { status: 404 }
            );
        }

        const fromName = user.name || user.email || "Equipe";
        const toName = targetUser.name || targetUser.email;
        const noteText = parsed.data.note.trim();

        // 1. Atualiza ou cria o ticket de atendimento
        const existingTicket = await prisma.conversationTicket.findFirst({
            where: { sessionId: session.id, contactJid: jid },
            select: { id: true },
        });

        if (existingTicket) {
            await prisma.conversationTicket.update({
                where: { id: existingTicket.id },
                data: { assignedUserId: targetUser.id, status: "IN_PROGRESS" },
            });
        } else {
            await prisma.conversationTicket.create({
                data: {
                    sessionId: session.id,
                    contactJid: jid,
                    assignedUserId: targetUser.id,
                    status: "IN_PROGRESS",
                    priority: "NORMAL",
                    lastMessageAt: new Date(),
                },
            });
        }

        // 2. Atualiza qualquer card aberto (Deal) deste contato na sessão
        const openDeals = await prisma.deal.findMany({
            where: {
                sessionId: session.id,
                contactJid: jid,
                status: "OPEN",
                archivedAt: null,
            },
            select: { id: true, title: true },
        });

        for (const deal of openDeals) {
            await Promise.all([
                prisma.deal.update({
                    where: { id: deal.id },
                    data: { assignedUserId: targetUser.id, lastInteractionAt: new Date() },
                }),
                prisma.dealAuditLog.create({
                    data: {
                        dealId: deal.id,
                        userId: user.id,
                        actorName: fromName,
                        action: "ASSIGNED",
                        summary: `Conversa transferida para ${toName} por ${fromName}${noteText ? ` (${noteText})` : ""}.`,
                    },
                }),
            ]);
        }

        // 3. Registra nota interna amarela no chat
        const keyId = `internal_note_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
        const internalContent = `🔀 Conversa transferida de ${fromName} para ${toName}${noteText ? `\n📝 Motivo: ${noteText}` : ""}`;
        const createdNote = await prisma.message.create({
            data: {
                sessionId: session.id,
                remoteJid: jid,
                fromMe: true,
                keyId,
                pushName: fromName,
                type: "TEXT",
                content: internalContent,
                status: "READ",
                timestamp: new Date(),
            },
        });

        const io = (global as any).io;
        if (io) {
            io.to(session.sessionId).emit("message.update", [
                {
                    ...createdNote,
                    timestamp: createdNote.timestamp.toISOString(),
                },
            ]);
        }

        // 4. Notifica em tempo real o novo responsável
        if (targetUser.id !== user.id) {
            await notifyUserInApp({
                userId: targetUser.id,
                title: `🔀 Conversa transferida para você`,
                message: `${fromName} transferiu um atendimento para você${noteText ? `: "${noteText}"` : "."}`,
                type: "CHAT_TRANSFER",
                href: `/dashboard/chat?sessionId=${encodeURIComponent(session.sessionId)}&jid=${encodeURIComponent(jid)}`,
            });
        }

        return NextResponse.json({
            status: true,
            message: `Conversa transferida para ${toName}!`,
            data: {
                assignedTo: { id: targetUser.id, name: toName },
                updatedDeals: openDeals.length,
                noteMessage: createdNote,
            },
        });
    } catch (err) {
        console.error("POST transfer chat error:", err);
        return NextResponse.json({ status: false, message: "Erro ao transferir conversa" }, { status: 500 });
    }
}
