import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { chatJidFromPath } from "@/lib/jid-utils";
import { decryptNullableSecret } from "@/lib/crypto-secrets";
import { transcribeAudioSmart } from "@/modules/whatsapp/ai-assistant";
import fs from "fs/promises";
import path from "path";

async function loadAudioBuffer(mediaUrl: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const clean = mediaUrl.trim();
    if (!clean) return null;

    const ext = path.extname(clean.split("?")[0]).toLowerCase();
    const mimeByExt: Record<string, string> = {
        ".ogg": "audio/ogg",
        ".oga": "audio/ogg",
        ".opus": "audio/ogg",
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".wav": "audio/wav",
        ".webm": "audio/webm",
        ".aac": "audio/aac",
    };
    const fallbackMime = mimeByExt[ext] || "audio/ogg";

    // Local relative URL (ex.: /api/media/... ou /uploads/... ou /media/...)
    if (clean.startsWith("/")) {
        const baseName = path.basename(clean.split("?")[0]);
        const candidatePaths = [
            path.join(process.cwd(), "data", "media", baseName),
            path.join(process.cwd(), "public", "media", baseName),
            path.join(process.cwd(), "uploads", baseName),
            path.join(process.cwd(), "public", clean.replace(/^\/+/, "")),
            path.join(process.cwd(), "data", clean.replace(/^\/+/, "")),
            path.join(process.cwd(), clean.replace(/^\/+/, "")),
        ];
        for (const p of candidatePaths) {
            try {
                const buf = await fs.readFile(p);
                if (buf.length > 0) return { buffer: buf, mimeType: fallbackMime };
            } catch {
                // try next
            }
        }
        // Fallback: fetch from local server URL
        try {
            const port = process.env.PORT || "3000";
            const res = await fetch(`http://127.0.0.1:${port}${clean}`);
            if (res.ok) {
                const ab = await res.arrayBuffer();
                return {
                    buffer: Buffer.from(ab),
                    mimeType: res.headers.get("content-type") || fallbackMime,
                };
            }
        } catch {
            // ignore
        }
        return null;
    }

    if (clean.startsWith("http://") || clean.startsWith("https://")) {
        try {
            const res = await fetch(clean);
            if (!res.ok) return null;
            const ab = await res.arrayBuffer();
            return {
                buffer: Buffer.from(ab),
                mimeType: res.headers.get("content-type") || fallbackMime,
            };
        } catch {
            return null;
        }
    }

    return null;
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string; messageId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { sessionId, jid: rawJid, messageId } = await params;
        const jid = chatJidFromPath(rawJid);

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ sessionId }, { id: sessionId }] },
            select: {
                id: true,
                sessionId: true,
                userId: true,
                config: true,
                botConfig: { select: { aiApiKey: true } },
            },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const message = await prisma.message.findFirst({
            where: {
                sessionId: session.id,
                remoteJid: jid,
                OR: [{ id: messageId }, { keyId: messageId }],
            },
        });

        if (!message || message.type !== "AUDIO") {
            return NextResponse.json({ status: false, message: "Mensagem de áudio não encontrada" }, { status: 404 });
        }

        // Cache: se já transcrita anteriormente, retorna direto
        if (message.content && message.content.trim().length > 0) {
            return NextResponse.json({
                status: true,
                data: { transcript: message.content.trim(), cached: true },
            });
        }

        if (!message.mediaUrl) {
            return NextResponse.json(
                { status: false, message: "Arquivo de áudio não disponível para transcrição." },
                { status: 400 }
            );
        }

        const loaded = await loadAudioBuffer(message.mediaUrl);
        if (!loaded) {
            return NextResponse.json(
                { status: false, message: "Não foi possível carregar o arquivo de áudio no servidor." },
                { status: 404 }
            );
        }

        // Coleta chaves de IA configuradas na sessão atual (OpenRouter, Groq, Gemini)
        const extractProviders = (cfg: any): any[] =>
            Array.isArray(cfg?.aiProviders) ? (cfg.aiProviders as any[]) : [];

        const rawProviders = extractProviders(session.config);
        const botKey = decryptNullableSecret(session.botConfig?.aiApiKey) || "";

        let openRouterApiKey = botKey.startsWith("sk-or-") ? botKey : "";
        const openRouterModels: string[] = [];
        let groqApiKey = "";
        let geminiApiKey = botKey && !botKey.startsWith("sk-") ? botKey : "";

        for (const p of rawProviders) {
            if (!p?.enabled || !p?.apiKey) continue;
            const plain = (decryptNullableSecret(p.apiKey) || "").trim();
            if (!plain) continue;
            if (p.type === "openrouter") {
                if (!openRouterApiKey && plain.startsWith("sk-or-")) openRouterApiKey = plain;
                if (p.model) openRouterModels.push(String(p.model));
            } else if (p.type === "groq" && !groqApiKey && plain.startsWith("gsk_")) {
                groqApiKey = plain;
            } else if (p.type === "gemini" && !geminiApiKey && !plain.startsWith("sk-")) {
                geminiApiKey = plain;
            }
        }

        // Se a sessão atual ainda não tiver OpenRouter configurado, reaproveita de outra sessão do mesmo usuário
        if (!openRouterApiKey && session.userId) {
            const siblingSessions = await prisma.session.findMany({
                where: { userId: session.userId, id: { not: session.id } },
                select: { config: true },
            });
            for (const sib of siblingSessions) {
                const sibProviders = extractProviders(sib.config);
                for (const p of sibProviders) {
                    if (!p?.enabled || !p?.apiKey) continue;
                    const plain = (decryptNullableSecret(p.apiKey) || "").trim();
                    if (!plain) continue;
                    if (p.type === "openrouter") {
                        if (!openRouterApiKey && plain.startsWith("sk-or-")) openRouterApiKey = plain;
                        if (p.model) openRouterModels.push(String(p.model));
                    } else if (p.type === "groq" && !groqApiKey && plain.startsWith("gsk_")) {
                        groqApiKey = plain;
                    } else if (p.type === "gemini" && !geminiApiKey && !plain.startsWith("sk-")) {
                        geminiApiKey = plain;
                    }
                }
            }
        }

        const result = await transcribeAudioSmart({
            audioBuffer: loaded.buffer,
            mimeType: loaded.mimeType,
            openRouterApiKey,
            openRouterModels,
            groqApiKey,
            geminiApiKey,
        });

        if (!result.transcript) {
            return NextResponse.json(
                {
                    status: false,
                    message:
                        result.lastError ||
                        "Não foi possível transcrever este áudio. Verifique sua chave OpenRouter, Groq ou Gemini em Configurações do Bot.",
                },
                { status: 400 }
            );
        }

        await prisma.message.update({
            where: { id: message.id },
            data: { content: result.transcript },
        });

        return NextResponse.json({
            status: true,
            data: { transcript: result.transcript, cached: false, provider: result.provider },
        });
    } catch (err) {
        console.error("POST transcribe audio error:", err);
        return NextResponse.json({ status: false, message: "Erro ao transcrever áudio" }, { status: 500 });
    }
}
