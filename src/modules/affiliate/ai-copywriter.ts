import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { decryptSecret } from "@/lib/crypto-secrets";
import {
    type AiProviderEntry,
    isProviderInCooldown,
    resolveProviderBaseUrl,
} from "@/lib/ai-providers";

export interface OfferCopyInput {
    sessionId: string;
    platform: "shopee" | "mercadolivre";
    title: string;
    price?: number;
    originalPrice?: number;
    discountPercent?: number;
    freeShipping?: boolean;
    rating?: number;
    sales?: number;
    category?: string;
}

const SYSTEM_PROMPT = `Você é um copywriter especialista em grupos brasileiros de ofertas e achadinhos no WhatsApp.
Sua tarefa é transformar o título técnico de um produto em uma chamada curta, natural e de alta conversão.
Regras obrigatórias:
- Responda APENAS com 2 linhas curtas (máximo 190 caracteres no total), sem aspas, sem introduções e sem explicar nada.
- Linha 1: gancho forte com 1 emoji + nome limpo e claro do produto (em *negrito* do WhatsApp).
- Linha 2: 1 frase curta destacando o benefício real ou o tamanho do desconto/avaliação.
- NUNCA invente preço, cupom ou frete grátis que não foram informados.
- Escreva em Português do Brasil natural, direto e confiável.`;

async function callProviderFast(entry: AiProviderEntry, userPrompt: string): Promise<string | null> {
    if (entry.type === "gemini") {
        const ai = new GoogleGenAI({ apiKey: entry.apiKey });
        const response = await Promise.race([
            ai.models.generateContent({
                model: entry.model || "gemini-2.5-flash",
                contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                config: { systemInstruction: SYSTEM_PROMPT },
            }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
        ]);
        return response.text?.trim() || null;
    }

    const url = resolveProviderBaseUrl(entry);
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${entry.apiKey}`,
    };
    if (entry.type === "openrouter") {
        headers["HTTP-Referer"] = process.env.NEXTAUTH_URL || "https://marcflow.marctech.me";
        headers["X-Title"] = "MarcFlow";
    }

    const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
            model: entry.model,
            messages: [
                { role: "system", content: SYSTEM_PROMPT },
                { role: "user", content: userPrompt },
            ],
            temperature: 0.7,
            max_tokens: 140,
        }),
        signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
    }
    const data: any = await res.json().catch(() => null);
    return String(data?.choices?.[0]?.message?.content || "").trim() || null;
}

function buildProviderCandidates(sessionConfig: any): AiProviderEntry[] {
    const candidates: AiProviderEntry[] = [];
    const seenKeys = new Set<string>();

    const rawProviders = Array.isArray(sessionConfig?.aiProviders) ? sessionConfig.aiProviders : [];
    for (const p of rawProviders) {
        if (!p || p.enabled === false) continue;
        const apiKey = decryptSecret(String(p.apiKey || "")).trim();
        if (!apiKey) continue;
        if (p.type === "openrouter" && !apiKey.startsWith("sk-or-")) continue;
        const dedupe = `${p.type}:${p.model}:${apiKey.slice(-6)}`;
        if (seenKeys.has(dedupe)) continue;
        seenKeys.add(dedupe);
        candidates.push({
            id: String(p.id || dedupe),
            type: p.type,
            label: String(p.label || p.type),
            apiKey,
            model: String(p.model || ""),
            baseUrl: p.baseUrl ? String(p.baseUrl) : undefined,
            enabled: true,
        });
    }

    // Fallback para chave legada da sessão (Gemini)
    const legacyKey = decryptSecret(String(sessionConfig?.aiApiKey || "")).trim();
    if (legacyKey && !legacyKey.startsWith("sk-")) {
        const dedupe = `gemini:legacy:${legacyKey.slice(-6)}`;
        if (!seenKeys.has(dedupe)) {
            seenKeys.add(dedupe);
            candidates.push({
                id: "legacy-gemini",
                type: "gemini",
                label: "Gemini (Sessão)",
                apiKey: legacyKey,
                model: String(sessionConfig?.aiModel || "gemini-2.5-flash"),
                enabled: true,
            });
        }
    }

    // Fallbacks globais de ambiente (.env)
    const envGroq = (process.env.GROQ_API_KEY || "").trim();
    if (envGroq) {
        candidates.push({
            id: "env-groq",
            type: "groq",
            label: "Groq (Env)",
            apiKey: envGroq,
            model: "llama-3.3-70b-versatile",
            enabled: true,
        });
    }
    const envGemini = (process.env.GEMINI_API_KEY || "").trim();
    if (envGemini && !envGemini.startsWith("sk-")) {
        candidates.push({
            id: "env-gemini",
            type: "gemini",
            label: "Gemini (Env)",
            apiKey: envGemini,
            model: "gemini-2.5-flash",
            enabled: true,
        });
    }
    const envOr = (process.env.OPENROUTER_API_KEY || "").trim();
    if (envOr.startsWith("sk-or-")) {
        candidates.push({
            id: "env-openrouter",
            type: "openrouter",
            label: "OpenRouter (Env)",
            apiKey: envOr,
            model: "meta-llama/llama-3.3-70b-instruct:free",
            enabled: true,
        });
    }

    return candidates;
}

/**
 * Gera uma chamada curta de alta conversão com IA para a oferta.
 * Se não houver IA configurada ou ocorrer erro, retorna null (fallback silencioso para o texto padrão).
 */
export async function generateOfferAiCopy(input: OfferCopyInput): Promise<string | null> {
    try {
        const session = await prisma.session.findUnique({
            where: { sessionId: input.sessionId },
            select: { id: true, config: true },
        });
        const candidates = buildProviderCandidates(session?.config || {});
        if (candidates.length === 0) return null;

        const details: string[] = [
            `Loja: ${input.platform === "mercadolivre" ? "Mercado Livre" : "Shopee"}`,
            `Produto: ${input.title.slice(0, 180)}`,
        ];
        if (input.price && input.price > 0) {
            details.push(`Preço atual: R$ ${input.price.toFixed(2).replace(".", ",")}`);
        }
        if (input.originalPrice && input.originalPrice > (input.price || 0)) {
            details.push(`Preço anterior: R$ ${input.originalPrice.toFixed(2).replace(".", ",")}`);
        }
        if (input.discountPercent && input.discountPercent > 0) {
            details.push(`Desconto: ${Math.round(input.discountPercent)}% OFF`);
        }
        if (input.rating && input.rating >= 4) {
            details.push(`Avaliação: ${input.rating.toFixed(1)} estrelas`);
        }
        if (input.sales && input.sales >= 50) {
            details.push(`Vendas: +${input.sales} vendidos`);
        }
        if (input.freeShipping) {
            details.push("Benefício: Frete Grátis");
        }
        if (input.category) {
            details.push(`Categoria: ${input.category}`);
        }

        const userPrompt = `Crie a chamada de oferta para WhatsApp com base nestes dados:\n${details.join("\n")}`;

        for (const entry of candidates.slice(0, 4)) {
            if (session?.id && isProviderInCooldown(session.id, entry.id)) continue;
            try {
                const text = await callProviderFast(entry, userPrompt);
                if (text && text.length >= 15 && text.length <= 320) {
                    return text.replace(/^["']|["']$/g, "").trim();
                }
            } catch (err: any) {
                logger.debug("OfferAiCopy", `Provedor ${entry.label} falhou: ${err?.message || err}`);
            }
        }
        return null;
    } catch {
        return null;
    }
}
