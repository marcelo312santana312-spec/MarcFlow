import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import {
    decryptNullableSecret,
    encryptSecret,
    maskSecretValue,
} from "@/lib/crypto-secrets";
import {
    AI_PROVIDER_PRESETS,
    type AiProviderEntry,
    type AiProviderType,
    getSessionAiRuntimeStatus,
} from "@/lib/ai-providers";
import { testAiProviderChain } from "@/modules/whatsapp/ai-assistant";
import { z } from "zod";

const VALID_TYPES: AiProviderType[] = [
    "groq",
    "gemini",
    "openrouter",
    "cerebras",
    "mistral",
    "openai_compatible",
];

const providerSchema = z.object({
    id: z.string().min(1).max(64),
    type: z.enum(["groq", "gemini", "openrouter", "cerebras", "mistral", "openai_compatible"]),
    label: z.string().min(1).max(80),
    apiKey: z.string().max(400).optional().default(""),
    model: z.string().min(1).max(120),
    baseUrl: z.string().max(300).optional().default(""),
    enabled: z.boolean().default(true),
});

const saveSchema = z.object({
    providers: z.array(providerSchema).max(12),
});

function isMasked(val?: string | null): boolean {
    if (!val) return false;
    return val.includes("•") || val.includes("***") || val.includes("...");
}

function readStoredProviders(config: any): AiProviderEntry[] {
    const raw = (config as any)?.aiProviders;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
        (p: any) =>
            p &&
            typeof p.id === "string" &&
            VALID_TYPES.includes(p.type) &&
            typeof p.model === "string"
    );
}

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        const { sessionId } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ sessionId }, { id: sessionId }] },
            select: { id: true, sessionId: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const stored = readStoredProviders(session.config);
        const runtime = getSessionAiRuntimeStatus(
            session.id,
            stored.map((p) => p.id)
        );

        const masked = stored.map((p) => ({
            ...p,
            apiKey: p.apiKey ? maskSecretValue(p.apiKey) : "",
            hasApiKey: Boolean(p.apiKey),
            runtime: runtime.statuses[p.id] || { state: "READY", remainingSeconds: 0 },
        }));

        return NextResponse.json({
            status: true,
            data: {
                providers: masked,
                lastUsed: runtime.lastUsed,
            },
        });
    } catch (err) {
        console.error("GET /api/sessions/[sessionId]/ai-providers error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar fila de IA" }, { status: 500 });
    }
}

export async function PUT(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { sessionId } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const body = await req.json();
        const parsed = saveSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Dados inválidos", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ sessionId }, { id: sessionId }] },
            select: { id: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const currentConfig = ((session.config as any) || {}) as Record<string, any>;
        const prevList = readStoredProviders(currentConfig);
        const prevById = new Map(prevList.map((p) => [p.id, p]));

        const nextProviders: AiProviderEntry[] = parsed.data.providers.map((p) => {
            const prev = prevById.get(p.id);
            let storedKey = prev?.apiKey || "";
            const incomingKey = (p.apiKey || "").trim();
            if (incomingKey && !isMasked(incomingKey)) {
                storedKey = encryptSecret(incomingKey) || "";
            } else if (!incomingKey && !prev?.apiKey) {
                storedKey = "";
            }
            return {
                id: p.id,
                type: p.type,
                label: p.label.trim() || AI_PROVIDER_PRESETS[p.type].label,
                apiKey: storedKey,
                model: p.model.trim() || AI_PROVIDER_PRESETS[p.type].defaultModel,
                baseUrl: (p.baseUrl || "").trim(),
                enabled: Boolean(p.enabled),
            };
        });

        await prisma.session.update({
            where: { id: session.id },
            data: {
                config: {
                    ...currentConfig,
                    aiProviders: nextProviders,
                } as any,
            },
        });

        const runtime = getSessionAiRuntimeStatus(
            session.id,
            nextProviders.map((p) => p.id)
        );

        return NextResponse.json({
            status: true,
            message: "Fila de provedores de IA salva!",
            data: {
                providers: nextProviders.map((p) => ({
                    ...p,
                    apiKey: p.apiKey ? maskSecretValue(p.apiKey) : "",
                    hasApiKey: Boolean(p.apiKey),
                    runtime: runtime.statuses[p.id] || { state: "READY", remainingSeconds: 0 },
                })),
                lastUsed: runtime.lastUsed,
            },
        });
    } catch (err) {
        console.error("PUT /api/sessions/[sessionId]/ai-providers error:", err);
        return NextResponse.json({ status: false, message: "Erro ao salvar fila de IA" }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        const { sessionId } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ sessionId }, { id: sessionId }] },
            select: { id: true, config: true, botConfig: { select: { aiApiKey: true, aiModel: true } } },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const stored = readStoredProviders(session.config).map((p) => ({
            ...p,
            apiKey: decryptNullableSecret(p.apiKey) || "",
        }));

        const result = await testAiProviderChain({
            sessionId: session.id,
            providers: stored,
            fallbackGeminiApiKey: decryptNullableSecret(session.botConfig?.aiApiKey) || "",
            fallbackGeminiModel: session.botConfig?.aiModel || "gemini-2.5-flash",
        });

        return NextResponse.json({
            status: result.ok,
            message: result.ok
                ? `Sucesso via ${result.usedLabel} (${result.latencyMs}ms)`
                : "Nenhum provedor conseguiu responder. Verifique as chaves e cotas.",
            data: result,
        });
    } catch (err) {
        console.error("POST /api/sessions/[sessionId]/ai-providers error:", err);
        return NextResponse.json({ status: false, message: "Erro ao testar fila de IA" }, { status: 500 });
    }
}
