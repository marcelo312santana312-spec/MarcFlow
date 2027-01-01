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

function resolveAudioFormat(mimeType?: string | null): string {
    const m = (mimeType || "audio/ogg").toLowerCase();
    if (m.includes("mp3") || m.includes("mpeg")) return "mp3";
    if (m.includes("wav")) return "wav";
    if (m.includes("m4a") || m.includes("mp4")) return "m4a";
    if (m.includes("webm")) return "webm";
    if (m.includes("aac")) return "aac";
    if (m.includes("flac")) return "flac";
    return "ogg";
}

export async function transcribeAudioWithOpenRouter(opts: {
    audioBuffer: Buffer;
    mimeType?: string | null;
    apiKey: string;
    preferredModels?: string[];
}): Promise<{ transcript: string | null; modelUsed?: string; lastError?: string }> {
    const apiKey = (opts.apiKey || "").trim();
    if (!apiKey || !opts.audioBuffer || opts.audioBuffer.length === 0) {
        return { transcript: null, lastError: "Chave OpenRouter ou áudio ausente" };
    }

    const format = resolveAudioFormat(opts.mimeType);
    const base64Audio = opts.audioBuffer.toString("base64");

    // Prioriza modelos configurados que suportam áudio (gemma-4, gemini, voxtral, audio, omni)
    // seguidos pelos modelos de áudio mais confiáveis do OpenRouter (grátis primeiro, depois econômicos)
    const configuredAudioCapable = (opts.preferredModels || [])
        .map((m) => String(m || "").trim())
        .filter((m) => /gemma-4|gemini|audio|voxtral|omni/i.test(m));

    const fallbackAudioModels = [
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "google/gemini-2.5-flash-lite",
        "mistralai/voxtral-small-24b-2507",
        "qwen/qwen3.8-omni-flash",
        "google/gemini-3.1-flash-lite",
    ];

    const modelQueue = Array.from(new Set([...configuredAudioCapable, ...fallbackAudioModels]));
    let lastError = "";

    for (const model of modelQueue) {
        try {
            const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${apiKey}`,
                    "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://marcflow.marctech.me",
                    "X-Title": "MarcFlow Audio Transcribe",
                },
                body: JSON.stringify({
                    model,
                    temperature: 0,
                    max_tokens: 1500,
                    messages: [
                        {
                            role: "user",
                            content: [
                                {
                                    type: "text",
                                    text: "Transcreva fielmente o que a pessoa fala neste áudio do WhatsApp em Português do Brasil. Retorne apenas a transcrição limpa, sem explicações e sem aspas extras.",
                                },
                                {
                                    type: "input_audio",
                                    input_audio: {
                                        data: base64Audio,
                                        format,
                                    },
                                },
                            ],
                        },
                    ],
                }),
                signal: AbortSignal.timeout(45_000),
            });

            if (!res.ok) {
                const errText = await res.text().catch(() => "");
                lastError = `OpenRouter (${model}) HTTP ${res.status}: ${errText.slice(0, 180)}`;
                logger.warn("AudioTranscribe", lastError);
                // 402 = saldo insuficiente na conta para áudio — não adianta tentar os outros modelos do OpenRouter
                if (res.status === 402) break;
                continue;
            }

            const data = await res.json().catch(() => null);
            const rawContent = data?.choices?.[0]?.message?.content;
            const transcript =
                typeof rawContent === "string"
                    ? rawContent.trim()
                    : Array.isArray(rawContent)
                      ? rawContent
                            .map((p: any) => (typeof p === "string" ? p : p?.text || ""))
                            .join(" ")
                            .trim()
                      : "";

            if (transcript.length > 0) {
                logger.info("AudioTranscribe", `Áudio transcrito via OpenRouter (${model})`);
                return { transcript, modelUsed: model };
            }
            lastError = `OpenRouter (${model}) retornou transcrição vazia.`;
        } catch (err: any) {
            lastError = `OpenRouter (${model}) falhou: ${err?.message || err}`;
            logger.warn("AudioTranscribe", lastError);
        }
    }

    return { transcript: null, lastError };
}

export async function transcribeAudioWithGroq(opts: {
    audioBuffer: Buffer;
    mimeType?: string | null;
    apiKey: string;
}): Promise<{ transcript: string | null; lastError?: string }> {
    const apiKey = (opts.apiKey || "").trim();
    if (!apiKey || !opts.audioBuffer || opts.audioBuffer.length === 0) {
        return { transcript: null, lastError: "Chave Groq ou áudio ausente" };
    }

    const format = resolveAudioFormat(opts.mimeType);
    const baseMime = (opts.mimeType || "audio/ogg").split(";")[0].trim() || "audio/ogg";

    try {
        const form = new FormData();
        const blob = new Blob([new Uint8Array(opts.audioBuffer)], { type: baseMime });
        form.append("file", blob, `audio.${format}`);
        form.append("model", "whisper-large-v3-turbo");
        form.append("language", "pt");
        form.append("response_format", "json");

        const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
            },
            body: form,
            signal: AbortSignal.timeout(45_000),
        });

        if (!res.ok) {
            const errText = await res.text().catch(() => "");
            const msg = `Groq Whisper HTTP ${res.status}: ${errText.slice(0, 180)}`;
            logger.warn("AudioTranscribe", msg);
            return { transcript: null, lastError: msg };
        }

        const data = await res.json().catch(() => null);
        const transcript = String(data?.text || "").trim();
        if (transcript.length > 0) {
            logger.info("AudioTranscribe", "Áudio transcrito via Groq Whisper (whisper-large-v3-turbo)");
            return { transcript };
        }
        return { transcript: null, lastError: "Groq Whisper retornou texto vazio." };
    } catch (err: any) {
        const msg = `Groq Whisper falhou: ${err?.message || err}`;
        logger.warn("AudioTranscribe", msg);
        return { transcript: null, lastError: msg };
    }
}

export async function transcribeAudioSmart(opts: {
    audioBuffer: Buffer;
    mimeType?: string | null;
    openRouterApiKey?: string | null;
    openRouterModels?: string[];
    groqApiKey?: string | null;
    geminiApiKey?: string | null;
}): Promise<{ transcript: string | null; provider?: string; lastError?: string }> {
    let lastError = "";

    // 1. Padrão: Groq Whisper (whisper-large-v3-turbo) — mais rápido e gratuito
    const groqKey = (opts.groqApiKey || process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
        const res = await transcribeAudioWithGroq({
            audioBuffer: opts.audioBuffer,
            mimeType: opts.mimeType,
            apiKey: groqKey,
        });
        if (res.transcript) {
            return { transcript: res.transcript, provider: "Groq Whisper" };
        }
        if (res.lastError) lastError = res.lastError;
    }

    // 2. Fallback: Google Gemini
    const geminiKey = (opts.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
    if (geminiKey && !geminiKey.startsWith("sk-")) {
        const transcript = await transcribeAudioWithGemini({
            audioBuffer: opts.audioBuffer,
            mimeType: opts.mimeType,
            apiKey: geminiKey,
        });
        if (transcript) {
            return { transcript, provider: "Google Gemini" };
        }
        lastError = lastError || "Falha ao transcrever com Google Gemini.";
    }

    // 3. Fallback: OpenRouter
    const orKey = (opts.openRouterApiKey || process.env.OPENROUTER_API_KEY || "").trim();
    if (orKey) {
        const res = await transcribeAudioWithOpenRouter({
            audioBuffer: opts.audioBuffer,
            mimeType: opts.mimeType,
            apiKey: orKey,
            preferredModels: opts.openRouterModels,
        });
        if (res.transcript) {
            return { transcript: res.transcript, provider: `OpenRouter (${res.modelUsed || "auto"})` };
        }
        if (res.lastError) lastError = res.lastError;
    }

    return {
        transcript: null,
        lastError:
            lastError ||
            "Nenhum provedor de IA (Groq, Gemini ou OpenRouter) configurado para transcrição de áudio.",
    };
}
