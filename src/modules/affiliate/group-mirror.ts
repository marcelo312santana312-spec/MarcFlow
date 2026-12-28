import crypto from "crypto";
import sharp from "sharp";
import type { WASocket, WAUrlInfo } from "@whiskeysockets/baileys";
import { downloadMediaMessage, prepareWAMessageMedia } from "@whiskeysockets/baileys";
import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { decryptSecret } from "@/lib/crypto-secrets";
import {
    resolveAffiliateEnv,
    resolveGroupMirrorSettings,
    type StoredAffiliateSettings,
} from "./config";
import { matchesOfferFilters } from "./categories";
import { generateOfferAiCopy } from "./ai-copywriter";
import { createTrackedAffiliateLink } from "./click-tracker";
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
const BROWSER_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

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
    const m = moment().tz(TZ);
    const nowMin = m.hour() * 60 + m.minute();
    const [sh, sm] = startHour.split(":").map(Number);
    const [eh, em] = endHour.split(":").map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (startMin <= endMin) {
        return nowMin >= startMin && nowMin <= endMin;
    }
    return nowMin >= startMin || nowMin <= endMin;
}

/**
 * Tenta extrair a URL real do produto (MLB...) de páginas /social/ do Mercado Livre
 * (muito comuns em grupos de promoções que usam links curtos meli.la).
 */
async function extractProductFromMercadoLivreSocial(
    socialUrl: string
): Promise<{ productUrl: string; productId: string; imageUrl?: string } | null> {
    try {
        const res = await fetch(socialUrl, {
            headers: {
                "user-agent": BROWSER_UA,
                accept: "text/html,application/xhtml+xml",
                "accept-language": "pt-BR,pt;q=0.9",
            },
            signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return null;
        const html = (await res.text()).slice(0, 350_000);

        const ogImgMatch =
            html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
            html.match(/https:\/\/http2\.mlstatic\.com\/D_[A-Za-z0-9_-]+\.(?:jpg|jpeg|webp|png)/i);
        const imageUrl = ogImgMatch ? (ogImgMatch[1] || ogImgMatch[0]) : undefined;

        const catalogMatch = html.match(/https:\/\/www\.mercadolivre\.com\.br\/[^"'\\\s<>]+\/p\/(MLB\d{6,14})/i);
        if (catalogMatch) {
            return { productUrl: catalogMatch[0], productId: catalogMatch[1].toUpperCase(), imageUrl };
        }
        const itemMatch = html.match(/https:\/\/produto\.mercadolivre\.com\.br\/(MLB-?\d{6,14})[^"'\\\s<>]*/i);
        if (itemMatch) {
            return {
                productUrl: itemMatch[0],
                productId: itemMatch[1].replace(/-/g, "").toUpperCase(),
                imageUrl,
            };
        }
        const mlbIdMatch = html.match(/\b(MLB\d{8,14})\b/);
        if (mlbIdMatch) {
            const id = mlbIdMatch[1].toUpperCase();
            return { productUrl: `https://www.mercadolivre.com.br/p/${id}`, productId: id, imageUrl };
        }
        return null;
    } catch {
        return null;
    }
}

function extractShopeeItemId(productUrl: string, productId?: string | null): string | null {
    const candidates = [productId || "", productUrl || ""];
    for (const raw of candidates) {
        const s = String(raw);
        const m1 = s.match(/i\.(\d+)\.(\d+)/i);
        if (m1?.[2]) return m1[2];
        const m2 = s.match(/\/(?:opaanlp|product)\/(\d+)\/(\d+)/i);
        if (m2?.[2]) return m2[2];
        const m3 = s.match(/(\d+)[.:/](\d{6,})/);
        if (m3?.[2]) return m3[2];
    }
    return null;
}

export async function fetchProductImageUrl(params: {
    platform: "shopee" | "mercadolivre";
    productUrl: string;
    productId?: string | null;
    hintImageUrl?: string | null;
    env?: Record<string, string | undefined>;
    affiliateSettings?: StoredAffiliateSettings | null;
}): Promise<string | null> {
    const { platform, productUrl, productId, hintImageUrl, env, affiliateSettings } = params;

    // 1. Shopee: consulta oficial GraphQL productOfferV2(itemId) — retorna imageUrl em alta resolução
    if (platform === "shopee") {
        const appId = String(env?.SHOPEE_AFFILIATE_APP_ID || "").trim();
        const secret = String(env?.SHOPEE_AFFILIATE_SECRET || "").trim();
        const apiUrl =
            String(env?.SHOPEE_AFFILIATE_API_URL || "").trim() ||
            "https://open-api.affiliate.shopee.com.br/graphql";
        const itemId = extractShopeeItemId(productUrl, productId);
        if (appId && secret && itemId && /^\d+$/.test(itemId)) {
            try {
                const query = `query { productOfferV2(itemId: ${itemId}, limit: 1) { nodes { imageUrl } } }`;
                const bodyStr = JSON.stringify({ query });
                const ts = Math.floor(Date.now() / 1000);
                const sig = crypto
                    .createHash("sha256")
                    .update(`${appId}${ts}${bodyStr}${secret}`)
                    .digest("hex");
                const res = await fetch(apiUrl, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${sig}`,
                    },
                    body: bodyStr,
                    signal: AbortSignal.timeout(5000),
                });
                if (res.ok) {
                    const data: any = await res.json().catch(() => null);
                    const img = data?.data?.productOfferV2?.nodes?.[0]?.imageUrl;
                    if (typeof img === "string" && img.startsWith("http")) {
                        return img;
                    }
                }
            } catch {
                // fallback abaixo
            }
        }
    }

    // 2. Mercado Livre: consulta API oficial de itens/produtos (usa OAuth Bearer se configurado!)
    if (platform === "mercadolivre" && productId) {
        const cleanId = productId.replace(/-/g, "").toUpperCase();
        const mlHeaders: Record<string, string> = {
            "user-agent": BROWSER_UA,
            accept: "application/json",
        };
        const mlClientId = String(
            affiliateSettings?.mercadolivre?.clientId || process.env.MERCADOLIVRE_CLIENT_ID || ""
        ).trim();
        const mlRawSecret =
            affiliateSettings?.mercadolivre?.clientSecret || process.env.MERCADOLIVRE_CLIENT_SECRET || "";
        const mlClientSecret = mlRawSecret ? decryptSecret(mlRawSecret).trim() : "";
        if (mlClientId && mlClientSecret) {
            try {
                const { getMlAccessToken } = await import("./ml-hunter");
                const auth = await getMlAccessToken(mlClientId, mlClientSecret);
                if (auth.token) {
                    mlHeaders.Authorization = `Bearer ${auth.token}`;
                }
            } catch {
                // segue sem token
            }
        }

        for (const apiUrl of [
            `https://api.mercadolibre.com/items/${cleanId}`,
            `https://api.mercadolibre.com/products/${cleanId}`,
        ]) {
            try {
                const res = await fetch(apiUrl, {
                    headers: mlHeaders,
                    signal: AbortSignal.timeout(5000),
                });
                if (!res.ok) continue;
                const data: any = await res.json().catch(() => null);
                const pic =
                    data?.pictures?.[0]?.secure_url ||
                    data?.pictures?.[0]?.url ||
                    data?.secure_thumbnail ||
                    data?.thumbnail;
                if (typeof pic === "string" && pic.startsWith("http")) {
                    return pic.replace(/^http:\/\//i, "https://").replace(/-I\.jpg$/i, "-O.jpg");
                }
            } catch {
                // tenta próximo
            }
        }
    }

    // 3. Se já extraiu imagem da página /social/ (ou hint do validador), usa ela
    if (hintImageUrl && hintImageUrl.startsWith("http")) {
        return hintImageUrl.replace(/^http:\/\//i, "https://").replace(/-I\.jpg$/i, "-O.jpg");
    }

    // 3. Fallback universal (Shopee ou ML): extrai og:image da página do produto
    try {
        const res = await fetch(productUrl, {
            headers: {
                "user-agent": BROWSER_UA,
                accept: "text/html,application/xhtml+xml",
                "accept-language": "pt-BR,pt;q=0.9",
            },
            signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const html = (await res.text()).slice(0, 200_000);
        const ogMatch =
            html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
            html.match(/https:\/\/http2\.mlstatic\.com\/D_[A-Za-z0-9_-]+\.(?:jpg|jpeg|webp|png)/i) ||
            html.match(/https:\/\/down-br\.img\.susercontent\.com\/file\/[A-Za-z0-9_.-]+/i);
        const found = ogMatch ? (ogMatch[1] || ogMatch[0]) : null;
        if (found && found.startsWith("http")) {
            return found;
        }
    } catch {
        // silencioso
    }
    return null;
}

export interface PreparedWhatsAppImage {
    image: Buffer;
    mimetype: "image/jpeg";
    jpegThumbnail?: string;
    thumbBuffer?: Buffer;
    width?: number;
    height?: number;
}

/**
 * Converte qualquer imagem (WebP/PNG/JPEG) para JPEG leve (máx. 800px) e gera
 * uma miniatura nítida (jpegThumbnail de 240px) + dimensões exatas.
 */
export async function prepareOfferImageForWhatsApp(rawBuffer: Buffer): Promise<PreparedWhatsAppImage> {
    try {
        const mainPipeline = sharp(rawBuffer)
            .rotate()
            .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
            .flatten({ background: { r: 255, g: 255, b: 255 } })
            .jpeg({ quality: 82, progressive: false });

        const { data: jpegBuffer, info } = await mainPipeline.toBuffer({ resolveWithObject: true });

        const thumbBuffer = await sharp(jpegBuffer)
            .resize({ width: 240, height: 240, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 70, progressive: false })
            .toBuffer();

        return {
            image: jpegBuffer,
            mimetype: "image/jpeg",
            jpegThumbnail: thumbBuffer.toString("base64"),
            thumbBuffer,
            width: info.width || undefined,
            height: info.height || undefined,
        };
    } catch {
        return {
            image: rawBuffer,
            mimetype: "image/jpeg",
        };
    }
}

/**
 * Monta o cartão de pré-visualização clicável (Link Preview em alta qualidade) para WhatsApp:
 * - A imagem aparece pronta no topo da mensagem SEM precisar clicar em baixar;
 * - Ao tocar na imagem ou no título do cartão, o WhatsApp abre diretamente o link de afiliado!
 */
export async function buildOfferLinkPreview(params: {
    sock: WASocket;
    affiliateUrl: string;
    title: string;
    description: string;
    rawImageBuffer?: Buffer | null;
}): Promise<WAUrlInfo> {
    const { sock, affiliateUrl, title, description, rawImageBuffer } = params;
    const cleanTitle = (title || "Oferta Imperdível").replace(/\*/g, "").trim().slice(0, 95);
    const cleanDesc = (description || "Clique para ver a oferta").replace(/\*/g, "").trim().slice(0, 140);

    const urlInfo: WAUrlInfo = {
        "canonical-url": affiliateUrl,
        "matched-text": affiliateUrl,
        title: cleanTitle,
        description: cleanDesc,
    };

    if (rawImageBuffer && rawImageBuffer.length > 0) {
        const prepared = await prepareOfferImageForWhatsApp(rawImageBuffer);
        if (prepared.thumbBuffer) {
            urlInfo.jpegThumbnail = prepared.thumbBuffer;
        }
        try {
            if (typeof sock.waUploadToServer === "function") {
                const uploaded = await prepareWAMessageMedia(
                    {
                        image: prepared.image,
                        mimetype: "image/jpeg",
                        jpegThumbnail: prepared.jpegThumbnail,
                        width: prepared.width,
                        height: prepared.height,
                    },
                    {
                        upload: sock.waUploadToServer,
                        mediaTypeOverride: "thumbnail-link",
                    }
                );
                if (uploaded?.imageMessage) {
                    urlInfo.highQualityThumbnail = uploaded.imageMessage;
                    if (!urlInfo.jpegThumbnail && uploaded.imageMessage.jpegThumbnail) {
                        urlInfo.jpegThumbnail = Buffer.from(uploaded.imageMessage.jpegThumbnail);
                    }
                }
            }
        } catch (err: any) {
            logger.warn("AffiliateLinkPreview", `Falha ao subir thumbnail-link em alta qualidade (usando jpegThumbnail): ${err?.message || err}`);
        }
    }

    return urlInfo;
}

export async function fetchProductImageBuffer(imageUrl: string): Promise<Buffer | null> {
    if (!imageUrl || !imageUrl.startsWith("http")) return null;
    try {
        const res = await fetch(imageUrl, {
            headers: { "user-agent": BROWSER_UA, accept: "image/*,*/*;q=0.8" },
            signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return null;
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) return null;
        const ab = await res.arrayBuffer();
        if (ab.byteLength === 0 || ab.byteLength > 8 * 1024 * 1024) return null;
        return Buffer.from(ab);
    } catch {
        return null;
    }
}

export interface ConvertedOfferLink {
    rawUrl: string;
    platform: "shopee" | "mercadolivre";
    originalUrl: string;
    affiliateUrl: string;
    productId: string | null;
    dedupeKey: string;
    imageUrl?: string | null;
}

export async function convertOfferTextLinks(params: {
    text: string;
    affiliateSettings: StoredAffiliateSettings | null;
    dedupeCheck?: (dedupeKey: string) => boolean;
}): Promise<{
    updatedText: string;
    converted: ConvertedOfferLink[];
    diagnostics: string[];
    skippedDuplicate: boolean;
}> {
    const { text, affiliateSettings, dedupeCheck } = params;
    const candidateUrls = extractUrlsFromText(text);
    const diagnostics: string[] = [];

    if (candidateUrls.length === 0) {
        return { updatedText: text, converted: [], diagnostics: ["Nenhum link encontrado na mensagem."], skippedDuplicate: false };
    }

    const effectiveEnv = resolveAffiliateEnv(affiliateSettings, process.env);
    const generators = {
        shopee: createShopeeAffiliateGenerator({ env: effectiveEnv }),
        mercadolivre: createMercadoLivreAffiliateGenerator({ env: effectiveEnv }),
    };

    let updatedText = text;
    const converted: ConvertedOfferLink[] = [];

    for (const rawUrl of candidateUrls.slice(0, 5)) {
        const validation = await validateAndResolveCandidateUrl(rawUrl).catch(() => null);
        if (!validation) {
            diagnostics.push(`${rawUrl}: falha ao validar URL`);
            continue;
        }

        let platform: "shopee" | "mercadolivre" | null =
            validation.platform === "shopee" || validation.platform === "mercadolivre"
                ? validation.platform
                : null;
        let productUrl = validation.canonicalProductUrl || validation.resolvedUrl || "";
        let productId = validation.productId || "";

        // Suporte especial a links /social/ do Mercado Livre (muito usados em grupos de ofertas)
        let hintImageUrl: string | undefined = validation.hintImageUrl;
        if (
            platform === "mercadolivre" &&
            validation.kind !== "product" &&
            productUrl.toLowerCase().includes("/social/")
        ) {
            const extracted = await extractProductFromMercadoLivreSocial(productUrl);
            if (extracted) {
                productUrl = extracted.productUrl;
                productId = extracted.productId;
                hintImageUrl = extracted.imageUrl || hintImageUrl;
                diagnostics.push(`${rawUrl}: produto extraído da página /social/ (${productId})`);
            } else {
                diagnostics.push(`${rawUrl}: link aponta para vitrine /social/ do Mercado Livre sem produto único identificável`);
                continue;
            }
        } else if (!platform || validation.kind !== "product" || !productUrl) {
            diagnostics.push(`${rawUrl}: ignorado (${validation.kind} / ${validation.platform})`);
            continue;
        }

        const dedupeKey = `${platform}:${productId || productUrl}`;
        if (dedupeCheck && dedupeCheck(dedupeKey)) {
            return {
                updatedText: text,
                converted: [],
                diagnostics: [...diagnostics, `${dedupeKey}: oferta já enviada nas últimas 24h`],
                skippedDuplicate: true,
            };
        }

        const generator = generators[platform];
        const gen = await generator
            .generate({
                platform,
                canonicalProductUrl: productUrl,
                productId,
            })
            .catch(() => null);

        if (gen?.ok && gen.affiliateUrl) {
            updatedText = updatedText.split(rawUrl).join(gen.affiliateUrl);
            const imageUrl =
                converted.length === 0
                    ? await fetchProductImageUrl({
                          platform,
                          productUrl,
                          productId,
                          hintImageUrl,
                          env: effectiveEnv,
                          affiliateSettings,
                      })
                    : null;
            converted.push({
                rawUrl,
                platform,
                originalUrl: productUrl,
                affiliateUrl: gen.affiliateUrl,
                productId: productId || null,
                dedupeKey,
                imageUrl,
            });
            diagnostics.push(`${rawUrl}: convertido via ${platform} -> ${gen.affiliateUrl}${imageUrl ? " (com foto)" : ""}`);
        } else {
            diagnostics.push(`${rawUrl}: falha ao gerar link ${platform} (${gen?.reason || "erro"})`);
        }
    }

    return { updatedText, converted, diagnostics, skippedDuplicate: false };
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

    // Aplica filtro de categoria / palavras-chave antes de converter ou gastar a cota diária
    const filterCheck = matchesOfferFilters({
        text: rawText,
        categories: mirror.categories,
        includeKeywords: mirror.includeKeywords,
        excludeKeywords: mirror.excludeKeywords,
    });
    if (!filterCheck.matched) {
        logger.info("AffiliateMirror", `[${sessionId}] Oferta de ${remoteJid} filtrada: ${filterCheck.reason}`);
        return { mirrored: false, reason: "category_filtered" };
    }

    const conv = await convertOfferTextLinks({
        text: rawText,
        affiliateSettings,
        dedupeCheck: (k) => rt.recentProducts.has(k),
    });

    if (conv.skippedDuplicate) {
        logger.info("AffiliateMirror", `[${sessionId}] Oferta repetida ignorada em ${remoteJid}`);
        return { mirrored: false, reason: "duplicate_product" };
    }

    if (conv.converted.length === 0) {
        logger.info("AffiliateMirror", `[${sessionId}] Oferta de ${remoteJid} não convertida: ${conv.diagnostics.join(" | ")}`);
        return { mirrored: false, reason: "no_converted_links" };
    }

    let finalText = conv.updatedText;
    if (mirror.footerText.trim()) {
        finalText = `${finalText.trim()}\n\n${mirror.footerText.trim()}`;
    }

    let mediaBuffer: Buffer | null = null;
    let sendAsImage = hasImage;
    const sendAsVideo = hasVideo;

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

    // Se a oferta original veio só em texto (sem imagem), busca automaticamente a foto oficial do produto!
    if (!mediaBuffer) {
        const productImgUrl = conv.converted.find((c) => c.imageUrl)?.imageUrl;
        if (productImgUrl) {
            const downloadedProductImg = await fetchProductImageBuffer(productImgUrl);
            if (downloadedProductImg) {
                mediaBuffer = downloadedProductImg;
                sendAsImage = true;
            }
        }
    }

    // Fallback final: se a mensagem original tinha prévia de link (jpegThumbnail), aproveita a miniatura
    if (!mediaBuffer && content.extendedTextMessage?.jpegThumbnail) {
        try {
            const rawThumb = content.extendedTextMessage.jpegThumbnail;
            const thumbBuf = Buffer.isBuffer(rawThumb)
                ? rawThumb
                : rawThumb instanceof Uint8Array
                  ? Buffer.from(rawThumb)
                  : typeof rawThumb === "string"
                    ? Buffer.from(rawThumb, "base64")
                    : null;
            if (thumbBuf && thumbBuf.length > 500) {
                mediaBuffer = thumbBuf;
                sendAsImage = true;
            }
        } catch {
            // ignora
        }
    }

    const primaryConverted = conv.converted[0];
    const firstLineTitle =
        finalText
            .split(/\r?\n/)
            .map((l) => l.replace(/\*/g, "").trim())
            .find((l) => l.length >= 6 && !/^https?:\/\//i.test(l)) ||
        (primaryConverted?.platform === "mercadolivre" ? "Oferta no Mercado Livre" : "Oferta na Shopee");
    const storeLabel = primaryConverted?.platform === "mercadolivre" ? "Mercado Livre" : "Shopee";

    if (mirror.useAiCopy && primaryConverted) {
        const aiHeadline = await generateOfferAiCopy({
            sessionId,
            platform: primaryConverted.platform,
            title: firstLineTitle,
            category: filterCheck.matchedCategory,
        });
        if (aiHeadline) {
            finalText = `${aiHeadline}\n\n${finalText}`;
        }
    }

    let primaryEffectiveUrl = primaryConverted?.affiliateUrl || "";
    if (mirror.trackClicks && primaryConverted?.affiliateUrl) {
        const tracked = await createTrackedAffiliateLink({
            sessionId,
            platform: primaryConverted.platform,
            title: firstLineTitle,
            category: filterCheck.matchedCategory || null,
            affiliateUrl: primaryConverted.affiliateUrl,
            imageUrl: primaryConverted.imageUrl || null,
            source: "mirror",
        });
        if (tracked?.trackedUrl) {
            finalText = finalText.split(primaryConverted.affiliateUrl).join(tracked.trackedUrl);
            primaryEffectiveUrl = tracked.trackedUrl;
        }
    }

    // Envia como pré-visualização clicável do link (ao tocar na imagem, abre direto o link de afiliado!)
    const linkPreview =
        !sendAsVideo && primaryEffectiveUrl
            ? await buildOfferLinkPreview({
                  sock,
                  affiliateUrl: primaryEffectiveUrl,
                  title: firstLineTitle,
                  description: `Oferta verificada na ${storeLabel} • Toque para abrir`,
                  rawImageBuffer: sendAsImage ? mediaBuffer : null,
              })
            : undefined;

    if (msgId) rt.processedMsgIds.add(msgId);
    rt.sentToday += 1;
    rt.lastSentAtMs = Date.now();
    for (const item of conv.converted) {
        rt.recentProducts.set(item.dedupeKey, Date.now());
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
            if (mediaBuffer && sendAsVideo) {
                sent = await sock.sendMessage(targetJid, { video: mediaBuffer, caption: finalText });
            } else if (linkPreview) {
                sent = await sock.sendMessage(targetJid, { text: finalText, linkPreview });
            } else {
                sent = await sock.sendMessage(targetJid, { text: finalText });
            }
            if (sent?.key?.id && onBotSentId) {
                onBotSentId(sent.key.id);
            }
            sentOk += 1;
        } catch (sendErr: any) {
            logger.error("AffiliateMirror", `[${sessionId}] Erro ao repostar oferta em ${targetJid}:`, sendErr?.message || sendErr);
        }
    }

    for (const c of conv.converted) {
        await prisma.affiliateConversion
            .create({
                data: {
                    sessionId,
                    platform: c.platform,
                    originalUrl: c.originalUrl,
                    affiliateUrl: c.affiliateUrl,
                    productId: c.productId,
                    productTitle: firstLineTitle.slice(0, 250),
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
