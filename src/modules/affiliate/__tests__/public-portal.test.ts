import test from "node:test";
import assert from "node:assert/strict";
import { getPlatformIntegrationStatus } from "../config";
import {
    PublicRateLimiter,
    issuePortalChallengeToken,
    verifyPortalChallengeToken,
    verifyOptionalAccessPin,
    maskClientIpForLgpd,
    sanitizePortalSlug,
    convertPublicAffiliateUrl,
} from "../public-portal";

test("rate limiter controla limite por minuto e calcula Retry-After", () => {
    const limiter = new PublicRateLimiter();
    const base = 1_700_000_000_000;

    assert.equal(limiter.check("ip1", 2, 60_000, base).allowed, true);
    assert.equal(limiter.check("ip1", 2, 60_000, base + 1000).allowed, true);
    const blocked = limiter.check("ip1", 2, 60_000, base + 2000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 57);

    // Após janela expirar, libera novamente
    assert.equal(limiter.check("ip1", 2, 60_000, base + 61_000).allowed, true);
});

test("token de desafio HMAC valida slug e expiração em tempo constante", () => {
    const now = 1_700_000_000_000;
    const secret = "test-secret-123";
    const tok = issuePortalChallengeToken("minha-loja", 600, now, secret);

    assert.equal(verifyPortalChallengeToken(tok, "minha-loja", now + 1000, secret), true);
    assert.equal(verifyPortalChallengeToken(tok, "outra-loja", now + 1000, secret), false);
    assert.equal(verifyPortalChallengeToken(tok, "minha-loja", now + 700_000, secret), false);
    assert.equal(verifyPortalChallengeToken(`${tok}x`, "minha-loja", now + 1000, secret), false);
});

test("PIN opcional, sanitização de slug e mascaramento LGPD de IP", () => {
    assert.equal(verifyOptionalAccessPin(null, ""), true);
    assert.equal(verifyOptionalAccessPin("1234", "1234"), true);
    assert.equal(verifyOptionalAccessPin("1234", "0000"), false);
    assert.equal(verifyOptionalAccessPin("1234", ""), false);

    assert.equal(sanitizePortalSlug("Ofertas VIP / Loja 01!"), "ofertas-vip-loja-01");
    assert.equal(maskClientIpForLgpd("200.150.10.42"), "200.150.10.x");
});

test("bloqueia SSRF, domínios falsos, múltiplas URLs e páginas que não são produtos", async () => {
    const publicDns = async () => [{ address: "104.18.10.20", family: 4 }];
    const noFetch = async () => new Response("", { status: 404 });

    const ssrf = await convertPublicAffiliateUrl("http://169.254.169.254/latest/meta-data", {
        dnsLookupFn: publicDns,
        fetchFn: noFetch,
        skipDbLog: true,
    });
    assert.equal(ssrf.ok, false);
    assert.equal(ssrf.httpStatus, 400);

    const fake = await convertPublicAffiliateUrl("https://fake-shopee.com.br/produto-i.1.2", {
        dnsLookupFn: publicDns,
        fetchFn: noFetch,
        skipDbLog: true,
    });
    assert.equal(fake.ok, false);
    assert.equal(fake.errorCode, "invalid_or_untrusted_url");

    const multi = await convertPublicAffiliateUrl(
        "https://shopee.com.br/a-i.1.2 https://mercadolivre.com.br/MLB-123",
        { dnsLookupFn: publicDns, fetchFn: noFetch, skipDbLog: true }
    );
    assert.equal(multi.ok, false);
    assert.equal(multi.errorCode, "multiple_urls");

    const nonProd = await convertPublicAffiliateUrl("https://www.mercadolivre.com.br/ofertas", {
        dnsLookupFn: publicDns,
        fetchFn: noFetch,
        skipDbLog: true,
    });
    assert.equal(nonProd.ok, false);
    assert.equal(nonProd.errorCode, "non_product_url");
});

test("converte URLs válidas de produto Shopee e Mercado Livre com geradores configurados", async () => {
    const publicDns = async () => [{ address: "104.18.10.20", family: 4 }];
    const noFetch = async () => new Response("", { status: 404 });

    const generators = {
        shopee: {
            async generate() {
                return {
                    ok: true,
                    platform: "shopee" as const,
                    affiliateUrl: "https://s.shopee.com.br/mockAff123",
                };
            },
        },
        mercadolivre: {
            async generate() {
                return {
                    ok: true,
                    platform: "mercadolivre" as const,
                    affiliateUrl: "https://mercadolivre.com/sec/mockML456",
                };
            },
        },
    };

    const sp = await convertPublicAffiliateUrl(
        "https://shopee.com.br/Perfume-Importado-i.123456.7890123",
        { dnsLookupFn: publicDns, fetchFn: noFetch, generators, skipDbLog: true }
    );
    assert.equal(sp.ok, true);
    assert.equal(sp.platform, "shopee");
    assert.equal(sp.affiliateUrl, "https://s.shopee.com.br/mockAff123");

    const ml = await convertPublicAffiliateUrl(
        "https://produto.mercadolivre.com.br/MLB-987654321-relogio-smartwatch-_JM",
        { dnsLookupFn: publicDns, fetchFn: noFetch, generators, skipDbLog: true }
    );
    assert.equal(ml.ok, true);
    assert.equal(ml.platform, "mercadolivre");
    assert.equal(ml.affiliateUrl, "https://mercadolivre.com/sec/mockML456");
});

test("Mercado Livre aceita Cookie de sessão sem exigir URL de webhook externa", () => {
    const cookieOnly = getPlatformIntegrationStatus("mercadolivre", {
        MERCADOLIVRE_AFFILIATE_TOKEN: "ssid=abc123; orguserid=999",
    });
    assert.equal(cookieOnly.configured, true);
    assert.equal(cookieOnly.enabled, true);

    const bearerWithoutUrl = getPlatformIntegrationStatus("mercadolivre", {
        MERCADOLIVRE_AFFILIATE_TOKEN: "meu-bearer-token-simples",
    });
    assert.equal(bearerWithoutUrl.configured, false);
    assert.deepEqual(bearerWithoutUrl.missingEnvVars, ["MERCADOLIVRE_AFFILIATE_API_URL"]);
});
