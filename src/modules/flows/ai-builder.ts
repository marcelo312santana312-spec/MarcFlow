import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { decryptNullableSecret } from "@/lib/crypto-secrets";
import {
    LIST_MAX_OPTIONS,
    POLL_MAX_OPTIONS,
    POLL_MAX_QUESTION,
    validateGraph,
    type FlowEdge,
    type FlowGraph,
    type FlowNode,
    type MenuOption,
} from "./types";

export interface FormatQuestion {
    id: string;
    question: string;
    options: string[];
    recommended: string;
    allowCustom: boolean;
}

export interface FormatAnalysisResult {
    suggestedName: string;
    summary: string;
    questions: FormatQuestion[];
}

export type BlueprintStep =
    | {
          kind: "menu";
          blockName: string;
          mode: "poll" | "list" | "number";
          allowMultiple?: boolean;
          question: string;
          options: string[];
          buttonText?: string;
      }
    | {
          kind: "input";
          blockName: string;
          question: string;
          fieldKey: string;
          fieldLabel: string;
          answerType?: "text" | "number" | "email" | "firstName";
      }
    | {
          kind: "message";
          blockName: string;
          text: string;
      };

export interface FlowBlueprint {
    flowName: string;
    welcomeMessage: string;
    steps: BlueprintStep[];
    closingMessage: string;
    suggestedKeyword?: string;
}

const TEXT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash"];

export async function resolveFlowGeminiKey(
    sessionSlug: string
): Promise<{ apiKey: string | null; source: "session" | "env" | "none"; dbSessionId: string | null }> {
    const session = await prisma.session.findUnique({
        where: { sessionId: sessionSlug },
        select: {
            id: true,
            botConfig: { select: { aiApiKey: true } },
        },
    });

    const keyFromDb = decryptNullableSecret(session?.botConfig?.aiApiKey)?.trim() || null;
    if (keyFromDb) {
        return { apiKey: keyFromDb, source: "session", dbSessionId: session?.id || null };
    }

    const keyFromEnv = process.env.GEMINI_API_KEY?.trim() || null;
    if (keyFromEnv) {
        return { apiKey: keyFromEnv, source: "env", dbSessionId: session?.id || null };
    }

    return { apiKey: null, source: "none", dbSessionId: session?.id || null };
}

export function createClients(apiKey: string): GoogleGenAI[] {
    // Novas chaves do Google AI Studio (inclusive prefixo AQ.) usam primeiro a Gemini API;
    // se a chave for exclusiva de Vertex Express Mode, faz fallback para vertexai: true.
    const geminiApi = new GoogleGenAI({ apiKey });
    const vertexExpress = new GoogleGenAI({ vertexai: true, apiKey });
    return [geminiApi, vertexExpress];
}

function formatGeminiError(err: unknown): Error {
    const raw = err instanceof Error ? err.message : String(err || "");
    if (raw.includes("402") || raw.includes("prepayment credits") || raw.includes("RESOURCE_EXHAUSTED")) {
        return new Error("Créditos pré-pagos do projeto Google esgotados (erro 402). Verifique em https://ai.studio/projects.");
    }
    if (raw.includes("429") || raw.includes("rate limit") || raw.includes("Quota exceeded")) {
        return new Error("Limite temporário de requisições no Google Gemini (erro 429). Tente novamente em alguns segundos.");
    }
    if (raw.includes("503") || raw.includes("high demand") || raw.includes("UNAVAILABLE")) {
        return new Error("O modelo do Google Gemini está com alta demanda no momento (erro 503). Tente novamente em instantes.");
    }
    if (raw.includes("403") || raw.includes("API_KEY_SERVICE_BLOCKED") || raw.includes("PERMISSION_DENIED")) {
        return new Error("Chave de API sem permissão no Google (erro 403). Gere uma chave no Google AI Studio.");
    }
    if (raw.includes("401") || raw.includes("API_KEY_INVALID")) {
        return new Error("Chave de API do Google inválida. Verifique se colou a chave completa.");
    }
    return err instanceof Error ? err : new Error("Não foi possível comunicar com o Google Gemini.");
}

async function generateJsonWithGemini<T>(apiKey: string, prompt: string): Promise<T> {
    const clients = createClients(apiKey);
    let lastError: unknown = null;
    let priorityError: unknown = null;

    for (const client of clients) {
        for (const model of TEXT_MODELS) {
            try {
                const res = await client.models.generateContent({
                    model,
                    contents: prompt,
                    config: {
                        responseMimeType: "application/json",
                        temperature: 0.4,
                    },
                });
                const text = res.text?.trim();
                if (!text) continue;
                const cleaned = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "");
                return JSON.parse(cleaned) as T;
            } catch (err) {
                lastError = err;
                const msg = err instanceof Error ? err.message : String(err || "");
                // Não deixa um 403 secundário do fallback Vertex mascarar erro real de créditos (402) ou chave inválida (401)
                if (!priorityError && (msg.includes("402") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("401"))) {
                    priorityError = err;
                }
            }
        }
    }

    throw formatGeminiError(priorityError || lastError);
}

function slugifyFieldKey(raw: string, fallbackIndex: number): string {
    const clean = raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 36);
    return clean || `resposta-${fallbackIndex}`;
}

/**
 * Etapa 1 da IA: analisa o texto do usuário e cria perguntas de formato para alinhar o fluxo.
 */
export async function askFlowFormatQuestions(
    apiKey: string,
    userPrompt: string
): Promise<FormatAnalysisResult> {
    const instruction = `Você é um arquiteto especialista em automação de WhatsApp no MarcFlow.
O usuário descreveu o objetivo do fluxo que deseja criar:
"""
${userPrompt.trim()}
"""

Antes de gerar as perguntas finais do fluxo, você DEVE fazer 3 a 4 perguntas rápidas ao usuário sobre o FORMATO e a ESTRUTURA ideais para o caso dele no WhatsApp.

Regras importantes do WhatsApp no MarcFlow que você deve considerar ao sugerir opções:
1. Modo "Enquete clicável (poll)": cliente toca direto na opção; aceita até 12 opções e textos completos até 100 caracteres (ótimo para nomes compostos como sabores de gelinho).
2. Modo "Lista suspensa (list)": botão "Ver opções", máximo 10 opções; o título de cada linha no WhatsApp corta em 24 caracteres.
3. Modo "Lista numerada (number)": mensagem com 1, 2, 3...; cliente responde com número ou texto.
4. Captura aberta ("input"): cliente digita livremente (ex.: sugestão de sabor, nome, quantidade, cidade).

Responda EXCLUSIVAMENTE em JSON válido neste formato exato:
{
  "suggestedName": "Nome curto do fluxo em português",
  "summary": "Resumo em 1 frase do que você entendeu do objetivo do usuário",
  "questions": [
    {
      "id": "response_format",
      "question": "Qual formato de resposta você prefere para as perguntas com opções no WhatsApp?",
      "options": [
        "Enquete clicável (recomendado p/ textos longos)",
        "Lista numerada (cliente digita o número)",
        "Lista suspensa (botão Ver opções, textos curtos)",
        "Perguntas abertas (cliente digita livremente)"
      ],
      "recommended": "Enquete clicável (recomendado p/ textos longos)",
      "allowCustom": true
    }
  ]
}

Gere de 3 a 4 perguntas úteis e personalizadas para o contexto informado (ex.: formato de envio no WhatsApp, quantidade/profundidade das perguntas, se quer coletar sugestão aberta/observação no final, tom da conversa). Todas as strings em Português (Brasil).`;

    const parsed = await generateJsonWithGemini<FormatAnalysisResult>(apiKey, instruction);

    const questions = Array.isArray(parsed.questions) && parsed.questions.length > 0
        ? parsed.questions.slice(0, 5).map((q, idx) => ({
              id: String(q.id || `q_${idx + 1}`),
              question: String(q.question || `Pergunta ${idx + 1}`),
              options: Array.isArray(q.options) && q.options.length ? q.options.map(String).slice(0, 6) : ["Sim", "Não"],
              recommended: String(q.recommended || q.options?.[0] || ""),
              allowCustom: q.allowCustom !== false,
          }))
        : [
              {
                  id: "response_format",
                  question: "Qual formato prefere para as perguntas de múltipla escolha no WhatsApp?",
                  options: [
                      "Enquete clicável (ideal p/ opções completas)",
                      "Lista numerada (1, 2, 3...)",
                      "Lista suspensa (botão Ver opções)",
                      "Apenas perguntas abertas",
                  ],
                  recommended: "Enquete clicável (ideal p/ opções completas)",
                  allowCustom: true,
              },
          ];

    return {
        suggestedName: String(parsed.suggestedName || "Fluxo criado com IA").trim().slice(0, 100),
        summary: String(parsed.summary || "").trim(),
        questions,
    };
}

/**
 * Compila o blueprint semântico gerado pela IA em um FlowGraph 100% válido para o editor e motor.
 */
export function compileBlueprintToFlowGraph(blueprint: FlowBlueprint): {
    graph: FlowGraph;
    fields: { key: string; label: string }[];
} {
    const nodes: FlowNode[] = [{ id: "start", type: "start", position: { x: 60, y: 200 }, data: {} }];
    const edges: FlowEdge[] = [];
    const fields: { key: string; label: string }[] = [];
    const usedFieldKeys = new Set<string>();

    let x = 320;
    const y = 170;
    let prevSourceId = "start";
    let prevSourceHandles: string[] = ["next"];
    let stepCounter = 0;

    const connectFromPrev = (targetId: string) => {
        for (const handle of prevSourceHandles) {
            edges.push({
                id: `ai_e_${edges.length + 1}`,
                source: prevSourceId,
                sourceHandle: handle,
                target: targetId,
            });
        }
    };

    if (blueprint.welcomeMessage?.trim()) {
        const id = "ai_welcome";
        nodes.push({
            id,
            type: "content",
            position: { x, y },
            data: {
                name: "Boas-vindas",
                items: [
                    { id: "ai_w_txt", kind: "text", text: blueprint.welcomeMessage.trim() },
                    { id: "ai_w_delay", kind: "delay", seconds: 2, typing: true },
                ],
            },
        });
        connectFromPrev(id);
        prevSourceId = id;
        prevSourceHandles = ["next"];
        x += 340;
    }

    const steps = Array.isArray(blueprint.steps) ? blueprint.steps.slice(0, 10) : [];
    for (const step of steps) {
        stepCounter++;
        const nodeId = `ai_step_${stepCounter}`;

        if (step.kind === "menu") {
            const mode = step.mode === "poll" || step.mode === "list" || step.mode === "number" ? step.mode : "poll";
            const maxOpts = mode === "poll" ? POLL_MAX_OPTIONS : mode === "list" ? LIST_MAX_OPTIONS : 12;

            const seenOpts = new Set<string>();
            const cleanOptions: MenuOption[] = [];
            for (const rawOpt of Array.isArray(step.options) ? step.options : []) {
                const txt = String(rawOpt || "").trim().slice(0, 100);
                if (!txt) continue;
                const norm = txt.toLowerCase();
                if (seenOpts.has(norm)) continue;
                seenOpts.add(norm);
                cleanOptions.push({ id: `opt_${stepCounter}_${cleanOptions.length + 1}`, text: txt });
                if (cleanOptions.length >= maxOpts) break;
            }

            if (cleanOptions.length === 0) {
                cleanOptions.push({ id: `opt_${stepCounter}_1`, text: "Sim" }, { id: `opt_${stepCounter}_2`, text: "Não" });
            }

            const rawQuestion = String(step.question || `Pergunta ${stepCounter}`).trim();
            const question = mode === "poll" ? rawQuestion.slice(0, POLL_MAX_QUESTION) : rawQuestion;

            nodes.push({
                id: nodeId,
                type: "menu",
                position: { x, y: y - 20 },
                data: {
                    name: String(step.blockName || `Pergunta ${stepCounter}`).trim().slice(0, 50),
                    mode,
                    ...(step.allowMultiple && mode !== "list" ? { allowMultiple: true } : {}),
                    ...(mode === "list" && step.buttonText ? { buttonText: String(step.buttonText).trim().slice(0, 20) } : {}),
                    question,
                    invalidText: "Por favor, escolha uma das opções acima para continuar.",
                    maxErrors: 3,
                    expireValue: 2,
                    expireUnit: "days",
                    options: cleanOptions,
                },
            });

            connectFromPrev(nodeId);
            prevSourceId = nodeId;
            prevSourceHandles = cleanOptions.map((o) => `option:${o.id}`);
            x += 360;
        } else if (step.kind === "input") {
            let key = slugifyFieldKey(String(step.fieldKey || step.blockName || step.question), stepCounter);
            while (usedFieldKeys.has(key)) {
                key = `${key}-${stepCounter}`;
            }
            usedFieldKeys.add(key);

            const label = String(step.fieldLabel || step.blockName || key).trim().slice(0, 60);
            fields.push({ key, label });

            const inputId = `in_${stepCounter}`;
            const answerType =
                step.answerType === "number" || step.answerType === "email" || step.answerType === "firstName"
                    ? step.answerType
                    : "text";

            nodes.push({
                id: nodeId,
                type: "content",
                position: { x, y },
                data: {
                    name: label.slice(0, 50),
                    items: [
                        {
                            id: inputId,
                            kind: "input",
                            question: String(step.question || "Digite sua resposta:").trim(),
                            answerType,
                            fieldKey: key,
                            fieldScope: "CONTACT",
                            expireValue: 2,
                            expireUnit: "days",
                            errorMessage: "Não entendi sua resposta. Pode digitar novamente?",
                            maxAttempts: 2,
                        },
                    ],
                },
            });

            connectFromPrev(nodeId);
            prevSourceId = nodeId;
            prevSourceHandles = [`input:${inputId}:valid`, "next"];
            x += 360;
        } else if (step.kind === "message" && step.text?.trim()) {
            nodes.push({
                id: nodeId,
                type: "content",
                position: { x, y },
                data: {
                    name: String(step.blockName || `Mensagem ${stepCounter}`).trim().slice(0, 50),
                    items: [{ id: `msg_${stepCounter}`, kind: "text", text: step.text.trim() }],
                },
            });
            connectFromPrev(nodeId);
            prevSourceId = nodeId;
            prevSourceHandles = ["next"];
            x += 340;
        }
    }

    const closing = blueprint.closingMessage?.trim() || "Muito obrigado pelas suas respostas, {primeiro-nome}! Em breve nossa equipe entra em contato.";
    const closingId = "ai_closing";
    nodes.push({
        id: closingId,
        type: "content",
        position: { x, y },
        data: {
            name: "Agradecimento",
            items: [{ id: "ai_c_txt", kind: "text", text: closing }],
        },
    });
    connectFromPrev(closingId);

    const graph: FlowGraph = { nodes, edges };
    return { graph, fields };
}

/**
 * Etapa 2 da IA: gera o fluxo completo usando o texto inicial + respostas de formato do usuário.
 */
export async function generateFlowFromPromptAndAnswers(opts: {
    apiKey: string;
    prompt: string;
    answers: { question: string; answer: string }[];
    preferredName?: string;
}): Promise<{
    flowName: string;
    suggestedKeyword: string;
    graph: FlowGraph;
    fields: { key: string; label: string }[];
}> {
    const formattedAnswers = opts.answers
        .filter((a) => a.answer.trim())
        .map((a, i) => `${i + 1}. ${a.question}\n   Resposta do usuário: ${a.answer}`)
        .join("\n");

    const instruction = `Você é um especialista em criar fluxos de atendimento e pesquisa no WhatsApp.
Crie um fluxo completo em Português (Brasil) seguindo exatamente o pedido do usuário e suas preferências de formato.

Pedido original do usuário:
"""
${opts.prompt.trim()}
"""

Preferências de formato respondidas pelo usuário:
"""
${formattedAnswers || "Usar formato Enquete clicável para perguntas com opções e pergunta aberta ao final."}
"""

Regras obrigatórias:
- Você pode usar a variável {primeiro-nome} na mensagem de boas-vindas e agradecimento.
- Cada pergunta com opções predefinidas deve usar kind="menu" com mode="poll" (Enquete), "number" (Numerada) ou "list" (Lista suspensa), respeitando o formato escolhido pelo usuário.
- Se usar mode="poll", no máximo 12 opções por menu e opções únicas.
- Se usar mode="list", no máximo 10 opções por menu.
- Cada pergunta aberta (onde o cliente digita texto livre, sugestão, quantidade, telefone etc.) deve usar kind="input" com um "fieldKey" curto em slug (sem acentos, ex.: "sugestao-sabor") e um "fieldLabel" legível em português (ex.: "Sugestão de Sabor").
- Use entre 2 e 6 etapas bem objetivas, naturais para WhatsApp (sem textos gigantes).

Retorne EXCLUSIVAMENTE JSON válido neste formato exato:
{
  "flowName": "${opts.preferredName?.trim() || "Nome claro para o fluxo"}",
  "suggestedKeyword": "pesquisa",
  "welcomeMessage": "Mensagem curta e simpática de abertura",
  "steps": [
    {
      "kind": "menu",
      "blockName": "Nome curto da etapa (aparece nos relatórios)",
      "mode": "poll",
      "question": "Pergunta ao cliente?",
      "options": ["Opção 1", "Opção 2", "Opção 3"]
    },
    {
      "kind": "input",
      "blockName": "Sugestão extra",
      "question": "Pergunta aberta para o cliente digitar?",
      "fieldKey": "sugestao-extra",
      "fieldLabel": "Sugestão Extra",
      "answerType": "text"
    }
  ],
  "closingMessage": "Mensagem final de agradecimento"
}`;

    const blueprint = await generateJsonWithGemini<FlowBlueprint>(opts.apiKey, instruction);
    const { graph, fields } = compileBlueprintToFlowGraph(blueprint);
    const issues = validateGraph(graph);
    const errors = issues.filter((i) => i.level === "error");
    if (errors.length > 0) {
        throw new Error(`A IA gerou uma estrutura com pendência (${errors[0].message}). Tente novamente.`);
    }

    return {
        flowName: (opts.preferredName?.trim() || blueprint.flowName || "Fluxo criado com IA").slice(0, 120),
        suggestedKeyword: String(blueprint.suggestedKeyword || "").trim().slice(0, 40),
        graph,
        fields,
    };
}
