import crypto from "crypto";
import { GoogleGenAI } from "@google/genai";
import { logger } from "@/lib/logger";
import { decryptSecret } from "@/lib/crypto-secrets";
import { resolveAffiliateEnv, type StoredAffiliateSettings } from "@/modules/affiliate/config";
import { validateAndResolveCandidateUrl } from "@/modules/affiliate/url-validator";
import { getMlAccessToken } from "@/modules/affiliate/ml-hunter";
import type {
    ViralSceneSpec,
    ViralVideoBrandConfig,
    ViralVideoCustomStyle,
    ViralVideoDurationTarget,
    ViralVideoMode,
    ViralVideoScript,
} from "./types";

export interface FetchedProductPreview {
    title: string;
    description: string | null;
    imageBase64: string | null;
    imagesBase64: string[];
    imageUrl: string | null;
    priceText: string | null;
    discountText: string | null;
    platform: "mercadolivre" | "shopee" | "other";
    canonicalUrl: string;
}

const GARBAGE_TITLES = [
    /^mercado\s*libr[eo]/i,
    /^shopee(\s+brasil)?$/i,
    /^ol[aá]!?\s*para\s*continuar/i,
    /^acesse\s+sua\s+conta/i,
    /^fa[çc]a\s+login/i,
    /^just\s+a\s+moment/i,
    /^access\s+denied/i,
    /^attention\s+required/i,
    /^verifique\s+se\s+voc[êe]/i,
    /^erro\s+\d+/i,
    /^p[áa]gina\s+n[ãa]o\s+encontrada/i,
];

function isGarbageProductTitle(raw: string): boolean {
    const t = String(raw || "").trim();
    if (!t || t.length < 4) return true;
    return GARBAGE_TITLES.some((re) => re.test(t));
}

function decodeHtmlEntities(s: string): string {
    return String(s || "")
        .replace(/&amp;/g, "&")
        .replace(/&#x27;|&apos;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/\s+/g, " ")
        .trim();
}

function formatBrlPrice(val: number): string {
    return `R$ ${val.toFixed(2).replace(".", ",")}`;
}

function extractTitleFromSlugUrl(rawUrl: string): string | null {
    try {
        const u = new URL(rawUrl);
        const segs = u.pathname.split("/").filter(Boolean);
        // ML: /protetor-contra-surtos-eletricos-hrebos-ad-701-20a-bivolt/p/MLB56653886
        // ou /MLB-123456-ventilador-de-teto-led-_JM
        let candidate = "";
        for (const seg of segs) {
            if (/^(p|up|product|opaanlp|social|sec|item)$/i.test(seg)) continue;
            if (/^MLBU?\d{6,}$/i.test(seg)) continue;
            if (/^\d{4,}$/.test(seg)) continue;
            let cleaned = decodeURIComponent(seg)
                .replace(/^MLB-?\d+-/i, "")
                .replace(/-_JM$/i, "")
                .replace(/-i\.\d+\.\d+$/i, "")
                .replace(/[-_]+/g, " ")
                .trim();
            if (cleaned.length > candidate.length && cleaned.split(/\s+/).length >= 2) {
                candidate = cleaned;
            }
        }
        if (!candidate || candidate.length < 6) return null;
        const smallWords = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "por", "a", "o", "no", "na"]);
        return candidate
            .split(/\s+/)
            .map((w, idx) => {
                if (/^\d+[a-z]{1,3}$/i.test(w)) return w.toUpperCase(); // 20a -> 20A, 60w -> 60W
                if (/^[a-z]{1,3}\d+$/i.test(w)) return w.toUpperCase(); // ad701 -> AD701
                const low = w.toLowerCase();
                if (idx > 0 && smallWords.has(low)) return low;
                return low.charAt(0).toUpperCase() + low.slice(1);
            })
            .join(" ");
    } catch {
        return null;
    }
}

function extractAllMlIds(urls: string[]): { itemId: string | null; catalogId: string | null } {
    let itemId: string | null = null;
    let catalogId: string | null = null;

    for (const raw of urls) {
        if (!raw) continue;
        // wid=MLB5447877239 ou item_id=MLB... (inclusive dentro do #hash!)
        const widMatch = raw.match(/(?:[?&#]|^)(?:wid|item_id)=(MLB-?\d{6,16})/i);
        if (widMatch?.[1] && !itemId) {
            itemId = widMatch[1].replace(/-/g, "").toUpperCase();
        }
        // /MLB-1234567890-nome-_JM
        const itemPathMatch = raw.match(/(?:\/|^)(MLB-\d{6,16})(?:-|_JM|[/?#]|$)/i);
        if (itemPathMatch?.[1] && !itemId) {
            itemId = itemPathMatch[1].replace(/-/g, "").toUpperCase();
        }
        // /p/MLB56653886 ou /up/MLBU...
        const catMatch = raw.match(/\/(?:p|up)\/(MLBU?\d{6,16})(?:[/?#]|$)/i);
        if (catMatch?.[1] && !catalogId) {
            catalogId = catMatch[1].toUpperCase();
        }
        // Fallback genérico MLB...
        if (!itemId && !catalogId) {
            const anyMatch = raw.match(/\b(MLB\d{7,16})\b/i);
            if (anyMatch?.[1]) itemId = anyMatch[1].toUpperCase();
        }
    }
    return { itemId, catalogId };
}

function extractShopeeItemIdFromUrls(urls: string[], productId?: string | null): string | null {
    for (const raw of [productId || "", ...urls]) {
        const s = String(raw || "");
        const m1 = s.match(/i\.(\d+)\.(\d+)/i);
        if (m1?.[2]) return m1[2];
        const m2 = s.match(/\/(?:opaanlp|product)\/(\d+)\/(\d+)/i);
        if (m2?.[2]) return m2[2];
        const m3 = s.match(/(\d+)[.:/](\d{6,})/);
        if (m3?.[2]) return m3[2];
    }
    return null;
}

async function downloadImageAsDataUrl(url: string): Promise<string | null> {
    try {
        const imgRes = await fetch(url, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                Accept: "image/*,*/*;q=0.8",
            },
            signal: AbortSignal.timeout(8_000),
        });
        if (!imgRes.ok) return null;
        const contentType = (imgRes.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
        if (!contentType.startsWith("image/")) return null;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 500 || buf.length > 10 * 1024 * 1024) return null;
        return `data:${contentType};base64,${buf.toString("base64")}`;
    } catch {
        return null;
    }
}

/**
 * Busca automaticamente título, descrição/ficha técnica, preço, desconto e até 4 fotos HD
 * a partir de um link do Mercado Livre, Shopee ou página de produto.
 * Usa API oficial (Mercado Livre OAuth / Shopee GraphQL) + Cookie afiliado + JSON-LD + fallback de slug
 * (nunca retorna títulos de bloqueio como "Mercado Libre").
 */
export async function fetchProductMetadataForVideo(
    rawUrl: string,
    affiliateSettings?: StoredAffiliateSettings | null
): Promise<FetchedProductPreview | null> {
    const cleanUrl = (rawUrl || "").trim();
    if (!cleanUrl) return null;

    try {
        const validation = await validateAndResolveCandidateUrl(cleanUrl);
        const canonicalUrl = validation.canonicalProductUrl || validation.resolvedUrl || cleanUrl;
        const platform =
            validation.platform === "mercadolivre" || validation.platform === "shopee"
                ? validation.platform
                : /mercadoli[bv]re|meli\.la/i.test(cleanUrl)
                  ? "mercadolivre"
                  : /shopee|shp\.ee/i.test(cleanUrl)
                    ? "shopee"
                    : "other";

        const allCandidateUrls = [cleanUrl, validation.resolvedUrl || "", canonicalUrl];
        let title = "";
        let description: string | null = null;
        let priceNum: number | null = null;
        let originalPriceNum: number | null = null;
        let discountText: string | null = null;
        const imageUrls: string[] = [];
        const pushImg = (u?: string | null) => {
            if (!u || typeof u !== "string" || !u.startsWith("http")) return;
            const norm = decodeHtmlEntities(u)
                .replace(/^http:\/\//i, "https://")
                .replace(/-I\.jpg$/i, "-O.jpg");
            if (!imageUrls.includes(norm)) imageUrls.push(norm);
        };
        if (validation.hintImageUrl) pushImg(validation.hintImageUrl);

        const affEnv = resolveAffiliateEnv(affiliateSettings || null);

        // =====================================================================
        // CAMADA 1: API OFICIAL MERCADO LIVRE (OAuth Bearer quando configurado)
        // =====================================================================
        if (platform === "mercadolivre") {
            const { itemId, catalogId } = extractAllMlIds(allCandidateUrls);
            const mlHeaders: Record<string, string> = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                Accept: "application/json",
            };

            const mlClientId = String(
                affiliateSettings?.mercadolivre?.clientId || process.env.MERCADOLIVRE_CLIENT_ID || ""
            ).trim();
            const mlRawSecret =
                affiliateSettings?.mercadolivre?.clientSecret || process.env.MERCADOLIVRE_CLIENT_SECRET || "";
            const mlClientSecret = mlRawSecret ? decryptSecret(mlRawSecret).trim() : "";

            if (mlClientId && mlClientSecret) {
                const auth = await getMlAccessToken(mlClientId, mlClientSecret).catch(() => ({ token: null }));
                if (auth.token) mlHeaders.Authorization = `Bearer ${auth.token}`;
            }

            const attrSnippets: string[] = [];

            // 1A. Consulta /items/{itemId} (tem preço exato, desconto, fotos HD e atributos)
            if (itemId) {
                try {
                    const res = await fetch(`https://api.mercadolibre.com/items/${itemId}`, {
                        headers: mlHeaders,
                        signal: AbortSignal.timeout(7_000),
                    });
                    if (res.ok) {
                        const d: any = await res.json().catch(() => null);
                        if (d?.title && !isGarbageProductTitle(d.title)) title = String(d.title).trim();
                        if (Number(d?.price) > 0) priceNum = Number(d.price);
                        if (Number(d?.original_price) > 0) originalPriceNum = Number(d.original_price);
                        if (Array.isArray(d?.pictures)) {
                            for (const p of d.pictures.slice(0, 4)) {
                                pushImg(p?.secure_url || p?.url);
                            }
                        }
                        if (d?.secure_thumbnail || d?.thumbnail) pushImg(d.secure_thumbnail || d.thumbnail);
                        if (Array.isArray(d?.attributes)) {
                            const wanted = new Set(["BRAND", "MODEL", "VOLTAGE", "POWER", "MAX_CURRENT", "COLOR", "CAPACITY"]);
                            for (const a of d.attributes) {
                                if (wanted.has(String(a?.id || "")) && a?.value_name) {
                                    attrSnippets.push(`${a.name}: ${a.value_name}`);
                                }
                            }
                        }
                    }
                } catch {
                    // segue
                }

                // 1B. Descrição oficial do item
                try {
                    const descRes = await fetch(`https://api.mercadolibre.com/items/${itemId}/description`, {
                        headers: mlHeaders,
                        signal: AbortSignal.timeout(5_000),
                    });
                    if (descRes.ok) {
                        const dd: any = await descRes.json().catch(() => null);
                        const plain = String(dd?.plain_text || "").replace(/\s+/g, " ").trim();
                        if (plain.length > 20) description = plain.slice(0, 420);
                    }
                } catch {
                    // segue
                }
            }

            // 1C. Consulta /products/{catalogId} (catálogo oficial — tem nome, short_description, buy_box_winner.price, fotos HD)
            if (catalogId && (!title || !priceNum || !description || imageUrls.length < 2)) {
                try {
                    const res = await fetch(`https://api.mercadolibre.com/products/${catalogId}`, {
                        headers: mlHeaders,
                        signal: AbortSignal.timeout(7_000),
                    });
                    if (res.ok) {
                        const d: any = await res.json().catch(() => null);
                        if (!title && d?.name && !isGarbageProductTitle(d.name)) {
                            title = String(d.name).trim();
                        }
                        const bb = d?.buy_box_winner;
                        if (!priceNum && Number(bb?.price) > 0) priceNum = Number(bb.price);
                        if (!originalPriceNum && Number(bb?.original_price) > 0) {
                            originalPriceNum = Number(bb.original_price);
                        }
                        if (!description && d?.short_description?.content) {
                            description = String(d.short_description.content).replace(/\s+/g, " ").trim().slice(0, 420);
                        }
                        if (Array.isArray(d?.pictures)) {
                            for (const p of d.pictures.slice(0, 4)) {
                                pushImg(p?.url || p?.secure_url);
                            }
                        }
                        if (attrSnippets.length === 0 && Array.isArray(d?.attributes)) {
                            for (const a of d.attributes.slice(0, 6)) {
                                if (a?.name && a?.value_name) attrSnippets.push(`${a.name}: ${a.value_name}`);
                            }
                        }
                    }
                } catch {
                    // segue
                }
            }

            // 1D. Busca pelo catalog_product_id ou título para capturar preço caso ainda não tenha vindo
            if (!priceNum && (catalogId || title || extractTitleFromSlugUrl(canonicalUrl))) {
                const searchQ = catalogId
                    ? `https://api.mercadolibre.com/sites/MLB/search?catalog_product_id=${encodeURIComponent(catalogId)}&limit=3`
                    : `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(
                          (title || extractTitleFromSlugUrl(canonicalUrl) || "").slice(0, 60)
                      )}&limit=3`;
                try {
                    const sRes = await fetch(searchQ, {
                        headers: mlHeaders,
                        signal: AbortSignal.timeout(6_000),
                    });
                    if (sRes.ok) {
                        const sd: any = await sRes.json().catch(() => null);
                        const first = Array.isArray(sd?.results) ? sd.results[0] : null;
                        if (first) {
                            if (!title && first.title && !isGarbageProductTitle(first.title)) {
                                title = String(first.title).trim();
                            }
                            if (!priceNum && Number(first.price) > 0) priceNum = Number(first.price);
                            if (!originalPriceNum && Number(first.original_price) > 0) {
                                originalPriceNum = Number(first.original_price);
                            }
                            if (imageUrls.length === 0 && first.thumbnail) pushImg(first.thumbnail);
                        }
                    }
                } catch {
                    // segue
                }
            }

            if (!description && attrSnippets.length > 0) {
                description = `Principais características: ${attrSnippets.slice(0, 6).join(" • ")}.`;
            }
        }

        // =====================================================================
        // CAMADA 2: API OFICIAL GRAPHQL SHOPEE (productOfferV2)
        // =====================================================================
        if (platform === "shopee") {
            const appId = String(affEnv.SHOPEE_AFFILIATE_APP_ID || "").trim();
            const secret = String(affEnv.SHOPEE_AFFILIATE_SECRET || "").trim();
            const apiUrl =
                String(affEnv.SHOPEE_AFFILIATE_API_URL || "").trim() ||
                "https://open-api.affiliate.shopee.com.br/graphql";
            const shopeeItemId = extractShopeeItemIdFromUrls(allCandidateUrls, validation.productId);

            if (appId && secret && shopeeItemId && /^\d+$/.test(shopeeItemId)) {
                try {
                    const query = `query { productOfferV2(itemId: ${shopeeItemId}, limit: 1) { nodes { productName priceMin priceMax priceDiscountRate imageUrl shopName ratingStar sales } } }`;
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
                        signal: AbortSignal.timeout(7_000),
                    });
                    if (res.ok) {
                        const data: any = await res.json().catch(() => null);
                        const node = data?.data?.productOfferV2?.nodes?.[0];
                        if (node) {
                            if (node.productName && !isGarbageProductTitle(node.productName)) {
                                title = String(node.productName).trim();
                            }
                            if (Number(node.priceMin) > 0) priceNum = Number(node.priceMin);
                            if (Number(node.priceDiscountRate) > 0) {
                                discountText = `${Math.round(Number(node.priceDiscountRate))}% OFF`;
                            }
                            if (node.imageUrl) pushImg(node.imageUrl);
                            const parts: string[] = [];
                            if (node.shopName) parts.push(`Loja ${node.shopName}`);
                            if (Number(node.ratingStar) > 0) parts.push(`avaliação ${Number(node.ratingStar).toFixed(1)}★`);
                            if (Number(node.sales) > 0) parts.push(`${node.sales} vendas`);
                            if (parts.length > 0) {
                                description = `${title || "Produto em destaque"} (${parts.join(" • ")}).`;
                            }
                        }
                    }
                } catch {
                    // segue para HTML fallback
                }
            }
        }

        // =====================================================================
        // CAMADA 3: HTML + JSON-LD (com Cookie ML afiliado se configurado!)
        // =====================================================================
        if (!title || !priceNum || !description || imageUrls.length === 0) {
            try {
                const htmlHeaders: Record<string, string> = {
                    "User-Agent":
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
                    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "pt-BR,pt;q=0.9",
                };
                if (platform === "mercadolivre") {
                    const mlCookie = String(affEnv.MERCADOLIVRE_AFFILIATE_TOKEN || "").trim();
                    if (mlCookie && (mlCookie.includes("ssid=") || mlCookie.includes("orguserid=") || mlCookie.includes("="))) {
                        htmlHeaders.Cookie = mlCookie;
                    }
                }

                const pageRes = await fetch(canonicalUrl, {
                    headers: htmlHeaders,
                    redirect: "follow",
                    signal: AbortSignal.timeout(10_000),
                });
                const finalUrl = pageRes.url || canonicalUrl;
                const isAuthRedirect = /account-verification|login|signin/i.test(finalUrl);

                if (pageRes.ok && !isAuthRedirect) {
                    const html = (await pageRes.text()).slice(0, 260_000);

                    // 3A. JSON-LD "@type": "Product"
                    const ldMatches = html.matchAll(
                        /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
                    );
                    for (const m of ldMatches) {
                        try {
                            const parsed = JSON.parse(m[1]);
                            const items = Array.isArray(parsed) ? parsed : [parsed];
                            for (const obj of items) {
                                if (!obj || typeof obj !== "object") continue;
                                const t = String(obj["@type"] || "").toLowerCase();
                                if (t.includes("product")) {
                                    if (!title && obj.name && !isGarbageProductTitle(obj.name)) {
                                        title = decodeHtmlEntities(String(obj.name));
                                    }
                                    if (!description && obj.description) {
                                        const d = decodeHtmlEntities(String(obj.description));
                                        if (d.length > 15 && !isGarbageProductTitle(d)) {
                                            description = d.slice(0, 420);
                                        }
                                    }
                                    const offer = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers;
                                    const ldPrice = Number(String(offer?.price || offer?.lowPrice || "").replace(",", "."));
                                    if (!priceNum && Number.isFinite(ldPrice) && ldPrice > 0) {
                                        priceNum = ldPrice;
                                    }
                                    if (typeof obj.image === "string") pushImg(obj.image);
                                    else if (Array.isArray(obj.image)) {
                                        for (const img of obj.image.slice(0, 4)) {
                                            if (typeof img === "string") pushImg(img);
                                        }
                                    }
                                }
                            }
                        } catch {
                            // ignora JSON-LD inválido
                        }
                    }

                    // 3B. OpenGraph / Meta tags
                    if (!title) {
                        const ogTitle =
                            html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
                            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
                            html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
                            "";
                        const cleaned = decodeHtmlEntities(ogTitle)
                            .replace(/\s*[-|–]\s*(Mercado Livre|Mercado Libre|Shopee).*$/i, "")
                            .trim();
                        if (cleaned && !isGarbageProductTitle(cleaned)) {
                            title = cleaned;
                        }
                    }

                    if (!description) {
                        const ogDesc =
                            html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
                            html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
                            "";
                        const cleanedDesc = decodeHtmlEntities(ogDesc);
                        if (cleanedDesc.length > 20 && !isGarbageProductTitle(cleanedDesc)) {
                            description = cleanedDesc.slice(0, 420);
                        }
                    }

                    if (imageUrls.length === 0) {
                        const ogImg =
                            html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
                            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
                            null;
                        if (ogImg) pushImg(ogImg);
                        const mlImgs = html.match(/https:\/\/http2\.mlstatic\.com\/D_NQ_NP_[^"'\\\s<>]+\.(?:jpg|jpeg|webp)/gi) || [];
                        for (const u of mlImgs.slice(0, 4)) pushImg(u);
                    }

                    if (!priceNum) {
                        const priceMatch =
                            html.match(/itemprop=["']price["'][^>]+content=["'](\d+(?:[.,]\d{1,2})?)["']/i) ||
                            html.match(/property=["']product:price:amount["'][^>]+content=["'](\d+(?:[.,]\d{1,2})?)["']/i) ||
                            html.match(/"price"\s*:\s*(\d+(?:\.\d{1,2})?)/i);
                        if (priceMatch?.[1]) {
                            const numeric = Number(priceMatch[1].replace(",", "."));
                            if (Number.isFinite(numeric) && numeric > 0 && numeric < 100_000) {
                                priceNum = numeric;
                            }
                        }
                    }
                }
            } catch {
                // segue com o que já temos
            }
        }

        // =====================================================================
        // CAMADA 4: FALLBACK INTELIGENTE DE TÍTULO PELO SLUG DA URL (NUNCA "Mercado Libre")
        // =====================================================================
        if (!title || isGarbageProductTitle(title)) {
            const fromSlug =
                extractTitleFromSlugUrl(canonicalUrl) ||
                extractTitleFromSlugUrl(cleanUrl) ||
                "";
            title = fromSlug || "Produto em Oferta";
        }

        if (!discountText && priceNum && originalPriceNum && originalPriceNum > priceNum * 1.03) {
            const pct = Math.round(((originalPriceNum - priceNum) / originalPriceNum) * 100);
            if (pct >= 3 && pct <= 95) discountText = `${pct}% OFF`;
        }

        const priceText = priceNum && priceNum > 0 ? formatBrlPrice(priceNum) : null;

        if (!description && title && title !== "Produto em Oferta") {
            const loja = platform === "mercadolivre" ? "no Mercado Livre" : platform === "shopee" ? "na Shopee" : "na loja oficial";
            description = `Destaque os principais benefícios práticos de ${title}${
                priceText ? ` por ${priceText}` : ""
            }${discountText ? ` (${discountText})` : ""} disponível ${loja}, comparando o problema de não ter vs a praticidade de usar no dia a dia.`;
        }

        // Baixa até 4 fotos em base64 para embutir direto no vídeo
        const imagesBase64: string[] = [];
        for (const u of imageUrls.slice(0, 4)) {
            const b64 = await downloadImageAsDataUrl(u);
            if (b64) imagesBase64.push(b64);
        }

        return {
            title,
            description,
            imageBase64: imagesBase64[0] || null,
            imagesBase64,
            imageUrl: imageUrls[0] || null,
            priceText,
            discountText,
            platform,
            canonicalUrl,
        };
    } catch (err: any) {
        logger.warn("ViralVideo", `Falha ao extrair metadados do produto: ${err?.message || err}`);
        return null;
    }
}

function buildFallbackScript(params: {
    topicOrAngle: string;
    productTitle?: string | null;
    priceText?: string | null;
    discountText?: string | null;
    brand: ViralVideoBrandConfig;
    durationTarget: ViralVideoDurationTarget;
}): ViralVideoScript {
    const subject = (params.productTitle || params.topicOrAngle || "Oferta Imperdível").trim();
    const shortTitle = subject.slice(0, 60);
    const price = (params.priceText || "").trim();
    const discount = (params.discountText || "").trim();
    const cta = (params.brand.ctaText || "Link no Status →").trim();
    const isLong = params.durationTarget >= 55;

    const priceSentence = price
        ? `E o melhor: hoje ele está saindo por apenas ${price}${discount ? `, com ${discount}` : ""}.`
        : "E hoje está com uma condição especial que vale muito a pena conferir.";

    const narration = isLong
        ? `Você já parou para pensar em quanto tempo e dinheiro perde todos os dias sem resolver isso? Muita gente passa por esse problema em casa e acaba gastando muito mais do que precisava. A solução prática que está bombando agora é o ${shortTitle}. Ele foi feito para facilitar a sua rotina de verdade, com praticidade imediata, excelente acabamento e ótimo custo-benefício. Quem já comprou destaca a facilidade de usar no dia a dia e a diferença já nos primeiros minutos. ${priceSentence} Se você estava esperando o momento certo para garantir o seu com segurança e entrega rápida, a hora é agora. ${cta}!`
        : `Você ainda sofre com isso no dia a dia? Olha a solução que está viralizando agora: ${shortTitle}. Prático, eficiente e pensado para resolver seu problema em segundos sem complicação. ${priceSentence} Não deixa passar porque o estoque promocional acaba rápido. ${cta}!`;

    const scenes: ViralSceneSpec[] = [
        {
            index: 1,
            stepLabel: "01 / 06",
            badge: "ATENÇÃO",
            headline: "Pare de perder tempo!",
            subtext: params.topicOrAngle.slice(0, 72) || "Veja a solução que está bombando hoje",
            metric: "NOVO",
            metricLabel: "Em alta agora",
            visualType: "hook",
            sfx: "impact",
        },
        {
            index: 2,
            stepLabel: "02 / 06",
            badge: "O DESTAQUE",
            headline: shortTitle.slice(0, 42),
            subtext: "Praticidade real no seu dia a dia sem complicação",
            metric: discount || "TOP 1",
            metricLabel: "Mais procurado",
            visualType: "product",
            sfx: "whoosh",
        },
        {
            index: 3,
            stepLabel: "03 / 06",
            badge: "BENEFÍCIOS",
            headline: "Por que vale a pena?",
            subtext: "Três motivos que fazem toda diferença na prática",
            bullets: ["Fácil de usar no dia a dia", "Ótimo custo-benefício", "Qualidade aprovada"],
            visualType: "bullets",
            sfx: "pop",
        },
        {
            index: 4,
            stepLabel: "04 / 06",
            badge: "DESEMPENHO",
            headline: "Eficiência comprovada",
            subtext: "Economia de tempo e resultado imediato",
            metric: "98%",
            metricLabel: "Aprovação dos clientes",
            bullets: ["Praticidade", "Durabilidade", "Economia"],
            visualType: "gauges",
            sfx: "ping",
        },
        {
            index: 5,
            stepLabel: "05 / 06",
            badge: "CONDIÇÃO ESPECIAL",
            headline: price ? `Por apenas ${price}` : "Oferta por tempo limitado",
            subtext: discount ? `Economize ${discount} garantindo hoje` : "Estoque promocional sujeito a alteração",
            metric: price || "OFERTA",
            metricLabel: discount || "Melhor momento",
            visualType: "radar",
            sfx: "whoosh",
        },
        {
            index: 6,
            stepLabel: "06 / 06",
            badge: "GARANTA AGORA ✓",
            headline: cta,
            subtext: params.brand.ctaSubtext || "Clique no link e aproveite antes de acabar",
            metric: price || "APROVEITE",
            metricLabel: "Entrega rápida",
            visualType: "cta",
            sfx: "click",
        },
    ];

    const caption = `🔥 ${shortTitle}${price ? ` por apenas ${price}` : ""}${discount ? ` (${discount})` : ""}! Confira no vídeo e garanta o seu antes de acabar! 👇`;

    return {
        title: shortTitle,
        narration,
        caption,
        scenes,
    };
}

function normalizeScriptJson(raw: any, fallback: ViralVideoScript): ViralVideoScript {
    if (!raw || typeof raw !== "object") return fallback;
    const title = String(raw.title || fallback.title).trim().slice(0, 90);
    const narration = String(raw.narration || "").trim();
    const caption = String(raw.caption || fallback.caption).trim().slice(0, 320);

    if (narration.split(/\s+/).length < 30) {
        return fallback;
    }

    const validVisuals = new Set(["hook", "product", "bullets", "gauges", "radar", "conveyor", "cta"]);
    const validSfx = new Set(["impact", "whoosh", "pop", "ping", "click"]);
    const defaultVisualOrder: ViralSceneSpec["visualType"][] = [
        "hook",
        "product",
        "bullets",
        "gauges",
        "radar",
        "cta",
    ];
    const defaultSfxOrder: ViralSceneSpec["sfx"][] = ["impact", "whoosh", "pop", "ping", "whoosh", "click"];

    const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
    const scenes: ViralSceneSpec[] = [];
    for (let i = 0; i < 6; i++) {
        const s = rawScenes[i] || fallback.scenes[i];
        const fb = fallback.scenes[i];
        const vt = validVisuals.has(s?.visualType) ? s.visualType : defaultVisualOrder[i];
        const sfx = validSfx.has(s?.sfx) ? s.sfx : defaultSfxOrder[i];
        const bullets = Array.isArray(s?.bullets)
            ? s.bullets.map((b: any) => String(b || "").trim()).filter(Boolean).slice(0, 3)
            : fb.bullets;

        scenes.push({
            index: i + 1,
            stepLabel: `0${i + 1} / 06`,
            badge: String(s?.badge || fb.badge).trim().slice(0, 28),
            headline: String(s?.headline || fb.headline).trim().slice(0, 56),
            subtext: String(s?.subtext || fb.subtext).trim().slice(0, 105),
            metric: s?.metric ? String(s.metric).trim().slice(0, 24) : fb.metric,
            metricLabel: s?.metricLabel ? String(s.metricLabel).trim().slice(0, 36) : fb.metricLabel,
            bullets,
            visualType: i === 5 ? "cta" : vt,
            sfx,
            beforeTitle: s?.beforeTitle ? String(s.beforeTitle).trim().slice(0, 34) : undefined,
            beforeMetric: s?.beforeMetric ? String(s.beforeMetric).trim().slice(0, 24) : undefined,
            beforeStamp: s?.beforeStamp ? String(s.beforeStamp).trim().slice(0, 22) : undefined,
            afterTitle: s?.afterTitle ? String(s.afterTitle).trim().slice(0, 34) : undefined,
            afterMetric: s?.afterMetric ? String(s.afterMetric).trim().slice(0, 24) : undefined,
            afterBadge: s?.afterBadge ? String(s.afterBadge).trim().slice(0, 26) : undefined,
        });
    }

    return { title, narration, caption, scenes };
}

function extractJsonObject(text: string): any {
    const cleaned = text.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first === -1 || last === -1 || last <= first) return null;
    try {
        return JSON.parse(cleaned.slice(first, last + 1));
    } catch {
        return null;
    }
}

export async function generateViralVideoScript(params: {
    mode: ViralVideoMode;
    durationTarget: ViralVideoDurationTarget;
    topicOrAngle: string;
    productTitle?: string | null;
    priceText?: string | null;
    discountText?: string | null;
    brand: ViralVideoBrandConfig;
    customStyle?: ViralVideoCustomStyle | null;
    geminiApiKey?: string | null;
    groqApiKey?: string | null;
    openRouterApiKey?: string | null;
}): Promise<ViralVideoScript> {
    const fallback = buildFallbackScript(params);
    const wordRange = params.durationTarget >= 55 ? "155 a 185 palavras" : "95 a 120 palavras";
    const isProduct = Boolean(params.productTitle || params.priceText);
    const cs = params.customStyle;
    const styleDnaBlock = cs
        ? `\nESTILO CLONADO ATIVO ("${cs.name}") — REPRODUZA ESTE ESTILO COM FIDELIDADE:
- Tom e energia da narração: ${cs.narrationTone}
- Ritmo de fala alvo: ~${cs.pacingWpm} palavras/minuto
- Padrão de gancho (primeiros 3s): ${cs.hookPattern}
- Expressões / bordões característicos para usar naturalmente no texto: ${cs.signatureExpressions.join(", ")}
- Estilo de chamada para ação (CTA): ${cs.ctaStyle}`
        : "";

    const beforeAfterInstruction =
        params.mode === "before-after"
            ? `\nMODO "ANTES VS DEPOIS DARK PRO" ATIVO:
Para CADA uma das 6 cenas, inclua também os campos de contraste visual:
- "beforeTitle": título curto do lado ruim/ANTES (ex: "Sem automação", "Preço comum")
- "beforeMetric": número/estado ruim (ex: "0 vendas", "R$ 348", "0 de 5")
- "beforeStamp": carimbo vermelho curto de impacto (ex: "CARO?", "NINGUÉM VIU", "PERDEU TEMPO")
- "afterTitle": título curto do lado bom/DEPOIS (ex: "Com MarcFlow", "Oferta Hoje")
- "afterMetric": número/resultado forte (ex: "881", "R$ 49/mês", "5 de 5")
- "afterBadge": selo verde/amarelo curto vencedor (ex: "+1 VENDA", "ECONOMIA REAL", "✓ PRONTO")`
            : "";

    const systemPrompt = `Você é um roteirista especialista em vídeos curtos virais 9:16 (Reels, TikTok e WhatsApp Status) no estilo Infinite Canvas / World-Pan / Antes vs Depois Dark Pro em Português do Brasil.
REGRAS ESTRITAS:
1. Retorne APENAS um JSON válido (sem markdown, sem comentários) no formato exato solicitado.
2. A narração ("narration") deve ter entre ${wordRange}, em PT-BR natural, conversacional, sem emojis e sem links, ritmo envolvente.
3. Comece com um GANCHO FORTE nos primeiros 3 segundos (uma dor real, curiosidade ou alerta).
4. ${params.priceText ? `OBRIGATÓRIO: fale o preço "${params.priceText}" na narração de forma natural (e destaque no card da cena 5 e cena 6).` : "Foque em benefícios práticos e desejáveis."}
5. ${params.discountText ? `Destaque também o desconto "${params.discountText}".` : ""}
6. Termine a narração com uma chamada direta para "${params.brand.ctaText}".
7. Crie EXATAMENTE 6 cenas ("scenes") que acompanham a ordem da narração, com headlines bem curtos (3 a 6 palavras) que ficam lindos na tela do celular.${beforeAfterInstruction}${styleDnaBlock}`;

    const userPrompt = `Crie o roteiro JSON para um vídeo viral (${params.mode}, duração alvo ${params.durationTarget}s):
- Tipo: ${isProduct ? "Vídeo de venda de produto / afiliado" : "Vídeo informativo / viral"}
- Produto / Tema: ${params.productTitle || params.topicOrAngle}
- Ângulo / Contexto do usuário: ${params.topicOrAngle}
- Preço: ${params.priceText || "não informado"}
- Desconto / Condição: ${params.discountText || "não informado"}
- CTA final: ${params.brand.ctaText}

Formato JSON exato:
{
  "title": "Título curto (até 55 chars)",
  "narration": "Texto falado completo em PT-BR (${wordRange}, sem emojis, sem asteriscos)",
  "caption": "Legenda curta persuasiva com 2 emojis para WhatsApp Status/Reels (sem URL)",
  "scenes": [
    {
      "badge": "SELO CURTO (ex: O PROBLEMA)",
      "headline": "Título curto (3-6 palavras)",
      "subtext": "Complemento curto (até 12 palavras)",
      "metric": "Número ou destaque curto (ex: 98% ou R$ 57,97)",
      "metricLabel": "Legenda do destaque",
      "bullets": ["Ponto 1 curto", "Ponto 2 curto", "Ponto 3 curto"],
      "visualType": "hook|product|bullets|gauges|radar|conveyor|cta",
      "sfx": "impact|whoosh|pop|ping|click"
    }
  ]
}
Garanta que "scenes" tenha exatamente 6 itens, com cena 1 = "hook", cena 2 = "${isProduct ? "product" : "bullets"}", cena 6 = "cta".`;

    // 1. Tenta Groq Llama 3.3 70B (ultrarrápido e gratuito)
    const groqKey = (params.groqApiKey || process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
        try {
            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${groqKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    model: "llama-3.3-70b-versatile",
                    temperature: 0.7,
                    response_format: { type: "json_object" },
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userPrompt },
                    ],
                }),
                signal: AbortSignal.timeout(25_000),
            });
            if (res.ok) {
                const data = await res.json();
                const content = data?.choices?.[0]?.message?.content || "";
                const parsed = extractJsonObject(content);
                if (parsed) {
                    logger.info("ViralVideo", "Roteiro viral gerado via Groq Llama 3.3 70B");
                    return normalizeScriptJson(parsed, fallback);
                }
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Groq roteiro falhou: ${err?.message?.slice(0, 80)}`);
        }
    }

    // 2. Tenta Gemini Flash
    const geminiKey = (params.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
    if (geminiKey && !geminiKey.startsWith("sk-")) {
        try {
            const ai = new GoogleGenAI({ apiKey: geminiKey });
            const res = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: `${systemPrompt}\n\n${userPrompt}`,
                config: { responseMimeType: "application/json" },
            });
            const parsed = extractJsonObject(res.text || "");
            if (parsed) {
                logger.info("ViralVideo", "Roteiro viral gerado via Gemini 2.5 Flash");
                return normalizeScriptJson(parsed, fallback);
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Gemini roteiro falhou: ${err?.message?.slice(0, 80)}`);
        }
    }

    // 3. Tenta OpenRouter
    const orKey = (params.openRouterApiKey || process.env.OPENROUTER_API_KEY || "").trim();
    if (orKey) {
        try {
            const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${orKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    model: "google/gemini-2.5-flash-lite",
                    temperature: 0.7,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userPrompt },
                    ],
                }),
                signal: AbortSignal.timeout(25_000),
            });
            if (res.ok) {
                const data = await res.json();
                const content = data?.choices?.[0]?.message?.content || "";
                const parsed = extractJsonObject(content);
                if (parsed) {
                    logger.info("ViralVideo", "Roteiro viral gerado via OpenRouter");
                    return normalizeScriptJson(parsed, fallback);
                }
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `OpenRouter roteiro falhou: ${err?.message?.slice(0, 80)}`);
        }
    }

    logger.info("ViralVideo", "Usando roteiro estruturado padrão (fallback local)");
    return fallback;
}
