import fs from "fs/promises";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI } from "@google/genai";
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

    const voiceKey = (opts.voiceId || "puck").toLowerCase();
    const geminiKey = (opts.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();

    // 1. Gemini Native Studio TTS (voz Puck/Aoede/Kore — igual à skill videos-virais-reels)
    if (geminiKey && !geminiKey.startsWith("sk-") && !["antonio", "thalita"].includes(voiceKey)) {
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
            logger.warn("ViralVideo", `Gemini TTS indisponível (${err?.message?.slice(0, 80)}), tentando Edge Neural...`);
        }
    }

    // 2. Microsoft Edge Neural PT-BR (via Gradio Space público, suporta textos longos!)
    const edgeVoiceMap: Record<string, string> = {
        puck: "pt-BR-AntonioNeural - pt-BR (Male)",
        antonio: "pt-BR-AntonioNeural - pt-BR (Male)",
        aoede: "pt-BR-ThalitaMultilingualNeural - pt-BR (Female)",
        thalita: "pt-BR-ThalitaMultilingualNeural - pt-BR (Female)",
        kore: "pt-BR-FranciscaNeural - pt-BR (Female)",
    };
    const edgeVoice = edgeVoiceMap[voiceKey] || edgeVoiceMap.puck;

    try {
        const postRes = await fetch("https://innoai-edge-tts-text-to-speech.hf.space/gradio_api/call/tts_interface", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: [cleanText, edgeVoice, 6, 0] }),
            signal: AbortSignal.timeout(20_000),
        });
        if (postRes.ok) {
            const postJson: any = await postRes.json().catch(() => ({}));
            if (postJson?.event_id) {
                const sseRes = await fetch(
                    `https://innoai-edge-tts-text-to-speech.hf.space/gradio_api/call/tts_interface/${postJson.event_id}`,
                    { signal: AbortSignal.timeout(45_000) }
                );
                if (sseRes.ok) {
                    const sseText = await sseRes.text();
                    const match = sseText.match(/data:\s*(\[[\s\S]*?\])\s*(?:\r?\n|$)/);
                    if (match) {
                        const eventData = JSON.parse(match[1]);
                        const audioUrl: string | undefined = eventData?.[0]?.url;
                        if (audioUrl) {
                            const audioRes = await fetch(audioUrl, { signal: AbortSignal.timeout(25_000) });
                            if (audioRes.ok) {
                                const buf = Buffer.from(await audioRes.arrayBuffer());
                                if (buf.length > 2000) {
                                    await fs.writeFile(opts.outputMp3Path, buf);
                                    const durationSec = await probeAudioDurationSec(opts.outputMp3Path);
                                    logger.success("ViralVideo", `Narração Edge Neural (${edgeVoice.split(" ")[0]}) gerada (${durationSec.toFixed(1)}s)`);
                                    return { ok: true, durationSec, provider: "Edge Neural PT-BR" };
                                }
                            }
                        }
                    }
                }
            }
        }
    } catch (err: any) {
        logger.warn("ViralVideo", `Edge Neural TTS falhou (${err?.message?.slice(0, 80)}), usando Google TTS...`);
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

/**
 * Extrai timestamps palavra por palavra com Groq Whisper (verbose_json + word timestamps).
 * Aplica SHIFT visual leve (0.08s) e cai automaticamente para distribuição proporcional se sem chave Groq.
 */
export async function extractWordTimestamps(opts: {
    audioPath: string;
    narrationText: string;
    durationSec: number;
    groqApiKey?: string | null;
}): Promise<{ words: WordTimestamp[]; usedWhisper: boolean }> {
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
                    const words: WordTimestamp[] = data.words
                        .map((w: any) => ({
                            word: String(w.word || "").trim(),
                            start: Math.max(0, Number(w.start || 0)),
                            end: Math.max(0.05, Number(w.end || 0)),
                        }))
                        .filter((w: WordTimestamp) => w.word.length > 0);
                    if (words.length > 5) {
                        logger.info("ViralVideo", `Groq Whisper extraiu ${words.length} palavras sincronizadas!`);
                        return { words, usedWhisper: true };
                    }
                }
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Groq Whisper word-timestamps falhou (${err?.message?.slice(0, 80)}), usando alinhamento proporcional.`);
        }
    }

    return {
        words: buildProportionalWordTimestamps(opts.narrationText, opts.durationSec),
        usedWhisper: false,
    };
}

/**
 * Gera SFX sintéticos sutis (~-20 dB) com FFmpeg lavfi e mixa com a narração em áudio estéreo 48 kHz AAC/WAV.
 */
export async function mixNarrationWithSfx(opts: {
    narrationPath: string;
    cues: Array<{ timeSec: number; sfx: ViralSfxType }>;
    outputPath: string;
    totalDurationSec: number;
}): Promise<void> {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "mf-sfx-"));
    try {
        // Gera 5 SFX sintéticos super limpos em WAV 48kHz mono (~150ms–260ms)
        const sfxSpecs: Record<ViralSfxType, string> = {
            impact: "sine=frequency=95:duration=0.22,afade=t=in:d=0.01,afade=t=out:st=0.05:d=0.17,volume=-18dB",
            whoosh: "anoisesrc=color=pink:duration=0.24,bandpass=f=900:width_type=h:w=700,afade=t=in:d=0.07,afade=t=out:st=0.11:d=0.13,volume=-22dB",
            pop: "sine=frequency=520:duration=0.11,afade=t=in:d=0.008,afade=t=out:st=0.03:d=0.08,volume=-20dB",
            ping: "sine=frequency=1180:duration=0.18,afade=t=in:d=0.008,afade=t=out:st=0.04:d=0.14,volume=-21dB",
            click: "sine=frequency=840:duration=0.08,afade=t=in:d=0.004,afade=t=out:st=0.02:d=0.06,volume=-19dB",
        };

        const neededTypes = Array.from(new Set(opts.cues.map((c) => c.sfx)));
        const sfxFiles = new Map<ViralSfxType, string>();
        for (const sfxType of neededTypes) {
            const p = path.join(tmpDir, `${sfxType}.wav`);
            await execFileAsync("ffmpeg", [
                "-y",
                "-f",
                "lavfi",
                "-i",
                sfxSpecs[sfxType],
                "-ar",
                "48000",
                "-ac",
                "2",
                p,
            ]);
            sfxFiles.set(sfxType, p);
        }

        if (opts.cues.length === 0 || sfxFiles.size === 0) {
            await execFileAsync("ffmpeg", [
                "-y",
                "-i",
                opts.narrationPath,
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                opts.outputPath,
            ]);
            return;
        }

        const args: string[] = ["-y", "-i", opts.narrationPath];
        const filterParts: string[] = [
            `[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${opts.totalDurationSec.toFixed(2)}[voice]`,
        ];
        const mixInputs: string[] = ["[voice]"];

        opts.cues.forEach((cue, idx) => {
            const file = sfxFiles.get(cue.sfx);
            if (!file) return;
            const inputIdx = idx + 1;
            args.push("-i", file);
            const delayMs = Math.max(0, Math.round(cue.timeSec * 1000));
            const tag = `s${idx}`;
            filterParts.push(`[${inputIdx}:a]adelay=${delayMs}|${delayMs}[${tag}]`);
            mixInputs.push(`[${tag}]`);
        });

        filterParts.push(
            `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]`
        );

        args.push(
            "-filter_complex",
            filterParts.join(";"),
            "-map",
            "[out]",
            "-t",
            opts.totalDurationSec.toFixed(2),
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            opts.outputPath
        );

        await execFileAsync("ffmpeg", args);
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
}
