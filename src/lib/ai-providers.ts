export type AiProviderType =
    | "groq"
    | "gemini"
    | "openrouter"
    | "cerebras"
    | "mistral"
    | "openai_compatible";

export interface AiProviderEntry {
    id: string;
    type: AiProviderType;
    label: string;
    apiKey: string;
    model: string;
    baseUrl?: string;
    enabled: boolean;
}

export interface AiProviderPreset {
    type: AiProviderType;
    label: string;
    defaultModel: string;
    suggestedModels: string[];
    defaultBaseUrl?: string;
    freeTierNote: string;
    apiKeyUrl: string;
    apiKeyPlaceholder: string;
}

export const AI_PROVIDER_PRESETS: Record<AiProviderType, AiProviderPreset> = {
    groq: {
        type: "groq",
        label: "Groq (Grátis · Ultrarrápido)",
        defaultModel: "llama-3.3-70b-versatile",
        suggestedModels: [
            "llama-3.3-70b-versatile",
            "llama-3.1-8b-instant",
            "gemma2-9b-it",
        ],
        defaultBaseUrl: "https://api.groq.com/openai/v1/chat/completions",
        freeTierNote: "Plano gratuito oficial com alta velocidade e boa cota diária.",
        apiKeyUrl: "https://console.groq.com/keys",
        apiKeyPlaceholder: "gsk_...",
    },
    gemini: {
        type: "gemini",
        label: "Google Gemini (Grátis)",
        defaultModel: "gemini-2.5-flash",
        suggestedModels: [
            "gemini-2.5-flash",
            "gemini-2.5-flash-lite",
            "gemini-2.0-flash",
        ],
        freeTierNote: "Camada gratuita oficial do Google AI Studio.",
        apiKeyUrl: "https://aistudio.google.com/apikey",
        apiKeyPlaceholder: "AIzaSy...",
    },
    openrouter: {
        type: "openrouter",
        label: "OpenRouter (Modelos :free)",
        defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
        suggestedModels: [
            "meta-llama/llama-3.3-70b-instruct:free",
            "google/gemma-3-27b-it:free",
            "openrouter/free",
        ],
        defaultBaseUrl: "https://openrouter.ai/api/v1/chat/completions",
        freeTierNote: "Agrega diversos modelos gratuitos (:free) em uma única chave.",
        apiKeyUrl: "https://openrouter.ai/keys",
        apiKeyPlaceholder: "sk-or-v1-...",
    },
    cerebras: {
        type: "cerebras",
        label: "Cerebras (Grátis · Ultrarrápido)",
        defaultModel: "llama-3.3-70b",
        suggestedModels: ["llama-3.3-70b", "llama3.1-8b"],
        defaultBaseUrl: "https://api.cerebras.ai/v1/chat/completions",
        freeTierNote: "Camada gratuita oficial com inferência instantânea.",
        apiKeyUrl: "https://cloud.cerebras.ai/",
        apiKeyPlaceholder: "csk-...",
    },
    mistral: {
        type: "mistral",
        label: "Mistral AI (Camada Grátis)",
        defaultModel: "mistral-small-latest",
        suggestedModels: ["mistral-small-latest", "open-mistral-nemo"],
        defaultBaseUrl: "https://api.mistral.ai/v1/chat/completions",
        freeTierNote: "Plano Experiment gratuito oficial da Mistral.",
        apiKeyUrl: "https://console.mistral.ai/api-keys/",
        apiKeyPlaceholder: "...",
    },
    openai_compatible: {
        type: "openai_compatible",
        label: "Custom / Proxy (OpenAI-Compatible)",
        defaultModel: "gpt-4o-mini",
        suggestedModels: ["gpt-4o-mini", "deepseek-chat"],
        defaultBaseUrl: "https://api.openai.com/v1/chat/completions",
        freeTierNote: "Compatível com OpenAI, LiteLLM, One-API, DeepSeek ou qualquer proxy.",
        apiKeyUrl: "https://platform.openai.com/api-keys",
        apiKeyPlaceholder: "sk-...",
    },
};

export interface ProviderCooldownInfo {
    untilMs: number;
    reason: string;
    statusCode?: number;
}

const providerCooldowns = new Map<string, ProviderCooldownInfo>();
const lastSuccessBySession = new Map<string, { providerId: string; label: string; at: number }>();

function cooldownKey(sessionId: string, providerId: string): string {
    return `${sessionId}:${providerId}`;
}

export function isProviderInCooldown(sessionId: string, providerId: string): ProviderCooldownInfo | null {
    const info = providerCooldowns.get(cooldownKey(sessionId, providerId));
    if (!info) return null;
    if (Date.now() >= info.untilMs) {
        providerCooldowns.delete(cooldownKey(sessionId, providerId));
        return null;
    }
    return info;
}

export function markProviderCooldown(
    sessionId: string,
    providerId: string,
    durationMs: number,
    reason: string,
    statusCode?: number
) {
    providerCooldowns.set(cooldownKey(sessionId, providerId), {
        untilMs: Date.now() + durationMs,
        reason: reason.slice(0, 180),
        statusCode,
    });
}

export function clearProviderCooldown(sessionId: string, providerId: string) {
    providerCooldowns.delete(cooldownKey(sessionId, providerId));
}

export function recordProviderSuccess(sessionId: string, providerId: string, label: string) {
    clearProviderCooldown(sessionId, providerId);
    lastSuccessBySession.set(sessionId, { providerId, label, at: Date.now() });
}

export function getSessionAiRuntimeStatus(sessionId: string, providerIds: string[]) {
    const now = Date.now();
    const statuses: Record<
        string,
        { state: "READY" | "COOLDOWN"; remainingSeconds: number; reason?: string }
    > = {};

    for (const id of providerIds) {
        const cd = isProviderInCooldown(sessionId, id);
        if (cd) {
            statuses[id] = {
                state: "COOLDOWN",
                remainingSeconds: Math.max(1, Math.ceil((cd.untilMs - now) / 1000)),
                reason: cd.reason,
            };
        } else {
            statuses[id] = { state: "READY", remainingSeconds: 0 };
        }
    }

    return {
        statuses,
        lastUsed: lastSuccessBySession.get(sessionId) || null,
    };
}

export function resolveProviderBaseUrl(entry: AiProviderEntry): string {
    const custom = (entry.baseUrl || "").trim();
    if (custom) {
        if (custom.endsWith("/chat/completions")) return custom;
        return `${custom.replace(/\/+$/, "")}/chat/completions`;
    }
    return AI_PROVIDER_PRESETS[entry.type]?.defaultBaseUrl || "https://api.openai.com/v1/chat/completions";
}
