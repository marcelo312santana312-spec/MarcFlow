import crypto from "crypto";
import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { waManager } from "@/modules/whatsapp/manager";
import {
    resolveAffiliateEnv,
    resolveShopeeHunterSettings,
    type ShopeeOfferHunterSettings,
    type StoredAffiliateSettings,
} from "./config";
import { matchesOfferFilters } from "./categories";
import { buildOfferLinkPreview, fetchProductImageBuffer } from "./group-mirror";
import { generateOfferAiCopy } from "./ai-copywriter";
import { createTrackedAffiliateLink } from "./click-tracker";

export interface ShopeeProductOffer {
    itemId: string;
    productName: string;
    priceMin: number;
    priceMax: number;
    priceDiscountRate: number;
    sales: number;
    ratingStar?: number;
    commissionRate: number;
    imageUrl: string;
    offerLink: string;
    matchedCategory?: string;
}

interface HunterSessionRuntime {
    dateKey: string;
    sentToday: number;
    executedSlots: Set<string>;
    recentItemIds: Map<string, number>;
    lastSentAtMs: number;
}

const gHunter = globalThis as unknown as {
    __shopeeHunterRuntime?: Map<string, HunterSessionRuntime>;
    __shopeeHunterTickRunning?: boolean;
};
const hunterMap = (gHunter.__shopeeHunterRuntime ??= new Map<string, HunterSessionRuntime>());

const TZ = "America/Sao_Paulo";
const ITEM_DEDUPE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias sem repetir o mesmo produto

function getRuntime(sessionId: string): HunterSessionRuntime {
    const today = moment().tz(TZ).format("YYYY-MM-DD");
    let rt = hunterMap.get(sessionId);
    if (!rt) {
        rt = {
            dateKey: today,
            sentToday: 0,
            executedSlots: new Set<string>(),
            recentItemIds: new Map<string, number>(),
            lastSentAtMs: 0,
        };
        hunterMap.set(sessionId, rt);
    }
    if (rt.dateKey !== today) {
        rt.dateKey = today;
        rt.sentToday = 0;
        rt.executedSlots.clear();
    }
    const now = Date.now();
    for (const [k, ts] of rt.recentItemIds.entries()) {
        if (now - ts > ITEM_DEDUPE_TTL_MS) rt.recentItemIds.delete(k);
    }
    return rt;
}

export function getShopeeHunterRuntimeStats(sessionId: string) {
    const rt = getRuntime(sessionId);
    return {
        dateKey: rt.dateKey,
        sentToday: rt.sentToday,
        lastSentAt: rt.lastSentAtMs ? new Date(rt.lastSentAtMs).toISOString() : null,
    };
}

function formatBrl(value: number): string {
    return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatShopeeOfferMessage(
    offer: ShopeeProductOffer,
    footerText?: string,
    opts?: { aiCopy?: string | null; linkOverride?: string | null }
): string {
    const lines: string[] = [];
    if (opts?.aiCopy && opts.aiCopy.trim()) {
        lines.push(opts.aiCopy.trim());
    } else {
        lines.push(`🔥 *${offer.productName.trim()}*`);
    }
    lines.push("");
    lines.push(`💲 Por apenas: *R$ ${formatBrl(offer.priceMin)}*`);

    if (offer.priceDiscountRate > 0 && offer.priceDiscountRate < 95) {
        const originalPrice = offer.priceMin / (1 - offer.priceDiscountRate / 100);
        if (originalPrice > offer.priceMin * 1.05) {
            lines.push(`🏷️ Antes: ~R$ ${formatBrl(originalPrice)}~  📉 *${offer.priceDiscountRate}% OFF*`);
        } else {
            lines.push(`📉 Desconto: *${offer.priceDiscountRate}% OFF*`);
        }
    }

    const socialProof: string[] = [];
    if (offer.ratingStar && offer.ratingStar >= 4.5) {
        socialProof.push(`⭐ ${offer.ratingStar.toFixed(1)}`);
    }
    if (offer.sales >= 50) {
        socialProof.push(`+${offer.sales.toLocaleString("pt-BR")} vendidos na Shopee`);
    }
    if (socialProof.length > 0) {
        lines.push(socialProof.join(" · "));
    }

    lines.push("");
    lines.push("✅ Compre aqui com desconto:");
    lines.push(opts?.linkOverride || offer.offerLink);
    lines.push("");
    lines.push("⚡ Oferta sujeita à alteração de preço e estoque.");

    if (footerText && footerText.trim()) {
        lines.push("");
        lines.push(footerText.trim());
    }

    return lines.join("\n");
}

async function queryShopeeOffersPage(params: {
    appId: string;
    secret: string;
    apiUrl: string;
    listType: number;
    sortType: number;
    page: number;
    limit: number;
}): Promise<ShopeeProductOffer[]> {
    const query = `query { productOfferV2(listType: ${params.listType}, sortType: ${params.sortType}, page: ${params.page}, limit: ${params.limit}) { nodes { itemId productName priceMin priceMax priceDiscountRate sales ratingStar commissionRate imageUrl offerLink } } }`;
    const bodyStr = JSON.stringify({ query });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto
        .createHash("sha256")
        .update(`${params.appId}${ts}${bodyStr}${params.secret}`)
        .digest("hex");

    const res = await fetch(params.apiUrl, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `SHA256 Credential=${params.appId}, Timestamp=${ts}, Signature=${sig}`,
        },
        body: bodyStr,
        signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return [];
    const data: any = await res.json().catch(() => null);
    const nodes = data?.data?.productOfferV2?.nodes;
    if (!Array.isArray(nodes)) return [];

    return nodes
        .filter((n: any) => n && n.itemId && n.productName && n.offerLink)
        .map((n: any) => ({
            itemId: String(n.itemId),
            productName: String(n.productName),
            priceMin: Number(n.priceMin) || 0,
            priceMax: Number(n.priceMax) || Number(n.priceMin) || 0,
            priceDiscountRate: Number(n.priceDiscountRate) || 0,
            sales: Number(n.sales) || 0,
            ratingStar: Number(n.ratingStar) || 0,
            commissionRate: Number(n.commissionRate) || 0,
            imageUrl: String(n.imageUrl || ""),
            offerLink: String(n.offerLink),
        }));
}

export async function huntShopeeOffer(params: {
    affiliateSettings: StoredAffiliateSettings | null;
    hunter: ShopeeOfferHunterSettings;
    excludeItemIds?: Set<string>;
}): Promise<{ offer: ShopeeProductOffer | null; scannedCount: number; error?: string }> {
    const env = resolveAffiliateEnv(params.affiliateSettings, process.env);
    const appId = String(env.SHOPEE_AFFILIATE_APP_ID || "").trim();
    const secret = String(env.SHOPEE_AFFILIATE_SECRET || "").trim();
    const apiUrl =
        String(env.SHOPEE_AFFILIATE_API_URL || "").trim() ||
        "https://open-api.affiliate.shopee.com.br/graphql";

    if (!appId || !secret) {
        return {
            offer: null,
            scannedCount: 0,
            error: "Configure o App ID e Secret da Shopee em Afiliados antes de usar o Buscador Automático.",
        };
    }

    const sortType = params.hunter.sortBy === "commission" ? 5 : 2;
    const seen = new Set<string>(params.excludeItemIds ? Array.from(params.excludeItemIds) : []);
    let scannedCount = 0;

    // Varre listType 2 (mais vendidos / maior comissão) e listType 0 (top ofertas), até 3 páginas cada
    const plan: Array<{ listType: number; page: number }> = [
        { listType: 2, page: 1 },
        { listType: 0, page: 1 },
        { listType: 2, page: 2 },
        { listType: 0, page: 2 },
        { listType: 2, page: 3 },
        { listType: 0, page: 3 },
    ];

    const matchingOffers: ShopeeProductOffer[] = [];

    for (const step of plan) {
        const items = await queryShopeeOffersPage({
            appId,
            secret,
            apiUrl,
            listType: step.listType,
            sortType,
            page: step.page,
            limit: 50,
        }).catch(() => []);

        for (const item of items) {
            if (seen.has(item.itemId)) continue;
            seen.add(item.itemId);
            scannedCount += 1;

            if (item.priceMin <= 0) continue;
            if (item.priceDiscountRate < params.hunter.minDiscountPercent) continue;
            if (params.hunter.minRating > 0 && item.ratingStar && item.ratingStar < params.hunter.minRating) continue;
            if (params.hunter.minSales > 0 && item.sales < params.hunter.minSales) continue;

            const match = matchesOfferFilters({
                text: item.productName,
                categories: params.hunter.categories,
                includeKeywords: params.hunter.includeKeywords,
                excludeKeywords: params.hunter.excludeKeywords,
            });
            if (!match.matched) continue;

            matchingOffers.push({ ...item, matchedCategory: match.matchedCategory });
            if (matchingOffers.length >= 12) break;
        }
        if (matchingOffers.length >= 12) break;
    }

    if (matchingOffers.length === 0) {
        return {
            offer: null,
            scannedCount,
            error: `Nenhuma oferta encontrada entre ${scannedCount} produtos para os filtros escolhidos (tente reduzir o desconto mínimo ou ampliar as categorias).`,
        };
    }

    // Escolhe aleatoriamente entre o top 5 para variar as postagens
    const topSlice = matchingOffers.slice(0, Math.min(5, matchingOffers.length));
    const chosen = topSlice[Math.floor(Math.random() * topSlice.length)];
    return { offer: chosen, scannedCount };
}

export async function dispatchHuntedOfferToGroups(params: {
    sessionId: string;
    offer: ShopeeProductOffer;
    hunter: ShopeeOfferHunterSettings;
}): Promise<{ sentCount: number; error?: string }> {
    const { sessionId, offer, hunter } = params;
    if (hunter.targetGroupJids.length === 0) {
        return { sentCount: 0, error: "Nenhum grupo de destino configurado." };
    }
    const sock = waManager.getInstance(sessionId)?.socket;
    if (!sock) {
        return { sentCount: 0, error: "Sessão do WhatsApp não está conectada." };
    }

    const aiCopy = hunter.useAiCopy
        ? await generateOfferAiCopy({
              sessionId,
              platform: "shopee",
              title: offer.productName,
              price: offer.priceMin,
              discountPercent: offer.priceDiscountRate,
              rating: offer.ratingStar,
              sales: offer.sales,
              category: offer.matchedCategory,
          })
        : null;

    let effectiveUrl = offer.offerLink;
    if (hunter.trackClicks) {
        const originalPrice =
            offer.priceDiscountRate > 0 && offer.priceDiscountRate < 95
                ? offer.priceMin / (1 - offer.priceDiscountRate / 100)
                : undefined;
        const tracked = await createTrackedAffiliateLink({
            sessionId,
            platform: "shopee",
            title: offer.productName,
            category: offer.matchedCategory || null,
            affiliateUrl: offer.offerLink,
            imageUrl: offer.imageUrl || null,
            price: offer.priceMin,
            originalPrice,
            discountPercent: offer.priceDiscountRate,
            source: "hunter",
        });
        if (tracked?.trackedUrl) {
            effectiveUrl = tracked.trackedUrl;
        }
    }

    const messageText = formatShopeeOfferMessage(offer, hunter.footerText, {
        aiCopy,
        linkOverride: effectiveUrl,
    });
    const rawImgBuf = offer.imageUrl ? await fetchProductImageBuffer(offer.imageUrl) : null;
    const priceLabel = offer.priceMin > 0 ? `R$ ${offer.priceMin.toFixed(2).replace(".", ",")}` : "Oferta";
    const descLabel =
        offer.priceDiscountRate > 0
            ? `${priceLabel} • ${Math.round(offer.priceDiscountRate)}% OFF na Shopee — Toque para abrir`
            : `${priceLabel} na Shopee — Toque para abrir`;
    const linkPreview = await buildOfferLinkPreview({
        sock,
        affiliateUrl: effectiveUrl,
        title: offer.productName,
        description: descLabel,
        rawImageBuffer: rawImgBuf,
    });

    let sentCount = 0;
    for (let i = 0; i < hunter.targetGroupJids.length; i++) {
        const targetJid = hunter.targetGroupJids[i];
        if (i > 0) {
            await new Promise((r) => setTimeout(r, 3000 + Math.floor(Math.random() * 4000)));
        }
        try {
            await sock.sendMessage(targetJid, { text: messageText, linkPreview });
            sentCount += 1;
        } catch (err: any) {
            logger.error("ShopeeHunter", `[${sessionId}] Erro ao enviar oferta para ${targetJid}:`, err?.message || err);
        }
    }

    const rt = getRuntime(sessionId);
    if (sentCount > 0) {
        rt.sentToday += 1;
        rt.lastSentAtMs = Date.now();
        rt.recentItemIds.set(offer.itemId, Date.now());
    }

    await prisma.affiliateConversion
        .create({
            data: {
                sessionId,
                platform: "shopee",
                originalUrl: `https://shopee.com.br/product/0/${offer.itemId}`,
                affiliateUrl: offer.offerLink,
                productId: offer.itemId,
                productTitle: offer.productName.slice(0, 250),
                senderJid: "hunter:shopee",
                status: sentCount > 0 ? "success" : "failed",
            },
        })
        .catch(() => {});

    return { sentCount };
}

/**
 * Tick automático chamado pelo scheduler a cada ~30-60s:
 * verifica sessões conectadas com Buscador Shopee ativo cujo horário HH:mm bate com agora.
 */
export async function runShopeeOfferHunterTick(): Promise<void> {
    if (gHunter.__shopeeHunterTickRunning) return;
    gHunter.__shopeeHunterTickRunning = true;

    try {
        const nowBr = moment().tz(TZ);
        const currentHHMM = nowBr.format("HH:mm");
        const todayKey = nowBr.format("YYYY-MM-DD");

        const sessions = await prisma.session.findMany({
            where: { status: "CONNECTED" },
            select: { sessionId: true, config: true },
        });

        for (const s of sessions) {
            const aff = ((s.config as any)?.affiliate as StoredAffiliateSettings) || null;
            const hunter = resolveShopeeHunterSettings(aff);
            if (!hunter.enabled || hunter.targetGroupJids.length === 0) continue;
            if (!hunter.scheduleTimes.includes(currentHHMM)) continue;

            const rt = getRuntime(s.sessionId);
            const slotKey = `${todayKey}:${currentHHMM}`;
            if (rt.executedSlots.has(slotKey)) continue;
            rt.executedSlots.add(slotKey);

            const found = await huntShopeeOffer({
                affiliateSettings: aff,
                hunter,
                excludeItemIds: new Set(rt.recentItemIds.keys()),
            });

            if (!found.offer) {
                logger.info("ShopeeHunter", `[${s.sessionId}] Slot ${currentHHMM}: ${found.error || "sem oferta"}`);
                continue;
            }

            const res = await dispatchHuntedOfferToGroups({
                sessionId: s.sessionId,
                offer: found.offer,
                hunter,
            });
            logger.info(
                "ShopeeHunter",
                `[${s.sessionId}] Slot ${currentHHMM}: oferta "${found.offer.productName.slice(0, 50)}" enviada para ${res.sentCount} grupo(s)`
            );
        }
    } catch (err: any) {
        logger.error("ShopeeHunter", "Erro no tick do Buscador Shopee:", err?.message || err);
    } finally {
        gHunter.__shopeeHunterTickRunning = false;
    }
}
