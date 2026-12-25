/**
 * Configuração centralizada do módulo de Afiliados (Mercado Livre e Shopee).
 *
 * COMO ATUALIZAR A ALLOWLIST DE DOMÍNIOS:
 * - Adicione apenas domínios oficiais confirmados de cada plataforma em lowercase.
 * - Domínios onde páginas finais de produto são hospedadas devem ir em `productHosts`.
 * - Domínios oficiais usados exclusivamente para links curtos/redirecionamento devem ir em `shortenerHosts`.
 * - Nunca adicione domínios genéricos de encurtadores de terceiros (ex.: bit.ly, tinyurl.com).
 */

import { loadEnvConfig } from "@next/env";
import { decryptSecret } from "@/lib/crypto-secrets";

export type AffiliatePlatform = "mercadolivre" | "shopee";

export interface PlatformDomainConfig {
    /** Domínios oficiais onde páginas de produto ou navegação da plataforma residem */
    productHosts: readonly string[];
    /** Domínios oficiais de links curtos que redirecionam para productHosts */
    shortenerHosts: readonly string[];
}

export const AFFILIATE_DOMAIN_ALLOWLIST: Readonly<Record<AffiliatePlatform, PlatformDomainConfig>> = {
    mercadolivre: {
        productHosts: [
            "mercadolivre.com.br",
            "www.mercadolivre.com.br",
            "produto.mercadolivre.com.br",
            "lista.mercadolivre.com.br",
        ],
        shortenerHosts: [
            "mercadolivre.com",
            "www.mercadolivre.com",
            "meli.la",
        ],
    },
    shopee: {
        productHosts: [
            "shopee.com.br",
            "www.shopee.com.br",
        ],
        shortenerHosts: [
            "s.shopee.com.br",
            "shp.ee",
            "br.shp.ee",
        ],
    },
};

export const AFFILIATE_LIMITS = {
    /** Número máximo de redirecionamentos seguidos ao resolver um link curto */
    MAX_REDIRECTS: 5,
    /** Timeout por requisição de resolução de redirecionamento (ms) */
    RESOLVE_TIMEOUT_MS: 5000,
    /** Tamanho máximo de leitura de corpo caso necessário (bytes) */
    MAX_RESPONSE_BYTES: 32 * 1024,
    /** Quantidade máxima de URLs processadas por mensagem recebida */
    MAX_URLS_PER_MESSAGE: 5,
    /** Tamanho máximo aceito para o texto de uma mensagem recebida (caracteres) */
    MAX_MESSAGE_LENGTH: 4096,
    /** Timeout para chamada à API geradora de link de afiliado (ms) */
    GENERATOR_TIMEOUT_MS: 20000,
    /** Quantidade máxima de tentativas na API de afiliados para falhas transitórias */
    GENERATOR_MAX_RETRIES: 2,
    /** TTL de idempotência para IDs de mensagens processadas (ms) */
    IDEMPOTENCY_TTL_MS: 24 * 60 * 60 * 1000,
    /** Quantidade máxima de chaves em memória no cache de idempotência */
    IDEMPOTENCY_MAX_ENTRIES: 5000,
} as const;

export interface PlatformIntegrationStatus {
    platform: AffiliatePlatform;
    enabled: boolean;
    configured: boolean;
    missingEnvVars: string[];
}

export interface AffiliateReplyTemplates {
    singleSuccess: string;
    multiHeader: string;
    multiItem: string;
    nonProductUrl: string;
    invalidUrl: string;
    unavailablePlatform: string;
    replyWhenUnavailable: boolean;
}

export const DEFAULT_AFFILIATE_TEMPLATES: AffiliateReplyTemplates = {
    singleSuccess: "Aqui está o link do produto ({plataforma}):\n{link}",
    multiHeader: "",
    multiItem: "{indice}. {plataforma} ({id}): {link}",
    nonProductUrl:
        "O link enviado do {plataforma} aponta para um perfil, busca ou página geral. Por favor, envie a URL direta da página do produto.",
    invalidUrl:
        "Não foi possível validar o link enviado. Por favor, envie uma URL oficial direta da página do produto.",
    unavailablePlatform:
        "Não foi possível gerar o link de afiliado para {plataforma} no momento.",
    replyWhenUnavailable: true,
};

import { parseKeywordList } from "./categories";

export interface AffiliateGroupMirrorSettings {
    enabled: boolean;
    sourceGroupJids: string[];
    targetGroupJids: string[];
    maxPerDay: number;
    minIntervalMinutes: number;
    startHour: string;
    endHour: string;
    footerText: string;
    onlyWithMedia: boolean;
    categories: string[];
    includeKeywords: string[];
    excludeKeywords: string[];
    useAiCopy: boolean;
    trackClicks: boolean;
}

export const DEFAULT_GROUP_MIRROR_SETTINGS: AffiliateGroupMirrorSettings = {
    enabled: false,
    sourceGroupJids: [],
    targetGroupJids: [],
    maxPerDay: 10,
    minIntervalMinutes: 30,
    startHour: "08:00",
    endHour: "22:00",
    footerText: "",
    onlyWithMedia: false,
    categories: [],
    includeKeywords: [],
    excludeKeywords: [],
    useAiCopy: false,
    trackClicks: true,
};

export interface ShopeeOfferHunterSettings {
    enabled: boolean;
    targetGroupJids: string[];
    categories: string[];
    includeKeywords: string[];
    excludeKeywords: string[];
    scheduleTimes: string[];
    minDiscountPercent: number;
    minRating: number;
    minSales: number;
    sortBy: "sales" | "commission";
    useAiCopy: boolean;
    trackClicks: boolean;
    footerText: string;
}

export const DEFAULT_SHOPEE_HUNTER_SETTINGS: ShopeeOfferHunterSettings = {
    enabled: false,
    targetGroupJids: [],
    categories: [],
    includeKeywords: [],
    excludeKeywords: [],
    scheduleTimes: ["08:30", "09:45", "11:00", "12:15", "13:30", "15:00", "16:30", "18:00", "19:30", "21:00"],
    minDiscountPercent: 15,
    minRating: 4.5,
    minSales: 50,
    sortBy: "sales",
    useAiCopy: false,
    trackClicks: true,
    footerText: "",
};

function sanitizeGroupJids(arr: unknown): string[] {
    return Array.isArray(arr)
        ? Array.from(new Set(arr.map((j) => String(j || "").trim()).filter((j) => j.endsWith("@g.us"))))
        : [];
}

function sanitizeCategories(arr: unknown): string[] {
    return Array.isArray(arr)
        ? Array.from(new Set(arr.map((c) => String(c || "").trim().toLowerCase()).filter((c) => c && c !== "all")))
        : [];
}

export function resolveGroupMirrorSettings(
    stored?: StoredAffiliateSettings | null
): AffiliateGroupMirrorSettings {
    const raw = stored?.groupMirror;
    const hhmm = (v: unknown, fallback: string) =>
        typeof v === "string" && /^([01]\d|2[0-3]):([0-5]\d)$/.test(v.trim()) ? v.trim() : fallback;

    return {
        enabled: Boolean(raw?.enabled),
        sourceGroupJids: sanitizeGroupJids(raw?.sourceGroupJids),
        targetGroupJids: sanitizeGroupJids(raw?.targetGroupJids),
        maxPerDay: Math.min(100, Math.max(1, Number(raw?.maxPerDay) || DEFAULT_GROUP_MIRROR_SETTINGS.maxPerDay)),
        minIntervalMinutes: Math.min(
            360,
            Math.max(0, Number(raw?.minIntervalMinutes ?? DEFAULT_GROUP_MIRROR_SETTINGS.minIntervalMinutes))
        ),
        startHour: hhmm(raw?.startHour, DEFAULT_GROUP_MIRROR_SETTINGS.startHour),
        endHour: hhmm(raw?.endHour, DEFAULT_GROUP_MIRROR_SETTINGS.endHour),
        footerText: typeof raw?.footerText === "string" ? raw.footerText.slice(0, 500) : "",
        onlyWithMedia: Boolean(raw?.onlyWithMedia),
        categories: sanitizeCategories(raw?.categories),
        includeKeywords: parseKeywordList(raw?.includeKeywords),
        excludeKeywords: parseKeywordList(raw?.excludeKeywords),
        useAiCopy: Boolean(raw?.useAiCopy),
        trackClicks: raw?.trackClicks !== undefined ? Boolean(raw.trackClicks) : true,
    };
}

export function resolveShopeeHunterSettings(
    stored?: StoredAffiliateSettings | null
): ShopeeOfferHunterSettings {
    const raw = stored?.shopeeHunter;
    const rawTimes = Array.isArray(raw?.scheduleTimes)
        ? raw.scheduleTimes
              .map((t) => String(t || "").trim())
              .filter((t) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(t))
        : [];
    const scheduleTimes =
        rawTimes.length > 0
            ? Array.from(new Set(rawTimes)).sort()
            : DEFAULT_SHOPEE_HUNTER_SETTINGS.scheduleTimes;

    return {
        enabled: Boolean(raw?.enabled),
        targetGroupJids: sanitizeGroupJids(raw?.targetGroupJids),
        categories: sanitizeCategories(raw?.categories),
        includeKeywords: parseKeywordList(raw?.includeKeywords),
        excludeKeywords: parseKeywordList(raw?.excludeKeywords),
        scheduleTimes,
        minDiscountPercent: Math.min(90, Math.max(0, Number(raw?.minDiscountPercent ?? 15))),
        minRating: Math.min(5, Math.max(0, Number(raw?.minRating ?? DEFAULT_SHOPEE_HUNTER_SETTINGS.minRating))),
        minSales: Math.min(50000, Math.max(0, Number(raw?.minSales ?? DEFAULT_SHOPEE_HUNTER_SETTINGS.minSales))),
        sortBy: raw?.sortBy === "commission" ? "commission" : "sales",
        useAiCopy: Boolean(raw?.useAiCopy),
        trackClicks: raw?.trackClicks !== undefined ? Boolean(raw.trackClicks) : true,
        footerText: typeof raw?.footerText === "string" ? raw.footerText.slice(0, 500) : "",
    };
}

export interface MlOfferHunterSettings {
    enabled: boolean;
    targetGroupJids: string[];
    categories: string[];
    includeKeywords: string[];
    excludeKeywords: string[];
    scheduleTimes: string[];
    minDiscountPercent: number;
    onlyFreeShipping: boolean;
    minSoldQuantity: number;
    useAiCopy: boolean;
    trackClicks: boolean;
    footerText: string;
}

export const DEFAULT_ML_HUNTER_SETTINGS: MlOfferHunterSettings = {
    enabled: false,
    targetGroupJids: [],
    categories: [],
    includeKeywords: [],
    excludeKeywords: [],
    scheduleTimes: ["08:45", "10:15", "11:45", "13:15", "14:45", "16:15", "17:45", "19:15", "20:45", "21:30"],
    minDiscountPercent: 15,
    onlyFreeShipping: false,
    minSoldQuantity: 10,
    useAiCopy: false,
    trackClicks: true,
    footerText: "",
};

export function resolveMlHunterSettings(
    stored?: StoredAffiliateSettings | null
): MlOfferHunterSettings {
    const raw = stored?.mlHunter;
    const rawTimes = Array.isArray(raw?.scheduleTimes)
        ? raw.scheduleTimes
              .map((t) => String(t || "").trim())
              .filter((t) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(t))
        : [];
    const scheduleTimes =
        rawTimes.length > 0
            ? Array.from(new Set(rawTimes)).sort()
            : DEFAULT_ML_HUNTER_SETTINGS.scheduleTimes;

    return {
        enabled: Boolean(raw?.enabled),
        targetGroupJids: sanitizeGroupJids(raw?.targetGroupJids),
        categories: sanitizeCategories(raw?.categories),
        includeKeywords: parseKeywordList(raw?.includeKeywords),
        excludeKeywords: parseKeywordList(raw?.excludeKeywords),
        scheduleTimes,
        minDiscountPercent: Math.min(90, Math.max(0, Number(raw?.minDiscountPercent ?? 15))),
        onlyFreeShipping: Boolean(raw?.onlyFreeShipping),
        minSoldQuantity: Math.min(50000, Math.max(0, Number(raw?.minSoldQuantity ?? DEFAULT_ML_HUNTER_SETTINGS.minSoldQuantity))),
        useAiCopy: Boolean(raw?.useAiCopy),
        trackClicks: raw?.trackClicks !== undefined ? Boolean(raw.trackClicks) : true,
        footerText: typeof raw?.footerText === "string" ? raw.footerText.slice(0, 500) : "",
    };
}

export interface AffiliateGroupEngagementSettings {
    // Enquete semanal automática no WhatsApp
    pollEnabled: boolean;
    pollDayOfWeek: number; // 0=Dom .. 6=Sab
    pollHour: string; // HH:mm
    pollQuestion: string;
    pollOptions: string[];
    pollTargetGroupJids: string[];
    // Oferta Campeã do Dia no Status do WhatsApp (status@broadcast)
    statusEnabled: boolean;
    statusHour: string; // HH:mm
    statusCaptionPrefix: string;
}

export const DEFAULT_GROUP_ENGAGEMENT_SETTINGS: AffiliateGroupEngagementSettings = {
    pollEnabled: false,
    pollDayOfWeek: 1, // Segunda-feira
    pollHour: "10:00",
    pollQuestion: "🛍️ Qual categoria você quer ver MAIS ofertas essa semana?",
    pollOptions: [
        "💊 Farmácia & Beleza",
        "🏠 Casa & Cozinha",
        "📱 Eletrônicos & Tech",
        "🐾 Pet Shop",
        "👟 Moda & Esporte",
    ],
    pollTargetGroupJids: [],
    statusEnabled: false,
    statusHour: "18:30",
    statusCaptionPrefix: "🔥 ACHADO DO DIA! Aproveite antes que acabe:",
};

export function resolveGroupEngagementSettings(
    stored?: StoredAffiliateSettings | null
): AffiliateGroupEngagementSettings {
    const raw = stored?.groupEngagement;
    const hhmm = (v: unknown, fallback: string) =>
        typeof v === "string" && /^([01]\d|2[0-3]):([0-5]\d)$/.test(v.trim()) ? v.trim() : fallback;

    const rawOptions = Array.isArray(raw?.pollOptions)
        ? raw.pollOptions.map((o) => String(o || "").trim().slice(0, 80)).filter(Boolean)
        : [];
    const pollOptions =
        rawOptions.length >= 2
            ? Array.from(new Set(rawOptions)).slice(0, 12)
            : DEFAULT_GROUP_ENGAGEMENT_SETTINGS.pollOptions;

    const dayNum = Number(raw?.pollDayOfWeek);
    const pollDayOfWeek =
        Number.isInteger(dayNum) && dayNum >= 0 && dayNum <= 6
            ? dayNum
            : DEFAULT_GROUP_ENGAGEMENT_SETTINGS.pollDayOfWeek;

    return {
        pollEnabled: Boolean(raw?.pollEnabled),
        pollDayOfWeek,
        pollHour: hhmm(raw?.pollHour, DEFAULT_GROUP_ENGAGEMENT_SETTINGS.pollHour),
        pollQuestion:
            typeof raw?.pollQuestion === "string" && raw.pollQuestion.trim().length >= 5
                ? raw.pollQuestion.trim().slice(0, 220)
                : DEFAULT_GROUP_ENGAGEMENT_SETTINGS.pollQuestion,
        pollOptions,
        pollTargetGroupJids: sanitizeGroupJids(raw?.pollTargetGroupJids),
        statusEnabled: Boolean(raw?.statusEnabled),
        statusHour: hhmm(raw?.statusHour, DEFAULT_GROUP_ENGAGEMENT_SETTINGS.statusHour),
        statusCaptionPrefix:
            typeof raw?.statusCaptionPrefix === "string" && raw.statusCaptionPrefix.trim()
                ? raw.statusCaptionPrefix.trim().slice(0, 200)
                : DEFAULT_GROUP_ENGAGEMENT_SETTINGS.statusCaptionPrefix,
    };
}

export interface StoredAffiliateSettings {
    enabled?: boolean;
    shopee?: {
        enabled?: boolean;
        appId?: string;
        secret?: string;
        apiUrl?: string;
    };
    mercadolivre?: {
        enabled?: boolean;
        apiUrl?: string;
        token?: string;
        tag?: string;
        clientId?: string;
        clientSecret?: string;
    };
    templates?: Partial<AffiliateReplyTemplates>;
    groupMirror?: Partial<AffiliateGroupMirrorSettings>;
    shopeeHunter?: Partial<ShopeeOfferHunterSettings>;
    mlHunter?: Partial<MlOfferHunterSettings>;
    groupEngagement?: Partial<AffiliateGroupEngagementSettings>;
}

/**
 * Mescla as configurações salvas na sessão (banco de dados) com o fallback das variáveis de ambiente (.env).
 */
export function resolveAffiliateEnv(
    stored?: StoredAffiliateSettings | null,
    baseEnv: Record<string, string | undefined> = process.env
): Record<string, string | undefined> {
    if (baseEnv === process.env && (!baseEnv.SHOPEE_AFFILIATE_APP_ID || !baseEnv.MERCADOLIVRE_AFFILIATE_API_URL)) {
        try {
            loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info: () => {}, error: () => {} }, true);
        } catch {}
    }

    if (!stored) return baseEnv;

    const merged: Record<string, string | undefined> = { ...baseEnv };

    if (stored.enabled !== undefined) {
        merged.AFFILIATE_AUTO_REPLY_ENABLED = stored.enabled ? "true" : "false";
    }

    if (stored.shopee) {
        if (stored.shopee.enabled !== undefined) {
            merged.SHOPEE_AFFILIATE_ENABLED = stored.shopee.enabled ? "true" : "false";
        }
        if (stored.shopee.appId !== undefined && stored.shopee.appId.trim() !== "") {
            merged.SHOPEE_AFFILIATE_APP_ID = stored.shopee.appId.trim();
        }
        if (stored.shopee.secret !== undefined && stored.shopee.secret.trim() !== "") {
            merged.SHOPEE_AFFILIATE_SECRET = decryptSecret(stored.shopee.secret.trim()).trim();
        }
        if (stored.shopee.apiUrl !== undefined && stored.shopee.apiUrl.trim() !== "") {
            merged.SHOPEE_AFFILIATE_API_URL = stored.shopee.apiUrl.trim();
        }
    }

    if (stored.mercadolivre) {
        if (stored.mercadolivre.enabled !== undefined) {
            merged.MERCADOLIVRE_AFFILIATE_ENABLED = stored.mercadolivre.enabled ? "true" : "false";
        }
        if (stored.mercadolivre.apiUrl !== undefined && stored.mercadolivre.apiUrl.trim() !== "") {
            merged.MERCADOLIVRE_AFFILIATE_API_URL = stored.mercadolivre.apiUrl.trim();
        }
        if (stored.mercadolivre.token !== undefined && stored.mercadolivre.token.trim() !== "") {
            merged.MERCADOLIVRE_AFFILIATE_TOKEN = decryptSecret(stored.mercadolivre.token.trim()).trim();
        }
        if (stored.mercadolivre.tag !== undefined && stored.mercadolivre.tag.trim() !== "") {
            merged.MERCADOLIVRE_AFFILIATE_TAG = stored.mercadolivre.tag.trim();
        }
    }

    return merged;
}

export function resolveAffiliateTemplates(
    stored?: StoredAffiliateSettings | null
): AffiliateReplyTemplates {
    return {
        ...DEFAULT_AFFILIATE_TEMPLATES,
        ...(stored?.templates || {}),
    };
}

export function renderAffiliateTemplate(
    template: string,
    vars: Record<string, string | number | undefined>
): string {
    return template.replace(/\{([a-zA-Z0-9_-]+)\}/g, (match, key) => {
        const val = vars[key];
        return val !== undefined && val !== null ? String(val) : match;
    });
}

/**
 * Verifica se as variáveis de ambiente exigidas para a integração oficial
 * de cada plataforma estão legitimamente configuradas no ambiente.
 */
export function getPlatformIntegrationStatus(
    platform: AffiliatePlatform,
    env: Record<string, string | undefined> = process.env
): PlatformIntegrationStatus {
    if (env === process.env && (!env.SHOPEE_AFFILIATE_APP_ID || !env.MERCADOLIVRE_AFFILIATE_API_URL)) {
        try {
            loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info: () => {}, error: () => {} }, true);
        } catch {}
    }

    if (platform === "mercadolivre") {
        const tokenVal = String(env.MERCADOLIVRE_AFFILIATE_TOKEN || "").trim();
        const isCookieToken =
            tokenVal.includes("ssid=") ||
            tokenVal.includes("orguserid=") ||
            tokenVal.includes("orgnickp=");
        const required = isCookieToken
            ? ["MERCADOLIVRE_AFFILIATE_TOKEN"]
            : ["MERCADOLIVRE_AFFILIATE_API_URL", "MERCADOLIVRE_AFFILIATE_TOKEN"];
        const missing = required.filter((k) => !env[k] || !String(env[k]).trim());
        const enabledFlag = env.MERCADOLIVRE_AFFILIATE_ENABLED !== "false";
        return {
            platform: "mercadolivre",
            enabled: enabledFlag && missing.length === 0,
            configured: missing.length === 0,
            missingEnvVars: missing,
        };
    }

    const required = ["SHOPEE_AFFILIATE_APP_ID", "SHOPEE_AFFILIATE_SECRET"];
    const missing = required.filter((k) => !env[k] || !String(env[k]).trim());
    const enabledFlag = env.SHOPEE_AFFILIATE_ENABLED !== "false";
    return {
        platform: "shopee",
        enabled: enabledFlag && missing.length === 0,
        configured: missing.length === 0,
        missingEnvVars: missing,
    };
}
