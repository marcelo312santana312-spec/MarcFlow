import { prisma } from "@/lib/prisma";
import { normalizeJid } from "@/lib/jid-utils";
import { resolveDocumentMimeType } from "@/lib/document-mime";
import { waManager } from "@/modules/whatsapp/manager";
import { onMessageSent } from "@/lib/webhook";
import Sticker from "wa-sticker-formatter";
import { toOggOpus } from "./voice";
import { repackOpusForWhatsApp } from "./opus-repack";

/** WhatsApp-playable mimetype for an uploaded audio file, or null when it must be transcoded. */
function audioMime(mime?: string): string | null {
    const m = (mime || "").toLowerCase();
    if (/audio\/(mpeg|mp3)/.test(m)) return "audio/mpeg";
    if (/audio\/(mp4|x-m4a|m4a|aac)/.test(m)) return "audio/mp4";
    if (/audio\/ogg/.test(m)) return "audio/ogg; codecs=opus";
    return null;
}

export class ChatService {
    /**
     * Get active chats list for a session with last message preview.
     * Cursor-based pagination — `before` is ISO timestamp of last seen chat.
     * Returns chats with last message timestamp < before (older).
     */
    static async getChatsList(
        dbSessionId: string,
        limit = 50,
        before?: string,
        search?: string,
        filter: "all" | "unread" | "groups" | "archived" = "all"
    ) {
        // 1. Get latest message per remoteJid with cursor pagination
        // Uses m1.timestamp < before (when provided) to load older chats
        // Build params in exact SQL placeholder order:
        // [dbSessionId (m2), dbSessionId (m1), (before?), dbSessionId (archived), (dbSessionId if unread), limit]
        const qParams: any[] = [dbSessionId, dbSessionId];
        if (before) qParams.push(new Date(before));
        qParams.push(dbSessionId);
        if (filter === "unread") qParams.push(dbSessionId);
        qParams.push(limit);

        const rawLastMessages = await prisma.$queryRawUnsafe<Array<{
            remoteJid: string;
            content: string | null;
            timestamp: Date;
            type: string;
        }>>(`
            SELECT m1.remoteJid, m1.content, m1.timestamp, m1.type
            FROM \`Message\` m1
            INNER JOIN (
                SELECT remoteJid, MAX(timestamp) as max_ts
                FROM \`Message\`
                WHERE sessionId = ?
                GROUP BY remoteJid
            ) m2 ON m1.remoteJid = m2.remoteJid AND m1.timestamp = m2.max_ts
            LEFT JOIN \`ChatState\` cs_p ON cs_p.sessionId = m1.sessionId AND cs_p.jid = m1.remoteJid
            WHERE m1.sessionId = ?
            ${before ? 'AND m1.timestamp < ?' : ''}
            AND m1.remoteJid <> 'status@broadcast'
            ${filter === 'archived'
                ? 'AND EXISTS (SELECT 1 FROM `ChatState` cs_a WHERE cs_a.sessionId = ? AND cs_a.jid = m1.remoteJid AND cs_a.archived = 1)'
                : 'AND NOT EXISTS (SELECT 1 FROM `ChatState` cs_a WHERE cs_a.sessionId = ? AND cs_a.jid = m1.remoteJid AND cs_a.archived = 1)'}
            ${filter === 'groups' ? "AND m1.remoteJid LIKE '%@g.us'" : ''}
            ${filter === 'unread' ? 'AND EXISTS (SELECT 1 FROM `ChatState` cs WHERE cs.sessionId = ? AND cs.jid = m1.remoteJid AND cs.unreadCount > 0)' : ''}
            ORDER BY ${filter === 'archived' || before ? 'm1.timestamp DESC' : 'COALESCE(cs_p.pinned, 0) DESC, cs_p.pinnedAt DESC, m1.timestamp DESC'}
            LIMIT ?
        `, ...qParams);

        // Fast return if no messages
        if (rawLastMessages.length === 0) return [];

        // 2. Batch fetch contacts & groups ONLY for JIDs that have messages (including @lid / remoteJidAlt matches)
        const jids = rawLastMessages.map(m => m.remoteJid);
        const [contacts, groups, states] = await Promise.all([
            prisma.contact.findMany({
                where: {
                    sessionId: dbSessionId,
                    OR: [
                        { jid: { in: jids } },
                        { lid: { in: jids } },
                        { remoteJidAlt: { in: jids } },
                    ],
                },
                select: { jid: true, lid: true, remoteJidAlt: true, name: true, notify: true, verifiedName: true, profilePic: true }
            }),
            prisma.group.findMany({
                where: { sessionId: dbSessionId, jid: { in: jids } },
                select: { jid: true, subject: true }
            }),
            prisma.chatState.findMany({
                where: { sessionId: dbSessionId, jid: { in: jids } },
                select: { jid: true, unreadCount: true, archived: true, pinned: true, pinnedAt: true }
            })
        ]);
        const unreadMap = new Map(states.map(s => [s.jid, s.unreadCount]));
        const archivedMap = new Map(states.map(s => [s.jid, s.archived]));
        const pinnedMap = new Map(states.map(s => [s.jid, s.pinned]));
        const pinnedAtMap = new Map(states.map(s => [s.jid, s.pinnedAt ? s.pinnedAt.toISOString() : null]));

        // Build lookup map (preferring saved contact name over pushName/notify)
        const infoMap = new Map<string, { name: string | null; notify: string | null; verifiedName: string | null; profilePic: string | null }>();
        const mergeInfo = (key: string | null | undefined, c: { name: string | null; notify: string | null; verifiedName: string | null; profilePic: string | null }) => {
            if (!key) return;
            const prev = infoMap.get(key);
            if (!prev) {
                infoMap.set(key, { name: c.name, notify: c.notify, verifiedName: c.verifiedName, profilePic: c.profilePic });
            } else {
                infoMap.set(key, {
                    name: prev.name || c.name,
                    notify: prev.notify || c.notify,
                    verifiedName: prev.verifiedName || c.verifiedName,
                    profilePic: prev.profilePic || c.profilePic,
                });
            }
        };
        contacts.forEach(c => {
            mergeInfo(c.jid, c);
            mergeInfo(c.lid, c);
            mergeInfo(c.remoteJidAlt, c);
        });
        groups.forEach(g => infoMap.set(g.jid, { name: g.subject, notify: g.subject, verifiedName: null, profilePic: null }));

        // 3. Build result array (already sorted by SQL DESC)
        const result: any[] = [];
        const seenJids = new Set<string>();
        for (const msg of rawLastMessages) {
            if (seenJids.has(msg.remoteJid)) continue;
            seenJids.add(msg.remoteJid);

            const info = infoMap.get(msg.remoteJid);
            result.push({
                jid: msg.remoteJid,
                name: info?.name || null,
                notify: info?.notify || null,
                verifiedName: info?.verifiedName || null,
                profilePic: info?.profilePic || null,
                unreadCount: unreadMap.get(msg.remoteJid) || 0,
                archived: archivedMap.get(msg.remoteJid) || false,
                pinned: pinnedMap.get(msg.remoteJid) || false,
                pinnedAt: pinnedAtMap.get(msg.remoteJid) || null,
                lastMessage: {
                    content: msg.content,
                    timestamp: msg.timestamp instanceof Date
                        ? msg.timestamp.toISOString()
                        : String(msg.timestamp),
                    type: msg.type
                }
            });
        }

        // 4. Apply in-memory search filter if needed
        if (search && search.trim()) {
            const q = search.toLowerCase();
            return result.filter(c =>
                (c.name || '').toLowerCase().includes(q) ||
                (c.notify || '').toLowerCase().includes(q) ||
                c.jid.toLowerCase().includes(q)
            );
        }

        return result;
    }

    /**
     * Get messages for a specific chat with cursor pagination (infinite scroll).
     * @param before ISO timestamp — load messages older than this
     * @param limit max messages to return
     */
    static async getMessages(
        dbSessionId: string,
        jid: string,
        limit = 50,
        before?: string
    ) {
        const normalizedJid = normalizeJid(jid);

        // Find contact variations (LID, alt JIDs)
        const contact = await prisma.contact.findFirst({
            where: {
                sessionId: dbSessionId,
                OR: [{ jid }, { lid: jid }, { remoteJidAlt: jid }, { jid: normalizedJid }]
            },
            select: { jid: true, lid: true, remoteJidAlt: true }
        });

        const queryJids = new Set([jid, normalizedJid]);
        if (contact) {
            if (contact.jid) queryJids.add(contact.jid);
            if (contact.lid) queryJids.add(contact.lid);
            if (contact.remoteJidAlt) queryJids.add(contact.remoteJidAlt);
        }

        const where: any = {
            sessionId: dbSessionId,
            remoteJid: { in: Array.from(queryJids) }
        };

        // Cursor-based: load older messages before this timestamp
        if (before) {
            where.timestamp = { lt: new Date(before) };
        }

        const messages = await prisma.message.findMany({
            where,
            orderBy: { timestamp: 'desc' },
            take: limit + 1 // fetch 1 extra to know if there's more
        });

        const hasMore = messages.length > limit;
        if (hasMore) messages.pop();

        // Fetch quoted messages
        const quoteIds = messages.map(m => m.quoteId).filter((id): id is string => !!id);
        const quotedMessagesMap = new Map<string, { content: string | null; fromMe: boolean; senderJid: string | null; pushName: string | null }>();
        if (quoteIds.length > 0) {
            try {
                const quotedMsgs = await prisma.message.findMany({
                    where: { sessionId: dbSessionId, keyId: { in: quoteIds } },
                    select: { keyId: true, content: true, fromMe: true, senderJid: true, pushName: true }
                });
                quotedMsgs.forEach(qm => {
                    quotedMessagesMap.set(qm.keyId, {
                        content: qm.content,
                        fromMe: qm.fromMe,
                        senderJid: qm.senderJid,
                        pushName: qm.pushName
                    });
                });
            } catch (e) {
                console.error("Failed to batch load quoted messages:", e);
            }
        }

        const messagesWithQuote = messages.map((m: any) => {
            const quoted = m.quoteId ? quotedMessagesMap.get(m.quoteId) : undefined;
            return {
                ...m,
                quoted: quoted ? {
                    keyId: m.quoteId,
                    content: quoted.content,
                    fromMe: quoted.fromMe,
                    senderJid: quoted.senderJid,
                    pushName: quoted.pushName
                } : null
            };
        });

        // Return chronological order (oldest first)
        return {
            messages: messagesWithQuote.reverse(),
            hasMore
        };
    }

    static async sendTextMessage(sessionId: string, jid: string, messagePayload: any, mentions?: string[], quotedMessageId?: string, bypassAntiSpam = false) {
        const instance = waManager.getInstance(sessionId);
        if (!instance || !instance.socket) {
            throw new Error("WhatsApp session is disconnected or not found");
        }

        // Handle quoted/reply message
        let quotedOption: any = undefined;
        if (quotedMessageId) {
            try {
                const dbSession = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
                if (dbSession) {
                    const quotedMsg = await prisma.message.findFirst({
                        where: { sessionId: dbSession.id, keyId: quotedMessageId },
                        select: { keyId: true, remoteJid: true, fromMe: true, content: true, senderJid: true }
                    });
                    if (quotedMsg) {
                        const rawParticipant = quotedMsg.fromMe 
                            ? instance.socket.user?.id 
                            : (quotedMsg.senderJid || quotedMsg.remoteJid);
                        
                        let cleanParticipant: string | undefined = undefined;
                        if (rawParticipant) {
                            const [userPart, domain] = rawParticipant.split('@');
                            const cleanUser = userPart.split(':')[0];
                            cleanParticipant = domain ? `${cleanUser}@${domain}` : cleanUser;
                        }

                        quotedOption = {
                            key: {
                                remoteJid: quotedMsg.remoteJid,
                                fromMe: quotedMsg.fromMe,
                                id: quotedMsg.keyId,
                                participant: cleanParticipant
                            },
                            message: {
                                conversation: quotedMsg.content || ""
                            }
                        };
                    }
                }
            } catch (e) {
                console.error("Error fetching quoted message (non-fatal):", e);
            }
        }

        let msgPayload = { ...messagePayload };

        // Normalize "text" to "caption" if a media message is sent with "text"
        if (msgPayload.text && (msgPayload.image || msgPayload.video || msgPayload.document || msgPayload.audio)) {
            if (!msgPayload.caption) {
                msgPayload.caption = msgPayload.text;
            }
            delete msgPayload.text;
        }

        if (msgPayload.sticker && (msgPayload.sticker.url || typeof msgPayload.sticker === 'string')) {
            const url = msgPayload.sticker.url || msgPayload.sticker;
            try {
                const res = await fetch(url);
                if (!res.ok) throw new Error(`Failed to fetch sticker media`);
                const buffer = await res.arrayBuffer();
                const sticker = new Sticker(Buffer.from(buffer), {
                    pack: msgPayload.sticker.pack || "MarcFlow Bot",
                    author: msgPayload.sticker.author || "MarcFlow",
                    type: "full",
                    quality: 50
                });
                msgPayload = { sticker: await sticker.toBuffer() };
            } catch (e: any) {
                throw new Error(`Failed to generate sticker from URL: ${e.message}`);
            }
        }

        if (msgPayload.image && typeof msgPayload.image === 'object' && msgPayload.image.url) {
            try {
                const res = await fetch(msgPayload.image.url);
                if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
                const buffer = await res.arrayBuffer();
                msgPayload.image = Buffer.from(buffer);
            } catch (e: any) {
                throw new Error(`Failed to fetch image from URL: ${e.message}`);
            }
        }

        if (msgPayload.video && typeof msgPayload.video === 'object' && msgPayload.video.url) {
            try {
                const res = await fetch(msgPayload.video.url);
                if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
                const buffer = await res.arrayBuffer();
                msgPayload.video = Buffer.from(buffer);
            } catch (e: any) {
                throw new Error(`Failed to fetch video from URL: ${e.message}`);
            }
        }

        if (msgPayload.document && typeof msgPayload.document === 'object' && msgPayload.document.url) {
            try {
                const res = await fetch(msgPayload.document.url);
                if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
                const buffer = await res.arrayBuffer();
                msgPayload.document = Buffer.from(buffer);
            } catch (e: any) {
                throw new Error(`Failed to fetch document from URL: ${e.message}`);
            }
        }

        if (msgPayload.audio && typeof msgPayload.audio === 'object' && msgPayload.audio.url) {
            try {
                const res = await fetch(msgPayload.audio.url);
                if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
                const buffer = await res.arrayBuffer();
                msgPayload.audio = Buffer.from(buffer);
            } catch (e: any) {
                throw new Error(`Failed to fetch audio from URL: ${e.message}`);
            }
        }

        if (msgPayload.text && mentions && Array.isArray(mentions)) {
            msgPayload.mentions = mentions;
        }

        const targetJid = normalizeJid(jid) || jid;
        const options: any = { mentions: mentions || [] };
        if (quotedOption) {
            options.quoted = quotedOption;
        }
        if (bypassAntiSpam) {
            options._skipAntiSpam = true;
        }

        const sendResult = await instance.socket.sendMessage(targetJid, msgPayload, options);

        // Fire webhook for sent message (non-blocking)
        try {
            const webhookMsg: any = {
                key: sendResult?.key || sendResult || {},
                message: {
                    conversation: typeof msgPayload.text === 'string' ? msgPayload.text : (msgPayload.caption || "")
                },
                messageTimestamp: Math.floor(Date.now() / 1000)
            };

            // Map media types to proper message structure for webhook
            if (msgPayload.image) {
                webhookMsg.message = {
                    imageMessage: { caption: msgPayload.caption || "", mimetype: msgPayload.mimetype || "image/jpeg" }
                };
            } else if (msgPayload.video) {
                webhookMsg.message = {
                    videoMessage: { caption: msgPayload.caption || "", mimetype: msgPayload.mimetype || "video/mp4" }
                };
            } else if (msgPayload.audio) {
                webhookMsg.message = {
                    audioMessage: { mimetype: msgPayload.ptt ? "audio/ogg; codecs=opus" : "audio/mp4" }
                };
            } else if (msgPayload.document) {
                webhookMsg.message = {
                    documentMessage: { caption: msgPayload.caption || "", fileName: msgPayload.fileName || "document", mimetype: msgPayload.mimetype || "application/octet-stream" }
                };
            } else if (msgPayload.sticker) {
                webhookMsg.message = {
                    stickerMessage: {}
                };
            }

            onMessageSent(sessionId, webhookMsg).catch(e => console.error("Webhook error:", e));
        } catch (e) {
            // Non-blocking — webhook failure shouldn't break message send
        }

        return sendResult;
    }

    /**
     * Send a media message locally from a buffer.
     */
    static async sendMediaMessage(
        sessionId: string,
        jid: string,
        buffer: Buffer,
        type: string,
        mimetype: string,
        fileName: string,
        caption: string,
        bypassAntiSpam = false
    ) {
        const instance = waManager.getInstance(sessionId);
        if (!instance || !instance.socket) {
            throw new Error("WhatsApp session is disconnected or not found");
        }

        const messageOptions: any = {};
        if (caption) messageOptions.caption = caption;
        messageOptions.mimetype = mimetype;

        let content: any = {};

        if (type === 'image') {
            content = { image: buffer, ...messageOptions };
        } else if (type === 'video') {
            content = { video: buffer, ...messageOptions };
        } else if (type === 'audio') {
            // The label must match the bytes: phones refuse to play (silent bubble) an mp3 tagged as mp4.
            const native = audioMime(mimetype);
            content = native ? { audio: buffer, mimetype: native, ptt: false } : { audio: await toOggOpus(buffer), mimetype: 'audio/ogg; codecs=opus', ptt: false };
        } else if (type === 'voice') {
            // Voice notes must be Ogg/Opus; anything else is transcoded.
            content = { audio: mimetype?.includes('ogg') ? repackOpusForWhatsApp(buffer) : await toOggOpus(buffer), mimetype: 'audio/ogg; codecs=opus', ptt: true };
        } else if (type === 'document') {
            const safeMime = resolveDocumentMimeType(fileName, mimetype);
            content = { document: buffer, ...messageOptions, mimetype: safeMime, fileName };
        } else if (type === 'sticker') {
            const sticker = new Sticker(buffer, {
                pack: "MarcFlow Bot",
                author: "MarcFlow",
                type: "full",
                quality: 50
            });
            content = { sticker: await sticker.toBuffer() };
        } else {
            const safeMime = resolveDocumentMimeType(fileName, mimetype);
            content = { document: buffer, ...messageOptions, mimetype: safeMime, fileName };
        }

        const targetJid = normalizeJid(jid) || jid;
        const sendOptions: any = bypassAntiSpam ? { _skipAntiSpam: true } : undefined;
        const sendResult = await instance.socket.sendMessage(targetJid, content, sendOptions);

        // Fire webhook for sent media message (non-blocking)
        try {
            const webhookMsg: any = {
                key: sendResult?.key || sendResult || {},
                message: {
                    conversation: caption || ""
                },
                messageTimestamp: Math.floor(Date.now() / 1000)
            };

            // Map media type to proper message structure for webhook
            if (type === 'image') {
                webhookMsg.message = { imageMessage: { caption: caption || "", mimetype } };
            } else if (type === 'video') {
                webhookMsg.message = { videoMessage: { caption: caption || "", mimetype } };
            } else if (type === 'audio' || type === 'voice') {
                webhookMsg.message = { audioMessage: { mimetype: 'audio/mp4', ptt: type === 'voice' } };
            } else if (type === 'document') {
                webhookMsg.message = { documentMessage: { caption: caption || "", fileName, mimetype } };
            } else if (type === 'sticker') {
                webhookMsg.message = { stickerMessage: {} };
            }

            onMessageSent(sessionId, webhookMsg).catch(e => console.error("Webhook error:", e));
        } catch (e) {
            // Non-blocking
        }

        return sendResult;
    }
}
