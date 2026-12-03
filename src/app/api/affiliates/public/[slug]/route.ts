import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
    convertPublicAffiliateUrl,
    defaultPortalRateLimiter,
    extractClientIp,
    getPlatformIntegrationStatus,
    issuePortalChallengeToken,
    maskClientIpForLgpd,
    resolveAffiliateEnv,
    sanitizePortalSlug,
    StoredAffiliateSettings,
    verifyOptionalAccessPin,
    verifyPortalChallengeToken,
} from "@/modules/affiliate";

const SECURITY_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ slug: string }> }
) {
    try {
        const { slug: rawSlug } = await params;
        const slug = sanitizePortalSlug(rawSlug);
        if (!slug) {
            return NextResponse.json(
                { status: false, message: "Site não encontrado." },
                { status: 404, headers: SECURITY_HEADERS }
            );
        }

        const portal = await prisma.affiliatePortal.findUnique({
            where: { slug },
        });

        if (!portal || !portal.isActive) {
            return NextResponse.json(
                { status: false, message: "Este gerador de links não está disponível." },
                { status: 404, headers: SECURITY_HEADERS }
            );
        }

        const session = await prisma.session.findUnique({
            where: { sessionId: portal.sessionId },
            select: { config: true },
        });

        const stored = ((session?.config as any)?.affiliate as StoredAffiliateSettings) || null;
        const effectiveEnv = resolveAffiliateEnv(stored, process.env);
        const shopee = getPlatformIntegrationStatus("shopee", effectiveEnv);
        const ml = getPlatformIntegrationStatus("mercadolivre", effectiveEnv);

        const challengeToken = issuePortalChallengeToken(portal.slug);

        return NextResponse.json(
            {
                status: true,
                data: {
                    slug: portal.slug,
                    title: portal.title,
                    subtitle: portal.subtitle,
                    themeColor: portal.themeColor,
                    requiresPin: Boolean(portal.accessPin && portal.accessPin.trim()),
                    rateLimitPerMin: portal.rateLimitPerMin,
                    platforms: {
                        mercadolivre: ml.enabled && ml.configured,
                        shopee: shopee.enabled && shopee.configured,
                    },
                    challengeToken,
                },
            },
            { status: 200, headers: SECURITY_HEADERS }
        );
    } catch (error) {
        console.error("GET /api/affiliates/public/[slug] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro interno ao carregar site." },
            { status: 500, headers: SECURITY_HEADERS }
        );
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ slug: string }> }
) {
    try {
        const { slug: rawSlug } = await params;
        const slug = sanitizePortalSlug(rawSlug);
        if (!slug) {
            return NextResponse.json(
                { status: false, message: "Site inválido." },
                { status: 404, headers: SECURITY_HEADERS }
            );
        }

        const portal = await prisma.affiliatePortal.findUnique({
            where: { slug },
        });
        if (!portal || !portal.isActive) {
            return NextResponse.json(
                { status: false, message: "Este site de conversão está desativado ou não existe." },
                { status: 404, headers: SECURITY_HEADERS }
            );
        }

        const clientIp = extractClientIp(req.headers);
        const maskedIp = maskClientIpForLgpd(clientIp);

        // Rate limit por minuto (por slug + IP) e teto horário global por IP
        const minuteCheck = defaultPortalRateLimiter.check(
            `portal:${portal.slug}:${clientIp}`,
            portal.rateLimitPerMin || 12,
            60_000
        );
        if (!minuteCheck.allowed) {
            return NextResponse.json(
                {
                    status: false,
                    message: `Muitas requisições seguidas. Aguarde ${minuteCheck.retryAfterSec}s e tente novamente.`,
                },
                {
                    status: 429,
                    headers: {
                        ...SECURITY_HEADERS,
                        "Retry-After": String(minuteCheck.retryAfterSec),
                    },
                }
            );
        }

        const hourCheck = defaultPortalRateLimiter.check(`portal-hour:${clientIp}`, 80, 60 * 60_000);
        if (!hourCheck.allowed) {
            return NextResponse.json(
                {
                    status: false,
                    message: "Limite horário de conversões atingido neste dispositivo. Tente mais tarde.",
                },
                {
                    status: 429,
                    headers: {
                        ...SECURITY_HEADERS,
                        "Retry-After": String(hourCheck.retryAfterSec),
                    },
                }
            );
        }

        const body = await req.json().catch(() => null);
        if (!body || typeof body !== "object") {
            return NextResponse.json(
                { status: false, message: "Requisição inválida." },
                { status: 400, headers: SECURITY_HEADERS }
            );
        }

        // Honeypot anti-bot
        if (typeof body._hp === "string" && body._hp.trim().length > 0) {
            return NextResponse.json(
                { status: false, message: "Requisição rejeitada pela proteção anti-spam." },
                { status: 403, headers: SECURITY_HEADERS }
            );
        }

        // Proof-of-session token curto (anti-CSRF / anti-POST cego)
        if (!verifyPortalChallengeToken(body.challengeToken, portal.slug)) {
            return NextResponse.json(
                {
                    status: false,
                    code: "TOKEN_EXPIRED",
                    message: "Sessão expirada. Atualize a página e tente novamente.",
                },
                { status: 403, headers: SECURITY_HEADERS }
            );
        }

        // PIN opcional de acesso VIP
        if (!verifyOptionalAccessPin(portal.accessPin, body.accessPin)) {
            return NextResponse.json(
                { status: false, code: "INVALID_PIN", message: "PIN de acesso incorreto." },
                { status: 403, headers: SECURITY_HEADERS }
            );
        }

        const session = await prisma.session.findUnique({
            where: { sessionId: portal.sessionId },
            select: { config: true },
        });
        const stored = ((session?.config as any)?.affiliate as StoredAffiliateSettings) || null;

        const result = await convertPublicAffiliateUrl(String(body.url || ""), {
            settings: stored,
            sessionIdForLog: portal.sessionId,
            maskedIp,
        });

        // Renova challenge token para permitir múltiplas conversões na mesma aba com segurança
        const nextChallengeToken = issuePortalChallengeToken(portal.slug);

        return NextResponse.json(
            {
                status: result.ok,
                message: result.message,
                data: {
                    ...(result.ok
                        ? {
                              platform: result.platform,
                              productId: result.productId,
                              originalUrl: result.originalUrl,
                              canonicalProductUrl: result.canonicalProductUrl,
                              affiliateUrl: result.affiliateUrl,
                          }
                        : { errorCode: result.errorCode }),
                    challengeToken: nextChallengeToken,
                },
            },
            { status: result.httpStatus, headers: SECURITY_HEADERS }
        );
    } catch (error) {
        console.error("POST /api/affiliates/public/[slug] error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao processar o link." },
            { status: 500, headers: SECURITY_HEADERS }
        );
    }
}
