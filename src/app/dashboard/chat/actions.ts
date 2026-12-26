"use server";

import { prisma } from "@/lib/prisma";
import { ChatService } from "@/modules/whatsapp/chat.service";
import { waManager } from "@/modules/whatsapp/manager";
import { toOggOpus } from "@/modules/whatsapp/voice";
import { getAuthenticatedUserForAction } from "@/lib/server-action-auth";
import { canAccessSession } from "@/lib/api-auth";

const CHAT_PAGE_SIZE = parseInt(process.env.NEXT_PUBLIC_CHAT_PAGE_SIZE || "50", 10);

// Fetch chat list with cursor-based pagination & search
export async function getChatsStatus(
    sessionId: string,
    limit = CHAT_PAGE_SIZE,
    before?: string,
    search?: string,
    filter: "all" | "unread" | "groups" | "archived" = "all"
) {
    const user = await getAuthenticatedUserForAction();
    if (!user) throw new Error("Unauthorized");

    const canAccess = await canAccessSession(user.id, user.role, sessionId);
    if (!canAccess) throw new Error("Forbidden");

    const session = await prisma.session.findUnique({
        where: { sessionId },
        select: { id: true }
    });

    if (!session) throw new Error("Session not found");

    return await ChatService.getChatsList(session.id, limit, before, search, filter);
}

// Fetch messages for a specific chat with cursor pagination
export async function getChatMessages(
    sessionId: string,
    jid: string,
    limit = 50,
    before?: string
) {
    const user = await getAuthenticatedUserForAction();
    if (!user) throw new Error("Unauthorized");

    const canAccess = await canAccessSession(user.id, user.role, sessionId);
    if (!canAccess) throw new Error("Forbidden");

    const session = await prisma.session.findUnique({
        where: { sessionId },
        select: { id: true }
    });

    if (!session) throw new Error("Session not found");

    const { messages, hasMore } = await ChatService.getMessages(session.id, jid, limit, before);

    return {
        messages: messages.map((msg: any) => ({
            ...msg,
            timestamp: msg.timestamp instanceof Date
                ? msg.timestamp.toISOString()
                : String(msg.timestamp)
        })),
        hasMore
    };
}

function formatSendError(error: any): string {
    const raw = String(error?.message || error || "");
    if (/connection closed|disconnected|not found|428|precondition required/i.test(raw)) {
        return "Sessão do WhatsApp desconectada ou reconectando. Aguarde alguns segundos e tente novamente.";
    }
    return raw ? `Falha ao enviar: ${raw}` : "Falha ao enviar mensagem.";
}

// Send a basic text message
export async function sendChatMessage(sessionId: string, jid: string, text: string, quotedMessageId?: string) {
    const user = await getAuthenticatedUserForAction();
    if (!user) return { success: false, keyId: null, error: "Sessão expirada. Faça login novamente." };

    const canAccess = await canAccessSession(user.id, user.role, sessionId);
    if (!canAccess) return { success: false, keyId: null, error: "Sem permissão para esta sessão do WhatsApp." };

    try {
        const result = await ChatService.sendTextMessage(sessionId, jid, { text }, undefined, quotedMessageId, true);
        return { success: true, keyId: result?.key?.id || null, error: null };
    } catch (error: any) {
        return { success: false, keyId: null, error: formatSendError(error) };
    }
}

// Upload and Send Media
export async function sendMediaMessage(formData: FormData) {
    const user = await getAuthenticatedUserForAction();
    if (!user) return { success: false, error: "Sessão expirada. Faça login novamente." };

    const sessionId = formData.get("sessionId") as string;
    const jid = formData.get("jid") as string;
    const file = formData.get("file") as File;
    const type = formData.get("type") as string;
    const caption = formData.get("caption") as string || "";

    if (!sessionId || !jid || !file || !type) {
        return { success: false, error: "Dados incompletos para envio de mídia." };
    }

    const canAccess = await canAccessSession(user.id, user.role, sessionId);
    if (!canAccess) return { success: false, error: "Sem permissão para esta sessão do WhatsApp." };

    try {
        const buffer = Buffer.from(await file.arrayBuffer());

        await ChatService.sendMediaMessage(
            sessionId,
            jid,
            buffer,
            type,
            file.type,
            file.name,
            caption,
            true
        );

        return { success: true, error: null };
    } catch (error: any) {
        console.error("Media send error:", error);
        return { success: false, error: formatSendError(error) };
    }
}

// Resolves the DB session after checking access (shared by the helpers below)
async function sessionFor(sessionId: string) {
    const user = await getAuthenticatedUserForAction();
    if (!user) throw new Error("Unauthorized");
    if (!(await canAccessSession(user.id, user.role, sessionId))) throw new Error("Forbidden");
    const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
    if (!session) throw new Error("Session not found");
    return session.id;
}

// Counters for the "Não lidas", "Grupos" and "Arquivadas" chips/banner
export async function getChatCounts(sessionId: string) {
    const id = await sessionFor(sessionId);
    const [unread, groups, archived] = await Promise.all([
        prisma.chatState.count({ where: { sessionId: id, unreadCount: { gt: 0 }, archived: false } }),
        prisma.$queryRawUnsafe<{ n: bigint }[]>(
            "SELECT COUNT(DISTINCT m.remoteJid) AS n FROM `Message` m WHERE m.sessionId = ? AND m.remoteJid LIKE '%@g.us' AND NOT EXISTS (SELECT 1 FROM `ChatState` cs WHERE cs.sessionId = ? AND cs.jid = m.remoteJid AND cs.archived = 1)",
            id,
            id
        ),
        prisma.$queryRawUnsafe<{ n: bigint }[]>(
            "SELECT COUNT(DISTINCT cs.jid) AS n FROM `ChatState` cs WHERE cs.sessionId = ? AND cs.archived = 1 AND EXISTS (SELECT 1 FROM `Message` m WHERE m.sessionId = ? AND m.remoteJid = cs.jid)",
            id,
            id
        ),
    ]);
    return {
        unread,
        groups: Number(groups[0]?.n ?? 0),
        archived: Number(archived[0]?.n ?? 0),
    };
}

// Archive or unarchive a chat/group (persisted in DB and synced to WhatsApp when online)
export async function toggleChatArchive(sessionId: string, jid: string, archived: boolean) {
    const id = await sessionFor(sessionId);
    await prisma.chatState.upsert({
        where: { sessionId_jid: { sessionId: id, jid } },
        create: { sessionId: id, jid, archived, unreadCount: 0 },
        update: { archived },
    });

    // Best-effort sync with WhatsApp phone
    try {
        const sock = waManager.getInstance(sessionId)?.socket;
        if (sock) {
            const lastMsg = await prisma.message.findFirst({
                where: { sessionId: id, remoteJid: jid },
                orderBy: { timestamp: "desc" },
                select: { keyId: true, fromMe: true, timestamp: true, senderJid: true },
            });
            if (lastMsg) {
                await sock.chatModify(
                    {
                        archive: archived,
                        lastMessages: [
                            {
                                key: {
                                    remoteJid: jid,
                                    fromMe: lastMsg.fromMe,
                                    id: lastMsg.keyId,
                                    participant: jid.endsWith("@g.us") ? lastMsg.senderJid || undefined : undefined,
                                },
                                messageTimestamp: Math.floor(lastMsg.timestamp.getTime() / 1000),
                            },
                        ],
                    },
                    jid
                ).catch(() => undefined);
            }
        }
    } catch {
        // Ignore WhatsApp sync errors — DB archive state is authoritative in the dashboard
    }

    return { success: true, archived };
}

// Pin or unpin a chat/group at the top of the chat list (persisted in DB + best-effort WhatsApp sync)
export async function toggleChatPin(sessionId: string, jid: string, pinned: boolean) {
    const id = await sessionFor(sessionId);
    const pinnedAt = pinned ? new Date() : null;
    await prisma.chatState.upsert({
        where: { sessionId_jid: { sessionId: id, jid } },
        create: { sessionId: id, jid, pinned, pinnedAt, unreadCount: 0, archived: false },
        update: { pinned, pinnedAt, ...(pinned ? { archived: false } : {}) },
    });

    try {
        const sock = waManager.getInstance(sessionId)?.socket;
        if (sock) {
            await sock.chatModify({ pin: pinned }, jid).catch(() => undefined);
        }
    } catch {
        // Ignore WhatsApp sync errors — DB pin state is authoritative in the dashboard
    }

    return { success: true, pinned, pinnedAt: pinnedAt ? pinnedAt.toISOString() : null };
}

// Archive all active groups in one click (useful for sessions with many groups)
export async function archiveAllGroups(sessionId: string) {
    const id = await sessionFor(sessionId);
    const groupRows = await prisma.$queryRawUnsafe<{ remoteJid: string }[]>(
        "SELECT DISTINCT m.remoteJid FROM `Message` m WHERE m.sessionId = ? AND m.remoteJid LIKE '%@g.us' AND NOT EXISTS (SELECT 1 FROM `ChatState` cs WHERE cs.sessionId = ? AND cs.jid = m.remoteJid AND cs.archived = 1)",
        id,
        id
    );

    if (groupRows.length === 0) return { success: true, count: 0 };

    const chunkSize = 50;
    for (let i = 0; i < groupRows.length; i += chunkSize) {
        const chunk = groupRows.slice(i, i + chunkSize);
        await prisma.$transaction(
            chunk.map(({ remoteJid }) =>
                prisma.chatState.upsert({
                    where: { sessionId_jid: { sessionId: id, jid: remoteJid } },
                    create: { sessionId: id, jid: remoteJid, archived: true, unreadCount: 0 },
                    update: { archived: true },
                })
            )
        );
    }

    return { success: true, count: groupRows.length };
}

// Opening a chat in the dashboard marks it read here and on WhatsApp
export async function markChatRead(sessionId: string, jid: string) {
    const id = await sessionFor(sessionId);
    const state = await prisma.chatState.findUnique({ where: { sessionId_jid: { sessionId: id, jid } } });
    if (!state?.unreadCount) return;
    await prisma.chatState.update({ where: { sessionId_jid: { sessionId: id, jid } }, data: { unreadCount: 0 } });
    const sock = waManager.getInstance(sessionId)?.socket;
    if (!sock) return;
    const last = await prisma.message.findMany({
        where: { sessionId: id, remoteJid: jid, fromMe: false },
        orderBy: { timestamp: "desc" }, take: Math.min(state.unreadCount, 50),
        select: { keyId: true, senderJid: true },
    });
    if (last.length) {
        await sock.readMessages(last.map(m => ({ remoteJid: jid, id: m.keyId, participant: jid.endsWith("@g.us") ? m.senderJid || undefined : undefined })))
            .catch(() => undefined);
    }
}

// Ask WhatsApp to push online/typing updates for this contact
export async function subscribePresence(sessionId: string, jid: string) {
    await sessionFor(sessionId);
    if (jid.endsWith("@g.us")) return;
    await waManager.getInstance(sessionId)?.socket?.presenceSubscribe(jid).catch(() => undefined);
}

// Voice note recorded in the browser: converted to Ogg/Opus and sent as a real WhatsApp voice message
export async function sendVoiceMessage(formData: FormData) {
    const sessionId = formData.get("sessionId") as string;
    const jid = formData.get("jid") as string;
    const file = formData.get("file") as File | null;
    if (!sessionId || !jid || !file) return { success: false, error: "Dados incompletos para envio de áudio." };
    try {
        await sessionFor(sessionId);
        if (file.size > 16 * 1024 * 1024) return { success: false, error: "Áudio grande demais (máximo 16 MB)." };
        const ogg = await toOggOpus(Buffer.from(await file.arrayBuffer()));
        await ChatService.sendMediaMessage(sessionId, jid, ogg, "voice", "audio/ogg; codecs=opus", "voz.ogg", "", true);
        return { success: true, error: null };
    } catch (error: any) {
        return { success: false, error: formatSendError(error) };
    }
}
