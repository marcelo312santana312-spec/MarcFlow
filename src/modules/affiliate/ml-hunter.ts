import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { decryptSecret } from "@/lib/crypto-secrets";
import { waManager } from "@/modules/whatsapp/manager";
import {
    resolveAffiliateEnv,
    resolveMlHunterSettings,
    type MlOfferHunterSettings,
    type StoredAffiliateSettings,
} from "./config";
import { matchesOfferFilters } from "./categories";
import { createMercadoLivreAffiliateGenerator } from "./generators";
import { buildOfferLinkPreview, fetchProductImageBuffer } from "./group-mirror";
import { generateOfferAiCopy } from "./ai-copywriter";
import { createTrackedAffiliateLink } from "./click-tracker";

export interface MlProductOffer {
    itemId: string;
    title: string;
    price: number;
    originalPrice: number;
    discountPercent: number;
    imageUrl: string;
    permalink: string;
    affiliateUrl: string;
    freeShipping: boolean;
    soldQuantity?: number;
    matchedCategory?: string;
}

interface MlOAuthTokenCache {
    accessToken: string;
    expiresAtMs: number;
}

interface MlHunterRuntime {
    dateKey: string;
    sentToday: number;
    executedSlots: Set<string>;
    recentItemIds: Map<string, number>;
    lastSentAtMs: number;
}

const gMlHunter = globalThis as unknown as {
    __mlOAuthTokenCache?: Map<string, MlOAuthTokenCache>;
    __mlHunterRuntime?: Map<string, MlHunterRuntime>;
    __mlHunterTickRunning?: boolean;
};

const tokenCacheMap = (gMlHunter.__mlOAuthTokenCache ??= new Map<string, MlOAuthTokenCache>());
const runtimeMap = (gMlHunter.__mlHunterRuntime ??= new Map<string, MlHunterRuntime>());

const TZ = "America/Sao_Paulo";
const ITEM_DEDUPE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Mapeamento oficial de categorias do Mercado Livre Brasil (MLB) */
const ML_CATEGORY_IDS: Record<string, string[]> = {
    farmacia: ["MLB1246", "MLB264586"], // Beleza e Cuidado Pessoal + Saúde
    pet: ["MLB1071"], // Animais
    casa: ["MLB1574", "MLB5726"], // Casa, Móveis e Decoração + Eletrodomésticos
    eletronicos: ["MLB1051", "MLB1000", "MLB1648"], // Celulares + Eletrônicos + Informática
    bebe: ["MLB1384", "MLB1132"], // Bebês + Brinquedos
    moda: ["MLB1430"], // Calçados, Roupas e Bolsas
    esporte: ["MLB1276"], // Esportes e Fitness
    mercado: ["MLB1403"], // Alimentos e Bebidas
    ferramentas: ["MLB263532", "MLB5672"], // Ferramentas + Acessórios p/ Veículos
};

const ALL_ML_CATEGORIES = Object.values(ML_CATEGORY_IDS).flat();

function getRuntime(sessionId: string): MlHunterRuntime {
    const today = moment().tz(TZ).format("YYYY-MM-DD");
    let rt = runtimeMap.get(sessionId);
    if (!rt) {
        rt = {
            dateKey: today,
            sentToday: 0,
            executedSlots: new Set<string>(),
            recentItemIds: new Map<string, number>(),
            lastSentAtMs: 0,
        };
        runtimeMap.set(sessionId, rt);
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

export function getMlHunterRuntimeStats(sessionId: string) {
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

export function formatMlOfferMessage(
    offer: MlProductOffer,
    footerText?: string,
    opts?: { aiCopy?: string | null; linkOverride?: string | null }
): string {
    const lines: string[] = [];
    if (opts?.aiCopy && opts.aiCopy.trim()) {
        lines.push(opts.aiCopy.trim());
    } else {
        lines.push(`🟡 *${offer.title.trim()}*`);
    }
    lines.push("");
    lines.push(`💲 Por apenas: *R$ ${formatBrl(offer.price)}*`);

    if (offer.originalPrice > offer.price * 1.03) {
        lines.push(
            `🏷️ Antes: ~R$ ${formatBrl(offer.originalPrice)}~  📉 *${offer.discountPercent}% OFF*`
        );
    } else if (offer.discountPercent > 0) {
        lines.push(`📉 Desconto: *${offer.discountPercent}% OFF*`);
    }

    lines.push(`🏪 Loja: Mercado Livre${offer.freeShipping ? " · 🚚 Frete Grátis" : ""}`);
    lines.push("");
    lines.push("✅ Compre aqui com desconto:");
    lines.push(opts?.linkOverride || offer.affiliateUrl);
    lines.push("");
    lines.push("⚡ Oferta sujeita à alteração de preço e estoque.");

    if (footerText && footerText.trim()) {
        lines.push("");
        lines.push(footerText.trim());
    }

    return lines.join("\n");
}

export async function getMlAccessToken(clientId: string, clientSecret: string): Promise<{ token: string | null; error?: string }> {
    const cacheKey = `${clientId}:${clientSecret.slice(-6)}`;
    const cached = tokenCacheMap.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now() + 60_000) {
        return { token: cached.accessToken };
    }

    try {
        const body = new URLSearchParams({
            grant_type: "client_credentials",
            client_id: clientId,
            client_secret: clientSecret,
        });

        const res = await fetch("https://api.mercadolibre.com/oauth/token", {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                Accept: "application/json",
            },
            body: body.toString(),
            signal: AbortSignal.timeout(10_000),
        });

        const data: any = await res.json().catch(() => null);
        if (!res.ok || !data?.access_token) {
            const msg = data?.message || data?.error_description || data?.error || `HTTP ${res.status}`;
            logger.warn("MlHunter", `Falha ao autenticar OAuth Mercado Livre: ${msg}`);
            return { token: null, error: `Falha na autenticação Mercado Livre Developers: ${msg}` };
        }

        const expiresInSec = Number(data.expires_in) || 21600;
        tokenCacheMap.set(cacheKey, {
            accessToken: String(data.access_token),
            expiresAtMs: Date.now() + Math.max(300, expiresInSec - 300) * 1000,
        });

        return { token: String(data.access_token) };
    } catch (err: any) {
        return { token: null, error: `Erro de rede ao autenticar no Mercado Livre: ${err?.message || err}` };
    }
}

export async function huntMlOffer(params: {
    affiliateSettings: StoredAffiliateSettings | null;
    hunter: MlOfferHunterSettings;
    excludeItemIds?: Set<string>;
}): Promise<{ offer: MlProductOffer | null; scannedCount: number; error?: string }> {
    const mlCfg = params.affiliateSettings?.mercadolivre;
    const clientId = String(mlCfg?.clientId || process.env.MERCADOLIVRE_CLIENT_ID || "").trim();
    const rawSecret = mlCfg?.clientSecret || process.env.MERCADOLIVRE_CLIENT_SECRET || "";
    const clientSecret = decryptSecret(rawSecret).trim();

    if (!clientId || !clientSecret) {
        return {
            offer: null,
            scannedCount: 0,
            error: "Configure o Client ID e Client Secret do Mercado Livre Developers em 'Credenciais Shopee & Mercado Livre'.",
        };
    }

    const auth = await getMlAccessToken(clientId, clientSecret);
    if (!auth.token) {
        return { offer: null, scannedCount: 0, error: auth.error || "Falha ao obter token OAuth do Mercado Livre." };
    }

    const minDiscount = Math.max(5, params.hunter.minDiscountPercent || 15);
    const seen = new Set<string>(params.excludeItemIds ? Array.from(params.excludeItemIds) : []);
    let scannedCount = 0;

    // Monta consultas: por palavras-chave incluídas ou categorias oficiais MLB
    const queries: Array<{ label: string; url: string }> = [];
    const includeKws = params.hunter.includeKeywords || [];

    if (includeKws.length > 0) {
        for (const kw of includeKws.slice(0, 3)) {
            queries.push({
                label: `Palavra-chave: ${kw}`,
                url: `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(kw)}&discount=${minDiscount}-100&limit=30`,
            });
        }
    } else if (params.hunter.categories.length > 0) {
        const catIds = params.hunter.categories.flatMap((c) => ML_CATEGORY_IDS[c] || []);
        const shuffled = [...new Set(catIds)].sort(() => Math.random() - 0.5);
        for (const catId of shuffled.slice(0, 3)) {
            queries.push({
                label: catId,
                url: `https://api.mercadolibre.com/sites/MLB/search?category=${catId}&discount=${minDiscount}-100&limit=30`,
            });
        }
    } else {
        const shuffled = [...ALL_ML_CATEGORIES].sort(() => Math.random() - 0.5);
        for (const catId of shuffled.slice(0, 3)) {
            queries.push({
                label: "Todas as categorias",
                url: `https://api.mercadolibre.com/sites/MLB/search?category=${catId}&discount=${minDiscount}-100&limit=30`,
            });
        }
    }

    const candidates: Array<{
        itemId: string;
        title: string;
        price: number;
        originalPrice: number;
        discountPercent: number;
        imageUrl: string;
        permalink: string;
        freeShipping: boolean;
        soldQuantity?: number;
        matchedCategory?: string;
    }> = [];

    for (const q of queries) {
        try {
            const res = await fetch(q.url, {
                headers: {
                    Authorization: `Bearer ${auth.token}`,
                    Accept: "application/json",
                },
                signal: AbortSignal.timeout(8000),
            });
            if (!res.ok) {
                const errTxt = await res.text().catch(() => "");
                logger.warn("MlHunter", `Busca ML HTTP ${res.status}: ${errTxt.slice(0, 160)}`);
                continue;
            }
            const data: any = await res.json().catch(() => null);
            const results = Array.isArray(data?.results) ? data.results : [];

            for (const item of results) {
                const id = String(item?.id || "");
                const title = String(item?.title || "").trim();
                const permalink = String(item?.permalink || "").trim();
                const price = Number(item?.price) || 0;
                const originalPrice = Number(item?.original_price) || 0;

                if (!id || !title || !permalink || price <= 0 || seen.has(id)) continue;
                seen.add(id);
                scannedCount += 1;

                const discountPercent =
                    originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;
                if (discountPercent < params.hunter.minDiscountPercent) continue;

                const freeShipping = Boolean(item?.shipping?.free_shipping);
                const soldQuantity = Number(item?.sold_quantity) || 0;
                if (params.hunter.onlyFreeShipping && !freeShipping) continue;
                if (params.hunter.minSoldQuantity > 0 && soldQuantity > 0 && soldQuantity < params.hunter.minSoldQuantity) {
                    continue;
                }

                // Aplica apenas palavras bloqueadas (a categoria já veio filtrada pela API oficial do ML!)
                const filterCheck = matchesOfferFilters({
                    text: title,
                    categories: [],
                    includeKeywords: [],
                    excludeKeywords: params.hunter.excludeKeywords,
                });
                if (!filterCheck.matched) continue;

                const thumb = String(item?.thumbnail || "")
                    .replace(/^http:\/\//i, "https://")
                    .replace(/-I\.jpg$/i, "-O.jpg");

                candidates.push({
                    itemId: id,
                    title,
                    price,
                    originalPrice,
                    discountPercent,
                    imageUrl: thumb,
                    permalink,
                    freeShipping,
                    soldQuantity,
                    matchedCategory: q.label,
                });
                if (candidates.length >= 10) break;
            }
            if (candidates.length >= 10) break;
        } catch (err: any) {
            logger.warn("MlHunter", `Erro na busca ML: ${err?.message || err}`);
        }
    }

    if (candidates.length === 0) {
        return {
            offer: null,
            scannedCount,
            error: `Nenhuma oferta com >= ${params.hunter.minDiscountPercent}% OFF encontrada no Mercado Livre (${scannedCount} analisados).`,
        };
    }

    // Converte o link para o link de afiliado do cliente usando o gerador oficial já configurado
    const effectiveEnv = resolveAffiliateEnv(params.affiliateSettings, process.env);
    const generator = createMercadoLivreAffiliateGenerator({ env: effectiveEnv });

    const topSlice = candidates.slice(0, Math.min(5, candidates.length)).sort(() => Math.random() - 0.5);

    for (const c of topSlice) {
        const gen = await generator
            .generate({
                platform: "mercadolivre",
                canonicalProductUrl: c.permalink,
                productId: c.itemId,
            })
            .catch(() => null);

        if (gen?.ok && gen.affiliateUrl) {
            return {
                offer: {
                    ...c,
                    affiliateUrl: gen.affiliateUrl,
                },
                scannedCount,
            };
        }
    }

    return {
        offer: null,
        scannedCount,
        error: "Ofertas encontradas no Mercado Livre, mas não foi possível gerar o link de afiliado. Verifique se o Cookie/Token do Mercado Livre está válido.",
    };
}

export async function dispatchHuntedMlOfferToGroups(params: {
    sessionId: string;
    offer: MlProductOffer;
    hunter: MlOfferHunterSettings;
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
              platform: "mercadolivre",
              title: offer.title,
              price: offer.price,
              originalPrice: offer.originalPrice,
              discountPercent: offer.discountPercent,
              freeShipping: offer.freeShipping,
              sales: offer.soldQuantity,
              category: offer.matchedCategory,
          })
        : null;

    let effectiveUrl = offer.affiliateUrl;
    if (hunter.trackClicks) {
        const tracked = await createTrackedAffiliateLink({
            sessionId,
            platform: "mercadolivre",
            title: offer.title,
            category: offer.matchedCategory || null,
            affiliateUrl: offer.affiliateUrl,
            imageUrl: offer.imageUrl || null,
            price: offer.price,
            originalPrice: offer.originalPrice,
            discountPercent: offer.discountPercent,
            source: "hunter",
        });
        if (tracked?.trackedUrl) {
            effectiveUrl = tracked.trackedUrl;
        }
    }

    const messageText = formatMlOfferMessage(offer, hunter.footerText, {
        aiCopy,
        linkOverride: effectiveUrl,
    });
    const rawImgBuf = offer.imageUrl ? await fetchProductImageBuffer(offer.imageUrl) : null;
    const priceLabel = offer.price > 0 ? `R$ ${offer.price.toFixed(2).replace(".", ",")}` : "Oferta";
    const descLabel =
        offer.discountPercent > 0
            ? `${priceLabel} • ${offer.discountPercent}% OFF no Mercado Livre — Toque para abrir`
            : `${priceLabel} no Mercado Livre — Toque para abrir`;
    const linkPreview = await buildOfferLinkPreview({
        sock,
        affiliateUrl: effectiveUrl,
        title: offer.title,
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
            logger.error("MlHunter", `[${sessionId}] Erro ao enviar oferta ML para ${targetJid}:`, err?.message || err);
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
                platform: "mercadolivre",
                originalUrl: offer.permalink,
                affiliateUrl: offer.affiliateUrl,
                productId: offer.itemId,
                productTitle: offer.title.slice(0, 250),
                senderJid: "hunter:mercadolivre",
                status: sentCount > 0 ? "success" : "failed",
            },
        })
        .catch(() => {});

    return { sentCount };
}

export async function runMlOfferHunterTick(): Promise<void> {
    if (gMlHunter.__mlHunterTickRunning) return;
    gMlHunter.__mlHunterTickRunning = true;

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
            const hunter = resolveMlHunterSettings(aff);
            if (!hunter.enabled || hunter.targetGroupJids.length === 0) continue;
            if (!hunter.scheduleTimes.includes(currentHHMM)) continue;

            const rt = getRuntime(s.sessionId);
            const slotKey = `${todayKey}:${currentHHMM}`;
            if (rt.executedSlots.has(slotKey)) continue;
            rt.executedSlots.add(slotKey);

            const found = await huntMlOffer({
                affiliateSettings: aff,
                hunter,
                excludeItemIds: new Set(rt.recentItemIds.keys()),
            });

            if (!found.offer) {
                logger.info("MlHunter", `[${s.sessionId}] Slot ${currentHHMM}: ${found.error || "sem oferta"}`);
                continue;
            }

            const res = await dispatchHuntedMlOfferToGroups({
                sessionId: s.sessionId,
                offer: found.offer,
                hunter,
            });
            logger.info(
                "MlHunter",
                `[${s.sessionId}] Slot ${currentHHMM}: oferta ML "${found.offer.title.slice(0, 50)}" enviada para ${res.sentCount} grupo(s)`
            );
        }
    } catch (err: any) {
        logger.error("MlHunter", "Erro no tick do Buscador ML:", err?.message || err);
    } finally {
        gMlHunter.__mlHunterTickRunning = false;
    }
}
