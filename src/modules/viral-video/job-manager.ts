import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { logger } from "@/lib/logger";
import { generateViralVideoScript } from "./script-generator";
import { AUDIO_SHIFT_SEC, extractWordTimestamps, mixNarrationWithSfx, synthesizeViralNarration } from "./audio-pipeline";
import { buildViralVideoHtml } from "./templates";
import { loadViralVisualAssetsDataUrls } from "./assets-loader";
import { renderHtmlToMp4 } from "./renderer";
import { uploadViralVideoToSessionDrive } from "@/modules/google-drive/uploader";
import type { ViralVideoJobInput, ViralVideoJobState } from "./types";

const MAX_HISTORY_PER_SESSION = 15;

interface QueuedTask {
    jobId: string;
    input: ViralVideoJobInput;
}

const gViral = globalThis as unknown as {
    __viralVideoJobs?: Map<string, ViralVideoJobState>;
    __viralVideoQueue?: QueuedTask[];
    __viralVideoRunning?: boolean;
};

const jobsMap = (gViral.__viralVideoJobs ??= new Map<string, ViralVideoJobState>());
const queue = (gViral.__viralVideoQueue ??= []);

function getStudioDir(sessionId: string): string {
    const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
    return path.join(process.cwd(), "data", "ai-studio", safeSession);
}

function buildFileUrl(sessionId: string, filename: string): string {
    const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
    return `/api/ai-studio/${safeSession}?file=${encodeURIComponent(path.basename(filename))}`;
}

async function appendToAiStudioGallery(
    sessionId: string,
    entry: {
        id: string;
        prompt: string;
        caption: string;
        model: string;
        filename: string;
        localPath: string;
    }
) {
    const dir = getStudioDir(sessionId);
    await fs.mkdir(dir, { recursive: true });
    const indexPath = path.join(dir, "index.json");
    let current: any[] = [];
    try {
        const raw = await fs.readFile(indexPath, "utf-8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) current = parsed;
    } catch {
        current = [];
    }
    const newItem = {
        id: entry.id,
        type: "video",
        prompt: entry.prompt,
        caption: entry.caption,
        model: entry.model,
        aspectRatio: "9:16",
        filename: entry.filename,
        url: buildFileUrl(sessionId, entry.filename),
        localPath: entry.localPath,
        createdAt: new Date().toISOString(),
    };
    current.unshift(newItem);
    await fs.writeFile(indexPath, JSON.stringify(current.slice(0, 80), null, 2), "utf-8");
}

function updateJob(jobId: string, patch: Partial<ViralVideoJobState>) {
    const curr = jobsMap.get(jobId);
    if (!curr) return;
    jobsMap.set(jobId, { ...curr, ...patch });
}

export function getViralVideoJob(jobId: string): ViralVideoJobState | null {
    return jobsMap.get(jobId) || null;
}

export function listViralVideoJobs(sessionId: string): ViralVideoJobState[] {
    return Array.from(jobsMap.values())
        .filter((j) => j.sessionId === sessionId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, MAX_HISTORY_PER_SESSION);
}

/**
 * Enfileira a criação de 1 vídeo viral (fila estrita de 1 por vez para proteger RAM da VM).
 */
export function enqueueViralVideoJob(input: ViralVideoJobInput): ViralVideoJobState {
    const id = `vv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const initial: ViralVideoJobState = {
        id,
        sessionId: input.sessionId,
        status: "queued",
        progress: 2,
        stepLabel: queue.length > 0 ? `Na fila (${queue.length} à frente)...` : "Iniciando produção do vídeo...",
        mode: input.mode,
        quality: input.quality,
        title: (input.productTitle || input.topicOrAngle || "Vídeo Viral").slice(0, 70),
        productUrl: input.productUrl || null,
        priceText: input.priceText || null,
        caption: input.customScript?.caption || null,
        createdAt: new Date().toISOString(),
    };

    jobsMap.set(id, initial);
    queue.push({ jobId: id, input });

    // Limpa histórico muito antigo para não acumular RAM
    if (jobsMap.size > 60) {
        const sorted = Array.from(jobsMap.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        for (const old of sorted.slice(0, jobsMap.size - 60)) {
            if (old.status === "done" || old.status === "error") {
                jobsMap.delete(old.id);
            }
        }
    }

    void processNextInQueue();
    return initial;
}

async function processNextInQueue() {
    if (gViral.__viralVideoRunning) return;
    const next = queue.shift();
    if (!next) return;

    gViral.__viralVideoRunning = true;
    const { jobId, input } = next;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "mf-viral-"));

    try {
        // 1. Roteiro Viral (6 cenas + narração PT-BR)
        updateJob(jobId, {
            status: "scripting",
            progress: 10,
            stepLabel: "1/5 • Gerando roteiro viral de 6 cenas com IA...",
        });

        const script =
            input.customScript && input.customScript.scenes?.length === 6 && input.customScript.narration
                ? input.customScript
                : await generateViralVideoScript({
                      mode: input.mode,
                      durationTarget: input.durationTarget,
                      topicOrAngle: input.topicOrAngle,
                      productTitle: input.productTitle,
                      priceText: input.priceText,
                      discountText: input.discountText,
                      brand: input.brand,
                      customStyle: input.customStyle || null,
                      geminiApiKey: input.geminiApiKey,
                      groqApiKey: input.groqApiKey,
                      openRouterApiKey: input.openRouterApiKey,
                  });

        updateJob(jobId, {
            title: script.title,
            caption: script.caption,
            status: "narrating",
            progress: 24,
            stepLabel: "2/5 • Sintetizando narração natural em PT-BR...",
        });

        // 2. Narração PT-BR
        const narrationPath = path.join(tmpDir, "narration.mp3");
        const ttsResult = await synthesizeViralNarration({
            text: script.narration,
            voiceId: input.voiceId,
            outputMp3Path: narrationPath,
            narrationTone: input.customStyle?.narrationTone || null,
            geminiApiKey: input.geminiApiKey,
        });
        updateJob(jobId, { voiceProvider: ttsResult.provider });
        const totalDurationSec = Math.max(12, Math.min(75, ttsResult.durationSec + AUDIO_SHIFT_SEC + 0.85));

        // 3. Sincronia palavra por palavra (Groq Whisper) + normalização PT-BR (R$ XX,XX, XX%, Mercado Pago)
        updateJob(jobId, {
            status: "subtitling",
            progress: 38,
            stepLabel: "3/5 • Sincronizando e normalizando legendas PT-BR (Groq Whisper)...",
        });

        const { words } = await extractWordTimestamps({
            audioPath: narrationPath,
            narrationText: script.narration,
            durationSec: ttsResult.durationSec,
            groqApiKey: input.groqApiKey,
            shiftSec: AUDIO_SHIFT_SEC,
        });

        // 4. Mixagem DSP 48kHz estéreo com SFX sincronizados (Whoosh, Pop, Chime, Click + Bed sutil)
        updateJob(jobId, {
            status: "mixing",
            progress: 48,
            stepLabel: "4/5 • Mixando áudio 48kHz estéreo + SFX sincronizados (Whoosh/Pop/Chime/Click)...",
        });

        const sceneDur = totalDurationSec / script.scenes.length;
        const sfxCues = script.scenes.map((scene, idx) => ({
            timeSec: idx === 0 ? 0.1 : idx * sceneDur - 0.02,
            sfx: scene.sfx,
        }));

        // Monta agenda exata de SFX sincronizada milimetricamente com as curvas de templates.ts
        const whooshTimes: number[] = [];
        const popTimes: number[] = [];
        let priceChimeTime: number | null = null;
        let pricePopTime: number | null = null;
        let ctaClickTime: number | null = null;

        script.scenes.forEach((scene, idx) => {
            const scStart = idx * sceneDur;
            whooshTimes.push(idx === 0 ? 0.1 : Math.max(0, scStart - 0.02));

            if (idx === 0) {
                // Hook: 3 cards de dor entrando em scStart + 0.24 + pi * 0.55
                const painCount = Math.min(3, Math.max(1, scene.bullets?.length || 3));
                for (let pi = 0; pi < painCount; pi++) {
                    popTimes.push(scStart + 0.24 + pi * 0.55);
                }
            } else if (idx >= 1 && idx <= 3) {
                // Features: pílulas entrando em cascata (scStart + 0.42 + pi * 0.34)
                const pillCount = Math.min(4, Math.max(1, scene.bullets?.length || 3));
                for (let pi = 0; pi < pillCount; pi++) {
                    popTimes.push(scStart + 0.42 + pi * 0.34);
                }
            } else if (idx === 4) {
                // Cena de Oferta: Chime musical no preço (0.32s) + Pop agudo no badge OFF (0.92s)
                priceChimeTime = scStart + 0.32;
                pricePopTime = scStart + 0.92;
            } else if (idx === 5) {
                // Cena de CTA: Click harmônico + Chime de vitória no clique do cursor
                const cStart =
                    input.mode === "before-after" ? 1.15 : Math.min(1.4, sceneDur * 0.25);
                ctaClickTime = scStart + cStart + 0.78 + 0.08;
            }
        });

        const masterAudioPath = path.join(tmpDir, "master.m4a");
        await mixNarrationWithSfx({
            narrationPath,
            cues: sfxCues,
            schedule: {
                whooshTimes,
                popTimes,
                priceChimeTime,
                pricePopTime,
                ctaClickTime,
                bedEnabled: true,
                shiftSec: AUDIO_SHIFT_SEC,
            },
            outputPath: masterAudioPath,
            totalDurationSec,
        });

        // 5. Renderização HTML/SVG -> MP4 via Chromium + FFmpeg pipe
        const modeLabel =
            input.mode === "before-after"
                ? "Antes vs Depois Dark Pro"
                : input.mode === "infinite-canvas"
                  ? "Infinite Canvas"
                  : "World-Pan";
        updateJob(jobId, {
            status: "rendering",
            progress: 55,
            stepLabel: `5/5 • Renderizando vídeo ${modeLabel} (${input.quality})...`,
        });

        const width = input.quality === "1080p" ? 1080 : 720;
        const height = input.quality === "1080p" ? 1920 : 1280;
        const fps = 30; // 30 fps padrão em 720p e 1080p para curvas de velocidade sedosas estilo After Effects

        const visualAssets = await loadViralVisualAssetsDataUrls({
            environmentId: input.environmentId || "auto",
            customEnvironmentBase64: input.customEnvironmentBase64 || null,
            characterId: input.characterId || "none",
            customCharacterBase64: input.customCharacterBase64 || null,
            contextText: `${input.productTitle || ""} ${input.topicOrAngle || ""} ${script.title || ""}`,
        });

        const html = buildViralVideoHtml({
            mode: input.mode,
            width,
            height,
            totalDurationSec,
            script,
            words,
            brand: input.brand,
            customStyle: input.customStyle || null,
            productImagesBase64: input.productImagesBase64 || [],
            environmentDataUrl: visualAssets.environmentDataUrl,
            characterPoses: visualAssets.characterPoses,
            priceText: input.priceText,
            discountText: input.discountText,
            productUrl: input.productUrl,
        });

        const studioDir = getStudioDir(input.sessionId);
        await fs.mkdir(studioDir, { recursive: true });
        const filename = `viral-${input.mode}-${Date.now()}.mp4`;
        const outputMp4Path = path.join(studioDir, filename);

        await renderHtmlToMp4({
            html,
            audioPath: masterAudioPath,
            outputMp4Path,
            width,
            height,
            fps,
            durationSec: totalDurationSec,
            onProgress: (renderPct) => {
                const overall = 55 + Math.round(renderPct * 0.43);
                updateJob(jobId, {
                    progress: Math.min(98, overall),
                    stepLabel: `5/5 • Renderizando vídeo (${renderPct}%)...`,
                });
            },
        });

        const stat = await fs.stat(outputMp4Path);
        const itemId = `viral_${Date.now()}`;
        const localPath = `data/ai-studio/${input.sessionId.replace(/[^a-zA-Z0-9_-]/g, "")}/${filename}`;
        // Mantém a URL local de streaming (/api/ai-studio/...) por 24h para o player <video>
        // e o botão "Enviar WhatsApp / Máquina de Vendas" funcionarem perfeitamente!
        const localStreamUrl = buildFileUrl(input.sessionId, filename);
        let savedToDrive = false;
        let driveFileId: string | null = null;
        let driveWebViewLink: string | null = null;
        let driveUploadStatus: ViralVideoJobState["driveUploadStatus"] = "skipped";
        let driveUploadError: string | null = null;

        // Sempre adiciona na galeria local (temporária por 24h — limpa automaticamente pelo media-cleanup)
        await appendToAiStudioGallery(input.sessionId, {
            id: itemId,
            prompt: script.title,
            caption: script.caption,
            model:
                input.mode === "before-after"
                    ? "viral-before-after"
                    : input.mode === "infinite-canvas"
                      ? "viral-infinite-canvas"
                      : "viral-world-pan",
            filename,
            localPath,
        });

        // Se o cliente conectou Google Drive, envia o MP4 (+ .txt sidecar) para o Drive com status claro!
        try {
            updateJob(jobId, {
                progress: 96,
                driveUploadStatus: "uploading",
                stepLabel: "☁️ Enviando vídeo para o seu Google Drive...",
            });
            const mp4Buf = await fs.readFile(outputMp4Path);
            const driveRes = await uploadViralVideoToSessionDrive({
                sessionId: input.sessionId,
                mp4Buffer: mp4Buf,
                title: script.title,
                caption: script.caption,
                productUrl: input.productUrl,
                priceText: input.priceText,
            });
            if (driveRes.uploaded && driveRes.webViewLink) {
                savedToDrive = true;
                driveFileId = driveRes.fileId || null;
                driveWebViewLink = driveRes.webViewLink;
                driveUploadStatus = "uploaded";
            } else if (driveRes.error) {
                driveUploadStatus = "error";
                driveUploadError = driveRes.error;
            } else {
                driveUploadStatus = "skipped";
            }
        } catch (driveErr: any) {
            driveUploadStatus = "error";
            driveUploadError = driveErr?.message || String(driveErr);
            logger.warn("ViralVideo", `Upload para Drive falhou (cópia 24h mantida): ${driveUploadError}`);
        }

        updateJob(jobId, {
            status: "done",
            progress: 100,
            driveUploadStatus,
            driveUploadError,
            stepLabel: savedToDrive
                ? `Pronto! Enviado ao Google Drive ✓ (preview local válido por 24h • Voz: ${ttsResult.provider})`
                : `Vídeo viral pronto! (Voz: ${ttsResult.provider} • Disponível por 24h)`,
            finishedAt: new Date().toISOString(),
            resultItem: {
                id: itemId,
                filename,
                url: localStreamUrl,
                localPath,
                durationSec: Number(totalDurationSec.toFixed(1)),
                sizeBytes: stat.size,
                title: script.title,
                caption: script.caption,
                productUrl: input.productUrl || null,
                priceText: input.priceText || null,
                savedToDrive,
                driveFileId,
                driveWebViewLink,
            },
        });

        logger.success(
            "ViralVideo",
            `Vídeo viral ${filename} gerado com sucesso (${(stat.size / (1024 * 1024)).toFixed(2)} MB, ${totalDurationSec.toFixed(1)}s)`
        );
    } catch (err: any) {
        const msg = err?.message || String(err);
        logger.error("ViralVideo", `Erro no job ${jobId}: ${msg}`);
        updateJob(jobId, {
            status: "error",
            stepLabel: "Erro ao gerar vídeo",
            error: msg,
            finishedAt: new Date().toISOString(),
        });
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
        gViral.__viralVideoRunning = false;
        if (queue.length > 0) {
            void processNextInQueue();
        }
    }
}
