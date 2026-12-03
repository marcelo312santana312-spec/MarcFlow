import test from "node:test";
import assert from "node:assert/strict";
import { compileBlueprintToFlowGraph, createClients } from "../ai-builder";
import { validateGraph } from "../types";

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
