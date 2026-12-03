import test from "node:test";
import assert from "node:assert/strict";
import { compileBlueprintToFlowGraph, createClients } from "../ai-builder";
import { parseSurveyTextToBlueprint } from "../text-parser";
import { validateGraph } from "../types";
import { matchMultipleMenuOptions } from "../logic";

test("compileBlueprintToFlowGraph gera grafo válido sem erros de validação para menu e input", () => {
    const { graph, fields } = compileBlueprintToFlowGraph({
        flowName: "Pesquisa Gelinho IA",
        welcomeMessage: "Oi, {primeiro-nome}! Queremos saber sua opinião.",
        steps: [
            {
                kind: "menu",
                blockName: "Sabor Preferido",
                mode: "poll",
                question: "Qual sabor você mais compraria?",
                options: [
                    "Morango com Leite Condensado",
                    "Ninho com Nutella",
                    "Ninho com Nutella", // duplicado deve ser removido
                    "Maracujá Cremoso",
                ],
            },
            {
                kind: "menu",
                blockName: "Formato",
                mode: "list",
                buttonText: "Ver formatos disponíveis agora",
                question: "Qual tamanho prefere?",
                options: ["Tradicional 100ml", "Gourmet 150ml", "Kit Festa"],
            },
            {
                kind: "input",
                blockName: "Sugestão",
                question: "Qual outro sabor gostaria de ver?",
                fieldKey: "Sugestão de Sabor!",
                fieldLabel: "Sugestão de Sabor",
                answerType: "text",
            },
        ],
        closingMessage: "Obrigado por responder!",
    });

    const issues = validateGraph(graph);
    const errors = issues.filter((i) => i.level === "error");
    assert.equal(errors.length, 0, `Erros inesperados: ${errors.map((e) => e.message).join("; ")}`);

    assert.equal(fields.length, 1);
    assert.equal(fields[0].key, "sugestao-de-sabor");
    assert.equal(fields[0].label, "Sugestão de Sabor");

    const pollNode = graph.nodes.find((n) => n.id === "ai_step_1");
    assert.ok(pollNode && pollNode.type === "menu");
    assert.equal((pollNode.data as { options: unknown[] }).options.length, 3);
});


test("createClients inclui cliente Gemini API e fallback Vertex Express Mode sem project fixo", () => {
    const clients = createClients("AQ.Ab8RN6JM3Vb_dummy");
    const geminiApi = clients[0] as unknown as { vertexai: boolean };
    const vertexExpress = clients[1] as unknown as { vertexai: boolean; apiClient?: { getBaseUrl?: () => string } };
    assert.equal(geminiApi.vertexai, false);
    assert.equal(vertexExpress.vertexai, true);
    assert.equal(vertexExpress.apiClient?.getBaseUrl?.(), "https://aiplatform.googleapis.com/");
});


test("parseSurveyTextToBlueprint converte roteiro colado com ( ) e perguntas abertas em FlowGraph válido", () => {
    const raw = `
2. Qual tipo de gelinho você prefere?

( ) Cremoso, feito com leite e bastante recheio

( ) Frutado, mais refrescante

( ) Com pedaços de frutas ou chocolate

( ) Recheado, com uma surpresa no meio

( ) Gosto de todos!

3. Qual tamanho você prefere comprar?

( ) Pequeno — para experimentar

( ) Médio — tamanho tradicional

( ) Grande — para aproveitar mais

( ) Não tenho preferência

4. Quanto você pagaria por um gelinho gourmet de boa qualidade?

( ) R$ 3,00 a R$ 4,00

( ) R$ 5,00 a R$ 6,00

( ) R$ 7,00 a R$ 8,00

( ) Mais de R$ 8,00, dependendo do sabor e dos ingredientes

5. O que mais importa para você na hora de comprar um gelinho gourmet?

( ) Sabor e qualidade

( ) Preço acessível

( ) Bastante recheio e cremosidade

( ) Ingredientes de qualidade

( ) Tamanho e quantidade

( ) Variedade de sabores

6. Tem algum outro sabor que você gostaria de sugerir?
`;

    const parsed = parseSurveyTextToBlueprint(raw, {
        flowName: "Pesquisa Gelinho",
        mode: "poll",
    });

    assert.equal(parsed.blueprint.steps.length, 5);
    assert.equal(parsed.blueprint.steps[0].kind, "menu");
    if (parsed.blueprint.steps[0].kind === "menu") {
        assert.equal(parsed.blueprint.steps[0].options.length, 5);
        assert.equal(parsed.blueprint.steps[0].options[0], "Cremoso, feito com leite e bastante recheio");
    }
    assert.equal(parsed.blueprint.steps[3].kind, "menu");
    if (parsed.blueprint.steps[3].kind === "menu") {
        assert.equal(parsed.blueprint.steps[3].options.length, 6);
    }
    assert.equal(parsed.blueprint.steps[4].kind, "input");

    const { graph, fields } = compileBlueprintToFlowGraph(parsed.blueprint);
    const issues = validateGraph(graph);
    assert.equal(issues.filter((i) => i.level === "error").length, 0);
    assert.equal(fields.length, 1);
});


test("matchMultipleMenuOptions reconhece múltiplas escolhas (ex.: '1, 3', '1 e 4', '2 3')", () => {
    const opts = [
        { id: "a", text: "Cremoso, feito com leite" },
        { id: "b", text: "Frutado, mais refrescante" },
        { id: "c", text: "Com pedaços de frutas" },
        { id: "d", text: "Recheado" },
    ];
    assert.deepEqual(matchMultipleMenuOptions("1 e 3", opts).map((o) => o.id), ["a", "c"]);
    assert.deepEqual(matchMultipleMenuOptions("1, 2, 4", opts).map((o) => o.id), ["a", "b", "d"]);
    assert.deepEqual(matchMultipleMenuOptions("2 4", opts).map((o) => o.id), ["b", "d"]);
    assert.deepEqual(matchMultipleMenuOptions("Recheado, Frutado, mais refrescante", opts).map((o) => o.id), ["d"]);
});

test("validateGraph aceita saída unificada 'next' quando allowMultiple está ativo", () => {
    const g = {
        nodes: [
            { id: "start", type: "start" as const, position: { x: 0, y: 0 }, data: {} },
            {
                id: "m1",
                type: "menu" as const,
                position: { x: 200, y: 0 },
                data: {
                    mode: "poll" as const,
                    allowMultiple: true,
                    question: "Quais sabores?",
                    invalidText: "Inválido",
                    maxErrors: 2,
                    expireValue: 1,
                    expireUnit: "days" as const,
                    options: [
                        { id: "o1", text: "Morango" },
                        { id: "o2", text: "Maracujá" },
                    ],
                },
            },
            {
                id: "c1",
                type: "content" as const,
                position: { x: 400, y: 0 },
                data: { items: [{ id: "t1", kind: "text" as const, text: "Obrigado!" }] },
            },
        ],
        edges: [
            { id: "e1", source: "start", sourceHandle: "next", target: "m1" },
            { id: "e2", source: "m1", sourceHandle: "next", target: "c1" },
        ],
    };
    const errors = validateGraph(g).filter((i) => i.level === "error");
    assert.equal(errors.length, 0);
});
