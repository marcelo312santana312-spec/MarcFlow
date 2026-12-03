import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, resolveSession } from "@/lib/flow-api";
import { encryptSecret } from "@/lib/crypto-secrets";
import {
    askFlowFormatQuestions,
    compileBlueprintToFlowGraph,
    generateFlowFromPromptAndAnswers,
    resolveFlowGeminiKey,
} from "@/modules/flows/ai-builder";
import { parseSurveyTextToBlueprint } from "@/modules/flows/text-parser";
import { validateGraph, type FlowGraph } from "@/modules/flows/types";

type P = { params: Promise<{ sessionId: string }> };

const postSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("save-key"),
        apiKey: z.string().min(10, "Informe uma chave de API do Google Gemini válida"),
    }),
    z.object({
        action: z.literal("analyze"),
        prompt: z.string().min(8, "Descreva o fluxo com pelo menos 8 caracteres").max(4000),
    }),
    z.object({
        action: z.literal("generate"),
        prompt: z.string().min(8).max(4000),
        flowName: z.string().max(120).optional(),
        autoPublish: z.boolean().optional(),
        answers: z
            .array(
                z.object({
                    question: z.string(),
                    answer: z.string(),
                })
            )
            .default([]),
    }),
    z.object({
        action: z.literal("import-text"),
        rawText: z.string().min(5, "Cole o texto com pelo menos uma pergunta").max(15000),
        flowName: z.string().max(120).optional(),
        mode: z.enum(["poll", "number", "list"]).default("poll"),
        buttonText: z.string().max(20).optional(),
        welcomeMessage: z.string().max(1000).optional(),
        closingMessage: z.string().max(1000).optional(),
        suggestedKeyword: z.string().max(40).optional(),
        autoPublish: z.boolean().optional(),
        multiIndices: z.array(z.number().int().min(0)).optional(),
    }),
]);

async function persistCompiledFlow(params: {
    dbSessionId: string;
    flowName: string;
    graph: FlowGraph;
    fields: { key: string; label: string }[];
    autoPublish?: boolean;
    suggestedKeyword?: string;
}) {
    for (const f of params.fields) {
        await prisma.fieldDefinition.upsert({
            where: {
                sessionId_scope_key: {
                    sessionId: params.dbSessionId,
                    scope: "CONTACT",
                    key: f.key,
                },
            },
            create: {
                sessionId: params.dbSessionId,
                scope: "CONTACT",
                key: f.key,
                label: f.label,
                type: "TEXT",
            },
            update: {
                label: f.label,
            },
        });
    }

    const shouldPublish = params.autoPublish === true;
    const keyword = params.suggestedKeyword?.trim();

    return prisma.flow.create({
        data: {
            sessionId: params.dbSessionId,
            name: params.flowName,
            status: shouldPublish ? "ACTIVE" : "DRAFT",
            draftGraph: params.graph as object,
            ...(shouldPublish
                ? {
                      publishedGraph: params.graph as object,
                      publishedAt: new Date(),
                  }
                : {}),
            ...(keyword
                ? {
                      triggers: {
                          create: [
                              {
                                  type: "KEYWORD",
                                  keyword,
                                  matchType: "CONTAINS",
                                  priority: 0,
                              },
                          ],
                      },
                  }
                : {}),
        },
        select: { id: true, name: true, status: true },
    });
}

/**
 * Verifica se a sessão já possui chave do Google Gemini configurada (sem expor a chave).
 */
export async function GET(request: NextRequest, { params }: P) {
    const { sessionId } = await params;
    const r = await resolveSession(request, sessionId);
    if (r instanceof NextResponse) return r;

    const keyInfo = await resolveFlowGeminiKey(sessionId);
    return ok({
        hasKey: Boolean(keyInfo.apiKey),
        source: keyInfo.source,
    });
}

/**
 * Executa as etapas do Assistente Google Gemini (salvar chave, perguntar formato ou gerar fluxo completo).
 */
export async function POST(request: NextRequest, { params }: P) {
    const { sessionId } = await params;
    const r = await resolveSession(request, sessionId);
    if (r instanceof NextResponse) return r;

    const rawBody = await request.json().catch(() => ({}));
    const parsed = postSchema.safeParse(rawBody);
    if (!parsed.success) {
        return fail(parsed.error.issues[0]?.message || "Dados inválidos");
    }

    const body = parsed.data;

    if (body.action === "save-key") {
        const lines = body.apiKey.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const cleanKey = lines.find((l) => /^(AIza|AQ\.)/.test(l)) || lines[lines.length - 1] || body.apiKey.trim();
        const encryptedKey = encryptSecret(cleanKey);
        await prisma.botConfig.upsert({
            where: { sessionId: r.session.id },
            create: {
                sessionId: r.session.id,
                aiApiKey: encryptedKey,
                aiEnabled: true,
            },
            update: {
                aiApiKey: encryptedKey,
            },
        });
        return ok({ hasKey: true, source: "session" }, "Chave do Google Gemini salva com criptografia!");
    }

    if (body.action === "import-text") {
        const parsedSurvey = parseSurveyTextToBlueprint(body.rawText, {
            flowName: body.flowName,
            mode: body.mode,
            buttonText: body.buttonText,
            welcomeMessage: body.welcomeMessage,
            closingMessage: body.closingMessage,
            multiIndices: body.multiIndices,
        });

        if (parsedSurvey.blueprint.steps.length === 0) {
            return fail("Não foi possível identificar perguntas no texto. Numere as perguntas (ex.: 1. Qual...?) ou termine com '?'.");
        }

        const { graph, fields } = compileBlueprintToFlowGraph(parsedSurvey.blueprint);
        const issues = validateGraph(graph);
        const errors = issues.filter((i) => i.level === "error");
        if (errors.length > 0) {
            return fail(`Erro na estrutura gerada: ${errors[0].message}`);
        }

        const created = await persistCompiledFlow({
            dbSessionId: r.session.id,
            flowName: parsedSurvey.blueprint.flowName,
            graph,
            fields,
            autoPublish: body.autoPublish,
            suggestedKeyword: body.suggestedKeyword,
        });

        return ok(
            { ...created, questionCount: parsedSurvey.blueprint.steps.length, warnings: parsedSurvey.warnings },
            `Fluxo "${created.name}" criado com ${parsedSurvey.blueprint.steps.length} pergunta(s)!`
        );
    }

    const { apiKey } = await resolveFlowGeminiKey(sessionId);
    if (!apiKey) {
        return fail(
            "Configure sua chave da API do Google Gemini (Google AI Studio) para usar a criação de fluxos com IA.",
            400
        );
    }

    try {
        if (body.action === "analyze") {
            const analysis = await askFlowFormatQuestions(apiKey, body.prompt);
            return ok(analysis);
        }

        const generated = await generateFlowFromPromptAndAnswers({
            apiKey,
            prompt: body.prompt,
            answers: body.answers,
            preferredName: body.flowName,
        });

        const created = await persistCompiledFlow({
            dbSessionId: r.session.id,
            flowName: generated.flowName,
            graph: generated.graph,
            fields: generated.fields,
            autoPublish: body.autoPublish,
            suggestedKeyword: generated.suggestedKeyword,
        });

        return ok(created, "Fluxo criado pela IA do Google Gemini!");
    } catch (err) {
        const message = err instanceof Error ? err.message : "Erro ao processar solicitação no Google Gemini";
        return fail(message, 502);
    }
}
