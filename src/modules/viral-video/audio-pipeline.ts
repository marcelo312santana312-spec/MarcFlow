import fs from "fs/promises";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI } from "@google/genai";
import { EdgeTTS } from "@andresaya/edge-tts";
import { logger } from "@/lib/logger";
import type { ViralSfxType, WordTimestamp } from "./types";

const execFileAsync = promisify(execFile);

function cleanNarrationText(raw: string): string {
    return raw
        .replace(/https?:\/\/\S+/g, "")
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
        .replace(/[*_~`#]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

function splitTextForChunkedTts(text: string, maxChars = 175): string[] {
    const chunks: string[] = [];
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    let current = "";
    for (const s of sentences) {
        if ((current + " " + s).trim().length <= maxChars) {
            current = (current + " " + s).trim();
        } else {
            if (current) chunks.push(current);
            if (s.length <= maxChars) {
                current = s;
            } else {
                const words = s.split(/\s+/);
                let part = "";
                for (const w of words) {
                    if ((part + " " + w).trim().length <= maxChars) {
                        part = (part + " " + w).trim();
                    } else {
                        if (part) chunks.push(part);
                        part = w;
                    }
                }
                current = part;
            }
        }
    }
    if (current) chunks.push(current);
    return chunks;
}

export async function probeAudioDurationSec(audioPath: string): Promise<number> {
    try {
        const { stdout } = await execFileAsync("ffprobe", [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            audioPath,
        ]);
        const val = parseFloat(String(stdout || "").trim());
        if (Number.isFinite(val) && val > 1) return val;
    } catch {
        // fallback abaixo
    }
    return 35;
}

/**
 * Sintetiza a narração completa em PT-BR (35s–60s) em MP3 48kHz.
 * Prioridade: 1) Gemini Studio TTS (Puck/Aoede/Kore) -> 2) Edge Neural PT-BR -> 3) Google TTS chunked.
 */
export async function synthesizeViralNarration(opts: {
    text: string;
    voiceId: string;
    outputMp3Path: string;
    narrationTone?: string | null;
    geminiApiKey?: string | null;
}): Promise<{ ok: boolean; durationSec: number; provider: string }> {
    const cleanText = cleanNarrationText(opts.text);
    if (!cleanText) {
        throw new Error("Texto da narração está vazio.");
    }

    const voiceKey = (opts.voiceId || "antonio").toLowerCase();
    const geminiKey = (opts.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();

    // 1. Se o usuário escolheu explicitamente voz Gemini (puck/aoede/kore) e há chave Gemini, tenta Gemini Studio TTS primeiro
    const preferGemini = ["puck", "aoede", "kore"].includes(voiceKey);
    if (preferGemini && geminiKey && !geminiKey.startsWith("sk-")) {
        try {
            const geminiVoice =
                voiceKey === "kore" ? "Kore" : voiceKey === "aoede" ? "Aoede" : "Puck";
            const ai = new GoogleGenAI({ apiKey: geminiKey });
            const toneDirective = opts.narrationTone
                ? `Use exatamente este tom e estilo de locução: ${opts.narrationTone}.`
                : "Fale de forma clara, envolvente, ágil e natural para um vídeo viral curto.";
            const ttsRes = await ai.models.generateContent({
                model: "gemini-2.5-flash-preview-tts",
                contents: [
                    {
                        text: `Fale em português brasileiro. ${toneDirective} Texto: ${cleanText}`,
                    },
                ],
                config: {
                    responseModalities: ["AUDIO"],
                    speechConfig: {
                        voiceConfig: {
                            prebuiltVoiceConfig: { voiceName: geminiVoice },
                        },
                    },
                } as any,
            });
            const inlineAudio = ttsRes?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data)?.inlineData;
            if (inlineAudio?.data) {
                const pcmPath = `${opts.outputMp3Path}.pcm`;
                await fs.writeFile(pcmPath, Buffer.from(inlineAudio.data, "base64"));
                await execFileAsync("ffmpeg", [
                    "-y",
                    "-f",
                    "s16le",
                    "-ar",
                    "24000",
                    "-ac",
                    "1",
                    "-i",
                    pcmPath,
                    "-ar",
                    "48000",
                    "-ac",
                    "2",
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    "192k",
                    opts.outputMp3Path,
                ]);
                await fs.unlink(pcmPath).catch(() => {});
                const durationSec = await probeAudioDurationSec(opts.outputMp3Path);
                logger.success("ViralVideo", `Narração Gemini TTS (${geminiVoice}) gerada (${durationSec.toFixed(1)}s)`);
                return { ok: true, durationSec, provider: `Gemini TTS (${geminiVoice})` };
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Gemini TTS indisponível (${err?.message?.slice(0, 80)}), usando Microsoft Edge Neural nativo...`);
        }
    }

    // 2. Motor Padrão Ouro (100% humano, natural, rápido e gratuito): Microsoft Edge Neural PT-BR direto via @andresaya/edge-tts
    const neuralVoiceMap: Record<string, { id: string; label: string }> = {
        antonio: { id: "pt-BR-AntonioNeural", label: "Antonio Neural PT-BR" },
        puck: { id: "pt-BR-AntonioNeural", label: "Antonio Neural PT-BR" },
        thalita: { id: "pt-BR-ThalitaMultilingualNeural", label: "Thalita Neural PT-BR" },
        aoede: { id: "pt-BR-ThalitaMultilingualNeural", label: "Thalita Neural PT-BR" },
        francisca: { id: "pt-BR-FranciscaNeural", label: "Francisca Neural PT-BR" },
        kore: { id: "pt-BR-FranciscaNeural", label: "Francisca Neural PT-BR" },
    };
    const selectedNeural = neuralVoiceMap[voiceKey] || neuralVoiceMap.antonio;

    try {
        const tts = new EdgeTTS();
        await tts.synthesize(cleanText, selectedNeural.id, {
            rate: "+8%",
            outputFormat: "audio-24khz-96kbitrate-mono-mp3",
        });
        const buf = tts.toBuffer();
        if (buf && buf.length > 2000) {
            const rawPath = `${opts.outputMp3Path}.raw.mp3`;
            await fs.writeFile(rawPath, buf);
            await execFileAsync("ffmpeg", [
                "-y",
                "-i",
                rawPath,
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "192k",
                opts.outputMp3Path,
            ]);
            await fs.unlink(rawPath).catch(() => {});
            const durationSec = await probeAudioDurationSec(opts.outputMp3Path);
            logger.success("ViralVideo", `Narração ${selectedNeural.label} gerada com sucesso (${durationSec.toFixed(1)}s)`);
            return { ok: true, durationSec, provider: selectedNeural.label };
        }
    } catch (err: any) {
        logger.warn("ViralVideo", `Edge Neural direto falhou (${err?.message?.slice(0, 100)}), usando Google TTS...`);
    }

    // 3. Fallback garantido: Google Translate TTS PT-BR em blocos concatenados via FFmpeg
    const chunks = splitTextForChunkedTts(cleanText, 175);
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "mf-tts-"));
    try {
        const partFiles: string[] = [];
        for (let i = 0; i < chunks.length; i++) {
            const gUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=pt-BR&q=${encodeURIComponent(chunks[i])}`;
            const res = await fetch(gUrl, {
                headers: { "User-Agent": "Mozilla/5.0" },
                signal: AbortSignal.timeout(15_000),
            });
            if (!res.ok) continue;
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > 200) {
                const partPath = path.join(tmpDir, `p_${i}.mp3`);
                await fs.writeFile(partPath, buf);
                partFiles.push(partPath);
            }
        }
        if (partFiles.length === 0) {
            throw new Error("Não foi possível sintetizar a narração PT-BR em nenhum provedor TTS.");
        }
        const concatListPath = path.join(tmpDir, "list.txt");
        await fs.writeFile(
            concatListPath,
            partFiles.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"),
            "utf8"
        );
        await execFileAsync("ffmpeg", [
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            concatListPath,
            "-filter:a",
            "atempo=1.08",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            opts.outputMp3Path,
        ]);
        const durationSec = await probeAudioDurationSec(opts.outputMp3Path);
        logger.success("ViralVideo", `Narração Google TTS PT-BR gerada (${durationSec.toFixed(1)}s)`);
        return { ok: true, durationSec, provider: "Google TTS PT-BR" };
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
}

function buildProportionalWordTimestamps(narrationText: string, durationSec: number): WordTimestamp[] {
    const words = cleanNarrationText(narrationText).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const usable = Math.max(2, durationSec - 0.3);
    const weights = words.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9À-ÿ]/g, "").length) + (/[.!?]$/.test(w) ? 4 : /[,;:]$/.test(w) ? 2 : 0));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let cursor = 0.15;
    return words.map((word, idx) => {
        const dur = (weights[idx] / totalWeight) * usable;
        const start = cursor;
        const end = Math.min(durationSec, cursor + dur);
        cursor = end;
        return { word, start, end };
    });
}

export const AUDIO_SHIFT_SEC = 0.35;
const DSP_SAMPLE_RATE = 48000;

function trailPunct(tok: string): string {
    const m = tok.match(/([.,!?]+)$/);
    return m ? m[1] : "";
}

/**
 * Normaliza tokens PT-BR vindos do Whisper (portado de marcflow_infinite_canvas.py):
 * - Junta preços: "R" + "$" + "57" + ",97" -> "R$ 57,97" (ou "R" + "$78" + ",99" -> "R$ 78,99")
 * - Junta percentuais: "26" + "%" -> "26%"
 * - Junta pares comuns de e-commerce PT-BR ("Mercado Pago", "Mercado Livre", "Frete Grátis", "60W", "E27")
 * - Aplica shift exato (padrão 0.35s) para casar com o respiro inicial do master_audio
 */
export function normalizePtBrWords(rawWords: WordTimestamp[], shiftSec = AUDIO_SHIFT_SEC): WordTimestamp[] {
    const pairRules: Array<{
        first: string;
        secondContains?: string;
        secondStartsWith?: string;
        replace: string;
    }> = [
        { first: "mercado", secondStartsWith: "pago", replace: "Mercado Pago" },
        { first: "mercado", secondStartsWith: "livre", replace: "Mercado Livre" },
        { first: "frete", secondStartsWith: "grát", replace: "Frete Grátis" },
        { first: "frete", secondStartsWith: "grat", replace: "Frete Grátis" },
        { first: "evin", secondContains: "7", replace: "E27" },
        { first: "e", secondStartsWith: "27", replace: "E27" },
    ];

    const out: WordTimestamp[] = [];
    const n = rawWords.length;
    let i = 0;

    while (i < n) {
        const w = rawWords[i];
        const tok = String(w.word || "").trim();
        if (!tok) {
            i++;
            continue;
        }
        const low = tok.toLowerCase().replace(/^[.,!?]+|[.,!?]+$/g, "");

        // 1) "R" + "$" + "57" + ",97" -> "R$ 57,97"
        if (
            low === "r" &&
            i + 3 < n &&
            rawWords[i + 1].word.trim() === "$" &&
            /^\d+$/.test(rawWords[i + 2].word.trim()) &&
            /^,\d{2}/.test(rawWords[i + 3].word.trim())
        ) {
            const centsTok = rawWords[i + 3].word.trim();
            const p = trailPunct(centsTok);
            const cents = centsTok.replace(/[.,!?]+$/, "");
            const reais = rawWords[i + 2].word.trim();
            out.push({
                word: `R$ ${reais}${cents}${p}`,
                start: w.start + shiftSec,
                end: rawWords[i + 3].end + shiftSec,
            });
            i += 4;
            continue;
        }

        // 2) "R" + "$78" + ",99" -> "R$ 78,99"
        if (
            low === "r" &&
            i + 2 < n &&
            /^\$\d+$/.test(rawWords[i + 1].word.trim()) &&
            /^,\d{2}/.test(rawWords[i + 2].word.trim())
        ) {
            const centsTok = rawWords[i + 2].word.trim();
            const p = trailPunct(centsTok);
            const cents = centsTok.replace(/[.,!?]+$/, "");
            const reais = rawWords[i + 1].word.trim().replace(/^\$/, "");
            out.push({
                word: `R$ ${reais}${cents}${p}`,
                start: w.start + shiftSec,
                end: rawWords[i + 2].end + shiftSec,
            });
            i += 3;
            continue;
        }

        // 3) "R$" + "57,97" -> "R$ 57,97"
        if (
            (low === "r$" || tok === "R$") &&
            i + 1 < n &&
            /^\d+([.,]\d{2})?[.,!?]*$/.test(rawWords[i + 1].word.trim())
        ) {
            out.push({
                word: `R$ ${rawWords[i + 1].word.trim()}`,
                start: w.start + shiftSec,
                end: rawWords[i + 1].end + shiftSec,
            });
            i += 2;
            continue;
        }

        // 4) Percentual: "26" + "%" -> "26%"
        if (/^\d+$/.test(low) && i + 1 < n && rawWords[i + 1].word.trim().startsWith("%")) {
            const p = trailPunct(rawWords[i + 1].word.trim());
            out.push({
                word: `${low}%${p}`,
                start: w.start + shiftSec,
                end: rawWords[i + 1].end + shiftSec,
            });
            i += 2;
            continue;
        }

        // 5) Potência: "60" + "watts" -> "60W"
        if (/^\d+$/.test(low) && i + 1 < n && /^watt/i.test(rawWords[i + 1].word.trim())) {
            const p = trailPunct(rawWords[i + 1].word.trim());
            out.push({
                word: `${low}W${p}`,
                start: w.start + shiftSec,
                end: rawWords[i + 1].end + shiftSec,
            });
            i += 2;
            continue;
        }

        // 6) Pares PT-BR configurados
        let matchedPair = false;
        if (i + 1 < n) {
            const nxtTok = rawWords[i + 1].word.trim();
            const nxtLow = nxtTok.toLowerCase();
            for (const rule of pairRules) {
                if (low !== rule.first) continue;
                let ok = true;
                if (rule.secondContains && !nxtLow.includes(rule.secondContains)) ok = false;
                if (rule.secondStartsWith && !nxtLow.startsWith(rule.secondStartsWith)) ok = false;
                if (ok) {
                    const p = trailPunct(nxtTok);
                    out.push({
                        word: `${rule.replace}${p}`,
                        start: w.start + shiftSec,
                        end: rawWords[i + 1].end + shiftSec,
                    });
                    i += 2;
                    matchedPair = true;
                    break;
                }
            }
        }
        if (matchedPair) continue;

        out.push({
            word: tok,
            start: w.start + shiftSec,
            end: w.end + shiftSec,
        });
        i++;
    }

    return out;
}

/**
 * Extrai timestamps palavra por palavra com Groq Whisper (verbose_json + word timestamps),
 * normaliza tokens PT-BR (R$ XX,XX, XX%, Mercado Pago, etc.) e aplica o shift exato do áudio.
 */
export async function extractWordTimestamps(opts: {
    audioPath: string;
    narrationText: string;
    durationSec: number;
    groqApiKey?: string | null;
    shiftSec?: number;
}): Promise<{ words: WordTimestamp[]; usedWhisper: boolean }> {
    const shiftSec = opts.shiftSec ?? AUDIO_SHIFT_SEC;
    const groqKey = (opts.groqApiKey || process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
        try {
            const buf = await fs.readFile(opts.audioPath);
            const form = new FormData();
            form.append("file", new Blob([new Uint8Array(buf)], { type: "audio/mpeg" }), "narration.mp3");
            form.append("model", "whisper-large-v3-turbo");
            form.append("language", "pt");
            form.append("response_format", "verbose_json");
            form.append("timestamp_granularities[]", "word");

            const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
                method: "POST",
                headers: { Authorization: `Bearer ${groqKey}` },
                body: form,
                signal: AbortSignal.timeout(45_000),
            });

            if (res.ok) {
                const data: any = await res.json();
                if (Array.isArray(data?.words) && data.words.length > 5) {
                    const rawWords: WordTimestamp[] = data.words
                        .map((w: any) => ({
                            word: String(w.word || "").trim(),
                            start: Math.max(0, Number(w.start || 0)),
                            end: Math.max(0.05, Number(w.end || 0)),
                        }))
                        .filter((w: WordTimestamp) => w.word.length > 0);
                    if (rawWords.length > 5) {
                        const normalized = normalizePtBrWords(rawWords, shiftSec);
                        logger.info(
                            "ViralVideo",
                            `Groq Whisper extraiu ${rawWords.length} palavras -> ${normalized.length} tokens PT-BR normalizados (shift +${shiftSec}s)!`
                        );
                        return { words: normalized, usedWhisper: true };
                    }
                }
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Groq Whisper word-timestamps falhou (${err?.message?.slice(0, 80)}), usando alinhamento proporcional.`);
        }
    }

    return {
        words: normalizePtBrWords(buildProportionalWordTimestamps(opts.narrationText, opts.durationSec), shiftSec),
        usedWhisper: false,
    };
}

// =========================================================================
// MOTOR DSP 48kHz ESTÉREO EM TYPESCRIPT PURO (Portado de marcflow_infinite_canvas.py)
// Sintetiza Whoosh, Pop, Chime Musical (acorde arpejado), Click + Bed Ambiente
// =========================================================================
function synthWhoosh(dur = 0.28, f0 = 180.0, f1 = 900.0): Float32Array {
    const n = Math.floor(DSP_SAMPLE_RATE * dur);
    const noise = new Float32Array(n);
    // PRNG determinístico (Mulberry32) para ruído suave reprodutível
    let seed = 42;
    for (let i = 0; i < n; i++) {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const u1 = Math.max(1e-6, ((t ^ (t >>> 14)) >>> 0) / 4294967296);
        seed = (seed + 0x6d2b79f5) | 0;
        t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const u2 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        noise[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }

    // Média móvel de 18 amostras (suaviza o ruído igual np.convolve com kernel 18)
    const out = new Float32Array(n);
    const kHalf = 9;
    let phase = 0;
    for (let i = 0; i < n; i++) {
        let sum = 0;
        let cnt = 0;
        const start = Math.max(0, i - kHalf);
        const end = Math.min(n - 1, i + kHalf - 1);
        for (let j = start; j <= end; j++) {
            sum += noise[j];
            cnt++;
        }
        const sm = sum / Math.max(1, cnt);
        const frac = i / Math.max(1, n);
        const freq = f0 + (f1 - f0) * frac;
        phase += (2 * Math.PI * freq) / DSP_SAMPLE_RATE;
        const tone = Math.sin(phase);
        const env = Math.pow(Math.sin(Math.PI * frac), 1.6);
        out[i] = (sm * 0.75 + tone * 0.25) * env;
    }
    return out;
}

function synthPop(dur = 0.09, f0 = 520.0, f1 = 980.0): Float32Array {
    const n = Math.floor(DSP_SAMPLE_RATE * dur);
    const out = new Float32Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
        const t = i / DSP_SAMPLE_RATE;
        const frac = i / Math.max(1, n);
        const freq = f0 + (f1 - f0) * frac;
        phase += (2 * Math.PI * freq) / DSP_SAMPLE_RATE;
        out[i] = Math.sin(phase) * Math.exp(-t * 42);
    }
    return out;
}

function synthChime(dur = 0.55, freqs: number[] = [523.25, 659.25, 783.99]): Float32Array {
    const n = Math.floor(DSP_SAMPLE_RATE * dur);
    const out = new Float32Array(n);
    for (let k = 0; k < freqs.length; k++) {
        const f = freqs[k];
        const delay = k * 0.045;
        for (let i = 0; i < n; i++) {
            const tk = i / DSP_SAMPLE_RATE - delay;
            if (tk <= 0) continue;
            const env = Math.exp(-tk * 6.5) * Math.min(1.0, tk * 120);
            out[i] += Math.sin(2 * Math.PI * f * tk) * env * 0.45;
        }
    }
    return out;
}

function synthClick(dur = 0.06): Float32Array {
    const n = Math.floor(DSP_SAMPLE_RATE * dur);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / DSP_SAMPLE_RATE;
        const env = Math.exp(-t * 95);
        out[i] = (Math.sin(2 * Math.PI * 1450 * t) * 0.65 + Math.sin(2 * Math.PI * 2900 * t) * 0.35) * env;
    }
    return out;
}

function writeStereoWav16(filePath: string, mix: Float32Array, sampleRate: number): Buffer {
    const numSamples = mix.length; // interleaved L/R
    const dataBytes = numSamples * 2;
    const buf = Buffer.alloc(44 + dataBytes);
    buf.write("RIFF", 0);
    buf.writeUInt32LE(36 + dataBytes, 4);
    buf.write("WAVE", 8);
    buf.write("fmt ", 12);
    buf.writeUInt32LE(16, 16); // PCM chunk size
    buf.writeUInt16LE(1, 20); // PCM format
    buf.writeUInt16LE(2, 22); // Stereo
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * 4, 28); // ByteRate
    buf.writeUInt16LE(4, 32); // BlockAlign
    buf.writeUInt16LE(16, 34); // BitsPerSample
    buf.write("data", 36);
    buf.writeUInt32LE(dataBytes, 40);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
        const v = Math.max(-1, Math.min(1, mix[i]));
        buf.writeInt16LE(Math.round(v * 32767), offset);
        offset += 2;
    }
    void filePath;
    return buf;
}

export interface MasterAudioSfxSchedule {
    whooshTimes?: number[];
    popTimes?: number[];
    priceChimeTime?: number | null;
    pricePopTime?: number | null;
    ctaClickTime?: number | null;
    bedEnabled?: boolean;
    shiftSec?: number;
}

/**
 * Mixa a narração com SFX sintetizados de estúdio em 48kHz estéreo (Whoosh, Pop, Chime arpejado,
 * Click harmônico + Bed musical suave com fade-in/out + normalização de pico 0.95) e exporta AAC 192k.
 */
export async function mixNarrationWithSfx(opts: {
    narrationPath: string;
    cues: Array<{ timeSec: number; sfx: ViralSfxType }>;
    schedule?: MasterAudioSfxSchedule;
    outputPath: string;
    totalDurationSec: number;
}): Promise<void> {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "mf-dsp-"));
    try {
        const shiftSec = opts.schedule?.shiftSec ?? AUDIO_SHIFT_SEC;
        const dur = Math.max(2, opts.totalDurationSec);
        const totalFrames = Math.floor(DSP_SAMPLE_RATE * dur);
        const mix = new Float32Array(totalFrames * 2); // interleaved stereo

        // 1. Decodifica a narração para PCM s16le 48kHz estéreo cru via FFmpeg
        const rawPcmPath = path.join(tmpDir, "nar.pcm");
        await execFileAsync("ffmpeg", [
            "-y",
            "-i",
            opts.narrationPath,
            "-ar",
            String(DSP_SAMPLE_RATE),
            "-ac",
            "2",
            "-f",
            "s16le",
            rawPcmPath,
        ]);
        const rawBuf = await fs.readFile(rawPcmPath);
        const narSamples = Math.floor(rawBuf.length / 2);
        const startFrame = Math.max(0, Math.floor(shiftSec * DSP_SAMPLE_RATE));
        const narGain = 0.96;

        for (let s = 0; s < narSamples; s++) {
            const targetIdx = startFrame * 2 + s;
            if (targetIdx >= mix.length) break;
            mix[targetIdx] += (rawBuf.readInt16LE(s * 2) / 32768.0) * narGain;
        }

        // Helper para injetar SFX mono em estéreo no instante exato
        const addSfx = (tSec: number | null | undefined, sig: Float32Array, gain: number) => {
            if (tSec == null || !Number.isFinite(tSec)) return;
            const f0 = Math.floor(tSec * DSP_SAMPLE_RATE);
            if (f0 < 0 || f0 >= totalFrames) return;
            const fMax = Math.min(totalFrames, f0 + sig.length);
            for (let f = f0; f < fMax; f++) {
                const v = sig[f - f0] * gain;
                mix[f * 2] += v;
                mix[f * 2 + 1] += v;
            }
        };

        // 2. Bed musical sutil (110Hz + 164.81Hz — quinta justa quente) com fade-in 1.5s e fade-out 2.2s
        if (opts.schedule?.bedEnabled !== false) {
            for (let f = 0; f < totalFrames; f++) {
                const t = f / DSP_SAMPLE_RATE;
                const bed = Math.sin(2 * Math.PI * 110 * t) * 0.012 + Math.sin(2 * Math.PI * 164.81 * t) * 0.008;
                const env = Math.min(1.0, t / 1.5) * Math.min(1.0, (dur - t) / 2.2);
                const v = bed * env;
                mix[f * 2] += v;
                mix[f * 2 + 1] += v;
            }
        }

        // 3. Gera ondas reutilizáveis de SFX
        const whooshWave = synthWhoosh();
        const popWave = synthPop(0.09, 520.0, 980.0);
        const popHighWave = synthPop(0.09, 640.0, 1180.0);
        const offerChimeWave = synthChime(0.55, [523.25, 659.25, 783.99]);
        const ctaChimeWave = synthChime(0.55, [587.33, 880.0, 1174.66]);
        const clickWave = synthClick();

        if (opts.schedule) {
            for (const ts of opts.schedule.whooshTimes || []) {
                addSfx(ts, whooshWave, 0.11);
            }
            for (const ts of opts.schedule.popTimes || []) {
                addSfx(ts, popWave, 0.09);
            }
            if (opts.schedule.priceChimeTime != null) {
                addSfx(opts.schedule.priceChimeTime, offerChimeWave, 0.14);
            }
            if (opts.schedule.pricePopTime != null) {
                addSfx(opts.schedule.pricePopTime, popHighWave, 0.10);
            }
            if (opts.schedule.ctaClickTime != null) {
                addSfx(opts.schedule.ctaClickTime, clickWave, 0.22);
                addSfx(opts.schedule.ctaClickTime + 0.12, ctaChimeWave, 0.13);
            }
        } else {
            // Fallback compatível com cues simples
            for (const cue of opts.cues) {
                if (cue.sfx === "whoosh" || cue.sfx === "impact") addSfx(cue.timeSec, whooshWave, 0.11);
                else if (cue.sfx === "pop") addSfx(cue.timeSec, popWave, 0.09);
                else if (cue.sfx === "ping") addSfx(cue.timeSec, offerChimeWave, 0.14);
                else if (cue.sfx === "click") addSfx(cue.timeSec, clickWave, 0.22);
            }
        }

        // 4. Normalização de pico 0.95 (evita qualquer distorção / clipping)
        let peak = 0;
        for (let i = 0; i < mix.length; i++) {
            const a = Math.abs(mix[i]);
            if (a > peak) peak = a;
        }
        if (peak > 0.95) {
            const scale = 0.95 / peak;
            for (let i = 0; i < mix.length; i++) {
                mix[i] *= scale;
            }
        }

        // 5. Grava WAV master 48kHz estéreo e converte para AAC 192k
        const masterWavPath = path.join(tmpDir, "master_audio.wav");
        const wavBuf = writeStereoWav16(masterWavPath, mix, DSP_SAMPLE_RATE);
        await fs.writeFile(masterWavPath, wavBuf);

        await execFileAsync("ffmpeg", [
            "-y",
            "-i",
            masterWavPath,
            "-ar",
            String(DSP_SAMPLE_RATE),
            "-ac",
            "2",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            opts.outputPath,
        ]);

        logger.info(
            "ViralVideo",
            `Master audio DSP 48kHz pronto | peak=${peak.toFixed(3)} | shift=+${shiftSec}s | dur=${dur.toFixed(2)}s`
        );
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
}
