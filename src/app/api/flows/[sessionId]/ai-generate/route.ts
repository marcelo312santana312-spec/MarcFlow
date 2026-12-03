import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, resolveSession } from "@/lib/flow-api";
import { encryptSecret } from "@/lib/crypto-secrets";
import {
    askFlowFormatQuestions,
    generateFlowFromPromptAndAnswers,
    resolveFlowGeminiKey,
} from "@/modules/flows/ai-builder";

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
]);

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

        for (const f of generated.fields) {
            await prisma.fieldDefinition.upsert({
                where: {
                    sessionId_scope_key: {
                        sessionId: r.session.id,
                        scope: "CONTACT",
                        key: f.key,
                    },
                },
                create: {
                    sessionId: r.session.id,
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

        const shouldPublish = body.autoPublish === true;
        const created = await prisma.flow.create({
            data: {
                sessionId: r.session.id,
                name: generated.flowName,
                status: shouldPublish ? "ACTIVE" : "DRAFT",
                draftGraph: generated.graph as object,
                ...(shouldPublish
                    ? {
                          publishedGraph: generated.graph as object,
                          publishedAt: new Date(),
                      }
                    : {}),
                ...(generated.suggestedKeyword
                    ? {
                          triggers: {
                              create: [
                                  {
                                      type: "KEYWORD",
                                      keyword: generated.suggestedKeyword,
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

        return ok(created, "Fluxo criado pela IA do Google Gemini!");
    } catch (err) {
        const message = err instanceof Error ? err.message : "Erro ao processar solicitação no Google Gemini";
        return fail(message, 502);
    }
}
