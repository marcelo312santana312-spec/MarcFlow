import fs from "fs/promises";
import path from "path";
import {
    VIRAL_CHARACTERS,
    VIRAL_ENVIRONMENTS,
    detectBestEnvironmentId,
    type ViralCharacterId,
    type ViralEnvironmentId,
} from "./assets-catalog";

export interface ResolvedViralVisualAssets {
    environmentId: ViralEnvironmentId;
    environmentDataUrl: string | null;
    characterId: ViralCharacterId;
    characterPoses: {
        hook: string;
        present: string;
        cta: string;
    } | null;
}

const fileDataUrlCache = new Map<string, string>();

async function readAssetAsDataUrl(filename: string): Promise<string | null> {
    const safe = path.basename(filename);
    const cached = fileDataUrlCache.get(safe);
    if (cached) return cached;

    const fullPath = path.join(process.cwd(), "public", "viral-assets", safe);
    try {
        const buf = await fs.readFile(fullPath);
        const ext = path.extname(safe).toLowerCase();
        const mime = ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/webp";
        const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
        fileDataUrlCache.set(safe, dataUrl);
        return dataUrl;
    } catch {
        return null;
    }
}

/**
 * Resolve cenário (auto / preset / custom upload) e personagem 2D/3D (3 poses ou avatar customizado)
 * para data URLs embutíveis no HTML determinístico do renderizador Chromium.
 */
export async function loadViralVisualAssetsDataUrls(opts: {
    environmentId?: ViralEnvironmentId | null;
    customEnvironmentBase64?: string | null;
    characterId?: ViralCharacterId | null;
    customCharacterBase64?: string | null;
    contextText?: string;
}): Promise<ResolvedViralVisualAssets> {
    const requestedEnv: ViralEnvironmentId = opts.environmentId || "auto";
    let environmentDataUrl: string | null = null;
    let finalEnvId: ViralEnvironmentId = requestedEnv;

    if (opts.customEnvironmentBase64 && opts.customEnvironmentBase64.startsWith("data:image/")) {
        environmentDataUrl = opts.customEnvironmentBase64;
    } else if (requestedEnv !== "none") {
        const targetId =
            requestedEnv === "auto" ? detectBestEnvironmentId(opts.contextText || "") : requestedEnv;
        finalEnvId = targetId;
        const preset = VIRAL_ENVIRONMENTS.find((e) => e.id === targetId);
        if (preset) {
            environmentDataUrl = await readAssetAsDataUrl(preset.filename);
        }
    }

    const requestedChar: ViralCharacterId = opts.characterId || "none";
    let characterPoses: ResolvedViralVisualAssets["characterPoses"] = null;

    if (opts.customCharacterBase64 && opts.customCharacterBase64.startsWith("data:image/")) {
        characterPoses = {
            hook: opts.customCharacterBase64,
            present: opts.customCharacterBase64,
            cta: opts.customCharacterBase64,
        };
    } else if (requestedChar !== "none") {
        const preset = VIRAL_CHARACTERS.find((c) => c.id === requestedChar);
        if (preset) {
            const [hook, present, cta] = await Promise.all([
                readAssetAsDataUrl(preset.poses.hook),
                readAssetAsDataUrl(preset.poses.present),
                readAssetAsDataUrl(preset.poses.cta),
            ]);
            const fallback = present || hook || cta;
            if (fallback) {
                characterPoses = {
                    hook: hook || fallback,
                    present: present || fallback,
                    cta: cta || fallback,
                };
            }
        }
    }

    return {
        environmentId: finalEnvId,
        environmentDataUrl,
        characterId: requestedChar,
        characterPoses,
    };
}
