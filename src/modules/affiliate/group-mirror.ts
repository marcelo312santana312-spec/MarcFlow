import type { WASocket } from "@whiskeysockets/baileys";
import { downloadMediaMessage } from "@whiskeysockets/baileys";
import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import {
    resolveAffiliateEnv,
    resolveGroupMirrorSettings,
    type StoredAffiliateSettings,
} from "./config";
import { extractUrlsFromText, validateAndResolveCandidateUrl } from "./url-validator";
import {
    createMercadoLivreAffiliateGenerator,
    createShopeeAffiliateGenerator,
} from "./generators";

interface SessionMirrorRuntime {
    dateKey: string;
    sentToday: number;
    lastSentAtMs: number;
    recentProducts: Map<string, number>;
    processedMsgIds: Set<string>;
}

const gMirror = globalThis as unknown as {
    __affiliateMirrorRuntime?: Map<string, SessionMirrorRuntime>;
};
const runtimeMap = (gMirror.__affiliateMirrorRuntime ??= new Map<string, SessionMirrorRuntime>());

const TZ = "America/Sao_Paulo";
const DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;

function getTodayKey(): string {
    return moment().tz(TZ).format("YYYY-MM-DD");
}

function getRuntime(sessionId: string): SessionMirrorRuntime {
    const today = getTodayKey();
    let rt = runtimeMap.get(sessionId);
    if (!rt) {
        rt = {
            dateKey: today,
            sentToday: 0,
            lastSentAtMs: 0,
            recentProducts: new Map<string, number>(),
            processedMsgIds: new Set<string>(),
        };
        runtimeMap.set(sessionId, rt);
    }
    if (rt.dateKey !== today) {
        rt.dateKey = today;
        rt.sentToday = 0;
    }
    // Limpa produtos expirados (> 24h)
    const now = Date.now();
    for (const [k, ts] of rt.recentProducts.entries()) {
        if (now - ts > DEDUPE_TTL_MS) rt.recentProducts.delete(k);
    }
    if (rt.processedMsgIds.size > 2000) {
        rt.processedMsgIds.clear();
    }
    return rt;
}

export function getGroupMirrorRuntimeStats(sessionId: string) {
    const rt = getRuntime(sessionId);
    return {
        dateKey: rt.dateKey,
        sentToday: rt.sentToday,
        lastSentAt: rt.lastSentAtMs ? new Date(rt.lastSentAtMs).toISOString() : null,
    };
}

function unwrapMessageContent(raw: any): any {
    if (!raw || typeof raw !== "object") return raw;
    if (raw.ephemeralMessage?.message) return unwrapMessageContent(raw.ephemeralMessage.message);
    if (raw.viewOnceMessage?.message) return unwrapMessageContent(raw.viewOnceMessage.message);
    if (raw.viewOnceMessageV2?.message) return unwrapMessageContent(raw.viewOnceMessageV2.message);
    if (raw.documentWithCaptionMessage?.message) {
        return unwrapMessageContent(raw.documentWithCaptionMessage.message);
    }
    return raw;
}

function isWithinAllowedHours(startHour: string, endHour: string): boolean {
    const nowMin = (() => {
        const m = moment().tz(TZ);
        return m.hour() * 60 + m.minute();
    })();
    const [sh, sm] = startHour.split(":").map(Number);
    const [eh, em] = endHour.split(":").map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (startMin <= endMin) {
        return nowMin >= startMin && nowMin <= endMin;
    }
    // Janela que cruza meia-noite
    return nowMin >= startMin || nowMin <= endMin;
}

export async function handleGroupOfferMirror(params: {
    sock: WASocket;
    sessionId: string;
    msg: any;
    affiliateSettings: StoredAffiliateSettings | null;
    onBotSentId?: (id: string) => void;
}): Promise<{ mirrored: boolean; reason?: string }> {
    const { sock, sessionId, msg, affiliateSettings, onBotSentId } = params;
    const mirror = resolveGroupMirrorSettings(affiliateSettings);

    if (!mirror.enabled) return { mirrored: false, reason: "disabled" };
    if (mirror.sourceGroupJids.length === 0 || mirror.targetGroupJids.length === 0) {
        return { mirrored: false, reason: "no_groups" };
    }

    const remoteJid = String(msg?.key?.remoteJid || "");
    if (!remoteJid.endsWith("@g.us")) return { mirrored: false, reason: "not_group" };
    if (!mirror.sourceGroupJids.includes(remoteJid)) return { mirrored: false, reason: "not_source" };
    if (mirror.targetGroupJids.includes(remoteJid)) return { mirrored: false, reason: "loop_guard" };

    const msgId = String(msg?.key?.id || "");
    const rt = getRuntime(sessionId);
    if (msgId && rt.processedMsgIds.has(msgId)) return { mirrored: false, reason: "duplicate_msg" };

    if (!isWithinAllowedHours(mirror.startHour, mirror.endHour)) {
        logger.info("AffiliateMirror", `[${sessionId}] Oferta de ${remoteJid} ignorada: fora do horário (${mirror.startHour}–${mirror.endHour})`);
        return { mirrored: false, reason: "outside_hours" };
    }
    if (rt.sentToday >= mirror.maxPerDay) {
        logger.info("AffiliateMirror", `[${sessionId}] Oferta de ${remoteJid} ignorada: limite diário atingido (${rt.sentToday}/${mirror.maxPerDay})`);
        return { mirrored: false, reason: "daily_limit" };
    }
    const now = Date.now();
    if (mirror.minIntervalMinutes > 0 && rt.lastSentAtMs > 0) {
        if (now - rt.lastSentAtMs < mirror.minIntervalMinutes * 60_000) {
            logger.info("AffiliateMirror", `[${sessionId}] Oferta de ${remoteJid} ignorada: aguardando intervalo mínimo de ${mirror.minIntervalMinutes} min`);
            return { mirrored: false, reason: "interval_cooldown" };
        }
    }

    const content = unwrapMessageContent(msg?.message);
    if (!content) return { mirrored: false, reason: "empty_content" };

    const hasImage = Boolean(content.imageMessage);
    const hasVideo = Boolean(content.videoMessage);
    if (mirror.onlyWithMedia && !hasImage && !hasVideo) {
        return { mirrored: false, reason: "media_required" };
    }

    const rawText = String(
        content.conversation ||
            content.extendedTextMessage?.text ||
            content.imageMessage?.caption ||
            content.videoMessage?.caption ||
            ""
    ).trim();

    if (!rawText) return { mirrored: false, reason: "no_text" };

    const candidateUrls = extractUrlsFromText(rawText);
    if (candidateUrls.length === 0) return { mirrored: false, reason: "no_urls" };

    const effectiveEnv = resolveAffiliateEnv(affiliateSettings, process.env);
    const generators = {
        shopee: createShopeeAffiliateGenerator(effectiveEnv),
        mercadolivre: createMercadoLivreAffiliateGenerator(effectiveEnv),
    };

    let updatedText = rawText;
    let convertedCount = 0;
    const dedupeKeysToMark: string[] = [];
    const conversionsToLog: Array<{
        platform: string;
        originalUrl: string;
        affiliateUrl: string;
        productId?: string | null;
    }> = [];

    for (const rawUrl of candidateUrls.slice(0, 5)) {
        const validation = await validateAndResolveCandidateUrl(rawUrl).catch(() => null);
        if (
            !validation ||
            validation.kind !== "product" ||
            (validation.platform !== "shopee" && validation.platform !== "mercadolivre")
        ) {
            continue;
        }
        const productUrl = validation.canonicalProductUrl || validation.resolvedUrl;
        if (!productUrl) continue;

        const dedupeKey = `${validation.platform}:${validation.productId || productUrl}`;
        if (rt.recentProducts.has(dedupeKey)) {
            logger.info("AffiliateMirror", `[${sessionId}] Oferta repetida ignorada (${dedupeKey})`);
            return { mirrored: false, reason: "duplicate_product" };
        }

        const generator = generators[validation.platform];
        if (!generator) continue;

        const gen = await generator
            .generate({
                platform: validation.platform,
                canonicalProductUrl: productUrl,
                productId: validation.productId || "",
            })
            .catch(() => null);

        if (gen?.ok && gen.affiliateUrl) {
            updatedText = updatedText.split(rawUrl).join(gen.affiliateUrl);
            convertedCount += 1;
            dedupeKeysToMark.push(dedupeKey);
            conversionsToLog.push({
                platform: validation.platform,
                originalUrl: productUrl,
                affiliateUrl: gen.affiliateUrl,
                productId: validation.productId || null,
            });
        }
    }

    if (convertedCount === 0) {
        logger.info("AffiliateMirror", `[${sessionId}] Mensagem de ${remoteJid} tinha ${candidateUrls.length} link(s), mas nenhum foi convertido em afiliado.`);
        return { mirrored: false, reason: "no_converted_links" };
    }

    if (mirror.footerText.trim()) {
        updatedText = `${updatedText.trim()}\n\n${mirror.footerText.trim()}`;
    }

    // Baixa a mídia uma única vez (se houver foto ou vídeo)
    let mediaBuffer: Buffer | null = null;
    if (hasImage || hasVideo) {
        try {
            const downloaded = await downloadMediaMessage(msg as any, "buffer", {});
            if (Buffer.isBuffer(downloaded) && downloaded.length > 0) {
                mediaBuffer = downloaded;
            }
        } catch (mediaErr: any) {
            logger.warn("AffiliateMirror", `[${sessionId}] Falha ao baixar mídia, enviando como texto:`, mediaErr?.message || mediaErr);
        }
    }

    // Marca antes de enviar para evitar corridas
    if (msgId) rt.processedMsgIds.add(msgId);
    rt.sentToday += 1;
    rt.lastSentAtMs = Date.now();
    for (const k of dedupeKeysToMark) {
        rt.recentProducts.set(k, Date.now());
    }

    let sentOk = 0;
    for (let i = 0; i < mirror.targetGroupJids.length; i++) {
        const targetJid = mirror.targetGroupJids[i];
        if (i > 0) {
            const delayMs = 3000 + Math.floor(Math.random() * 4000);
            await new Promise((r) => setTimeout(r, delayMs));
        }
        try {
            let sent: any;
            if (mediaBuffer && hasImage) {
                sent = await sock.sendMessage(targetJid, { image: mediaBuffer, caption: updatedText });
            } else if (mediaBuffer && hasVideo) {
                sent = await sock.sendMessage(targetJid, { video: mediaBuffer, caption: updatedText });
            } else {
                sent = await sock.sendMessage(targetJid, { text: updatedText });
            }
            if (sent?.key?.id && onBotSentId) {
                onBotSentId(sent.key.id);
            }
            sentOk += 1;
        } catch (sendErr: any) {
            logger.error("AffiliateMirror", `[${sessionId}] Erro ao repostar oferta em ${targetJid}:`, sendErr?.message || sendErr);
        }
    }

    // Registra as conversões no histórico de afiliados
    for (const c of conversionsToLog) {
        await prisma.affiliateConversion
            .create({
                data: {
                    sessionId,
                    platform: c.platform,
                    originalUrl: c.originalUrl,
                    affiliateUrl: c.affiliateUrl,
                    productId: c.productId,
                    senderJid: `mirror:${remoteJid}`,
                    status: sentOk > 0 ? "success" : "failed",
                },
            })
            .catch(() => {});
    }

    logger.info(
        "AffiliateMirror",
        `[${sessionId}] Oferta espelhada de ${remoteJid} para ${sentOk}/${mirror.targetGroupJids.length} grupo(s) (${rt.sentToday}/${mirror.maxPerDay} hoje)`
    );

    return { mirrored: sentOk > 0 };
}
