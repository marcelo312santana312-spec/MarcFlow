import crypto from "crypto";

const PREFIX = "enc:v1:";
const KEY_DOMAIN = "marcflow:secrets:v1:";

function resolveMasterSecret(): string {
    const master = process.env.DATA_ENCRYPTION_KEY?.trim() || process.env.AUTH_SECRET?.trim();
    if (!master) {
        throw new Error("DATA_ENCRYPTION_KEY ou AUTH_SECRET não está definida no ambiente.");
    }
    return master;
}

function deriveAesKey(): Buffer {
    return crypto.createHash("sha256").update(`${KEY_DOMAIN}${resolveMasterSecret()}`, "utf8").digest();
}

export function isEncryptedSecret(value: unknown): value is string {
    if (typeof value !== "string" || !value.startsWith(PREFIX)) return false;
    const parts = value.slice(PREFIX.length).split(":");
    return parts.length === 3 && parts.every((p) => /^[0-9a-f]+$/i.test(p));
}

/**
 * Criptografa uma string sensível em repouso usando AES-256-GCM.
 * Idempotente: valores já criptografados (`enc:v1:...`) são preservados como estão.
 */
export function encryptSecret(plain: string | null | undefined): string | null {
    if (plain === null || plain === undefined) return null;
    const str = String(plain);
    if (!str) return null;
    if (isEncryptedSecret(str)) return str;

    const key = deriveAesKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(str, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Descriptografa um segredo `enc:v1:...`.
 * Possui fallback transparente para valores legados ainda em texto puro.
 */
export function decryptSecret(value: string | null | undefined): string {
    if (!value) return "";
    const str = String(value);
    if (!str.startsWith(PREFIX)) {
        return str;
    }

    const parts = str.slice(PREFIX.length).split(":");
    if (parts.length !== 3) {
        throw new Error("Formato de segredo criptografado inválido.");
    }

    const [ivHex, tagHex, cipherHex] = parts;
    const key = deriveAesKey();
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(tagHex, "hex");
    const ciphertext = Buffer.from(cipherHex, "hex");

    if (iv.length !== 12 || authTag.length !== 16) {
        throw new Error("Parâmetros de criptografia inválidos.");
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
}

export function decryptNullableSecret(value: string | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return decryptSecret(trimmed);
}

/**
 * Gera uma prévia mascarada segura para exibição em painel (descriptografando antes se necessário).
 */
export function maskSecretValue(value: string | null | undefined): string {
    try {
        const plain = decryptSecret(value);
        if (!plain || plain.length < 6) return "";
        return `${plain.slice(0, 3)}${"•".repeat(8)}${plain.slice(-3)}`;
    } catch {
        return value ? `${"•".repeat(12)}` : "";
    }
}

/**
 * Mascara segredos dentro de `Session.config` antes de retornar em endpoints genéricos de sessão.
 */
export function redactSessionConfigSecrets(config: any): any {
    if (!config || typeof config !== "object") return config;
    const copy: Record<string, any> = { ...config };
    if (copy.affiliate && typeof copy.affiliate === "object") {
        copy.affiliate = { ...copy.affiliate };
        if (copy.affiliate.shopee && typeof copy.affiliate.shopee === "object") {
            copy.affiliate.shopee = {
                ...copy.affiliate.shopee,
                ...(copy.affiliate.shopee.secret
                    ? { secret: maskSecretValue(copy.affiliate.shopee.secret) }
                    : {}),
            };
        }
        if (copy.affiliate.mercadolivre && typeof copy.affiliate.mercadolivre === "object") {
            copy.affiliate.mercadolivre = {
                ...copy.affiliate.mercadolivre,
                ...(copy.affiliate.mercadolivre.token
                    ? { token: maskSecretValue(copy.affiliate.mercadolivre.token) }
                    : {}),
            };
        }
    }
    if (Array.isArray(copy.aiProviders)) {
        copy.aiProviders = copy.aiProviders.map((p: any) =>
            p && typeof p === "object" && p.apiKey
                ? { ...p, apiKey: maskSecretValue(p.apiKey) }
                : p
        );
    }
    return copy;
}

/**
 * Mascara chaves sensíveis de `BotConfig` ao retornar em endpoints genéricos de sessão.
 */
export function redactBotConfigSecrets(botConfig: any): any {
    if (!botConfig || typeof botConfig !== "object") return botConfig;
    return {
        ...botConfig,
        ...(botConfig.aiApiKey ? { aiApiKey: maskSecretValue(botConfig.aiApiKey) } : {}),
        ...(botConfig.removeBgApiKey ? { removeBgApiKey: maskSecretValue(botConfig.removeBgApiKey) } : {}),
    };
}
