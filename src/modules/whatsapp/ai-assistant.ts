import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import {
    type AiProviderEntry,
    isProviderInCooldown,
    markProviderCooldown,
    recordProviderSuccess,
    resolveProviderBaseUrl,
} from "@/lib/ai-providers";

export interface AiReplyOptions {
    sessionId: string;       // Session.id (DB cuid)
    remoteJid: string;
    senderName?: string | null;
    incomingText: string;
    apiKey: string;
    model?: string;
    systemPrompt?: string | null;
    contextLimit?: number;
    providers?: AiProviderEntry[];
}

const DEFAULT_SYSTEM_PROMPT = `Você é um assistente virtual de atendimento no WhatsApp educado, prestativo e objetivo.
Responda sempre em Português do Brasil de forma natural e clara, formatando mensagens curtas e fáceis de ler no WhatsApp.`;

interface ChatTurn {
    role: "user" | "model";
    text: string;
}

function classifyCooldownMs(statusCode: number | undefined, message: string): number {
    const lower = (message || "").toLowerCase();
    if (statusCode === 402 || lower.includes("insufficient") || lower.includes("credit") || lower.includes("quota")) {
        return 30 * 60_000; // 30 min para cota/crédito esgotado
    }
    if (statusCode === 429 || lower.includes("rate limit") || lower.includes("resource_exhausted") || lower.includes("too many")) {
        return 5 * 60_000; // 5 min para rate limit
    }
    if (statusCode === 401 || statusCode === 403 || lower.includes("api key") || lower.includes("unauthorized")) {
        return 15 * 60_000; // 15 min para chave inválida
    }
    return 2 * 60_000; // 2 min para erro transitório 5xx/timeout
}

async function callGeminiProvider(
    entry: AiProviderEntry,
    systemInstruction: string,
    turns: ChatTurn[]
): Promise<string> {
    const ai = new GoogleGenAI({ apiKey: entry.apiKey });
    const contents = turns.map((t) => ({
        role: t.role,
        parts: [{ text: t.text }],
    }));

    const response = await ai.models.generateContent({
        model: entry.model || "gemini-2.5-flash",
        contents,
        config: {
            systemInstruction,
        },
    });

    const replyText = response.text?.trim();
    if (!replyText) {
        throw new Error("Resposta vazia do Gemini");
    }
    return replyText;
}

async function callOpenAiCompatibleProvider(
    entry: AiProviderEntry,
    systemInstruction: string,
    turns: ChatTurn[]
): Promise<string> {
    const url = resolveProviderBaseUrl(entry);
    const messages = [
        { role: "system", content: systemInstruction },
        ...turns.map((t) => ({
            role: t.role === "model" ? "assistant" : "user",
            content: t.text,
        })),
    ];

    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${entry.apiKey}`,
    };
    if (entry.type === "openrouter") {
        headers["HTTP-Referer"] = "https://marcflow.marctech.me";
        headers["X-Title"] = "MarcFlow";
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);

    try {
        const res = await fetch(url, {
            method: "POST",
            headers,
            body: JSON.stringify({
                model: entry.model,
                messages,
                temperature: 0.7,
                max_tokens: 800,
            }),
            signal: controller.signal,
        });

        if (!res.ok) {
            const errText = await res.text().catch(() => "");
            const err: any = new Error(`HTTP ${res.status}: ${errText.slice(0, 220)}`);
            err.status = res.status;
            throw err;
        }

        const json: any = await res.json();
        const replyText = json?.choices?.[0]?.message?.content?.trim();
        if (!replyText) {
            throw new Error("Resposta vazia do provedor");
        }
        return replyText;
    } finally {
        clearTimeout(timeout);
    }
}

function buildEffectiveQueue(
    providers: AiProviderEntry[] | undefined,
    fallbackGeminiApiKey: string,
    fallbackGeminiModel: string
): AiProviderEntry[] {
    const queue: AiProviderEntry[] = (providers || [])
        .filter((p) => p && p.enabled && p.apiKey && p.apiKey.trim().length > 0)
        .map((p) => ({ ...p, apiKey: p.apiKey.trim(), model: (p.model || "").trim() }));

    const geminiKey = (fallbackGeminiApiKey || process.env.GEMINI_API_KEY || "").trim();
    const alreadyHasSameGeminiKey = queue.some((p) => p.type === "gemini" && p.apiKey === geminiKey);
    if (geminiKey && !alreadyHasSameGeminiKey) {
        queue.push({
            id: "legacy_gemini",
            type: "gemini",
            label: "Google Gemini (Padrão)",
            apiKey: geminiKey,
            model: (fallbackGeminiModel || "gemini-2.5-flash").trim(),
            enabled: true,
        });
    }

    return queue;
}

async function runProviderChain(
    sessionId: string,
    queue: AiProviderEntry[],
    systemInstruction: string,
    turns: ChatTurn[]
): Promise<{
    reply: string | null;
    usedLabel?: string;
    latencyMs: number;
    attempts: Array<{ label: string; ok: boolean; error?: string }>;
}> {
    const started = Date.now();
    const attempts: Array<{ label: string; ok: boolean; error?: string }> = [];

    if (queue.length === 0) {
        return { reply: null, latencyMs: 0, attempts };
    }

    // Prioriza provedores fora de cooldown; se TODOS estiverem em cooldown, tenta na ordem original
    const ready = queue.filter((p) => !isProviderInCooldown(sessionId, p.id));
    const ordered = ready.length > 0 ? [...ready, ...queue.filter((p) => isProviderInCooldown(sessionId, p.id))] : queue;

    for (const entry of ordered) {
        try {
            const reply =
                entry.type === "gemini"
                    ? await callGeminiProvider(entry, systemInstruction, turns)
                    : await callOpenAiCompatibleProvider(entry, systemInstruction, turns);

            recordProviderSuccess(sessionId, entry.id, `${entry.label} (${entry.model})`);
            attempts.push({ label: `${entry.label} (${entry.model})`, ok: true });
            return {
                reply,
                usedLabel: `${entry.label} (${entry.model})`,
                latencyMs: Date.now() - started,
                attempts,
            };
        } catch (err: any) {
            const statusCode: number | undefined = err?.status ?? err?.statusCode;
            const msg = String(err?.message || err || "Erro desconhecido");
            const cdMs = classifyCooldownMs(statusCode, msg);
            markProviderCooldown(sessionId, entry.id, cdMs, msg, statusCode);
            attempts.push({
                label: `${entry.label} (${entry.model})`,
                ok: false,
                error: msg.slice(0, 140),
            });
            logger.warn(
                "AIAssistant",
                `Provedor "${entry.label}" (${entry.model}) falhou (${statusCode || "err"}) — tentando próximo da fila: ${msg.slice(0, 160)}`
            );
        }
    }

    return {
        reply: null,
        latencyMs: Date.now() - started,
        attempts,
    };
}

export async function generateAiReply(opts: AiReplyOptions): Promise<string | null> {
    const queue = buildEffectiveQueue(
        opts.providers,
        opts.apiKey,
        opts.model || "gemini-2.5-flash"
    );

    if (queue.length === 0) {
        logger.warn("AIAssistant", "Nenhum provedor de IA configurado para esta sessão.");
        return null;
    }

    const limit = Math.max(1, Math.min(30, opts.contextLimit || 10));

    try {
        const recentMessages = await prisma.message.findMany({
            where: {
                sessionId: opts.sessionId,
                remoteJid: opts.remoteJid,
                content: { not: null },
            },
            orderBy: { timestamp: "desc" },
            take: limit,
            select: {
                fromMe: true,
                content: true,
                pushName: true,
            },
        });

        const history = recentMessages
            .reverse()
            .filter((m) => m.content && m.content.trim().length > 0);

        const turns: ChatTurn[] = [];
        for (const msg of history) {
            const role: "user" | "model" = msg.fromMe ? "model" : "user";
            const text = msg.content!.trim();
            if (
                turns.length === history.length - 1 &&
                !msg.fromMe &&
                text === opts.incomingText.trim()
            ) {
                continue;
            }
            const prev = turns[turns.length - 1];
            if (prev && prev.role === role) {
                prev.text += `\n${text}`;
            } else {
                turns.push({ role, text });
            }
        }

        const userLabel = opts.senderName ? `[Cliente: ${opts.senderName}]\n` : "";
        const currentInput = `${userLabel}${opts.incomingText.trim()}`;

        const lastTurn = turns[turns.length - 1];
        if (lastTurn && lastTurn.role === "user") {
            lastTurn.text += `\n${currentInput}`;
        } else {
            turns.push({ role: "user", text: currentInput });
        }

        while (turns.length > 0 && turns[0].role !== "user") {
            turns.shift();
        }

        const isOngoingConversation = history.length > 1;
        const ongoingDirective = isOngoingConversation
            ? "\n\n[REGRA CRÍTICA DE DIÁLOGO]: A conversa com este contato JÁ ESTÁ EM ANDAMENTO. NUNCA inicie sua resposta com saudações repetitivas como 'Olá', 'Oi', 'Olá [Nome]', 'Tudo bem?', 'Como vai?', etc. Responda DIRETAMENTE ao que o usuário acabou de perguntar ou falar, de forma natural e contínua como em um bate-papo de WhatsApp."
            : "";
        const systemInstruction = ((opts.systemPrompt || "").trim() || DEFAULT_SYSTEM_PROMPT) + ongoingDirective;

        const res = await runProviderChain(opts.sessionId, queue, systemInstruction, turns);
        if (res.reply && res.usedLabel) {
            logger.info("AIAssistant", `Respondido via ${res.usedLabel} (${res.latencyMs}ms)`);
        }
        return res.reply;
    } catch (error: any) {
        logger.error("AIAssistant", `Falha inesperada no roteador de IA: ${error?.message || error}`);
        return null;
    }
}

export async function testAiProviderChain(opts: {
    sessionId: string;
    providers: AiProviderEntry[];
    fallbackGeminiApiKey: string;
    fallbackGeminiModel: string;
}) {
    const queue = buildEffectiveQueue(
        opts.providers,
        opts.fallbackGeminiApiKey,
        opts.fallbackGeminiModel
    );

    if (queue.length === 0) {
        return {
            ok: false,
            latencyMs: 0,
            attempts: [{ label: "Fila de IA", ok: false, error: "Nenhuma chave de API configurada." }],
        };
    }

    const res = await runProviderChain(
        opts.sessionId,
        queue,
        "Você é um assistente de teste. Responda apenas com a palavra: OK",
        [{ role: "user", text: "Teste de conexão. Responda apenas: OK" }]
    );

    return {
        ok: Boolean(res.reply),
        usedLabel: res.usedLabel,
        latencyMs: res.latencyMs,
        attempts: res.attempts,
    };
}

export async function transcribeAudioWithGemini(opts: {
    audioBuffer: Buffer;
    mimeType?: string | null;
    apiKey?: string | null;
}): Promise<string | null> {
    const rawKey = (opts.apiKey || process.env.GEMINI_API_KEY || "").trim();
    const apiKey = rawKey && !rawKey.startsWith("sk-") ? rawKey : (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey || !opts.audioBuffer || opts.audioBuffer.length === 0) {
        return null;
    }

    const baseMime = (opts.mimeType || "audio/ogg").split(";")[0].trim() || "audio/ogg";

    try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [
                {
                    role: "user",
                    parts: [
                        {
                            inlineData: {
                                mimeType: baseMime,
                                data: opts.audioBuffer.toString("base64"),
                            },
                        },
                        {
                            text: "Transcreva fielmente o que a pessoa fala neste áudio do WhatsApp em Português do Brasil. Retorne apenas a transcrição limpa, sem explicações.",
                        },
                    ],
                },
            ],
        });

        const transcript = response.text?.trim() || "";
        return transcript.length > 0 ? transcript : null;
    } catch (error: any) {
        logger.warn("AudioTranscribe", `Falha ao transcrever áudio com Gemini: ${error?.message || error}`);
        return null;
    }
}
