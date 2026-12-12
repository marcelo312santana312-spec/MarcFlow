import { invalidateAvatar } from "../avatars";
import { prisma } from "@/lib/prisma";
import type { WASocket } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";

/**
 * Sync contacts from WhatsApp to database.
 * Uses proper Baileys events for syncing and correct Session.id foreign key.
 */
export function bindContactSync(sock: WASocket, sessionId: string) {
    // First, get the database Session ID (cuid)
    let dbSessionId: string | null = null;
    
    // Initialize by fetching the session ID
    (async () => {
        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });
        if (session) {
            dbSessionId = session.id;
            logger.info("Store", `Contact sync initialized for session ${sessionId} (db: ${dbSessionId})`);
        } else {
            logger.error("Store", `Session ${sessionId} not found for contact sync`);
        }
    })();

    // Handle contacts.update event (fires when contacts are updated)
    sock.ev.on('contacts.update', async (updates) => {
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }
        
        logger.debug("Store", `Received ${updates.length} contact updates for session ${sessionId}`);
        for (const update of updates) {
            try {
                if (!update.id) continue;
                
                const lidVal = (update as any).lid || (update.id.endsWith("@lid") ? update.id : undefined);
                const altVal = (update as any).phoneNumber
                    ? `${String((update as any).phoneNumber).replace(/\D/g, "")}@s.whatsapp.net`
                    : undefined;
                const verifiedVal = (update as any).verifiedName || undefined;

                await prisma.contact.upsert({
                    where: { sessionId_jid: { sessionId: dbSessionId, jid: update.id } },
                    create: {
                        sessionId: dbSessionId,
                        jid: update.id,
                        lid: lidVal,
                        remoteJidAlt: altVal,
                        name: update.name || undefined,
                        notify: update.notify || undefined,
                        verifiedName: verifiedVal,
                        profilePic: update.imgUrl?.startsWith("http") ? update.imgUrl : undefined
                    },
                    update: {
                        ...(lidVal ? { lid: lidVal } : {}),
                        ...(altVal ? { remoteJidAlt: altVal } : {}),
                        ...(update.name ? { name: update.name } : {}),
                        ...(update.notify ? { notify: update.notify } : {}),
                        ...(verifiedVal ? { verifiedName: verifiedVal } : {}),
                        profilePic: update.imgUrl?.startsWith("http") ? update.imgUrl : undefined
                    }
                });
                // imgUrl is often just "changed": drop the cached picture so the next view refetches it
                if (update.imgUrl !== undefined) await invalidateAvatar(sessionId, update.id);
            } catch (e) {
                logger.error("Store", `Failed to sync contact ${update.id}`, e);
            }
        }
    });

    // Also listen for messaging events to auto-create contacts
    sock.ev.on('messaging-history.set', async ({ chats, contacts, messages, isLatest }) => {
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }
        
        logger.info("Store", `Received messaging history: ${chats.length} chats, ${contacts?.length || 0} contacts, ${messages.length} messages`);
        
        // Sync chats as contacts (for personal chats)
        for (const chat of chats) {
            try {
                if (!chat.id || chat.id.includes('@g.us') || chat.id.includes('@broadcast')) continue;
                
                await prisma.contact.upsert({
                    where: { sessionId_jid: { sessionId: dbSessionId, jid: chat.id } },
                    create: {
                        sessionId: dbSessionId,
                        jid: chat.id,
                        name: chat.name || undefined,
                        notify: (chat as any).notify || undefined
                    },
                    update: {
                        name: chat.name || undefined
                    }
                });
            } catch (e) {
                logger.error("Store", `Failed to sync chat contact ${chat.id}`, e);
            }
        }
        
        // Sync explicit contacts
        if (contacts) {
            for (const contact of contacts) {
                try {
                    if (!contact.id) continue;
                    
                    const lidVal = (contact as any).lid || (contact.id.endsWith("@lid") ? contact.id : undefined);
                    const altVal = (contact as any).phoneNumber
                        ? `${String((contact as any).phoneNumber).replace(/\D/g, "")}@s.whatsapp.net`
                        : undefined;
                    const verifiedVal = (contact as any).verifiedName || undefined;

                    await prisma.contact.upsert({
                        where: { sessionId_jid: { sessionId: dbSessionId, jid: contact.id } },
                        create: {
                            sessionId: dbSessionId,
                            jid: contact.id,
                            lid: lidVal,
                            remoteJidAlt: altVal,
                            name: contact.name || undefined,
                            notify: contact.notify || undefined,
                            verifiedName: verifiedVal,
                        },
                        update: {
                            ...(lidVal ? { lid: lidVal } : {}),
                            ...(altVal ? { remoteJidAlt: altVal } : {}),
                            ...(contact.name ? { name: contact.name } : {}),
                            ...(contact.notify ? { notify: contact.notify } : {}),
                            ...(verifiedVal ? { verifiedName: verifiedVal } : {}),
                        }
                    });
                } catch (e) {
                    logger.error("Store", `Failed to sync contact ${contact.id}`, e);
                }
            }
        }
        
        logger.success("Store", `Synced contacts from messaging history for session ${sessionId}`);
    });
}
