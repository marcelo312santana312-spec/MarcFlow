import test from "node:test";
import assert from "node:assert/strict";
import {
    isSameBrazilPhone,
    normalizeBrazilAdminPhone,
    parseWhatsappApprovalCommand,
    signInstagramApprovalToken,
    verifyInstagramApprovalToken,
} from "../whatsapp-approval";

const SECRET = "segredo-de-teste-instagram";

test("normalizeBrazilAdminPhone adiciona DDI 55 em número com DDD", () => {
    assert.equal(normalizeBrazilAdminPhone("11946268146"), "5511946268146");
    assert.equal(normalizeBrazilAdminPhone("(11) 94626-8146"), "5511946268146");
    assert.equal(normalizeBrazilAdminPhone("5511946268146"), "5511946268146");
});

test("isSameBrazilPhone tolera nono dígito e formatação", () => {
    assert.equal(isSameBrazilPhone("5511946268146", "11946268146"), true);
    assert.equal(isSameBrazilPhone("5511946268146", "551146268146"), true);
    assert.equal(isSameBrazilPhone("5511946268146", "5511999999999"), false);
});

test("parseWhatsappApprovalCommand entende APROVAR/RECUSAR com e sem @usuario", () => {
    assert.deepEqual(parseWhatsappApprovalCommand("APROVAR @loja.gelinho"), {
        decision: "APPROVED",
        igUsername: "loja.gelinho",
        reason: undefined,
    });
    assert.deepEqual(parseWhatsappApprovalCommand("liberar"), {
        decision: "APPROVED",
        igUsername: undefined,
        reason: undefined,
    });
    assert.deepEqual(parseWhatsappApprovalCommand("recusar @fulano conta pessoal"), {
        decision: "REJECTED",
        igUsername: "fulano",
        reason: "conta pessoal",
    });
    assert.equal(parseWhatsappApprovalCommand("oi tudo bem?"), null);
});

test("token HMAC de aprovação valida, expira e rejeita adulteração", () => {
    const now = Date.now();
    const token = signInstagramApprovalToken({
        requestId: "req1",
        action: "approve",
        expiresAtMs: now + 60_000,
        secretOverride: SECRET,
    });

    assert.equal(
        verifyInstagramApprovalToken({ token, requestId: "req1", action: "approve", secretOverride: SECRET }).valid,
        true
    );
    // ação trocada (aprovar -> recusar) não pode reaproveitar o token
    assert.equal(
        verifyInstagramApprovalToken({ token, requestId: "req1", action: "reject", secretOverride: SECRET }).valid,
        false
    );
    // outro pedido
    assert.equal(
        verifyInstagramApprovalToken({ token, requestId: "req2", action: "approve", secretOverride: SECRET }).valid,
        false
    );
    // expirado
    assert.equal(
        verifyInstagramApprovalToken({
            token,
            requestId: "req1",
            action: "approve",
            nowMs: now + 120_000,
            secretOverride: SECRET,
        }).valid,
        false
    );
});
