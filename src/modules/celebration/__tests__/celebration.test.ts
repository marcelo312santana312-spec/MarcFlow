import test from "node:test";
import assert from "node:assert/strict";
import {
    isTriggerDayBeforeEvent,
    normalizeBrazilianWhatsapp,
    resolveProductMediaForWhatsapp,
    isProductInStock,
    formatBRL,
    applyDiscountCents,
    generateCouponCode,
} from "../dates";
import {
    analyzeSubmissionWithStock,
    buildProductOfferCaption,
    filterByCategories,
    type ProductCandidate,
} from "../ai";

test("dispara exatamente 7 dias antes no mesmo mês (America/Sao_Paulo)", () => {
    // 08/06/2026 12:00Z = 09:00 America/Sao_Paulo
    const now = new Date("2026-06-08T12:00:00Z");
    const trig = isTriggerDayBeforeEvent(6, 15, 7, now, "America/Sao_Paulo");
    assert.equal(trig.shouldTrigger, true);
    assert.equal(trig.daysRemaining, 7);
    assert.equal(trig.targetYear, 2026);
    assert.equal(trig.occasionDate, "2026-06-15");

    const dayBefore = isTriggerDayBeforeEvent(6, 15, 7, new Date("2026-06-07T12:00:00Z"), "America/Sao_Paulo");
    assert.equal(dayBefore.shouldTrigger, false);
    assert.equal(dayBefore.daysRemaining, 8);
});

test("trata virada de ano corretamente (03/01 disparando em 27/12)", () => {
    const dec27 = new Date("2026-12-27T13:00:00Z");
    const trig = isTriggerDayBeforeEvent(1, 3, 7, dec27, "America/Sao_Paulo");
    assert.equal(trig.shouldTrigger, true);
    assert.equal(trig.targetYear, 2027);
    assert.equal(trig.occasionDate, "2027-01-03");
    assert.equal(trig.daysRemaining, 7);
});

test("trata nascidos em 29/02 em anos bissextos e não bissextos", () => {
    // 2025 não é bissexto -> 28/02 -> 7 dias antes = 21/02/2025
    const feb21_2025 = new Date("2025-02-21T13:00:00Z");
    const trig2025 = isTriggerDayBeforeEvent(2, 29, 7, feb21_2025, "America/Sao_Paulo");
    assert.equal(trig2025.shouldTrigger, true);
    assert.equal(trig2025.occasionDate, "2025-02-28");

    // 2024 é bissexto -> 29/02 -> 7 dias antes = 22/02/2024
    const feb22_2024 = new Date("2024-02-22T13:00:00Z");
    const trig2024 = isTriggerDayBeforeEvent(2, 29, 7, feb22_2024, "America/Sao_Paulo");
    assert.equal(trig2024.shouldTrigger, true);
    assert.equal(trig2024.occasionDate, "2024-02-29");
});

test("normaliza telefone brasileiro e resolve caminhos de mídia", () => {
    const br = normalizeBrazilianWhatsapp("(11) 98765-4321");
    assert.deepEqual(br, { digits: "5511987654321", jid: "5511987654321@s.whatsapp.net" });
    assert.equal(normalizeBrazilianWhatsapp("12345"), null);

    assert.equal(
        resolveProductMediaForWhatsapp("/api/crm/products/media/prod_123.jpg"),
        "data/product-media/prod_123.jpg"
    );
    assert.equal(
        resolveProductMediaForWhatsapp("https://cdn.exemplo.com/foto.png"),
        "https://cdn.exemplo.com/foto.png"
    );

    assert.equal(isProductInStock(null), true);
    assert.equal(isProductInStock(5), true);
    assert.equal(isProductInStock(0), false);
});

test("cruza respostas do formulário com produtos em estoque e gera mensagem com foto e preço", async () => {
    const products: ProductCandidate[] = [
        {
            id: "p_esgotado",
            name: "Perfume Doce Exclusivo Esgotado",
            description: "Baunilha e caramelo",
            priceCents: 14900,
            pixKey: "pix@loja.com",
            imageUrl: "/api/crm/products/media/prod_0.jpg",
            category: "Perfumes Doces",
            stockQty: 0,
        },
        {
            id: "p_perfume_doce",
            name: "Perfume Vanilla Velvet 100ml",
            description: "Fragrância doce envolvente com baunilha",
            priceCents: 18990,
            pixKey: "pix@loja.com",
            imageUrl: "/api/crm/products/media/prod_1.jpg",
            category: "Perfumes Doces",
            stockQty: 8,
        },
        {
            id: "p_furadeira",
            name: "Furadeira Profissional 700W",
            description: "Ferramenta elétrica industrial",
            priceCents: 39900,
            pixKey: null,
            imageUrl: null,
            category: "Ferramentas",
            stockQty: 4,
        },
    ];

    const result = await analyzeSubmissionWithStock({
        ownerId: "user_1",
        customerName: "Ana Paula Souza",
        occasionLabel: "Aniversário",
        eventDay: 20,
        eventMonth: 9,
        daysBefore: 7,
        maxProducts: 1,
        aiEnabled: true,
        apiKeyOverride: null,
        productsOverride: products,
        questions: [
            { id: "estilo", label: "Qual perfume você prefere?", type: "text" },
            { id: "orcamento", label: "Orçamento", type: "text" },
        ],
        answers: {
            estilo: "Adoro perfumes doces com baunilha",
            orcamento: "Até R$ 200",
        },
    });

    assert.equal(result.recommendedProductIds.length, 1);
    assert.equal(result.recommendedProductIds[0], "p_perfume_doce");
    assert.ok(!result.recommendedProductIds.includes("p_esgotado"));
    assert.match(result.introMessage, /Ana/);
    assert.match(result.introMessage, /7 dias/);

    const caption = buildProductOfferCaption(result.recommendedProducts[0], {
        discountPercent: 10,
        couponCode: "NIVERANA10",
        includeAffiliateLink: true,
    });
    assert.match(caption, /Perfume Vanilla Velvet 100ml/);
    assert.ok(caption.includes(formatBRL(18990)));
    assert.ok(caption.includes(formatBRL(applyDiscountCents(18990, 10))));
    assert.ok(caption.includes("NIVERANA10"));
    assert.ok(!caption.includes("8 un."));
    assert.ok(!caption.includes("Estoque"));
    assert.match(caption, /pix@loja\.com/);
});

test("gera cupom exclusivo, aplica filtro de categoria e adapta régua no dia da data", async () => {
    assert.equal(generateCouponCode("José Silva", "NIVER", 15), "NIVERJOSE15");
    assert.equal(applyDiscountCents(20000, 15), 17000);

    const catalog: ProductCandidate[] = [
        {
            id: "cat_perf",
            name: "Colônia Citrus",
            description: "Fresco",
            priceCents: 10000,
            pixKey: null,
            imageUrl: null,
            affiliateUrl: "https://afiliado.exemplo.com/citrus",
            category: "Perfumes",
            stockQty: 3,
        },
        {
            id: "cat_elet",
            name: "Fone Bluetooth",
            description: "Sem fio",
            priceCents: 10000,
            pixKey: null,
            imageUrl: null,
            affiliateUrl: null,
            category: "Eletrônicos",
            stockQty: 5,
        },
    ];

    const filtered = filterByCategories(catalog, ["Perfumes"]);
    assert.deepEqual(filtered.map((p) => p.id), ["cat_perf"]);

    const sameDay = await analyzeSubmissionWithStock({
        ownerId: "user_1",
        customerName: "José Silva",
        occasionLabel: "Aniversário",
        eventDay: 15,
        eventMonth: 6,
        daysBefore: 7,
        stepDaysBefore: 0,
        maxProducts: 1,
        discountPercent: 15,
        couponCode: "NIVERJOSE15",
        productCategories: ["Perfumes"],
        aiEnabled: true,
        apiKeyOverride: null,
        productsOverride: catalog,
        questions: [],
        answers: {},
    });

    assert.deepEqual(sameDay.recommendedProductIds, ["cat_perf"]);
    assert.match(sameDay.introMessage, /Parabéns/i);
    assert.match(sameDay.introMessage, /NIVERJOSE15/);

    const affCaption = buildProductOfferCaption(sameDay.recommendedProducts[0], {
        discountPercent: 15,
        couponCode: "NIVERJOSE15",
        includeAffiliateLink: true,
    });
    assert.match(affCaption, /https:\/\/afiliado\.exemplo\.com\/citrus/);
});
