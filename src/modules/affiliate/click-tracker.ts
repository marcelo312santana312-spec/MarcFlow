import crypto from "crypto";
import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

const TZ = "America/Sao_Paulo";
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";

function generateShortCode(length = 7): string {
    const bytes = crypto.randomBytes(length);
    let out = "";
    for (let i = 0; i < length; i++) {
        out += ALPHABET[bytes[i] % ALPHABET.length];
    }
    return out;
}

export function getPublicAppBaseUrl(): string {
    const raw =
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXTAUTH_URL ||
        process.env.APP_URL ||
        "https://marcflow.marctech.me";
    return raw.replace(/\/+$/, "");
}

export interface CreateTrackedLinkParams {
    sessionId: string;
    platform: "shopee" | "mercadolivre";
    title: string;
    category?: string | null;
    affiliateUrl: string;
    imageUrl?: string | null;
    price?: number | null;
    originalPrice?: number | null;
    discountPercent?: number | null;
    source?: "hunter" | "mirror" | "manual";
}

/**
 * Cria um link curto rastreável `/go/<code>` que redireciona 302 para o link oficial de afiliado
 * (mantendo 100% da comissão) e contabiliza cliques por oferta e por horário do dia.
 */
export async function createTrackedAffiliateLink(
    params: CreateTrackedLinkParams
): Promise<{ code: string; trackedUrl: string } | null> {
    try {
        const cleanTitle = (params.title || "Oferta").replace(/\*/g, "").trim().slice(0, 215);
        for (let attempt = 0; attempt < 4; attempt++) {
            const code = generateShortCode(7);
            try {
                await prisma.affiliateShortLink.create({
                    data: {
                        code,
                        sessionId: params.sessionId,
                        platform: params.platform,
                        title: cleanTitle,
                        category: params.category ? params.category.slice(0, 80) : null,
                        affiliateUrl: params.affiliateUrl,
                        imageUrl: params.imageUrl || null,
                        price: typeof params.price === "number" && params.price > 0 ? params.price : null,
                        originalPrice:
                            typeof params.originalPrice === "number" && params.originalPrice > 0
                                ? params.originalPrice
                                : null,
                        discountPercent:
                            typeof params.discountPercent === "number" && params.discountPercent > 0
                                ? Math.round(params.discountPercent)
                                : null,
                        source: params.source || "hunter",
                    },
                });
                return {
                    code,
                    trackedUrl: `${getPublicAppBaseUrl()}/go/${code}`,
                };
            } catch (err: any) {
                if (err?.code === "P2002") continue; // colisão rara de código
                throw err;
            }
        }
        return null;
    } catch (err: any) {
        logger.warn("ClickTracker", `Falha ao criar link rastreável: ${err?.message || err}`);
        return null;
    }
}

const BOT_UA_REGEX =
    /(whatsapp|facebookexternalhit|facebot|telegrambot|twitterbot|discordbot|slackbot|googlebot|bingbot|linkedinbot|pinterest|crawler|spider|preview)/i;

export function isPreviewBotUserAgent(ua: string | null | undefined): boolean {
    if (!ua) return false;
    return BOT_UA_REGEX.test(ua);
}

export async function recordShortLinkClick(code: string, userAgent?: string | null): Promise<string | null> {
    const link = await prisma.affiliateShortLink.findUnique({
        where: { code },
        select: { id: true, affiliateUrl: true, hourlyClicks: true },
    });
    if (!link) return null;

    if (!isPreviewBotUserAgent(userAgent)) {
        const hourKey = moment().tz(TZ).format("HH");
        const currentHourly =
            link.hourlyClicks && typeof link.hourlyClicks === "object" && !Array.isArray(link.hourlyClicks)
                ? { ...(link.hourlyClicks as Record<string, number>) }
                : {};
        currentHourly[hourKey] = (Number(currentHourly[hourKey]) || 0) + 1;

        await prisma.affiliateShortLink
            .update({
                where: { id: link.id },
                data: {
                    clicks: { increment: 1 },
                    hourlyClicks: currentHourly,
                    lastClickAt: new Date(),
                },
            })
            .catch(() => {});
    }

    return link.affiliateUrl;
}
