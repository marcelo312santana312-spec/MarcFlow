import crypto from "crypto";

export * from "./config";
export * from "./categories";
export * from "./ssrf";
export * from "./url-validator";
export * from "./generators";
export * from "./processor";
export * from "./public-portal";
export * from "./group-mirror";
export * from "./shopee-hunter";
export * from "./ml-hunter";
export * from "./ai-copywriter";
export * from "./click-tracker";
export * from "./group-engagement";

/**
 * Verifica a autenticidade da assinatura HMAC-SHA256 (`X-Webhook-Signature: sha256=<hex>`)
 * usando comparação em tempo constante (`crypto.timingSafeEqual`).
 */
export function verifyWebhookHmacSignature(
    rawBody: string,
    signatureHeader: string | null | undefined,
    secret: string | null | undefined
): boolean {
    if (!rawBody || !signatureHeader || !secret) return false;
    const trimmedHeader = signatureHeader.trim();
    const prefix = "sha256=";
    const providedHex = trimmedHeader.startsWith(prefix)
        ? trimmedHeader.slice(prefix.length)
        : trimmedHeader;

    if (!/^[0-9a-f]{64}$/i.test(providedHex)) return false;

    const expectedHex = crypto
        .createHmac("sha256", secret)
        .update(rawBody, "utf8")
        .digest("hex");

    const providedBuf = Buffer.from(providedHex.toLowerCase(), "hex");
    const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
    if (providedBuf.length !== expectedBuf.length) return false;

    return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
