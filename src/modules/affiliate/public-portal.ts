import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import {
    AffiliatePlatform,
    getPlatformIntegrationStatus,
    resolveAffiliateEnv,
    StoredAffiliateSettings,
} from "./config";
import {
    extractUrlsFromText,
    validateAndResolveCandidateUrl,
    ValidatorDependencies,
} from "./url-validator";
import {
    AffiliateGenerator,
    createMercadoLivreAffiliateGenerator,
    createShopeeAffiliateGenerator,
} from "./generators";
import { redactUrlForLog } from "./ssrf";

export interface RateLimitResult {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
}

/**
 * Limitador de taxa por janela deslizante em memória com teto rígido de chaves
 * para evitar exaustão de memória sob abuso no endpoint público.
 */
export class PublicRateLimiter {
    private hits = new Map<string, number[]>();
    private readonly maxKeys: number;

    constructor(maxKeys = 10_000) {
        this.maxKeys = maxKeys;
    }

    public check(
        key: string,
        maxRequests: number,
        windowMs: number,
        now = Date.now()
    ): RateLimitResult {
        const safeMax = Math.max(1, maxRequests);
        const cutoff = now - windowMs;

        let timestamps = this.hits.get(key) || [];
        timestamps = timestamps.filter((t) => t > cutoff);

        if (timestamps.length >= safeMax) {
            this.hits.set(key, timestamps);
            const oldestInWindow = timestamps[0] || now;
            const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
            return { allowed: false, remaining: 0, retryAfterSec };
        }

        if (!this.hits.has(key) && this.hits.size >= this.maxKeys) {
            for (const [k, list] of this.hits.entries()) {
                const active = list.filter((t) => t > cutoff);
                if (active.length === 0) {
                    this.hits.delete(k);
                }
                if (this.hits.size < this.maxKeys * 0.85) break;
            }
            if (this.hits.size >= this.maxKeys) {
                const firstKey = this.hits.keys().next().value;
                if (firstKey) this.hits.delete(firstKey);
            }
        }

        timestamps.push(now);
        this.hits.set(key, timestamps);
        return {
            allowed: true,
            remaining: Math.max(0, safeMax - timestamps.length),
            retryAfterSec: 0,
        };
    }

    public clear(): void {
        this.hits.clear();
    }
}

export const defaultPortalRateLimiter = new PublicRateLimiter();

function getPortalSigningSecret(): string {
    const secret = (
        process.env.AFFILIATE_PORTAL_SECRET ||
        process.env.NEXTAUTH_SECRET ||
        process.env.AUTH_SECRET ||
        ""
    ).trim();
    if (!secret) {
        if (process.env.NODE_ENV === "production") {
            throw new Error("AFFILIATE_PORTAL_SECRET or AUTH_SECRET must be set in production.");
        }
        return "dev-only-affiliate-signing-secret";
    }
    return secret;
}

export function issuePortalChallengeToken(
    slug: string,
    ttlSeconds = 15 * 60,
    nowMs = Date.now(),
    secret = getPortalSigningSecret()
): string {
    const exp = nowMs + ttlSeconds * 1000;
    const payload = Buffer.from(JSON.stringify({ slug, exp }), "utf8").toString("base64url");
    const sig = crypto.createHmac("sha256", secret).update(payload, "utf8").digest("base64url");
    return `${payload}.${sig}`;
}

export function verifyPortalChallengeToken(
    token: string | null | undefined,
    expectedSlug: string,
    nowMs = Date.now(),
    secret = getPortalSigningSecret()
): boolean {
    if (!token || typeof token !== "string") return false;
    const dotIdx = token.indexOf(".");
    if (dotIdx <= 0) return false;

    const payload = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    if (!payload || !sig) return false;

    const expectedSig = crypto
        .createHmac("sha256", secret)
        .update(payload, "utf8")
        .digest("base64url");

    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return false;
    }

    try {
        const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
            slug?: string;
            exp?: number;
        };
        if (parsed.slug !== expectedSlug) return false;
        if (typeof parsed.exp !== "number" || parsed.exp < nowMs) return false;
        return true;
    } catch {
        return false;
    }
}

export function verifyOptionalAccessPin(
    expectedPin: string | null | undefined,
    providedPin: string | null | undefined
): boolean {
    const cleanExpected = (expectedPin || "").trim();
    if (!cleanExpected) return true;
    const cleanProvided = (providedPin || "").trim();
    if (!cleanProvided) return false;

    const hashA = crypto.createHash("sha256").update(cleanExpected, "utf8").digest();
    const hashB = crypto.createHash("sha256").update(cleanProvided, "utf8").digest();
    return crypto.timingSafeEqual(hashA, hashB);
}

export function extractClientIp(headers: Pick<Headers, "get">): string {
    const xff = headers.get("x-forwarded-for");
    if (xff) {
        const first = xff.split(",")[0]?.trim();
        if (first) return first;
    }
    const realIp = headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    return "unknown";
}

export function maskClientIpForLgpd(ip: string): string {
    const trimmed = String(ip || "unknown").trim();
    if (trimmed.includes(".")) {
        const parts = trimmed.split(".");
        if (parts.length === 4) {
            return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
        }
    }
    if (trimmed.includes(":")) {
        const parts = trimmed.split(":");
        return `${parts.slice(0, 3).join(":")}:x`;
    }
    return "web";
}

export function sanitizePortalSlug(raw: string): string {
    return String(raw || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
}

export interface PublicConvertResult {
    ok: boolean;
    httpStatus: number;
    platform?: AffiliatePlatform;
    productId?: string;
    originalUrl?: string;
    canonicalProductUrl?: string;
    affiliateUrl?: string;
    errorCode?:
        | "empty_url"
        | "too_long"
        | "multiple_urls"
        | "invalid_or_untrusted_url"
        | "non_product_url"
        | "platform_unavailable"
        | "generation_failed";
    message: string;
}

export interface PublicConvertDeps extends ValidatorDependencies {
    settings?: StoredAffiliateSettings | null;
    env?: Record<string, string | undefined>;
    generators?: Partial<Record<AffiliatePlatform, AffiliateGenerator>>;
    sessionIdForLog?: string;
    maskedIp?: string;
    skipDbLog?: boolean;
}

export async function convertPublicAffiliateUrl(
    rawInput: string,
    deps: PublicConvertDeps = {}
): Promise<PublicConvertResult> {
    const trimmed = String(rawInput || "").trim();
    if (!trimmed) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: "empty_url",
            message: "Cole o link de um produto do Mercado Livre ou Shopee.",
        };
    }

    if (trimmed.length > 1024) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: "too_long",
            message: "O link informado excede o tamanho máximo permitido (1024 caracteres).",
        };
    }

    const extracted = extractUrlsFromText(trimmed);
    if (extracted.length > 1) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: "multiple_urls",
            message: "Cole apenas 1 link de produto por vez.",
        };
    }

    const candidateUrl = extracted[0] || trimmed;
    const validation = await validateAndResolveCandidateUrl(candidateUrl, {
        fetchFn: deps.fetchFn,
        dnsLookupFn: deps.dnsLookupFn,
        allowlist: deps.allowlist,
    });

    if (
        validation.kind === "invalid_url" ||
        (validation.platform !== "mercadolivre" && validation.platform !== "shopee")
    ) {
        logger.warn(
            "AffiliatePortal",
            `Link público bloqueado (${validation.reason || "invalid"}): ${redactUrlForLog(candidateUrl)}`
        );
        return {
            ok: false,
            httpStatus: 400,
            errorCode: "invalid_or_untrusted_url",
            message:
                "Link inválido ou não permitido. Por segurança, aceitamos apenas links oficiais do Mercado Livre e da Shopee.",
        };
    }

    const platform: AffiliatePlatform = validation.platform;
    const platformLabel = platform === "mercadolivre" ? "Mercado Livre" : "Shopee";

    if (validation.kind !== "product" || !validation.canonicalProductUrl || !validation.productId) {
        return {
            ok: false,
            httpStatus: 422,
            platform,
            errorCode: "non_product_url",
            message: `Esse link do ${platformLabel} aponta para loja, busca ou página geral. Cole o link direto de um produto.`,
        };
    }

    const effectiveEnv = resolveAffiliateEnv(deps.settings, deps.env || process.env);
    const status = getPlatformIntegrationStatus(platform, effectiveEnv);

    if (!deps.generators?.[platform] && (!status.enabled || !status.configured)) {
        return {
            ok: false,
            httpStatus: 503,
            platform,
            errorCode: "platform_unavailable",
            message: `A conversão de links para ${platformLabel} não está ativa neste site no momento.`,
        };
    }

    const generator =
        deps.generators?.[platform] ||
        (platform === "mercadolivre"
            ? createMercadoLivreAffiliateGenerator({ env: effectiveEnv, fetchFn: deps.fetchFn })
            : createShopeeAffiliateGenerator({ env: effectiveEnv, fetchFn: deps.fetchFn }));

    const generation = await generator.generate({
        platform,
        canonicalProductUrl: validation.canonicalProductUrl,
        productId: validation.productId,
    });

    if (!generation.ok || !generation.affiliateUrl) {
        if (!deps.skipDbLog && deps.sessionIdForLog) {
            await prisma.affiliateConversion
                .create({
                    data: {
                        sessionId: deps.sessionIdForLog,
                        platform,
                        originalUrl: validation.originalUrl,
                        affiliateUrl: "",
                        productId: validation.productId,
                        senderJid: `web:${deps.maskedIp || "public"}`,
                        status: "error",
                        errorMessage: generation.reason || "generation_failed",
                    },
                })
                .catch(() => {});
        }

        return {
            ok: false,
            httpStatus: 502,
            platform,
            errorCode: "generation_failed",
            message: `Não foi possível gerar o link de afiliado do ${platformLabel} para este produto no momento.`,
        };
    }

    if (!deps.skipDbLog && deps.sessionIdForLog) {
        await prisma.affiliateConversion
            .create({
                data: {
                    sessionId: deps.sessionIdForLog,
                    platform,
                    originalUrl: validation.originalUrl,
                    affiliateUrl: generation.affiliateUrl,
                    productId: validation.productId,
                    senderJid: `web:${deps.maskedIp || "public"}`,
                    status: "success",
                },
            })
            .catch(() => {});
    }

    return {
        ok: true,
        httpStatus: 200,
        platform,
        productId: validation.productId,
        originalUrl: validation.originalUrl,
        canonicalProductUrl: validation.canonicalProductUrl,
        affiliateUrl: generation.affiliateUrl,
        message: "Link de afiliado gerado com sucesso!",
    };
}
