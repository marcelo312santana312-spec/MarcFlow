import test from "node:test";
import assert from "node:assert/strict";
import { matchesInstagramRule, renderIgReplyTemplate } from "../automation";

test("casa palavras-chave no comentário e ignora quando inativo ou outro post", () => {
    const rule = {
        id: "r1",
        triggerType: "COMMENT",
        keyword: "EU QUERO, PREÇO, LINK",
        matchMode: "CONTAINS",
        mediaId: null,
        isActive: true,
    };

    assert.equal(matchesInstagramRule(rule, "Eu quero muito!", "COMMENT"), true);
    assert.equal(matchesInstagramRule(rule, "Qual o preco disso?", "COMMENT"), true);
    assert.equal(matchesInstagramRule(rule, "Muito legal!", "COMMENT"), false);
    assert.equal(matchesInstagramRule(rule, "Eu quero", "DM"), false);

    assert.equal(matchesInstagramRule({ ...rule, isActive: false }, "Eu quero", "COMMENT"), false);
    assert.equal(
        matchesInstagramRule({ ...rule, mediaId: "media_123" }, "Eu quero", "COMMENT", "media_999"),
        false
    );
    assert.equal(
        matchesInstagramRule({ ...rule, mediaId: "media_123" }, "Eu quero", "COMMENT", "media_123"),
        true
    );
});

test("suporta modo EXACT, ANY e renderização de {{usuario}}", () => {
    const exactRule = {
        id: "r2",
        triggerType: "BOTH",
        keyword: "VIP",
        matchMode: "EXACT",
        isActive: true,
    };
    assert.equal(matchesInstagramRule(exactRule, "vip", "DM"), true);
    assert.equal(matchesInstagramRule(exactRule, "quero vip", "DM"), false);

    const anyRule = {
        id: "r3",
        triggerType: "DM",
        keyword: "*",
        matchMode: "ANY",
        isActive: true,
    };
    assert.equal(matchesInstagramRule(anyRule, "Oi, tudo bem?", "DM"), true);

    assert.equal(
        renderIgReplyTemplate("Olá {{usuario}}, recebi: {{comentario}}", {
            username: "marcelo",
            comentario: "EU QUERO",
        }),
        "Olá @marcelo, recebi: EU QUERO"
    );
});
