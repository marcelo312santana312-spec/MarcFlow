import test from "node:test";
import assert from "node:assert/strict";
import {
    decryptNullableSecret,
    decryptSecret,
    encryptSecret,
    isEncryptedSecret,
    maskSecretValue,
    redactBotConfigSecrets,
    redactSessionConfigSecrets,
} from "../crypto-secrets";
import { resolveAffiliateEnv } from "../../modules/affiliate/config";

process.env.AUTH_SECRET = process.env.AUTH_SECRET || "unit-test-master-secret-for-aes-256-gcm";

test("encryptSecret e decryptSecret realizam ida e volta com IV único em AES-256-GCM", () => {
    const original = "ssid=abc123; orguserid=99999; nsa_rotok=jwt.payload.sig";
    const enc1 = encryptSecret(original);
    const enc2 = encryptSecret(original);

    assert.ok(enc1 && isEncryptedSecret(enc1));
    assert.ok(enc2 && isEncryptedSecret(enc2));
    assert.notEqual(enc1, original);
    assert.notEqual(enc1, enc2, "Cada criptografia deve gerar um IV aleatório único");
    assert.equal(decryptSecret(enc1), original);
    assert.equal(decryptSecret(enc2), original);
});

test("encryptSecret é idempotente e não criptografa duas vezes", () => {
    const enc = encryptSecret("AIzaSyTestSecretKey12345");
    assert.ok(enc);
    assert.equal(encryptSecret(enc), enc);
    assert.equal(encryptSecret(""), null);
    assert.equal(encryptSecret(null), null);
});

test("decryptSecret rejeita ciphertext adulterado e aceita legado em texto puro", () => {
    const enc = encryptSecret("segredo-critico-999")!;
    const tampered = enc.slice(0, -2) + (enc.endsWith("aa") ? "bb" : "aa");

    assert.throws(() => decryptSecret(tampered), /Unsupported state|unable to authenticate/i);
    assert.equal(decryptSecret("texto-legado-sem-prefixo"), "texto-legado-sem-prefixo");
    assert.equal(decryptNullableSecret(null), null);
    assert.equal(decryptNullableSecret("   "), null);
});

test("redactSessionConfigSecrets e redactBotConfigSecrets mascaram segredos sem expor plaintext nem ciphertext", () => {
    const encMl = encryptSecret("ssid=1234567890; orgnickp=TESTE")!;
    const encShopee = encryptSecret("SHP_SECRET_ABCDEF")!;
    const encAi = encryptSecret("AIzaSySuperSecretKey99")!;

    const redactedSession = redactSessionConfigSecrets({
        ghostMode: true,
        affiliate: {
            enabled: true,
            shopee: { enabled: true, appId: "18308", secret: encShopee },
            mercadolivre: { enabled: true, tag: "venddor17", token: encMl },
        },
    });

    assert.equal(redactedSession.ghostMode, true);
    assert.equal(redactedSession.affiliate.shopee.appId, "18308");
    assert.ok(redactedSession.affiliate.shopee.secret.includes("••••••••"));
    assert.ok(!redactedSession.affiliate.shopee.secret.startsWith("enc:v1:"));
    assert.ok(redactedSession.affiliate.mercadolivre.token.includes("••••••••"));
    assert.ok(!redactedSession.affiliate.mercadolivre.token.includes("orgnickp=TESTE"));

    const redactedBot = redactBotConfigSecrets({ enabled: true, aiApiKey: encAi, removeBgApiKey: null });
    assert.equal(redactedBot.aiApiKey, maskSecretValue(encAi));
    assert.equal(redactedBot.removeBgApiKey, null);
});

test("resolveAffiliateEnv descriptografa token do Mercado Livre e secret da Shopee automaticamente", () => {
    const mlCookie = "ssid=secret-ml-session; orguserid=171271025; orgnickp=VENDDOR17";
    const shopeeSecret = "PQFIBX5C7DFY6DBIVILAN4TE54SAMIT7";

    const env = resolveAffiliateEnv(
        {
            enabled: true,
            shopee: {
                enabled: true,
                appId: "18308421014",
                secret: encryptSecret(shopeeSecret)!,
            },
            mercadolivre: {
                enabled: true,
                tag: "venddor17",
                token: encryptSecret(mlCookie)!,
            },
        },
        {}
    );

    assert.equal(env.SHOPEE_AFFILIATE_SECRET, shopeeSecret);
    assert.equal(env.MERCADOLIVRE_AFFILIATE_TOKEN, mlCookie);
});
