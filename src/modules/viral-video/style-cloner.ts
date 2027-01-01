import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI } from "@google/genai";
import { logger } from "@/lib/logger";
import { probeAudioDurationSec } from "./audio-pipeline";
import type { ViralBgPattern, ViralCaptionStyle, ViralVideoCustomStyle, ViralVideoMode } from "./types";

const execFileAsync = promisify(execFile);

function safeHex(val: any, fallback: string): string {
    const s = String(val || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function extractJson(text: string): any {
    const cleaned = String(text || "").replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first === -1 || last === -1 || last <= first) return null;
    try {
        return JSON.parse(cleaned.slice(first, last + 1));
    } catch {
        return null;
    }
}

async function transcribeReferenceAudio(audioPath: string, groqApiKey?: string | null): Promise<string> {
    const key = (groqApiKey || process.env.GROQ_API_KEY || "").trim();
    if (!key) return "";
    try {
        const buf = await fs.readFile(audioPath);
        if (buf.length < 500) return "";
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buf)], { type: "audio/mpeg" }), "ref.mp3");
        form.append("model", "whisper-large-v3-turbo");
        form.append("language", "pt");
        form.append("response_format", "json");

        const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}` },
            body: form,
            signal: AbortSignal.timeout(45_000),
        });
        if (res.ok) {
            const data: any = await res.json();
            return String(data?.text || "").trim();
        }
    } catch (err: any) {
        logger.warn("StyleCloner", `Transcrição do vídeo de referência falhou: ${err?.message?.slice(0, 80)}`);
    }
    return "";
}

async function extractKeyFramesBase64(videoPath: string, durationSec: number, tmpDir: string): Promise<string[]> {
    const ratios = [0.06, 0.22, 0.42, 0.62, 0.8, 0.93];
    const frames: string[] = [];

    for (let i = 0; i < ratios.length; i++) {
        const ts = Math.max(0.2, Math.min(durationSec - 0.2, durationSec * ratios[i]));
        const outPath = path.join(tmpDir, `frame_${i}.jpg`);
        try {
            await execFileAsync("ffmpeg", [
                "-y",
                "-ss",
                ts.toFixed(2),
                "-i",
                videoPath,
                "-vframes",
                "1",
                "-vf",
                "scale=420:-2",
                "-q:v",
                "5",
                outPath,
            ]);
            const buf = await fs.readFile(outPath);
            if (buf.length > 500) {
                frames.push(buf.toString("base64"));
            }
        } catch {
            // ignora frame isolado
        }
    }
    return frames;
}

/**
 * Clona o estilo visual, ritmo, narração e expressões características de um vídeo de referência (MP4/MOV)
 * usando FFmpeg (frames + áudio) + Groq Whisper (transcrição) + Gemini Vision / Groq Llama (análise do DNA).
 */
export async function analyzeAndCloneVideoStyle(opts: {
    videoBuffer: Buffer;
    styleName: string;
    geminiApiKey?: string | null;
    groqApiKey?: string | null;
    openRouterApiKey?: string | null;
}): Promise<ViralVideoCustomStyle> {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "mf-clone-"));
    try {
        const videoPath = path.join(tmpDir, "ref.mp4");
        const audioPath = path.join(tmpDir, "ref.mp3");
        await fs.writeFile(videoPath, opts.videoBuffer);

        const durationSec = await probeAudioDurationSec(videoPath);

        // Extrai áudio (se houver) + 6 frames-chave em paralelo
        const [, framesB64] = await Promise.all([
            execFileAsync("ffmpeg", [
                "-y",
                "-i",
                videoPath,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "64k",
                "-t",
                "90",
                audioPath,
            ]).catch(() => null),
            extractKeyFramesBase64(videoPath, Math.max(4, durationSec), tmpDir),
        ]);

        const transcript = await transcribeReferenceAudio(audioPath, opts.groqApiKey);
        const wordCount = transcript ? transcript.split(/\s+/).filter(Boolean).length : 0;
        const measuredWpm =
            wordCount > 8 && durationSec > 3
                ? Math.max(100, Math.min(220, Math.round((wordCount / Math.min(durationSec, 90)) * 60)))
                : 155;

        const analysisPrompt = `Você é um diretor de criação e especialista em vídeos virais curtos (Reels/TikTok/WhatsApp Status).
Analise os ${framesB64.length} frames extraídos do vídeo de referência e a transcrição falada abaixo para clonar o ESTILO VISUAL, RITMO DE NARRAÇÃO e EXPRESSÕES CARACTERÍSTICAS deste vídeo em um modelo reutilizável.

Transcrição do vídeo de referência (${Math.round(durationSec)}s, ~${measuredWpm} palavras/min):
"""
${transcript ? transcript.slice(0, 2200) : "(sem fala detectada — baseie-se na estética visual dos frames)"}
"""

Retorne APENAS um JSON válido (sem markdown) no formato exato:
{
  "description": "Resumo em 1 frase do estilo (até 90 chars)",
  "baseMode": "infinite-canvas" ou "world-pan",
  "theme": "light" ou "dark",
  "bgColor": "#HEX (cor predominante do fundo)",
  "cardBgColor": "#HEX (cor dos cards/caixas)",
  "textColor": "#HEX (cor principal dos títulos)",
  "subtextColor": "#HEX (cor secundária de textos)",
  "accentColor": "#HEX (cor vibrante de destaque usada em botões/legendas/elementos)",
  "bgPattern": "grid" ou "dots" ou "solid" ou "gradient",
  "captionStyle": "stroke-bold" ou "dark-pill" ou "highlight-box",
  "recommendedVoice": "puck" ou "aoede" ou "kore" ou "antonio" ou "thalita",
  "narrationTone": "Descrição clara do tom, energia, emoção e cadência da fala (ex: dinâmico, persuasivo, ritmo rápido com pausas dramáticas)",
  "hookPattern": "Como o vídeo abre nos primeiros 3 segundos para prender atenção",
  "signatureExpressions": ["3 a 6 expressões, gírias, conectivos ou jeitos de falar reais/compatíveis com o narrador em PT-BR"],
  "ctaStyle": "Como o vídeo faz a chamada para ação no final",
  "referenceSummary": "Resumo em 2 frases explicando o que foi clonado (cores, legenda, ritmo e fala)"
}`;

        let parsed: any = null;

        // 1. Tenta Gemini Vision Multimodal (analisa os 6 frames + transcrição juntos!)
        const geminiKey = (opts.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
        if (geminiKey && !geminiKey.startsWith("sk-") && framesB64.length > 0) {
            try {
                const ai = new GoogleGenAI({ apiKey: geminiKey });
                const contents: any[] = framesB64.map((b64) => ({
                    inlineData: { data: b64, mimeType: "image/jpeg" },
                }));
                contents.push({ text: analysisPrompt });

                const res = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents,
                    config: { responseMimeType: "application/json" },
                });
                parsed = extractJson(res.text || "");
                if (parsed) {
                    logger.info("StyleCloner", `Estilo "${opts.styleName}" clonado via Gemini Vision (${framesB64.length} frames + transcrição)`);
                }
            } catch (err: any) {
                logger.warn("StyleCloner", `Gemini Vision falhou: ${err?.message?.slice(0, 90)}`);
            }
        }

        // 2. Fallback: Groq Vision / Llama 4 Scout (analisa até 4 frames + transcrição!) ou Llama 3.3 70B texto
        const groqKey = (opts.groqApiKey || process.env.GROQ_API_KEY || "").trim();
        if (!parsed && groqKey) {
            try {
                const userContent: any[] = [{ type: "text", text: analysisPrompt }];
                for (const b64 of framesB64.slice(0, 4)) {
                    userContent.push({
                        type: "image_url",
                        image_url: { url: `data:image/jpeg;base64,${b64}` },
                    });
                }
                const visionRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${groqKey}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        model: "meta-llama/llama-4-scout-17b-16e-instruct",
                        temperature: 0.4,
                        response_format: { type: "json_object" },
                        messages: [{ role: "user", content: userContent }],
                    }),
                    signal: AbortSignal.timeout(35_000),
                });
                if (visionRes.ok) {
                    const data = await visionRes.json();
                    parsed = extractJson(data?.choices?.[0]?.message?.content || "");
                    if (parsed) {
                        logger.info("StyleCloner", `Estilo "${opts.styleName}" clonado via Groq Vision (Llama 4 Scout)`);
                    }
                }
            } catch (err: any) {
                logger.warn("StyleCloner", `Groq Vision falhou: ${err?.message?.slice(0, 80)}`);
            }

            // Se vision não respondeu, analisa ao menos a transcrição com Llama 3.3 70B
            if (!parsed) {
                try {
                    const txtRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                        method: "POST",
                        headers: {
                            Authorization: `Bearer ${groqKey}`,
                            "Content-Type": "application/json",
                        },
                        body: JSON.stringify({
                            model: "llama-3.3-70b-versatile",
                            temperature: 0.5,
                            response_format: { type: "json_object" },
                            messages: [{ role: "user", content: analysisPrompt }],
                        }),
                        signal: AbortSignal.timeout(25_000),
                    });
                    if (txtRes.ok) {
                        const data = await txtRes.json();
                        parsed = extractJson(data?.choices?.[0]?.message?.content || "");
                    }
                } catch {
                    // segue fallback
                }
            }
        }

        const isDark = parsed?.theme === "dark" || parsed?.baseMode === "world-pan";
        const baseMode: ViralVideoMode = parsed?.baseMode === "world-pan" ? "world-pan" : "infinite-canvas";
        const validPatterns: ViralBgPattern[] = ["grid", "dots", "solid", "gradient"];
        const bgPattern: ViralBgPattern = validPatterns.includes(parsed?.bgPattern) ? parsed.bgPattern : "grid";
        const validCaptions: ViralCaptionStyle[] = ["stroke-bold", "dark-pill", "highlight-box"];
        const captionStyle: ViralCaptionStyle = validCaptions.includes(parsed?.captionStyle)
            ? parsed.captionStyle
            : isDark
              ? "dark-pill"
              : "stroke-bold";
        const validVoices = ["puck", "aoede", "kore", "antonio", "thalita"];
        const recommendedVoice = validVoices.includes(String(parsed?.recommendedVoice || "").toLowerCase())
            ? String(parsed.recommendedVoice).toLowerCase()
            : "puck";

        const expressions = Array.isArray(parsed?.signatureExpressions)
            ? parsed.signatureExpressions
                  .map((e: any) => String(e || "").trim())
                  .filter(Boolean)
                  .slice(0, 6)
            : ["Olha só isso", "Presta atenção", "Vale muito a pena"];

        const style: ViralVideoCustomStyle = {
            id: `style_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
            name: (opts.styleName || "Meu Estilo Clonado").trim().slice(0, 40),
            description: String(
                parsed?.description || "Estilo clonado automaticamente do seu vídeo de referência"
            )
                .trim()
                .slice(0, 110),
            baseMode,
            theme: isDark ? "dark" : "light",
            bgColor: safeHex(parsed?.bgColor, isDark ? "#07070d" : "#f8fafc"),
            cardBgColor: safeHex(parsed?.cardBgColor, isDark ? "#111322" : "#ffffff"),
            textColor: safeHex(parsed?.textColor, isDark ? "#ffffff" : "#0f172a"),
            subtextColor: safeHex(parsed?.subtextColor, isDark ? "#cbd5e1" : "#475569"),
            accentColor: safeHex(parsed?.accentColor, isDark ? "#f5b935" : "#10b981"),
            bgPattern,
            captionStyle,
            recommendedVoice,
            recommendedDuration: durationSec >= 48 ? 60 : 35,
            narrationTone: String(
                parsed?.narrationTone || "Envolvente, natural e direto ao ponto, estilo criador de conteúdo viral"
            )
                .trim()
                .slice(0, 220),
            hookPattern: String(
                parsed?.hookPattern || "Abertura imediata com pergunta forte ou curiosidade nos primeiros 3 segundos"
            )
                .trim()
                .slice(0, 180),
            signatureExpressions: expressions,
            pacingWpm: measuredWpm,
            ctaStyle: String(parsed?.ctaStyle || "Chamada direta e urgente para ação no final")
                .trim()
                .slice(0, 160),
            referenceSummary: String(
                parsed?.referenceSummary ||
                    `Analisados ${framesB64.length} quadros e ${wordCount} palavras da referência (~${measuredWpm} palavras/min).`
            )
                .trim()
                .slice(0, 260),
            createdAt: new Date().toISOString(),
        };

        return style;
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
}
