import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { chatJidFromPath } from "@/lib/jid-utils";
import { decryptNullableSecret } from "@/lib/crypto-secrets";
import { transcribeAudioWithGemini } from "@/modules/whatsapp/ai-assistant";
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

        // Busca chave Gemini: 1º botConfig.aiApiKey, 2º provedor gemini em session.config.aiProviders, 3º GEMINI_API_KEY
        let geminiKey = decryptNullableSecret(session.botConfig?.aiApiKey) || "";
        if (!geminiKey) {
            const rawProviders = Array.isArray((session.config as any)?.aiProviders)
                ? ((session.config as any).aiProviders as any[])
                : [];
            const geminiProvider = rawProviders.find((p) => p?.type === "gemini" && p?.enabled && p?.apiKey);
            if (geminiProvider?.apiKey) {
                geminiKey = decryptNullableSecret(geminiProvider.apiKey) || "";
            }
        }

        const transcript = await transcribeAudioWithGemini({
            audioBuffer: loaded.buffer,
            mimeType: loaded.mimeType,
            apiKey: geminiKey,
        });

        if (!transcript) {
            return NextResponse.json(
                {
                    status: false,
                    message: "Não foi possível transcrever este áudio. Verifique se há uma chave Gemini configurada em Configurações do Bot.",
                },
                { status: 400 }
            );
        }

        await prisma.message.update({
            where: { id: message.id },
            data: { content: transcript },
        });

        return NextResponse.json({
            status: true,
            data: { transcript, cached: false },
        });
    } catch (err) {
        console.error("POST transcribe audio error:", err);
        return NextResponse.json({ status: false, message: "Erro ao transcrever áudio" }, { status: 500 });
    }
}
