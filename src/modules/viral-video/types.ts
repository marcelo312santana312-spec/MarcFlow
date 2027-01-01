export type ViralVideoMode = "infinite-canvas" | "world-pan" | "before-after";
export type ViralVideoQuality = "720p" | "1080p";
export type ViralVideoDurationTarget = 35 | 60;
export type { ViralEnvironmentId, ViralCharacterId } from "./assets-catalog";

export type ViralBgPattern = "grid" | "dots" | "solid" | "gradient";
export type ViralCaptionStyle = "stroke-bold" | "dark-pill" | "highlight-box";

export interface ViralVideoCustomStyle {
    id: string;
    name: string;
    description: string;
    baseMode: ViralVideoMode;
    theme: "light" | "dark";
    bgColor: string;
    cardBgColor: string;
    textColor: string;
    subtextColor: string;
    accentColor: string;
    bgPattern: ViralBgPattern;
    captionStyle: ViralCaptionStyle;
    recommendedVoice: string; // "puck" | "aoede" | "kore" | "antonio" | "thalita"
    recommendedDuration: ViralVideoDurationTarget;
    // DNA de narração, ritmo e expressões extraídas do vídeo de referência
    narrationTone: string; // Ex.: "Energético, urgente e direto ao ponto, estilo review viral"
    hookPattern: string; // Ex.: "Pergunta provocativa seguida de quebra de expectativa nos primeiros 3s"
    signatureExpressions: string[]; // Ex.: ["Olha só isso", "Para tudo", "Anota aí"]
    pacingWpm: number; // Palavras por minuto do vídeo original (ex.: 165)
    ctaStyle: string; // Ex.: "Chamada direta com urgência para o link"
    referenceSummary?: string; // Resumo curto da análise
    createdAt: string;
}

export type ViralSceneVisualType =
    | "hook"
    | "product"
    | "bullets"
    | "gauges"
    | "radar"
    | "conveyor"
    | "cta";

export type ViralSfxType = "impact" | "whoosh" | "pop" | "ping" | "click";

export interface ViralVideoBrandConfig {
    badgeInitials: string; // Ex.: "MS"
    topTag: string; // Ex.: "IA • BRASIL" ou "OFERTA • HOJE"
    accentColor: string; // Ex.: "#10b981" ou "#f5b935"
    ctaText: string; // Ex.: "Link no Status →" ou "Comenta nesse vídeo"
    ctaSubtext?: string; // Ex.: "meli.la/..." ou "Oferta por tempo limitado"
}

export interface ViralSceneSpec {
    index: number; // 1..6
    stepLabel: string; // Ex.: "01 / 06"
    badge: string; // Ex.: "O PROBLEMA", "DESTAQUE", "OFERTA ✓"
    headline: string; // Curto e impactante (3-6 palavras)
    subtext: string; // Frase complementar (6-14 palavras)
    metric?: string; // Ex.: "R$ 57,97", "26% OFF", "99%", "360°"
    metricLabel?: string; // Ex.: "Apenas hoje", "Avaliação positiva"
    bullets?: string[]; // Até 3 pontos curtos
    visualType: ViralSceneVisualType;
    sfx: ViralSfxType;
    accentColor?: string;
    // Campos opcionais para o modo "before-after" (Antes vs Depois Dark Pro)
    beforeTitle?: string;
    beforeMetric?: string;
    beforeStamp?: string;
    afterTitle?: string;
    afterMetric?: string;
    afterBadge?: string;
}

export interface ViralVideoScript {
    title: string;
    narration: string;
    caption: string;
    scenes: ViralSceneSpec[];
}

export interface WordTimestamp {
    word: string;
    start: number; // segundos
    end: number; // segundos
}

export interface ViralVideoJobInput {
    sessionId: string;
    dbSessionId: string;
    userId: string;
    mode: ViralVideoMode;
    durationTarget: ViralVideoDurationTarget;
    quality: ViralVideoQuality;
    voiceId: string; // "puck" | "aoede" | "kore" | "antonio" | "thalita"
    topicOrAngle: string;
    productUrl?: string | null;
    productTitle?: string | null;
    priceText?: string | null;
    discountText?: string | null;
    productImagesBase64?: string[]; // data URLs ou base64
    environmentId?: import("./assets-catalog").ViralEnvironmentId;
    customEnvironmentBase64?: string | null;
    characterId?: import("./assets-catalog").ViralCharacterId;
    customCharacterBase64?: string | null;
    brand: ViralVideoBrandConfig;
    customStyle?: ViralVideoCustomStyle | null;
    customScript?: ViralVideoScript | null;
    geminiApiKey?: string | null;
    groqApiKey?: string | null;
    openRouterApiKey?: string | null;
}

export type ViralVideoJobStatus =
    | "queued"
    | "scripting"
    | "narrating"
    | "subtitling"
    | "mixing"
    | "rendering"
    | "done"
    | "error";

export interface ViralVideoJobState {
    id: string;
    sessionId: string;
    status: ViralVideoJobStatus;
    progress: number; // 0..100
    stepLabel: string;
    mode: ViralVideoMode;
    quality: ViralVideoQuality;
    title: string;
    productUrl?: string | null;
    priceText?: string | null;
    caption?: string | null;
    voiceProvider?: string | null;
    driveUploadStatus?: "idle" | "uploading" | "uploaded" | "skipped" | "error";
    driveUploadError?: string | null;
    createdAt: string;
    finishedAt?: string;
    error?: string;
    resultItem?: {
        id: string;
        filename: string;
        url: string;
        localPath: string;
        durationSec: number;
        sizeBytes: number;
        title: string;
        caption: string;
        productUrl?: string | null;
        priceText?: string | null;
        savedToDrive?: boolean;
        driveFileId?: string | null;
        driveWebViewLink?: string | null;
    };
}
