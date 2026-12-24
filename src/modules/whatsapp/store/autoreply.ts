import { prisma } from "@/lib/prisma";
import type { WASocket } from "@whiskeysockets/baileys";
import { normalizeMessageContent, downloadMediaMessage } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";
import { decryptNullableSecret } from "@/lib/crypto-secrets";
import { redactCrmSettings } from "@/lib/crm-settings";
import { ensureDefaultPipeline, getTeamOwnerId } from "@/lib/crm-pipeline";
import { notifyUserInApp } from "@/modules/whatsapp/crm-automation";
import { shouldSuppressAutoReply } from "@/modules/flows/engine";
import { generateAiReply, transcribeAudioSmart } from "@/modules/whatsapp/ai-assistant";
import { buildCelebrationChatContext } from "@/modules/celebration/chat-context";
import { tryHandleAdminInstagramWhatsappCommand } from "@/modules/instagram/whatsapp-approval";
import {
    getPlatformIntegrationStatus,
    handleGroupOfferMirror,
    hasCandidateUrlsInText,
    processIncomingAffiliateMessage,
    resolveAffiliateEnv,
    StoredAffiliateSettings,
} from "@/modules/affiliate";

const HUMAN_TAKEOVER_PAUSE_MS = 30 * 60_000;
const DEAL_NEW_MSG_NOTIFY_COOLDOWN_MS = 5 * 60_000;
const botSentMessageIds = new Set<string>();
const dealNewMsgNotifiedAt = new Map<string, number>();

export function trackBotSent(sent: { key?: { id?: string | null } } | undefined | null) {
    const id = sent?.key?.id;
    if (!id) return;
    botSentMessageIds.add(id);
    if (botSentMessageIds.size > 500) {
        const first = botSentMessageIds.values().next().value;
        if (first) botSentMessageIds.delete(first);
    }
}

// Helper for permission check (Deduplicate from command-handler if possible, but keep simple here)
function canAutoReply(config: any, fromMe: boolean, senderJid: string): boolean {
    if (!config || !config.enabled) return false;

    // Auto Reply Specific Mode
    const mode = config.autoReplyMode || 'ALL';

    if (fromMe) {
        if (mode === 'OWNER') return true;
        if (mode === 'ALL') return false; // Standard auto-reply ignores self
        return false;
    } else {
        // Incoming message from others
        if (mode === 'OWNER') return false; // Owner only acts on Owner messages
        if (mode === 'ALL') return true;

        if (mode === 'SPECIFIC') {
            const allowedJids = config.autoReplyAllowedJids || [];
            if (Array.isArray(allowedJids)) {
                return allowedJids.some((jid: string) => senderJid.includes(jid));
            }
        }

        if (mode === 'BLACKLIST') {
            const blockedJids = config.autoReplyBlockedJids || [];
            if (Array.isArray(blockedJids)) {
                const isBlocked = blockedJids.some((jid: string) => senderJid.includes(jid));
                return !isBlocked; // Return true if NOT blocked
            }
            return true; // If blacklist empty, allow all
        }
    }

    return false;
}

function normalizeJidIdentifier(jid: string | null | undefined): string {
    if (!jid) return "";
    const userPart = jid.split("@")[0] || "";
    return userPart.split(":")[0] || "";
}

function isSelfNoteChat(sock: WASocket, msg: { key?: { remoteJid?: string | null; [k: string]: any } }): boolean {
    const remoteJid = msg.key?.remoteJid;
    if (!remoteJid || remoteJid.endsWith("@g.us") || remoteJid === "status@broadcast") return false;
    const remoteJidAlt = (msg.key as any)?.remoteJidAlt as string | undefined;

    const selfIds = new Set(
        [sock.user?.id, (sock.user as any)?.lid]
            .map((id) => normalizeJidIdentifier(id))
            .filter(Boolean)
    );
    if (selfIds.size === 0) return false;

    const targets = [remoteJid, remoteJidAlt]
        .map((id) => normalizeJidIdentifier(id))
        .filter(Boolean);

    return targets.some((t) => selfIds.has(t));
}

function extractAffiliateTextFromMessage(msg: { message?: any }): string {
    let content = msg.message;
    if (!content) return "";
    if (content.ephemeralMessage?.message) content = content.ephemeralMessage.message;
    if (content.viewOnceMessage?.message) content = content.viewOnceMessage.message;
    if (content.viewOnceMessageV2?.message) content = content.viewOnceMessageV2.message;

    return (
        content.conversation ||
        content.extendedTextMessage?.text ||
        content.imageMessage?.caption ||
        content.videoMessage?.caption ||
        ""
    );
}

function resolveReplyTargetJid(remoteJid: string, remoteJidAlt?: string | null, sock?: WASocket): string {
    if (remoteJid.endsWith("@lid")) {
        if (remoteJidAlt && remoteJidAlt.endsWith("@s.whatsapp.net")) {
            return remoteJidAlt;
        }
        const lidUser = normalizeJidIdentifier(remoteJid);
        const selfLidUser = normalizeJidIdentifier((sock?.user as any)?.lid);
        const selfPhoneUser = normalizeJidIdentifier(sock?.user?.id);
        if (lidUser && selfLidUser && selfPhoneUser && lidUser === selfLidUser) {
            return `${selfPhoneUser}@s.whatsapp.net`;
        }
    }
    return remoteJid;
}

async function sendAffiliateSocketReply(
    sock: WASocket,
    sessionId: string,
    remoteJid: string,
    effectiveRemoteJid: string,
    msg: any,
    replyText: string
) {
    const primaryTarget = effectiveRemoteJid || remoteJid;
    try {
        const sent = await sock.sendMessage(primaryTarget, { text: replyText }, { quoted: msg });
        trackBotSent(sent);
        logger.info("Affiliate", `[${sessionId}] Resposta enviada para ${primaryTarget}`);
        return;
    } catch (err) {
        logger.warn("Affiliate", `[${sessionId}] Falha ao responder com quoted para ${primaryTarget}, tentando fallback`, err);
    }

    const fallbackTargets = Array.from(new Set([primaryTarget, remoteJid].filter(Boolean)));
    for (const target of fallbackTargets) {
        try {
            const sentFallback = await sock.sendMessage(target, { text: replyText });
            trackBotSent(sentFallback);
            logger.info("Affiliate", `[${sessionId}] Resposta enviada via fallback para ${target}`);
            return;
        } catch (fallbackErr) {
            logger.error("Affiliate", `[${sessionId}] Falha no fallback para ${target}`, fallbackErr);
        }
    }
}

function isAffiliateAutoReplyEnabled(affiliateSettings: StoredAffiliateSettings | null): boolean {
    const effectiveEnv = resolveAffiliateEnv(affiliateSettings, process.env);
    return affiliateSettings?.enabled !== undefined
        ? Boolean(affiliateSettings.enabled)
        : effectiveEnv.AFFILIATE_AUTO_REPLY_ENABLED === "true" ||
          (effectiveEnv.AFFILIATE_AUTO_REPLY_ENABLED !== "false" &&
              (getPlatformIntegrationStatus("mercadolivre", effectiveEnv).configured ||
                  getPlatformIntegrationStatus("shopee", effectiveEnv).configured));
}

async function handleAffiliateMessageForSocket(params: {
    sock: WASocket;
    sessionId: string;
    msg: any;
    affiliateSettings: StoredAffiliateSettings | null;
    allowSelfChat?: boolean;
}) {
    const { sock, sessionId, msg, affiliateSettings, allowSelfChat = false } = params;
    const remoteJid = msg?.key?.remoteJid as string | undefined;
    if (!remoteJid || remoteJid === "status@broadcast") return { handled: false };

    const msgId = (msg?.key?.id as string | undefined) || `${Date.now()}`;
    if (botSentMessageIds.has(msgId)) return { handled: false };

    const fromMe = Boolean(msg?.key?.fromMe);
    const isGroup = remoteJid.endsWith("@g.us");
    if (isGroup) return { handled: false };
    if (fromMe && !allowSelfChat) return { handled: false };

    const text = extractAffiliateTextFromMessage(msg);
    if (!text || !hasCandidateUrlsInText(text)) return { handled: false };

    const isAutoReplyOn = isAffiliateAutoReplyEnabled(affiliateSettings);
    if (!isAutoReplyOn) {
        logger.info("Affiliate", `[${sessionId}] Link detectado em ${remoteJid}, mas conversão automática WhatsApp está desativada`);
        return { handled: false };
    }

    const remoteJidAlt = (msg?.key as any)?.remoteJidAlt as string | undefined;
    const effectiveRemoteJid = resolveReplyTargetJid(remoteJid, remoteJidAlt, sock);

    const result = await processIncomingAffiliateMessage(
        {
            sessionId,
            messageId: msgId,
            remoteJid: effectiveRemoteJid,
            fromMe,
            allowSelfChat,
            isGroup,
            text,
        },
        {
            settings: affiliateSettings,
            sendText: async (_recipientJid, replyText) => {
                await sendAffiliateSocketReply(sock, sessionId, remoteJid, effectiveRemoteJid, msg, replyText);
            },
        }
    );

    logger.info("Affiliate", `[${sessionId}] Processado ${msgId} (${remoteJid}, fromMe=${fromMe}, selfChat=${allowSelfChat}): ${result.action}`);
    return { handled: result.action === "replied" || result.action === "ignored_duplicate", result };
}

const crmSyncLocks = new Map<string, Promise<void>>();

function buildPhoneVariants(rawDigits: string): string[] {
    const clean = rawDigits.replace(/\D/g, "");
    if (!clean) return [];
    const variants = new Set<string>([clean]);

    if (clean.startsWith("55") && (clean.length === 12 || clean.length === 13)) {
        const local = clean.slice(2);
        variants.add(local);
        const ddd = local.slice(0, 2);
        const subscriber = local.slice(2);
        if (subscriber.length === 9 && subscriber.startsWith("9")) {
            const without9 = subscriber.slice(1);
            variants.add(`55${ddd}${without9}`);
            variants.add(`${ddd}${without9}`);
        } else if (subscriber.length === 8 && /^[6-9]/.test(subscriber)) {
            const with9 = `9${subscriber}`;
            variants.add(`55${ddd}${with9}`);
            variants.add(`${ddd}${with9}`);
        }
    }
    return [...variants];
}

async function withCrmSyncLock(lockKey: string, fn: () => Promise<void>): Promise<void> {
    const prev = crmSyncLocks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
        release = resolve;
    });
    const chained = prev.then(() => current);
    crmSyncLocks.set(lockKey, chained);
    try {
        await prev;
        await fn();
    } finally {
        release();
        if (crmSyncLocks.get(lockKey) === chained) {
            crmSyncLocks.delete(lockKey);
        }
    }
}

async function syncIncomingMessageToCrm(params: {
    session: { id: string; userId: string; config?: any };
    ticketJid: string;
    remoteJid: string;
    senderJid: string;
    remoteJidAlt?: string | null;
    sock?: WASocket;
    pushName?: string | null;
}) {
    const { session, ticketJid, remoteJid, senderJid, remoteJidAlt, sock, pushName } = params;
    const now = new Date();
    const rawCandidates = [ticketJid, remoteJid, senderJid, remoteJidAlt].filter(Boolean) as string[];
    if (rawCandidates.length === 0) return;

    const {
        formatPhoneLabel,
        normalizeBrPhoneDigits,
        normalizeJid,
        resolveLidWithOptionalSocket,
    } = await import("@/lib/jid-utils");

    // 0. Resolve @lid ANTES de consultar tickets e cards para evitar duplicação por JID divergente
    const candidateSet = new Set<string>();
    for (const raw of rawCandidates) {
        candidateSet.add(raw);
        const norm = normalizeJid(raw);
        if (norm) candidateSet.add(norm);
    }

    let resolvedPhoneJid =
        [...candidateSet].find((c) => c.endsWith("@s.whatsapp.net")) || ticketJid || senderJid;

    if (resolvedPhoneJid.endsWith("@lid")) {
        const pn = await resolveLidWithOptionalSocket(resolvedPhoneJid, session.id, sock, remoteJidAlt).catch(() => null);
        if (pn && pn.endsWith("@s.whatsapp.net")) {
            resolvedPhoneJid = normalizeJid(pn) || pn;
            candidateSet.add(pn);
            candidateSet.add(resolvedPhoneJid);
        }
    } else {
        resolvedPhoneJid = normalizeJid(resolvedPhoneJid) || resolvedPhoneJid;
        candidateSet.add(resolvedPhoneJid);
    }

    const cleanPhone = resolvedPhoneJid.endsWith("@s.whatsapp.net")
        ? normalizeBrPhoneDigits(resolvedPhoneJid.split("@")[0].split(":")[0]) || null
        : null;
    const phoneVariants = cleanPhone ? buildPhoneVariants(cleanPhone) : [];
    for (const phone of phoneVariants) {
        candidateSet.add(`${phone}@s.whatsapp.net`);
    }

    const candidates = [...candidateSet];
    const crmCfg = redactCrmSettings((session as any)?.config?.crm);

    // 1. Atualiza lastMessageAt / cria ticket com SLA se ainda não existir
    const existingTicket = await prisma.conversationTicket
        .findFirst({
            where: { sessionId: session.id, contactJid: { in: candidates } },
            select: { id: true },
        })
        .catch(() => null);

    if (existingTicket) {
        await prisma.conversationTicket
            .update({
                where: { id: existingTicket.id },
                data: {
                    lastMessageAt: now,
                    ...(pushName ? { contactName: pushName } : {}),
                },
            })
            .catch(() => undefined);
    } else {
        await prisma.conversationTicket
            .create({
                data: {
                    sessionId: session.id,
                    contactJid: resolvedPhoneJid,
                    contactName: pushName || null,
                    status: "OPEN",
                    priority: "NORMAL",
                    lastMessageAt: now,
                    slaDueAt: new Date(now.getTime() + crmCfg.autoSlaMinutes * 60_000),
                },
            })
            .catch(() => undefined);
    }

    // 2 & 3. Serializa por (workspace + telefone/JID) para evitar duplicação por mensagens simultâneas
    const ownerId = await getTeamOwnerId(session.userId);
    const lockKey = `${ownerId}:${cleanPhone || resolvedPhoneJid}`;

    await withCrmSyncLock(lockKey, async () => {
        const pipelines = await ensureDefaultPipeline(ownerId);
        const pipeline =
            (crmCfg.autoLeadPipelineId
                ? pipelines.find((p) => p.id === crmCfg.autoLeadPipelineId)
                : pipelines[0]) || pipelines[0];

        const contactOrConditions: Array<Record<string, unknown>> = [
            { contactJid: { in: candidates } },
        ];
        if (phoneVariants.length > 0) {
            contactOrConditions.push({ contactPhone: { in: phoneVariants } });
        }

        // Busca cards abertos no mesmo funil (inclusive criados por outra sessão da mesma empresa) ou na mesma sessão
        const openDeals = await prisma.deal
            .findMany({
                where: {
                    status: "OPEN",
                    archivedAt: null,
                    ...(pipeline
                        ? { OR: [{ pipelineId: pipeline.id }, { sessionId: session.id }] }
                        : { sessionId: session.id }),
                    AND: [{ OR: contactOrConditions }],
                },
                select: {
                    id: true,
                    title: true,
                    contactName: true,
                    assignedUserId: true,
                    followUpAt: true,
                    pauseFollowUpOnReply: true,
                    session: { select: { sessionId: true } },
                },
            })
            .catch(() => []);

        for (const deal of openDeals) {
            const shouldPause = Boolean(deal.pauseFollowUpOnReply && deal.followUpAt);
            await prisma.deal
                .update({
                    where: { id: deal.id },
                    data: {
                        lastInteractionAt: now,
                        ...(shouldPause ? { followUpAt: null } : {}),
                    },
                })
                .catch(() => undefined);

            if (shouldPause) {
                await prisma.dealAuditLog
                    .create({
                        data: {
                            dealId: deal.id,
                            actorName: "MarcFlow WhatsApp",
                            action: "FOLLOWUP_PAUSED_BY_REPLY",
                            summary: "Follow-up automático pausado porque o cliente respondeu no WhatsApp.",
                        },
                    })
                    .catch(() => undefined);
            }

            // Notifica em tempo real o consultor atribuído ao card (com cooldown de 5 min por card)
            if (deal.assignedUserId) {
                const throttleKey = `${deal.id}:${deal.assignedUserId}`;
                const lastNotified = dealNewMsgNotifiedAt.get(throttleKey) || 0;
                if (now.getTime() - lastNotified >= DEAL_NEW_MSG_NOTIFY_COOLDOWN_MS) {
                    dealNewMsgNotifiedAt.set(throttleKey, now.getTime());
                    if (dealNewMsgNotifiedAt.size > 1000) {
                        const firstKey = dealNewMsgNotifiedAt.keys().next().value;
                        if (firstKey) dealNewMsgNotifiedAt.delete(firstKey);
                    }
                    const contactLabel = pushName || deal.contactName || (cleanPhone ? formatPhoneLabel(cleanPhone) : deal.title);
                    const chatSessionSlug = deal.session?.sessionId || session.id;
                    const chatHref = `/dashboard/chat?sessionId=${encodeURIComponent(chatSessionSlug)}&jid=${encodeURIComponent(resolvedPhoneJid)}`;
                    notifyUserInApp({
                        userId: deal.assignedUserId,
                        title: `💬 Nova mensagem: ${contactLabel}`,
                        message: `${contactLabel} respondeu no WhatsApp (${deal.title}). Clique em "Ver" para abrir a conversa.`,
                        type: "CRM_NEW_MESSAGE",
                        href: chatHref,
                    }).catch(() => undefined);
                }
            }
        }

        // 3. Captura automática opcional de novos leads no primeiro estágio do funil
        if (crmCfg.autoLeadEnabled && openDeals.length === 0) {
            const firstStage = pipeline?.stages?.[0];
            if (!pipeline || !firstStage) return;

            // Roleta Automática de Leads (100% opcional — só ativa se ligada pelo gestor)
            let rouletteAssignedUserId: string | null = null;
            let rouletteAssignedName: string | null = null;
            if (crmCfg.leadRouletteEnabled && crmCfg.leadRouletteAgentIds.length > 0) {
                try {
                    const validUsers = await prisma.user.findMany({
                        where: { id: { in: crmCfg.leadRouletteAgentIds } },
                        select: { id: true, name: true, email: true },
                    });
                    const validMap = new Map(validUsers.map((u) => [u.id, u]));
                    const orderedActive = crmCfg.leadRouletteAgentIds.filter((uid) => validMap.has(uid));
                    if (orderedActive.length > 0) {
                        const nextIdx = (crmCfg.leadRouletteLastIndex + 1) % orderedActive.length;
                        const chosenId = orderedActive[nextIdx];
                        const chosenUser = validMap.get(chosenId);
                        rouletteAssignedUserId = chosenId;
                        rouletteAssignedName = chosenUser?.name || chosenUser?.email || "Consultor";

                        const rawCfg = ((session as any)?.config || {}) as Record<string, any>;
                        const nextCrm = { ...(rawCfg.crm || {}), leadRouletteLastIndex: nextIdx };
                        await prisma.session
                            .update({
                                where: { id: session.id },
                                data: { config: { ...rawCfg, crm: nextCrm } as any },
                            })
                            .catch(() => undefined);
                    }
                } catch (err) {
                    logger.warn("AutoReply", "Falha ao calcular roleta de leads", err);
                }
            }

            const createdDeal = await prisma.deal.create({
                data: {
                    pipelineId: pipeline.id,
                    stageId: firstStage.id,
                    sessionId: session.id,
                    contactJid: resolvedPhoneJid,
                    contactName: pushName || null,
                    contactPhone: cleanPhone,
                    assignedUserId: rouletteAssignedUserId,
                    title: pushName
                        ? `Lead - ${pushName}`
                        : cleanPhone
                        ? `Lead - ${formatPhoneLabel(cleanPhone)}`
                        : "Novo Lead (WhatsApp)",
                    valueCents: 0,
                    status: "OPEN",
                    lastInteractionAt: now,
                },
            });

            if (rouletteAssignedUserId) {
                // Atribui o ticket da conversa ao mesmo consultor sorteado
                await prisma.conversationTicket
                    .updateMany({
                        where: { sessionId: session.id, contactJid: { in: candidates }, assignedUserId: null },
                        data: { assignedUserId: rouletteAssignedUserId },
                    })
                    .catch(() => undefined);

                const sessRow = await prisma.session
                    .findUnique({ where: { id: session.id }, select: { sessionId: true } })
                    .catch(() => null);
                const chatHref = `/dashboard/chat?sessionId=${encodeURIComponent(sessRow?.sessionId || session.id)}&jid=${encodeURIComponent(resolvedPhoneJid)}`;
                notifyUserInApp({
                    userId: rouletteAssignedUserId,
                    title: `⚡ Novo lead na sua fila (Roleta)`,
                    message: `${createdDeal.title} foi atribuído automaticamente para você. Clique em "Ver" para atender.`,
                    type: "CRM_ROULETTE_ASSIGNED",
                    href: chatHref,
                }).catch(() => undefined);
            }

            await prisma.dealAuditLog
                .create({
                    data: {
                        dealId: createdDeal.id,
                        actorName: "MarcFlow WhatsApp",
                        action: "CREATED",
                        summary: rouletteAssignedName
                            ? `Lead capturado automaticamente na etapa "${firstStage.name}" e atribuído pela Roleta de Leads para ${rouletteAssignedName}.`
                            : `Lead capturado automaticamente na etapa "${firstStage.name}" ao enviar mensagem no WhatsApp.`,
                    },
                })
                .catch(() => undefined);
        }
    });
}

export function ensureAffiliateSocketBound(sock: WASocket, sessionId: string) {
    try {
        const { waManager } = require("../manager");
        const inst = waManager?.getInstance?.(sessionId);
        if (inst && !inst.__affiliateInitWrapped) {
            inst.__affiliateInitWrapped = true;
            const origInit = inst.init.bind(inst);
            inst.init = async function (...args: any[]) {
                const res = await origInit(...args);
                if (this.socket) {
                    ensureAffiliateSocketBound(this.socket, sessionId);
                }
                return res;
            };
        }
    } catch {}

    // Se o autoReply principal já está ativo no socket, ele já coordena os afiliados
    if ((sock as any).__autoReplyBound || (sock as any).__affiliateAutoReplyBound) return;
    (sock as any).__affiliateAutoReplyBound = true;

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if ((sock as any).__autoReplyBound) return;
        if (type !== 'notify' && type !== 'append') return;

        let affiliateSettings: StoredAffiliateSettings | null = null;
        try {
            const s = await prisma.session.findUnique({
                where: { sessionId },
                select: { config: true },
            });
            affiliateSettings = ((s?.config as any)?.affiliate as StoredAffiliateSettings) || null;
        } catch {}

        const effectiveEnv = resolveAffiliateEnv(affiliateSettings, process.env);
        const affiliateAutoReplyEnabled =
            affiliateSettings?.enabled !== undefined
                ? affiliateSettings.enabled
                : effectiveEnv.AFFILIATE_AUTO_REPLY_ENABLED === "true" ||
                  (effectiveEnv.AFFILIATE_AUTO_REPLY_ENABLED !== "false" &&
                      (getPlatformIntegrationStatus("mercadolivre", effectiveEnv).configured ||
                          getPlatformIntegrationStatus("shopee", effectiveEnv).configured));

        if (!affiliateAutoReplyEnabled) return;

        for (const msg of messages) {
            try {
                const fromMe = msg.key.fromMe || false;
                const remoteJid = msg.key.remoteJid;
                const selfChat = fromMe && isSelfNoteChat(sock, msg);
                if (!remoteJid || (fromMe && !selfChat)) continue;
                if (type === 'append' && !selfChat) continue;
                if (msg.key.id && botSentMessageIds.has(msg.key.id)) continue;

                const isGroup = remoteJid.endsWith("@g.us");
                if (isGroup || remoteJid === "status@broadcast" || remoteJid.endsWith("@newsletter")) continue;

                const content = normalizeMessageContent(msg.message);
                const text =
                    content?.conversation ||
                    content?.extendedTextMessage?.text ||
                    content?.imageMessage?.caption ||
                    content?.videoMessage?.caption ||
                    "";

                if (!text || !hasCandidateUrlsInText(text)) continue;

                const remoteJidAlt = msg.key.remoteJidAlt;
                const effectiveRemoteJid =
                    !isGroup && remoteJid.endsWith("@lid") && remoteJidAlt
                        ? remoteJidAlt
                        : remoteJid;

                await processIncomingAffiliateMessage(
                    {
                        sessionId,
                        messageId: msg.key.id || `${Date.now()}`,
                        remoteJid: effectiveRemoteJid,
                        fromMe,
                        allowSelfChat: selfChat,
                        isGroup,
                        text,
                    },
                    {
                        settings: affiliateSettings,
                        sendText: async (_recipientJid, replyText) => {
                            await sendAffiliateSocketReply(sock, sessionId, remoteJid, effectiveRemoteJid, msg, replyText);
                        },
                    }
                );
            } catch (err) {
                logger.error("Affiliate", "Erro ao processar mensagem de afiliado em tempo real", err);
            }
        }
    });
    logger.info("Affiliate", `Listener de afiliados vinculado na sessão ${sessionId}`);
}

export async function bindAutoReply(sock: WASocket, sessionId: string) {
    // connection.open fires on every reconnect; bind once per socket or replies get duplicated
    if ((sock as any).__autoReplyBound) return;
    (sock as any).__autoReplyBound = true;
    ensureAffiliateSocketBound(sock, sessionId);
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' && type !== 'append') return;
        if (type === 'append') {
            const selfMsgs = messages.filter((m) => Boolean(m.key?.fromMe) && isSelfNoteChat(sock, m));
            const tenMinutesAgoMs = Date.now() - 10 * 60 * 1000;
            const recentOfflineDms =
                messages.length <= 25
                    ? messages.filter((m) => {
                          const rJid = m.key?.remoteJid;
                          if (!rJid || m.key?.fromMe || rJid.endsWith("@g.us") || rJid === "status@broadcast") return false;
                          const tsSec = typeof m.messageTimestamp === "number" ? m.messageTimestamp : Number(m.messageTimestamp || 0);
                          return tsSec > 0 && tsSec * 1000 >= tenMinutesAgoMs;
                      })
                    : [];

            if (selfMsgs.length === 0 && recentOfflineDms.length === 0) return;

            const sess = await prisma.session.findUnique({ where: { sessionId }, select: { id: true, config: true } }).catch(() => null);
            const affSettings = ((sess as any)?.config?.affiliate as StoredAffiliateSettings) || null;

            for (const m of selfMsgs) {
                await handleAffiliateMessageForSocket({
                    sock,
                    sessionId,
                    msg: m,
                    affiliateSettings: affSettings,
                    allowSelfChat: true,
                }).catch((err) => logger.error("Affiliate", `[${sessionId}] Erro no self-chat (append)`, err));
            }

            for (const m of recentOfflineDms) {
                const mId = m.key?.id;
                if (mId && sess?.id) {
                    const alreadyReplied = await prisma.message
                        .findFirst({ where: { sessionId: sess.id, quoteId: mId }, select: { id: true } })
                        .catch(() => null);
                    if (alreadyReplied) continue;
                }
                await handleAffiliateMessageForSocket({
                    sock,
                    sessionId,
                    msg: m,
                    affiliateSettings: affSettings,
                    allowSelfChat: false,
                }).catch((err) => logger.error("Affiliate", `[${sessionId}] Erro ao processar fila offline (append)`, err));
            }
            return;
        }

        // Fetch session ID and Bot Config once per batch (optimization)
        const session = await prisma.session.findUnique({
            where: { sessionId },
            // @ts-ignore
            include: { botConfig: true }
        });

        if (!session) return;

        // @ts-ignore
        let config = (session as any).botConfig;

        if (!config) {
            logger.warn("AutoReply", "No config found, creating default...");
            config = await prisma.botConfig.create({
                data: {
                    sessionId: session.id,
                    enabled: true,
                    botMode: 'OWNER',
                    autoReplyMode: 'ALL'
                }
            });
        }

        logger.debug("AutoReply", `Processing for ${sessionId}. Config: ${config ? "Found" : "Missing"}, ${config?.enabled ? "Enabled" : "Disabled"}`);

        const botEnabled = Boolean(config && config.enabled);

        for (const msg of messages) {
            const fromMe = msg.key.fromMe || false;
            const remoteJid = msg.key.remoteJid;

            // Standardized Sender Logic
            const isGroup = remoteJid?.endsWith("@g.us") || false;
            const remoteJidAlt = msg.key.remoteJidAlt;
            let senderJid = (isGroup ? (msg.key.participant || msg.participant) : remoteJid);

            if (!isGroup && remoteJidAlt) {
                senderJid = remoteJidAlt;
            }

            if (!remoteJid || !senderJid) continue;

            const ticketJid = !isGroup && remoteJid.endsWith("@lid") && remoteJidAlt ? remoteJidAlt : remoteJid;

            // Pausa automática do bot/IA por 30 min quando um humano envia mensagem (fromMe) no WhatsApp
            let isBotOwnMessage = false;
            if (fromMe && !isGroup && remoteJid !== "status@broadcast" && !remoteJid.endsWith("@newsletter")) {
                const msgId = msg.key.id || "";
                isBotOwnMessage = msgId ? botSentMessageIds.delete(msgId) : false;
                if (!isBotOwnMessage) {
                    const pauseUntil = new Date(Date.now() + HUMAN_TAKEOVER_PAUSE_MS);
                    await prisma.conversationTicket
                        .upsert({
                            where: { sessionId_contactJid: { sessionId: session.id, contactJid: ticketJid } },
                            create: { sessionId: session.id, contactJid: ticketJid, botPausedUntil: pauseUntil, status: "IN_PROGRESS" },
                            update: { botPausedUntil: pauseUntil },
                        })
                        .catch(() => undefined);
                    logger.info("AutoReply", `Bot pausado por 30 min para ${ticketJid} (atendimento humano fromMe)`);
                }
            }

            const rawMsgContent = normalizeMessageContent(msg.message);
            const earlyText =
                rawMsgContent?.conversation ||
                rawMsgContent?.extendedTextMessage?.text ||
                "";

            // Permite testar links de afiliado e comandos de aprovação Instagram no próprio chat ("Você / Recados")
            const selfChatMsg = fromMe && !isGroup && isSelfNoteChat(sock, msg);
            if (selfChatMsg) {
                if (!isBotOwnMessage && earlyText) {
                    const handledAdminCmd = await tryHandleAdminInstagramWhatsappCommand({
                        sock,
                        dbSessionId: session.id,
                        remoteJid,
                        senderJid,
                        fromMe: true,
                        isSelfChat: true,
                        text: earlyText,
                        trackSent: trackBotSent,
                    }).catch((err) => {
                        logger.error("InstagramApproval", "Erro ao processar comando admin no self-chat", err);
                        return false;
                    });
                    if (handledAdminCmd) continue;
                }
                const affSettings = ((session as any)?.config?.affiliate as StoredAffiliateSettings) || null;
                await handleAffiliateMessageForSocket({
                    sock,
                    sessionId,
                    msg,
                    affiliateSettings: affSettings,
                    allowSelfChat: true,
                }).catch((err) => logger.error("Affiliate", `[${sessionId}] Erro no self-chat (notify)`, err));
                continue;
            }

            // Comando direto do telefone administrador (ex.: 11946268146 respondendo "APROVAR @usuario")
            if (!fromMe && !isGroup && earlyText) {
                const handledAdminCmd = await tryHandleAdminInstagramWhatsappCommand({
                    sock,
                    dbSessionId: session.id,
                    remoteJid,
                    senderJid,
                    fromMe: false,
                    isSelfChat: false,
                    text: earlyText,
                    trackSent: trackBotSent,
                }).catch((err) => {
                    logger.error("InstagramApproval", "Erro ao processar comando admin via DM", err);
                    return false;
                });
                if (handledAdminCmd) continue;
            }

            // Sincroniza resposta do cliente com CRM (Ticket/SLA, pausa de follow-up e captura automática opcional)
            // Executa mesmo se o Bot/Auto-Reply estiver desativado na sessão!
            if (!fromMe && !isGroup && remoteJid !== "status@broadcast" && !remoteJid.endsWith("@newsletter")) {
                await syncIncomingMessageToCrm({
                    session,
                    ticketJid,
                    remoteJid,
                    senderJid,
                    remoteJidAlt: msg.key.remoteJidAlt,
                    sock,
                    pushName: msg.pushName,
                }).catch((err) => logger.warn("CrmSync", "Falha ao sincronizar DM com CRM", err));
            }

            // Captador Automático de Ofertas de Grupos (Espelho de Promoções Shopee/ML)
            // Executa mesmo se o Bot/Auto-Reply estiver desativado ou em modo OWNER!
            if (isGroup && !fromMe) {
                const affSettings = ((session as any)?.config?.affiliate as StoredAffiliateSettings) || null;
                await handleGroupOfferMirror({
                    sock,
                    sessionId,
                    msg,
                    affiliateSettings: affSettings,
                    onBotSentId: (id) => botSentMessageIds.add(id),
                }).catch((err) => logger.warn("AffiliateMirror", `[${sessionId}] Falha no espelhamento de grupo:`, err));
            }

            if (!botEnabled) continue;

            // Respeita botPausedUntil no ConversationTicket antes de responder
            if (!fromMe && !isGroup) {
                const candidates = [...new Set([ticketJid, remoteJid, senderJid].filter(Boolean))];
                const pausedTicket = await prisma.conversationTicket
                    .findFirst({
                        where: {
                            sessionId: session.id,
                            contactJid: { in: candidates },
                            botPausedUntil: { gt: new Date() },
                        },
                        select: { botPausedUntil: true },
                    })
                    .catch(() => null);
                if (pausedTicket) {
                    const affSettings = ((session as any)?.config?.affiliate as StoredAffiliateSettings) || null;
                    await handleAffiliateMessageForSocket({
                        sock,
                        sessionId,
                        msg,
                        affiliateSettings: affSettings,
                    }).catch((err) => logger.error("Affiliate", `[${sessionId}] Erro ao processar afiliado com bot pausado`, err));
                    logger.debug("AutoReply", `Ignorando ${ticketJid}: bot pausado até ${pausedTicket.botPausedUntil?.toISOString()}`);
                    continue;
                }
            }

            // Check Permissions
            if (!canAutoReply(config, fromMe, senderJid)) continue;

            const content = normalizeMessageContent(msg.message);
            let text =
                content?.conversation ||
                content?.extendedTextMessage?.text ||
                content?.imageMessage?.caption ||
                content?.videoMessage?.caption ||
                "";

            const plainAiApiKey = decryptNullableSecret(config.aiApiKey) || "";
            if (!text && content?.audioMessage && !fromMe) {
                const rawProviders = Array.isArray((session.config as any)?.aiProviders)
                    ? ((session.config as any).aiProviders as any[])
                    : [];
                let openRouterApiKey = plainAiApiKey.startsWith("sk-or-") ? plainAiApiKey : "";
                const openRouterModels: string[] = [];
                let groqApiKey = "";
                let geminiApiKey = plainAiApiKey && !plainAiApiKey.startsWith("sk-") ? plainAiApiKey : "";

                for (const p of rawProviders) {
                    if (!p?.enabled || !p?.apiKey) continue;
                    const plain = (decryptNullableSecret(p.apiKey) || "").trim();
                    if (!plain) continue;
                    if (p.type === "openrouter") {
                        if (!openRouterApiKey && plain.startsWith("sk-or-")) openRouterApiKey = plain;
                        if (p.model) openRouterModels.push(String(p.model));
                    } else if (p.type === "groq" && !groqApiKey && plain.startsWith("gsk_")) {
                        groqApiKey = plain;
                    } else if (p.type === "gemini" && !geminiApiKey && !plain.startsWith("sk-")) {
                        geminiApiKey = plain;
                    }
                }

                if (openRouterApiKey || groqApiKey || geminiApiKey || process.env.OPENROUTER_API_KEY || process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY) {
                    try {
                        const rawAudio = await downloadMediaMessage(msg as any, "buffer", {});
                        if (Buffer.isBuffer(rawAudio) && rawAudio.length > 0) {
                            const { transcript } = await transcribeAudioSmart({
                                audioBuffer: rawAudio,
                                mimeType: content.audioMessage.mimetype,
                                openRouterApiKey,
                                openRouterModels,
                                groqApiKey,
                                geminiApiKey,
                            });
                            if (transcript) {
                                text = transcript;
                                logger.info("AudioTranscribe", `Áudio de ${ticketJid} transcrito (${transcript.length} chars)`);
                                if (msg.key.id) {
                                    await prisma.message
                                        .updateMany({
                                            where: { sessionId: session.id, keyId: msg.key.id },
                                            data: { content: `🎙️ [Áudio transcrito]: ${transcript}` },
                                        })
                                        .catch(() => {});
                                }
                            }
                        }
                    } catch (audioErr: any) {
                        logger.warn("AudioTranscribe", `Não foi possível baixar/transcrever áudio: ${audioErr?.message || audioErr}`);
                    }
                }
            }

            if (!text) continue;

            // Skip if starts with bot command prefix
            const prefix = config.prefix || "#";
            if (text.trim().startsWith(prefix)) continue;

            if (await shouldSuppressAutoReply(sessionId, [remoteJid, remoteJidAlt, senderJid], text).catch(() => false)) continue;

            try {
                // Fetch rules for this session
                const rules = await prisma.autoReply.findMany({
                    where: {
                        session: {
                            sessionId: sessionId
                        }
                    }
                });

                let matchedRule = false;

                for (const rule of rules) {
                    let match = false;
                    const keyword = rule.keyword.toLowerCase();
                    const incoming = text.toLowerCase();

                    switch (rule.matchType) {
                        case 'EXACT':
                            match = incoming === keyword;
                            break;
                        case 'CONTAINS':
                            match = incoming.includes(keyword);
                            break;
                        case 'REGEX':
                            try {
                                const regex = new RegExp(rule.keyword, 'i');
                                match = regex.test(text); // Use original case for regex
                            } catch (e) {
                                logger.error("AutoReply", "Invalid regex in auto-reply", rule.keyword);
                            }
                            break;
                    }

                    if (match) {
                        // Check trigger context (GROUP, PRIVATE, or ALL)
                        const triggerType = (rule as any).triggerType || 'ALL';

                        if (triggerType === 'GROUP' && !isGroup) continue;
                        if (triggerType === 'PRIVATE' && isGroup) continue;

                        logger.info("AutoReply", `Match: ${rule.keyword} -> ${remoteJid}`);
                        matchedRule = true;

                        if (rule.isMedia && rule.mediaUrl) {
                            const url = rule.mediaUrl;
                            const type = (rule as any).mediaType || "document";
                            
                            let payload: any = {};
                            if (rule.response) {
                                payload.caption = rule.response;
                            }

                            if (type === "image") {
                                payload.image = { url };
                            } else if (type === "video") {
                                payload.video = { url };
                            } else if (type === "audio") {
                                payload = { audio: { url } };
                            } else {
                                payload.document = { url };
                                payload.mimetype = 'application/octet-stream';
                                payload.fileName = url.split('/').pop() || 'document';
                            }
                            
                            try {
                                const sent = await sock.sendMessage(remoteJid, payload, { quoted: msg });
                                trackBotSent(sent);
                            } catch (err: any) {
                                logger.error("AutoReply", `Failed to send media auto-reply from URL: ${err.message}. Falling back to text if response exists.`);
                                if (rule.response) {
                                    const sent = await sock.sendMessage(remoteJid, { text: rule.response }, { quoted: msg });
                                    trackBotSent(sent);
                                }
                            }
                        } else if (rule.response) {
                            const sent = await sock.sendMessage(remoteJid, { text: rule.response }, { quoted: msg });
                            trackBotSent(sent);
                        }

                        break;
                    }
                }

                // Conversão automática de links de afiliado (Mercado Livre / Shopee) em chat direto (DM)
                const affiliateSettings = ((session as any)?.config?.affiliate as StoredAffiliateSettings) || null;
                const affiliateAutoReplyEnabled = isAffiliateAutoReplyEnabled(affiliateSettings);

                let isAffiliateCandidate = false;

                if (!matchedRule && !fromMe && !isGroup && affiliateAutoReplyEnabled && hasCandidateUrlsInText(text)) {
                    isAffiliateCandidate = true;
                    const effectiveRemoteJid =
                        !isGroup && remoteJid.endsWith("@lid") && remoteJidAlt
                            ? remoteJidAlt
                            : remoteJid;
                    const affResult = await processIncomingAffiliateMessage(
                        {
                            sessionId,
                            messageId: msg.key.id || `${Date.now()}`,
                            remoteJid: effectiveRemoteJid,
                            fromMe,
                            isGroup,
                            text,
                        },
                        {
                            settings: affiliateSettings,
                            sendText: async (_recipientJid, replyText) => {
                                const fallbackJid = resolveReplyTargetJid(remoteJid, (msg.key as any)?.remoteJidAlt, sock);
                                await sendAffiliateSocketReply(sock, sessionId, remoteJid, fallbackJid, msg, replyText);
                            },
                        }
                    );
                    if (affResult.action === "replied") {
                        matchedRule = true;
                    }
                }

                // Fallback to Google Gemini AI Assistant if enabled and no keyword rule matched and NOT an affiliate candidate message
                if (!matchedRule && !fromMe && config.aiEnabled && !isAffiliateCandidate) {
                    const aiTriggerType = config.aiTriggerType || 'ALL';
                    if (aiTriggerType === 'GROUP' && !isGroup) continue;
                    if (aiTriggerType === 'PRIVATE' && isGroup) continue;

                    await sock.sendPresenceUpdate('composing', remoteJid).catch(() => {});

                    const effectiveContactJid =
                        !isGroup && remoteJid.endsWith("@lid") && remoteJidAlt
                            ? remoteJidAlt
                            : remoteJid;
                    const celebrationCtx = !isGroup
                        ? await buildCelebrationChatContext(session.userId, effectiveContactJid).catch(() => null)
                        : null;
                    const enrichedPrompt = celebrationCtx
                        ? `${config.aiSystemPrompt || ""}\n${celebrationCtx}`.trim()
                        : config.aiSystemPrompt;

                    const rawAiProviders = Array.isArray((session as any)?.config?.aiProviders)
                        ? ((session as any).config.aiProviders as any[])
                        : [];
                    const decryptedProviders = rawAiProviders
                        .filter((p) => p && typeof p === "object" && p.enabled && p.apiKey)
                        .map((p) => ({
                            ...p,
                            apiKey: decryptNullableSecret(p.apiKey) || "",
                        }));

                    const aiReply = await generateAiReply({
                        sessionId: session.id,
                        remoteJid,
                        senderName: msg.pushName,
                        incomingText: text,
                        apiKey: decryptNullableSecret(config.aiApiKey) || "",
                        model: config.aiModel || "gemini-2.5-flash",
                        systemPrompt: enrichedPrompt,
                        contextLimit: config.aiContextLimit || 10,
                        providers: decryptedProviders,
                    });

                    await sock.sendPresenceUpdate('paused', remoteJid).catch(() => {});

                    if (aiReply) {
                        logger.info("AIAssistant", `Replied to ${remoteJid} via ${config.aiModel || "gemini-3.8-flash"}`);
                        const sent = await sock.sendMessage(remoteJid, { text: aiReply }, { quoted: msg });
                        trackBotSent(sent);
                    }
                }

            } catch (e) {
                logger.error("AutoReply", "Error executing auto-reply", e);
            }
        }
    });
}
