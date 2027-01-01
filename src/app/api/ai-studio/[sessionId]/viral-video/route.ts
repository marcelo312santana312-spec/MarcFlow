import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { decryptNullableSecret } from "@/lib/crypto-secrets";
import { AUTOPILOT_MEDIA_DIR, ensureAutoPilotMediaDir } from "@/modules/autopilot/scheduler";
import { generateSafeMediaFilename } from "@/modules/autopilot/drive";
import { fetchProductMetadataForVideo, generateViralVideoScript } from "@/modules/viral-video/script-generator";
import { analyzeAndCloneVideoStyle } from "@/modules/viral-video/style-cloner";
import { enqueueViralVideoJob, getViralVideoJob, listViralVideoJobs } from "@/modules/viral-video/job-manager";
import { resolveChromiumExecutablePath } from "@/modules/viral-video/renderer";
import {
    extractPublicDriveStatus,
    parseGoogleDriveFolderId,
} from "@/modules/google-drive/uploader";
import type {
    ViralVideoBrandConfig,
    ViralVideoCustomStyle,
    ViralVideoDurationTarget,
    ViralVideoMode,
    ViralVideoQuality,
} from "@/modules/viral-video/types";

const MAX_REF_VIDEO_BYTES = 45 * 1024 * 1024; // 45 MB

const DEFAULT_BRAND: ViralVideoBrandConfig = {
    badgeInitials: "MS",
    topTag: "IA • BRASIL",
    accentColor: "#10b981",
    ctaText: "Link no Status →",
    ctaSubtext: "Oferta por tempo limitado",
};

function sanitizeBrand(raw: any): ViralVideoBrandConfig {
    if (!raw || typeof raw !== "object") return { ...DEFAULT_BRAND };
    const badgeInitials = String(raw.badgeInitials || DEFAULT_BRAND.badgeInitials)
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 4)
        .toUpperCase() || "MS";
    const topTag = String(raw.topTag || DEFAULT_BRAND.topTag).trim().slice(0, 32) || "IA • BRASIL";
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(raw.accentColor || ""))
        ? String(raw.accentColor)
        : DEFAULT_BRAND.accentColor;
    const ctaText = String(raw.ctaText || DEFAULT_BRAND.ctaText).trim().slice(0, 42) || "Link no Status →";
    const ctaSubtext = String(raw.ctaSubtext ?? DEFAULT_BRAND.ctaSubtext).trim().slice(0, 64);
    return { badgeInitials, topTag, accentColor, ctaText, ctaSubtext };
}

async function resolveSessionAndKeys(sessionId: string) {
    const session = await prisma.session.findUnique({
        where: { sessionId },
        select: {
            id: true,
            userId: true,
            config: true,
            botConfig: {
                select: {
                    aiApiKey: true,
                },
            },
        },
    });
    if (!session) return null;

    const plainAiApiKey = (decryptNullableSecret(session.botConfig?.aiApiKey) || "").trim();
    const rawProviders = Array.isArray((session.config as any)?.aiProviders)
        ? ((session.config as any).aiProviders as any[])
        : [];

    let openRouterApiKey = plainAiApiKey.startsWith("sk-or-") ? plainAiApiKey : "";
    let groqApiKey = plainAiApiKey.startsWith("gsk_") ? plainAiApiKey : "";
    let geminiApiKey = plainAiApiKey && !plainAiApiKey.startsWith("sk-") && !plainAiApiKey.startsWith("gsk_") ? plainAiApiKey : "";

    for (const p of rawProviders) {
        if (!p?.enabled || !p?.apiKey) continue;
        const plain = (decryptNullableSecret(p.apiKey) || "").trim();
        if (!plain) continue;
        if (p.type === "openrouter" && !openRouterApiKey && plain.startsWith("sk-or-")) {
            openRouterApiKey = plain;
        } else if (p.type === "groq" && !groqApiKey && plain.startsWith("gsk_")) {
            groqApiKey = plain;
        } else if (p.type === "gemini" && !geminiApiKey && !plain.startsWith("sk-") && !plain.startsWith("gsk_")) {
            geminiApiKey = plain;
        }
    }

    geminiApiKey = geminiApiKey || (process.env.GEMINI_API_KEY || "").trim();
    groqApiKey = groqApiKey || (process.env.GROQ_API_KEY || "").trim();
    openRouterApiKey = openRouterApiKey || (process.env.OPENROUTER_API_KEY || "").trim();

    const savedBrand = sanitizeBrand((session.config as any)?.viralBrand);
    const savedStyles: ViralVideoCustomStyle[] = Array.isArray((session.config as any)?.viralStyles)
        ? (session.config as any).viralStyles
        : [];
    return {
        session,
        geminiApiKey: geminiApiKey || null,
        groqApiKey: groqApiKey || null,
        openRouterApiKey: openRouterApiKey || null,
        savedBrand,
        savedStyles,
    };
}

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ sessionId: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { sessionId } = await context.params;
    const allowed = await canAccessSession(user.id, user.role, sessionId);
    if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const jobId = request.nextUrl.searchParams.get("jobId");
    if (jobId) {
        const job = getViralVideoJob(jobId);
        if (!job || job.sessionId !== sessionId) {
            return NextResponse.json({ error: "Job não encontrado" }, { status: 404 });
        }
        return NextResponse.json({ status: true, job });
    }

    const resolved = await resolveSessionAndKeys(sessionId);
    const libraries = await prisma.contentLibrary.findMany({
        where: { userId: user.id },
        select: { id: true, name: true },
        orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
        status: true,
        brand: resolved?.savedBrand || DEFAULT_BRAND,
        styles: resolved?.savedStyles || [],
        drive: extractPublicDriveStatus(resolved?.session?.config),
        jobs: listViralVideoJobs(sessionId),
        libraries,
        chromiumReady: Boolean(resolveChromiumExecutablePath()),
    });
}

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ sessionId: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { sessionId } = await context.params;
    const allowed = await canAccessSession(user.id, user.role, sessionId);
    if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const resolved = await resolveSessionAndKeys(sessionId);
    if (!resolved) return NextResponse.json({ error: "Sessão não encontrada" }, { status: 404 });

    const contentType = (request.headers.get("content-type") || "").toLowerCase();

    // 0. Clonar Estilo de Vídeo de Referência (multipart/form-data com arquivo MP4/MOV)
    if (contentType.includes("multipart/form-data")) {
        const formData = await request.formData().catch(() => null);
        if (!formData) {
            return NextResponse.json({ error: "Envio multipart inválido." }, { status: 400 });
        }
        const file = formData.get("video");
        const styleName = String(formData.get("styleName") || "").trim() || "Estilo Clonado";
        if (!(file instanceof File)) {
            return NextResponse.json({ error: "Selecione um vídeo de referência (MP4, MOV ou WEBM)." }, { status: 400 });
        }
        if (file.size === 0 || file.size > MAX_REF_VIDEO_BYTES) {
            return NextResponse.json({ error: "O vídeo de referência deve ter até 45 MB." }, { status: 400 });
        }

        const buf = Buffer.from(await file.arrayBuffer());
        const cloned = await analyzeAndCloneVideoStyle({
            videoBuffer: buf,
            styleName,
            geminiApiKey: resolved.geminiApiKey,
            groqApiKey: resolved.groqApiKey,
            openRouterApiKey: resolved.openRouterApiKey,
        });

        const currentConfig =
            resolved.session.config && typeof resolved.session.config === "object"
                ? { ...(resolved.session.config as Record<string, any>) }
                : {};
        const nextStyles = [cloned, ...resolved.savedStyles.filter((s) => s.id !== cloned.id)].slice(0, 20);
        currentConfig.viralStyles = nextStyles;

        await prisma.session.update({
            where: { id: resolved.session.id },
            data: { config: currentConfig },
        });

        return NextResponse.json({
            status: true,
            style: cloned,
            styles: nextStyles,
            message: `Estilo "${cloned.name}" clonado e salvo com sucesso!`,
        });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");

    // Salvar link/ID da pasta do Google Drive do cliente
    if (action === "save-drive-folder") {
        const folderUrl = String(body.folderUrl || "").trim();
        const folderId = folderUrl ? parseGoogleDriveFolderId(folderUrl) : null;
        if (folderUrl && !folderId) {
            return NextResponse.json(
                { error: "Link da pasta do Google Drive inválido. Cole a URL completa da pasta (drive.google.com/drive/folders/...)." },
                { status: 400 }
            );
        }
        const currentConfig =
            resolved.session.config && typeof resolved.session.config === "object"
                ? { ...(resolved.session.config as Record<string, any>) }
                : {};
        currentConfig.googleDrive = {
            ...(currentConfig.googleDrive || {}),
            folderUrl: folderUrl || null,
            folderId,
        };
        await prisma.session.update({
            where: { id: resolved.session.id },
            data: { config: currentConfig },
        });
        return NextResponse.json({
            status: true,
            drive: extractPublicDriveStatus(currentConfig),
            message: folderId
                ? "Pasta do Google Drive salva! Novos vídeos irão direto para ela (0 MB no servidor)."
                : "Pasta limpa — novos vídeos serão salvos na raiz do seu Google Drive.",
        });
    }

    // Desconectar Google Drive da sessão
    if (action === "disconnect-drive") {
        const currentConfig =
            resolved.session.config && typeof resolved.session.config === "object"
                ? { ...(resolved.session.config as Record<string, any>) }
                : {};
        delete currentConfig.googleDrive;
        await prisma.session.update({
            where: { id: resolved.session.id },
            data: { config: currentConfig },
        });
        return NextResponse.json({
            status: true,
            drive: extractPublicDriveStatus(currentConfig),
            message: "Google Drive desconectado desta sessão.",
        });
    }

    // Excluir um estilo clonado
    if (action === "delete-style") {
        const styleId = String(body.styleId || "").trim();
        if (!styleId) return NextResponse.json({ error: "styleId obrigatório." }, { status: 400 });
        const currentConfig =
            resolved.session.config && typeof resolved.session.config === "object"
                ? { ...(resolved.session.config as Record<string, any>) }
                : {};
        const nextStyles = resolved.savedStyles.filter((s) => s.id !== styleId);
        currentConfig.viralStyles = nextStyles;
        await prisma.session.update({
            where: { id: resolved.session.id },
            data: { config: currentConfig },
        });
        return NextResponse.json({ status: true, styles: nextStyles });
    }

    // 1. Puxar foto + título + descrição + preço a partir de link do Mercado Livre / Shopee
    if (action === "fetch-product") {
        const url = String(body.productUrl || "").trim();
        if (!url) return NextResponse.json({ error: "Informe o link do produto." }, { status: 400 });
        const affiliateSettings = ((resolved.session.config as any)?.affiliate as any) || null;
        const preview = await fetchProductMetadataForVideo(url, affiliateSettings);
        if (!preview) {
            return NextResponse.json(
                { error: "Não foi possível ler automaticamente esse link. Você pode digitar o nome e subir a foto manualmente." },
                { status: 422 }
            );
        }
        return NextResponse.json({ status: true, product: preview });
    }

    // 2. Salvar identidade visual personalizada do cliente (badge, tag, cor, CTA)
    if (action === "save-brand") {
        const nextBrand = sanitizeBrand(body.brand);
        const currentConfig =
            resolved.session.config && typeof resolved.session.config === "object"
                ? { ...(resolved.session.config as Record<string, any>) }
                : {};
        currentConfig.viralBrand = nextBrand;
        await prisma.session.update({
            where: { id: resolved.session.id },
            data: { config: currentConfig },
        });
        return NextResponse.json({ status: true, brand: nextBrand });
    }

    // 3. Pré-visualizar / gerar roteiro de 6 cenas com IA antes de renderizar
    if (action === "preview-script") {
        const mode: ViralVideoMode =
            body.mode === "world-pan"
                ? "world-pan"
                : body.mode === "before-after"
                  ? "before-after"
                  : "infinite-canvas";
        const durationTarget: ViralVideoDurationTarget = Number(body.durationTarget) >= 55 ? 60 : 35;
        const topicOrAngle = String(body.topicOrAngle || "").trim();
        const productTitle = String(body.productTitle || "").trim() || null;
        if (!topicOrAngle && !productTitle) {
            return NextResponse.json({ error: "Informe o tema ou nome do produto." }, { status: 400 });
        }

        const brand = sanitizeBrand(body.brand || resolved.savedBrand);
        const customStyleId = String(body.customStyleId || "").trim();
        const customStyle = customStyleId
            ? resolved.savedStyles.find((s) => s.id === customStyleId) || null
            : null;
        const script = await generateViralVideoScript({
            mode: customStyle?.baseMode || mode,
            durationTarget,
            topicOrAngle: topicOrAngle || productTitle || "",
            productTitle,
            priceText: String(body.priceText || "").trim() || null,
            discountText: String(body.discountText || "").trim() || null,
            brand,
            customStyle,
            geminiApiKey: resolved.geminiApiKey,
            groqApiKey: resolved.groqApiKey,
            openRouterApiKey: resolved.openRouterApiKey,
        });
        return NextResponse.json({ status: true, script });
    }

    // 4. Iniciar renderização assíncrona do vídeo viral (fila 1 por vez)
    if (action === "generate") {
        const mode: ViralVideoMode =
            body.mode === "world-pan"
                ? "world-pan"
                : body.mode === "before-after"
                  ? "before-after"
                  : "infinite-canvas";
        const durationTarget: ViralVideoDurationTarget = Number(body.durationTarget) >= 55 ? 60 : 35;
        const quality: ViralVideoQuality = body.quality === "1080p" ? "1080p" : "720p";
        const voiceId = String(body.voiceId || "puck").trim();
        const topicOrAngle = String(body.topicOrAngle || "").trim();
        const productTitle = String(body.productTitle || "").trim() || null;
        const productUrl = String(body.productUrl || "").trim() || null;
        const priceText = String(body.priceText || "").trim() || null;
        const discountText = String(body.discountText || "").trim() || null;
        const productImagesBase64 = Array.isArray(body.productImagesBase64)
            ? body.productImagesBase64.filter((x: any) => typeof x === "string" && x.startsWith("data:image/")).slice(0, 5)
            : [];
        const allowedEnvs = ["auto", "none", "casa", "tech", "beleza", "fitness", "podio", "auto-garagem"];
        const environmentId = allowedEnvs.includes(String(body.environmentId || ""))
            ? (String(body.environmentId) as any)
            : "auto";
        const customEnvironmentBase64 =
            typeof body.customEnvironmentBase64 === "string" && body.customEnvironmentBase64.startsWith("data:image/")
                ? body.customEnvironmentBase64
                : null;
        const allowedChars = ["none", "3d-male", "3d-female", "2d-editorial"];
        const characterId = allowedChars.includes(String(body.characterId || ""))
            ? (String(body.characterId) as any)
            : "none";
        const customCharacterBase64 =
            typeof body.customCharacterBase64 === "string" && body.customCharacterBase64.startsWith("data:image/")
                ? body.customCharacterBase64
                : null;

        if (!topicOrAngle && !productTitle && !body.customScript?.narration) {
            return NextResponse.json(
                { error: "Informe um tema, ângulo de venda ou link/nome do produto." },
                { status: 400 }
            );
        }

        const brand = sanitizeBrand(body.brand || resolved.savedBrand);

        // Persiste automaticamente a marca do cliente para as próximas vezes
        const currentConfig =
            resolved.session.config && typeof resolved.session.config === "object"
                ? { ...(resolved.session.config as Record<string, any>) }
                : {};
        currentConfig.viralBrand = brand;
        await prisma.session
            .update({ where: { id: resolved.session.id }, data: { config: currentConfig } })
            .catch(() => {});

        const customStyleId = String(body.customStyleId || "").trim();
        const customStyle = customStyleId
            ? resolved.savedStyles.find((s) => s.id === customStyleId) || null
            : null;

        const job = enqueueViralVideoJob({
            sessionId,
            dbSessionId: resolved.session.id,
            userId: user.id,
            mode: customStyle?.baseMode || mode,
            durationTarget,
            quality,
            voiceId,
            topicOrAngle: topicOrAngle || productTitle || "Oferta Especial",
            productUrl,
            productTitle,
            priceText,
            discountText,
            productImagesBase64,
            environmentId,
            customEnvironmentBase64,
            characterId,
            customCharacterBase64,
            brand,
            customStyle,
            customScript: body.customScript || null,
            geminiApiKey: resolved.geminiApiKey,
            groqApiKey: resolved.groqApiKey,
            openRouterApiKey: resolved.openRouterApiKey,
        });

        return NextResponse.json({ status: true, job }, { status: 202 });
    }

    // 5. Enviar vídeo pronto direto para a Biblioteca da Máquina de Vendas (1 clique)
    if (action === "send-to-autopilot") {
        const filename = path.basename(String(body.filename || "").trim());
        const libraryId = String(body.libraryId || "").trim();
        if (!filename || !libraryId) {
            return NextResponse.json({ error: "Selecione o vídeo e a biblioteca de destino." }, { status: 400 });
        }

        const library = await prisma.contentLibrary.findFirst({
            where: { id: libraryId, userId: user.id },
        });
        if (!library) {
            return NextResponse.json({ error: "Biblioteca da Máquina de Vendas não encontrada." }, { status: 404 });
        }

        const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
        const primaryPath = path.join(process.cwd(), "data", "ai-studio", safeSession, filename);
        const legacyPath = path.join(process.cwd(), "public", "ai-studio", safeSession, filename);
        const buf = await fs.readFile(primaryPath).catch(() => fs.readFile(legacyPath).catch(() => null));
        if (!buf) {
            return NextResponse.json({ error: "Arquivo de vídeo não encontrado na galeria." }, { status: 404 });
        }

        await ensureAutoPilotMediaDir();
        const safeAutoFilename = generateSafeMediaFilename(filename, "video/mp4");
        await fs.writeFile(path.join(AUTOPILOT_MEDIA_DIR, safeAutoFilename), buf);

        const title = String(body.title || "Vídeo Viral").trim().slice(0, 120);
        const caption = String(body.caption || "").trim() || null;
        const productUrl = String(body.productUrl || "").trim() || null;
        const priceText = String(body.priceText || "").trim() || null;

        const item = await prisma.contentItem.create({
            data: {
                libraryId: library.id,
                title,
                caption,
                productUrl,
                priceText,
                filename: safeAutoFilename,
                mimeType: "video/mp4",
                mediaType: "VIDEO",
                sizeBytes: buf.byteLength,
            },
        });

        return NextResponse.json({
            status: true,
            message: `Vídeo enviado para "${library.name}" na Máquina de Vendas!`,
            item,
        });
    }

    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
}
