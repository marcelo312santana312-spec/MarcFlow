import fs from "fs";
import { spawn } from "child_process";
import puppeteer from "puppeteer-core";
import { logger } from "@/lib/logger";

const CANDIDATE_CHROMIUM_PATHS = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter((p): p is string => Boolean(p));

export function resolveChromiumExecutablePath(): string | null {
    for (const p of CANDIDATE_CHROMIUM_PATHS) {
        try {
            if (fs.existsSync(p)) return p;
        } catch {
            // tenta o próximo
        }
    }
    return null;
}

/**
 * Renderiza o HTML determinístico (via `window.__setTime(t)`) direto em MP4 H.264 + áudio AAC,
 * enviando os frames JPEG via pipe direto para o FFmpeg (ZERO arquivos temporários de frame no disco!).
 */
export async function renderHtmlToMp4(opts: {
    html: string;
    audioPath: string;
    outputMp4Path: string;
    width: number;
    height: number;
    fps: number;
    durationSec: number;
    onProgress?: (pct: number) => void;
}): Promise<void> {
    const executablePath = resolveChromiumExecutablePath();
    if (!executablePath) {
        throw new Error(
            "Chromium não encontrado no servidor. Configure PUPPETEER_EXECUTABLE_PATH ou instale o pacote chromium."
        );
    }

    const totalFrames = Math.max(1, Math.ceil(opts.durationSec * opts.fps));
    logger.info(
        "ViralVideo",
        `Iniciando render ${opts.width}x${opts.height} @ ${opts.fps}fps (${totalFrames} frames, ${opts.durationSec.toFixed(1)}s) via ${executablePath}`
    );

    const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--disable-extensions",
            "--mute-audio",
            "--hide-scrollbars",
            `--window-size=${opts.width},${opts.height}`,
        ],
    });

    const ffmpegArgs = [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-framerate",
        String(opts.fps),
        "-i",
        "pipe:0",
        "-i",
        opts.audioPath,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-shortest",
        "-movflags",
        "+faststart",
        opts.outputMp4Path,
    ];

    const ffmpeg = spawn("ffmpeg", ffmpegArgs, { stdio: ["pipe", "ignore", "pipe"] });
    let ffmpegStderr = "";
    ffmpeg.stderr?.on("data", (chunk: Buffer) => {
        ffmpegStderr = (ffmpegStderr + chunk.toString()).slice(-1500);
    });

    const ffmpegDone = new Promise<void>((resolve, reject) => {
        ffmpeg.on("error", reject);
        ffmpeg.on("close", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`FFmpeg encerrou com código ${code}: ${ffmpegStderr.slice(-300)}`));
        });
    });

    try {
        const page = await browser.newPage();
        await page.setViewport({ width: opts.width, height: opts.height, deviceScaleFactor: 1 });
        await page.setContent(opts.html, { waitUntil: "domcontentloaded", timeout: 30_000 });
        // Aguarda eventual decodificação de imagens base64
        await page.evaluate(async () => {
            const imgs = Array.from(document.images);
            await Promise.all(
                imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; })))
            );
        });

        for (let frame = 0; frame < totalFrames; frame++) {
            const t = frame / opts.fps;
            await page.evaluate((timeSec: number) => {
                (window as any).__setTime(timeSec);
            }, t);

            const jpgBuf = (await page.screenshot({
                type: "jpeg",
                quality: 90,
                encoding: "binary",
            })) as Buffer;

            if (!ffmpeg.stdin.write(jpgBuf)) {
                await new Promise<void>((resolve) => ffmpeg.stdin.once("drain", resolve));
            }

            if (opts.onProgress && (frame % 12 === 0 || frame === totalFrames - 1)) {
                const pct = Math.min(99, Math.round((frame / totalFrames) * 100));
                opts.onProgress(pct);
            }
        }

        ffmpeg.stdin.end();
        await ffmpegDone;
    } catch (err) {
        try {
            ffmpeg.kill("SIGKILL");
        } catch {
            // ignore
        }
        throw err;
    } finally {
        await browser.close().catch(() => {});
    }
}
