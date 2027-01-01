import type {
    ViralSceneSpec,
    ViralVideoBrandConfig,
    ViralVideoCustomStyle,
    ViralVideoMode,
    ViralVideoScript,
    WordTimestamp,
} from "./types";
import { buildBeforeAfterHtml } from "./template-before-after";

interface CaptionChunk {
    start: number;
    end: number;
    words: WordTimestamp[];
}

function escapeHtml(s: string): string {
    return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function buildCaptionChunks(words: WordTimestamp[]): CaptionChunk[] {
    const chunks: CaptionChunk[] = [];
    if (!words || words.length === 0) return chunks;

    let buf: WordTimestamp[] = [];
    let charLen = 0;

    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const nextLen = charLen + w.word.length + (buf.length > 0 ? 1 : 0);
        const endsPunct = /[.!?,]$/.test(w.word);
        const longGapAfter = i + 1 < words.length && words[i + 1].start - w.end > 0.34;

        if (buf.length > 0 && (buf.length >= 4 || nextLen > 26)) {
            chunks.push({
                start: buf[0].start,
                end: buf[buf.length - 1].end,
                words: buf,
            });
            buf = [];
            charLen = 0;
        }

        buf.push(w);
        charLen += w.word.length + (buf.length > 1 ? 1 : 0);

        if ((endsPunct && buf.length >= 2) || longGapAfter) {
            chunks.push({
                start: buf[0].start,
                end: buf[buf.length - 1].end,
                words: buf,
            });
            buf = [];
            charLen = 0;
        }
    }

    if (buf.length > 0) {
        chunks.push({
            start: buf[0].start,
            end: buf[buf.length - 1].end,
            words: buf,
        });
    }

    for (let i = 0; i < chunks.length - 1; i++) {
        const gap = chunks[i + 1].start - chunks[i].end;
        if (gap > 0 && gap < 0.35) {
            chunks[i].end = chunks[i + 1].start - 0.01;
        }
    }
    return chunks;
}

export interface RenderHtmlParams {
    mode: ViralVideoMode;
    width: number;
    height: number;
    totalDurationSec: number;
    script: ViralVideoScript;
    words: WordTimestamp[];
    brand: ViralVideoBrandConfig;
    customStyle?: ViralVideoCustomStyle | null;
    productImagesBase64: string[];
    environmentDataUrl?: string | null;
    characterPoses?: {
        hook: string;
        present: string;
        cta: string;
    } | null;
    priceText?: string | null;
    discountText?: string | null;
    productUrl?: string | null;
}

const SCENE_COLORS_LIGHT = [
    { dot: "#ea580c", kickerBg: "#ffedd5", kickerFg: "#9a3412", pillBg: "#ffedd5", pillFg: "#9a3412" },
    { dot: "#2563eb", kickerBg: "#dbeafe", kickerFg: "#1e3a8a", pillBg: "#dbeafe", pillFg: "#1e3a8a" },
    { dot: "#0d9488", kickerBg: "#ccfbf1", kickerFg: "#134e4a", pillBg: "#ccfbf1", pillFg: "#134e4a" },
    { dot: "#0284c7", kickerBg: "#e0f2fe", kickerFg: "#0c4a6e", pillBg: "#e0f2fe", pillFg: "#0c4a6e" },
    { dot: "#d97706", kickerBg: "#fef3c7", kickerFg: "#92400e", pillBg: "#fef3c7", pillFg: "#78350f" },
    { dot: "#16a34a", kickerBg: "#dcfce7", kickerFg: "#14532d", pillBg: "#dcfce7", pillFg: "#14532d" },
];

const PAIN_EMOJIS = ["🥵", "💡", "🌀", "⚡", "🔥", "✅"];

function shortDisplayUrl(raw?: string | null): string {
    if (!raw) return "";
    return raw.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "").slice(0, 34);
}

/**
 * Gera HTML autocontido com estética Neo-Brutalista fiel ao modelo Gemini Infinite Canvas
 * (sombras duras #0f172a, scan-beam azul, offer-card 108px, cursor + ripple no CTA, legendas
 * sincronizadas mudando de cor por cena) + suporte a World-Pan Dark e Estilos Clonados.
 */
export function buildViralVideoHtml(params: RenderHtmlParams): string {
    const scale = params.width / 1080;
    const cs = params.customStyle || null;
    const effectiveMode: ViralVideoMode = cs?.baseMode || params.mode;
    if (effectiveMode === "before-after") {
        return buildBeforeAfterHtml(params);
    }
    const isDark = cs ? cs.theme === "dark" : effectiveMode === "world-pan";
    const accent = cs?.accentColor
        ? cs.accentColor
        : /^#[0-9a-fA-F]{6}$/.test(params.brand.accentColor || "")
          ? params.brand.accentColor
          : isDark
            ? "#f5b935"
            : "#16a34a";

    const bgColor = cs?.bgColor || (isDark ? "#07070d" : "#f8fafc");
    const cardBgColor = cs?.cardBgColor || (isDark ? "#111322" : "#ffffff");
    const textColor = cs?.textColor || (isDark ? "#ffffff" : "#0f172a");
    const subtextColor = cs?.subtextColor || (isDark ? "#cbd5e1" : "#334155");
    const borderColor = isDark ? "rgba(255,255,255,0.22)" : "#0f172a";
    const shadowColor = isDark ? "#000000" : "#0f172a";
    const bgPattern = cs?.bgPattern || "grid";
    const captionStyle = cs?.captionStyle || "dark-pill";

    const badgeInitials = escapeHtml((params.brand.badgeInitials || "MS").slice(0, 4).toUpperCase());
    const topTag = escapeHtml((params.brand.topTag || "IA • BRASIL").slice(0, 28).toUpperCase());
    const ctaText = escapeHtml(params.brand.ctaText || "Link no Status →");
    const displayUrl = shortDisplayUrl(params.productUrl) || params.brand.ctaSubtext || "";
    const captions = buildCaptionChunks(params.words);
    const scenes = params.script.scenes;
    const sceneCount = scenes.length || 6;
    const sceneDur = params.totalDurationSec / sceneCount;

    const sceneColors = scenes.map((_, idx) => {
        if (cs) {
            return {
                dot: accent,
                kickerBg: isDark ? "#1e293b" : `${accent}22`,
                kickerFg: isDark ? accent : "#0f172a",
                pillBg: isDark ? "#1e293b" : `${accent}1f`,
                pillFg: isDark ? "#f8fafc" : "#0f172a",
            };
        }
        if (isDark) {
            return {
                dot: accent,
                kickerBg: "#1e293b",
                kickerFg: accent,
                pillBg: "#1a1e33",
                pillFg: "#f8fafc",
            };
        }
        return SCENE_COLORS_LIGHT[idx % SCENE_COLORS_LIGHT.length];
    });

    const stepLabels = scenes.map((_, idx) =>
        idx === sceneCount - 1 ? "OFERTA ✓" : `0${idx} / 0${sceneCount - 1}`
    );

    const hasEnvBackdrop = Boolean(params.environmentDataUrl);
    const hasStudioPresenter = Boolean(params.characterPoses);

    const payloadJson = JSON.stringify({
        mode: effectiveMode,
        isDark,
        hasEnvBackdrop,
        hasStudioPresenter,
        totalDurationSec: params.totalDurationSec,
        sceneDur,
        accent,
        sceneDotColors: sceneColors.map((c) => c.dot),
        stepLabels,
        scenes,
        captions,
    }).replace(/</g, "\\u003c");

    const bgPatternCss =
        bgPattern === "dots"
            ? `radial-gradient(${isDark ? "rgba(255,255,255,0.12)" : "#cbd5e1"} 3px, transparent 3px)`
            : bgPattern === "solid"
              ? "none"
              : bgPattern === "gradient"
                ? `radial-gradient(circle at 20% 20%, ${accent}33 0%, transparent 55%), radial-gradient(circle at 80% 80%, ${accent}24 0%, transparent 50%)`
                : isDark
                  ? `linear-gradient(to right, rgba(255,255,255,0.05) 2px, transparent 2px),
                     linear-gradient(to bottom, rgba(255,255,255,0.05) 2px, transparent 2px)`
                  : `linear-gradient(to right, #e2e8f0 2px, transparent 2px),
                     linear-gradient(to bottom, #e2e8f0 2px, transparent 2px)`;

    const images = params.productImagesBase64.slice(0, 5);

    const scenesHtml = scenes
        .map((scene: ViralSceneSpec, idx: number) => {
            const scCol = sceneColors[idx];
            const imgSrc = images.length > 0 ? images[idx % images.length] : null;
            const bullets = (scene.bullets || []).filter(Boolean).slice(0, 4);

            // CENA 0: HOOK COM 3 PAIN CARDS (estilo exato do Gemini)
            if (idx === 0) {
                const painItems =
                    bullets.length >= 2
                        ? bullets.slice(0, 3)
                        : [
                              scene.subtext || "Chega de sofrer com isso todo dia",
                              "Mais praticidade e economia real",
                              "A solução que está viralizando agora",
                          ];
                return `<section class="scene" id="sc-0" data-scene="0">
                    <div class="kicker" style="background:${scCol.kickerBg};color:${scCol.kickerFg};">☀️ ${escapeHtml(scene.badge)}</div>
                    <h1 class="hero-title">${escapeHtml(scene.headline)}</h1>
                    <div class="pain-grid">
                        ${painItems
                            .map(
                                (txt, pi) => `
                            <div class="pain-item" data-pain="${pi}">
                                <div class="pain-ico" style="background:${scCol.kickerBg};border-color:${scCol.dot};">${PAIN_EMOJIS[pi % PAIN_EMOJIS.length]}</div>
                                <div>${escapeHtml(txt)}</div>
                            </div>`
                            )
                            .join("")}
                    </div>
                </section>`;
            }

            // CENA 5 (ÚLTIMA): CTA COM THUMB + BOTÃO VERDE + CURSOR + RIPPLE + "✓ Link aberto"
            if (idx === sceneCount - 1) {
                const ctaImg = images[0] || imgSrc;
                const pricePill = [params.priceText, params.discountText].filter(Boolean).join(" • ");
                return `<section class="scene" id="sc-${idx}" data-scene="${idx}">
                    <div class="kicker" style="background:${scCol.kickerBg};color:${scCol.kickerFg};">✓ ${escapeHtml(scene.badge)}</div>
                    <h2 class="hero-title" style="font-size:54px;margin-bottom:26px;">${escapeHtml(scene.headline)}</h2>
                    ${
                        ctaImg
                            ? `<div class="cta-thumb"><img src="${ctaImg}" alt="Produto" /></div>`
                            : `<div class="cta-orb" style="background:${scCol.dot};">🛒</div>`
                    }
                    <div class="cta-stack">
                        ${pricePill ? `<div class="cta-price-pill">${escapeHtml(pricePill)}</div>` : ""}
                        <div class="cta-btn" id="cta-btn" style="background:${isDark ? accent : "#16a34a"};color:${isDark ? "#07070d" : "#ffffff"};">
                            <span>${ctaText}</span>
                            <div id="ripple"></div>
                            <div id="ripple-2"></div>
                            <div id="cursor">
                                <svg width="58" height="58" viewBox="0 0 28 28" fill="none">
                                    <path d="M6 3L22 14.5L14.5 16L11.5 23.5L6 3Z" fill="#ffffff" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="round"/>
                                </svg>
                            </div>
                        </div>
                    </div>
                    ${displayUrl ? `<div class="cta-url">${escapeHtml(displayUrl)}</div>` : ""}
                    <div class="cta-done" id="cta-done">✓ Link aberto com sucesso</div>
                </section>`;
            }

            // CENA 4 (PENÚLTIMA): OFFER CARD GIGANTE 108px (quando há preço ou desconto)
            if (idx === sceneCount - 2 && (params.priceText || params.discountText || scene.metric)) {
                return `<section class="scene" id="sc-${idx}" data-scene="${idx}">
                    <div class="kicker" style="background:${scCol.kickerBg};color:${scCol.kickerFg};">0${idx} • ${escapeHtml(scene.badge)}</div>
                    <div class="card offer-card">
                        <div class="offer-brand">${topTag}</div>
                        <div class="offer-name">${escapeHtml(params.script.title || scene.headline)}</div>
                        <div class="offer-price" id="offer-price">${escapeHtml(params.priceText || scene.metric || "OFERTA")}</div>
                        ${
                            params.discountText
                                ? `<div class="offer-off" id="offer-off">${escapeHtml(params.discountText)}</div>`
                                : `<div class="offer-off" id="offer-off">CONDIÇÃO ESPECIAL</div>`
                        }
                        <div class="offer-mp" id="offer-mp">${escapeHtml(scene.subtext || "Aproveite antes que o estoque acabe")}</div>
                    </div>
                </section>`;
            }

            // CENAS INTERMEDIÁRIAS (1, 2, 3): FOTO GRANDE 740x740 COM SCAN-BEAM + PILLS NEO-BRUTALISTAS
            // (Ou se não houver foto, cilindros líquidos / cabines 1-2-3 / cards ricos)
            const pillsList =
                bullets.length > 0
                    ? bullets
                    : [scene.metric || "Alta Qualidade", scene.metricLabel || "Pronto p/ Usar", "Custo-Benefício"];

            if (imgSrc) {
                const useImg = images[Math.min(idx - 1, images.length - 1)] || imgSrc;
                const hasScanner = idx === 1;
                return `<section class="scene" id="sc-${idx}" data-scene="${idx}">
                    <div class="kicker" style="background:${scCol.kickerBg};color:${scCol.kickerFg};">0${idx} • ${escapeHtml(scene.badge)}</div>
                    <h2 class="hero-title" style="font-size:54px;">${escapeHtml(scene.headline)}</h2>
                    <div class="img-card" data-zoom-card="${idx}">
                        <img src="${useImg}" alt="${escapeHtml(scene.headline)}" />
                        ${hasScanner ? `<div class="scan-beam" id="scan-beam"></div>` : ""}
                    </div>
                    <div class="pill-row">
                        ${pillsList
                            .map(
                                (p, pi) => `
                            <div class="pill" data-pill="${pi}" style="background:${scCol.pillBg};color:${scCol.pillFg};">✨ ${escapeHtml(p)}</div>`
                            )
                            .join("")}
                    </div>
                </section>`;
            }

            // Sem foto: visual rico (Cabines 1-2-3 no World-Pan / Cilindros Líquidos na cena 3 / Metric Hero)
            if (scene.visualType === "gauges" || idx === 3) {
                const labels = bullets.length >= 3 ? bullets.slice(0, 3) : ["Praticidade", "Qualidade", "Economia"];
                const heights = [100, 100, 100];
                const cols = [
                    "linear-gradient(180deg, #22c55e 0%, #15803d 100%)",
                    "linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)",
                    "linear-gradient(180deg, #f59e0b 0%, #d97706 100%)",
                ];
                return `<section class="scene" id="sc-${idx}" data-scene="${idx}">
                    <div class="kicker" style="background:${scCol.kickerBg};color:${scCol.kickerFg};">0${idx} • ${escapeHtml(scene.badge)}</div>
                    <h2 class="hero-title" style="font-size:54px;">${escapeHtml(scene.headline)}</h2>
                    <div class="card gauges-card">
                        <div class="cylinders-wrap">
                            ${labels
                                .map(
                                    (lbl, ci) => `
                                <div class="cyl-col">
                                    <div class="cyl-tube">
                                        <div class="cyl-fill" data-cyl="${ci}" data-target="${heights[ci]}" style="background:${cols[ci]}"></div>
                                    </div>
                                    <div class="cyl-pct" data-cyl-pct="${ci}">0%</div>
                                    <div class="cyl-lbl">${escapeHtml(lbl)}</div>
                                </div>`
                                )
                                .join("")}
                        </div>
                    </div>
                    <p class="sub-line" style="margin-top:26px;">${escapeHtml(scene.subtext)}</p>
                </section>`;
            }

            // Cabines 1 • 2 • 3 (ou checklist neo-brutalista)
            return `<section class="scene" id="sc-${idx}" data-scene="${idx}">
                <div class="kicker" style="background:${scCol.kickerBg};color:${scCol.kickerFg};">0${idx} • ${escapeHtml(scene.badge)}</div>
                <h2 class="hero-title" style="font-size:56px;">${escapeHtml(scene.headline)}</h2>
                <div class="pain-grid">
                    ${pillsList
                        .slice(0, 3)
                        .map(
                            (b, bi) => `
                        <div class="pain-item" data-pain="${bi}">
                            <div class="pain-ico" style="background:${scCol.dot};color:#ffffff;border-color:${borderColor};">${bi + 1}</div>
                            <div>${escapeHtml(b)}</div>
                        </div>`
                        )
                        .join("")}
                </div>
                <p class="sub-line" style="margin-top:28px;">${escapeHtml(scene.subtext)}</p>
            </section>`;
        })
        .join("\n");

    // Boneco SVG articulado no canto (World-Pan Dark, pivô absoluto no ombro 44 118 e 136 118)
    const wpCharHtml = isDark
        ? `<svg class="wp-char" id="wp-char" viewBox="0 0 180 220" width="175" height="214">
            <ellipse cx="90" cy="208" rx="44" ry="7" fill="rgba(0,0,0,0.45)"/>
            <rect x="52" y="108" width="76" height="72" rx="22" fill="#1e293b" stroke="${accent}" stroke-width="3.5"/>
            <rect x="64" y="176" width="18" height="28" rx="8" fill="#334155"/>
            <rect x="98" y="176" width="18" height="28" rx="8" fill="#334155"/>
            <g id="char-arm-l" style="transform-origin: 44px 118px;">
                <rect x="30" y="112" width="22" height="58" rx="11" fill="#334155" stroke="${accent}" stroke-width="2.5"/>
            </g>
            <g id="char-arm-r" style="transform-origin: 136px 118px;">
                <rect x="128" y="112" width="22" height="58" rx="11" fill="#334155" stroke="${accent}" stroke-width="2.5"/>
            </g>
            <g id="char-head" style="transform-origin: 90px 88px;">
                <circle cx="90" cy="64" r="34" fill="#f8fafc" stroke="${accent}" stroke-width="3.5"/>
                <g id="char-eyes">
                    <circle cx="78" cy="60" r="5" fill="#0f172a"/>
                    <circle cx="102" cy="60" r="5" fill="#0f172a"/>
                </g>
                <path d="M78 76 Q90 85 102 76" fill="none" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>
            </g>
        </svg>`
        : "";

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${params.width}px;
    height: ${params.height}px;
    overflow: hidden;
    font-family: "Noto Sans", "DejaVu Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: ${bgColor};
    color: ${textColor};
    -webkit-font-smoothing: antialiased;
  }
  #stage {
    position: relative;
    width: 1080px;
    height: 1920px;
    transform: scale(${scale.toFixed(6)});
    transform-origin: top left;
    overflow: hidden;
    background-color: ${bgColor};
    background-image: ${bgPatternCss};
    background-size: ${bgPattern === "dots" ? "48px 48px" : bgPattern === "gradient" ? "100% 100%" : "72px 72px"};
  }

  /* Barra de progresso arco-íris no topo (igual ao modelo Gemini) */
  #top-bar-wrap {
    position: absolute; top: 0; left: 0; width: 1080px; height: 12px;
    background: ${isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0"}; z-index: 60;
  }
  #top-bar {
    width: 0%; height: 100%;
    background: ${
        isDark || cs
            ? accent
            : "linear-gradient(90deg, #ea580c, #2563eb, #0d9488, #0284c7, #7c3aed, #d97706, #16a34a)"
    };
  }

  /* HUD Superior Neo-Brutalista */
  #hud {
    position: absolute; top: 48px; left: 44px; right: 44px;
    display: flex; align-items: center; justify-content: space-between;
    z-index: 50;
  }
  .hud-brand {
    display: inline-flex; align-items: center; gap: 12px;
    background: ${cardBgColor}; border: 3px solid ${borderColor};
    border-radius: 999px; padding: 12px 24px;
    font-size: 24px; font-weight: 900; color: ${textColor};
    box-shadow: 0 6px 0 ${shadowColor};
  }
  .hud-dot {
    width: 14px; height: 14px; border-radius: 50%; background: ${sceneColors[0].dot};
  }
  .hud-right {
    display: inline-flex; align-items: center; gap: 12px;
  }
  .hud-step {
    background: ${isDark ? accent : "#0f172a"}; color: ${isDark ? "#07070d" : "#ffffff"};
    border-radius: 999px; padding: 12px 24px;
    font-size: 24px; font-weight: 900; letter-spacing: 0.04em;
    box-shadow: 0 6px 0 ${isDark ? "#000000" : "#334155"};
  }
  .hud-initials {
    width: 58px; height: 58px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: ${isDark ? "#1e293b" : "#ffffff"}; color: ${textColor};
    border: 3px solid ${borderColor};
    box-shadow: 0 6px 0 ${shadowColor};
    font-size: 22px; font-weight: 900;
  }

  /* Cenas */
  .scene {
    position: absolute; top: 148px; left: 0; width: 1080px; height: 1360px;
    display: none; opacity: 0;
    flex-direction: column; align-items: center; justify-content: center;
    padding: 0 46px; z-index: 20;
    transform-origin: center center;
  }
  .kicker {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 12px 28px; border-radius: 999px;
    font-size: 24px; font-weight: 900; letter-spacing: 0.06em;
    text-transform: uppercase; border: 3px solid ${borderColor};
    box-shadow: 0 6px 0 ${shadowColor}; margin-bottom: 26px;
  }
  .hero-title {
    font-size: 62px; line-height: 1.06; font-weight: 900;
    color: ${textColor}; text-align: center; letter-spacing: -0.03em;
    margin-bottom: 28px; max-width: 960px;
  }
  .sub-line {
    font-size: 30px; line-height: 1.3; font-weight: 700;
    color: ${subtextColor}; text-align: center; max-width: 880px;
  }

  /* Cards e Foto grande com Scan-Beam */
  .card {
    background: ${cardBgColor}; border: 4px solid ${borderColor};
    border-radius: 36px; box-shadow: 0 14px 0 ${shadowColor};
    overflow: hidden; position: relative;
  }
  .img-card {
    width: 750px; height: 750px;
    border-radius: 38px; border: 5px solid ${borderColor};
    box-shadow: 0 16px 0 ${shadowColor}; overflow: hidden; position: relative;
    background: ${isDark ? "#0b0d17" : "#ffffff"};
    display: flex; align-items: center; justify-content: center;
  }
  .img-card img {
    width: 100%; height: 100%; object-fit: contain; display: block; padding: 14px;
  }
  .scan-beam {
    position: absolute; left: 0; top: 0; width: 100%; height: 12px;
    background: linear-gradient(90deg, rgba(37,99,235,0), rgba(37,99,235,0.95), rgba(56,189,248,1), rgba(37,99,235,0));
    box-shadow: 0 0 28px 10px rgba(37,99,235,0.55);
    opacity: 0; pointer-events: none;
  }
  .pill-row {
    display: flex; flex-wrap: wrap; justify-content: center; gap: 16px;
    margin-top: 30px; max-width: 980px;
  }
  .pill {
    border: 3px solid ${borderColor};
    border-radius: 999px; padding: 14px 26px;
    font-size: 26px; font-weight: 900;
    box-shadow: 0 6px 0 ${shadowColor};
    opacity: 0; transform: scale(0.75);
  }

  /* Hook Pain Cards */
  .pain-grid {
    display: flex; flex-direction: column; gap: 22px;
    width: 920px; margin-top: 24px;
  }
  .pain-item {
    display: flex; align-items: center; gap: 24px;
    background: ${cardBgColor}; border: 4px solid ${borderColor};
    border-radius: 28px; padding: 26px 32px;
    box-shadow: 0 10px 0 ${shadowColor};
    font-size: 32px; font-weight: 900; color: ${textColor};
    opacity: 0;
  }
  .pain-ico {
    width: 72px; height: 72px; border-radius: 20px;
    border: 3px solid #ea580c;
    display: flex; align-items: center; justify-content: center;
    font-size: 36px; font-weight: 900; flex-shrink: 0;
  }

  /* Cilindros líquidos (quando sem foto) */
  .gauges-card { width: 920px; padding: 42px 36px; }
  .cylinders-wrap { width: 100%; display: flex; justify-content: space-around; align-items: flex-end; }
  .cyl-col { display: flex; flex-direction: column; align-items: center; gap: 14px; width: 240px; }
  .cyl-tube {
    width: 112px; height: 290px; border-radius: 56px;
    background: ${isDark ? "#1e293b" : "#e2e8f0"};
    border: 4px solid ${borderColor};
    overflow: hidden; display: flex; align-items: flex-end;
    position: relative;
  }
  .cyl-fill {
    width: 100%; height: 0%;
    border-radius: 26px 26px 0 0;
    box-shadow: inset 0 10px 18px rgba(255,255,255,0.28);
  }
  .cyl-pct {
    font-size: 34px; font-weight: 900; color: ${textColor};
    transform-origin: center center;
  }
  .cyl-lbl { font-size: 24px; font-weight: 800; color: ${subtextColor}; text-align: center; }

  /* Offer Card (Cena 5 — fiel ao Gemini) */
  .offer-card {
    width: 920px; padding: 52px 44px;
    display: flex; flex-direction: column; align-items: center;
    text-align: center;
    background: ${isDark ? "#181a2c" : "#fffbeb"};
  }
  .offer-brand {
    font-size: 26px; font-weight: 900; color: ${isDark ? accent : "#92400e"};
    letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 12px;
  }
  .offer-name {
    font-size: 40px; font-weight: 900; color: ${textColor}; margin-bottom: 26px; line-height: 1.18;
  }
  .offer-price {
    font-size: 108px; font-weight: 900; color: ${isDark ? accent : "#0f172a"};
    line-height: 1; letter-spacing: -0.04em; margin-bottom: 24px;
    opacity: 0; transform: scale(0.7);
  }
  .offer-off {
    background: #16a34a; color: #ffffff;
    border: 4px solid ${borderColor}; border-radius: 999px;
    padding: 14px 36px; font-size: 36px; font-weight: 900;
    box-shadow: 0 7px 0 ${shadowColor}; margin-bottom: 26px;
    opacity: 0; transform: scale(0.7);
  }
  .offer-mp {
    background: ${isDark ? "#1e293b" : "#e0f2fe"}; color: ${isDark ? "#38bdf8" : "#0369a1"};
    border: 3px solid #0284c7; border-radius: 22px;
    padding: 18px 30px; font-size: 28px; font-weight: 900; width: 100%;
    opacity: 0; transform: translateY(20px);
  }

  /* CTA Scene (Cena 6 — fiel ao Gemini com Cursor + Ripple + Done) */
  .cta-thumb {
    width: 450px; height: 450px;
    border-radius: 36px; border: 5px solid ${borderColor};
    box-shadow: 0 14px 0 ${shadowColor}; overflow: hidden;
    margin-bottom: 34px; background: ${isDark ? "#0b0d17" : "#ffffff"};
    display: flex; align-items: center; justify-content: center;
  }
  .cta-thumb img { width: 100%; height: 100%; object-fit: contain; padding: 14px; }
  .cta-orb {
    width: 240px; height: 240px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 110px; border: 5px solid ${borderColor};
    box-shadow: 0 14px 0 ${shadowColor}; margin-bottom: 34px;
  }
  .cta-stack {
    display: flex; flex-direction: column; align-items: center; gap: 22px;
    position: relative;
  }
  .cta-price-pill {
    background: #fef3c7; color: #92400e;
    border: 4px solid #d97706; border-radius: 999px;
    padding: 14px 38px; font-size: 34px; font-weight: 900;
    box-shadow: 0 7px 0 #92400e;
  }
  .cta-btn {
    position: relative;
    display: inline-flex; align-items: center; justify-content: center; gap: 16px;
    border: 5px solid ${borderColor}; border-radius: 999px;
    padding: 28px 64px; font-size: 44px; font-weight: 900;
    box-shadow: 0 12px 0 ${shadowColor};
    transform-origin: center;
  }
  .cta-url {
    margin-top: 24px;
    background: ${cardBgColor}; border: 3px solid ${borderColor};
    border-radius: 999px; padding: 14px 34px;
    font-size: 30px; font-weight: 900; color: ${textColor};
    box-shadow: 0 6px 0 ${shadowColor};
  }
  .cta-done {
    margin-top: 16px; font-size: 28px; font-weight: 900;
    color: #16a34a; opacity: 0;
  }
  #cursor {
    position: absolute; right: 16px; bottom: -32px;
    width: 58px; height: 58px; z-index: 40;
    opacity: 0; pointer-events: none;
  }
  #ripple {
    position: absolute; left: 50%; top: 50%;
    width: 80px; height: 80px; margin-left: -40px; margin-top: -40px;
    border-radius: 50%; border: 6px solid #ffffff;
    opacity: 0; pointer-events: none;
  }

  .wp-char {
    position: absolute; bottom: 320px; right: 34px; z-index: 35; pointer-events: none;
  }

  /* Cenário/Ambiente fotográfico/3D ao fundo com parallax sutil e contraste garantido */
  #env-bg {
    position: absolute; inset: -32px; z-index: 1; pointer-events: none;
    overflow: hidden;
  }
  #env-bg img {
    width: 100%; height: 100%; object-fit: cover; display: block;
    filter: saturate(1.08) contrast(1.03);
    transform-origin: center center;
  }
  #env-scrim {
    position: absolute; inset: 0; z-index: 2; pointer-events: none;
    background: ${
        isDark
            ? `linear-gradient(180deg, rgba(7,7,13,0.72) 0%, rgba(7,7,13,0.52) 45%, rgba(7,7,13,0.82) 100%)`
            : `linear-gradient(180deg, rgba(248,250,252,0.84) 0%, rgba(248,250,252,0.68) 46%, rgba(248,250,252,0.86) 100%)`
    };
  }
  #env-grid-overlay {
    position: absolute; inset: 0; z-index: 3; pointer-events: none;
    background-image: ${bgPatternCss};
    background-size: ${bgPattern === "dots" ? "44px 44px" : "72px 72px"};
    opacity: ${isDark ? "0.45" : "0.55"};
  }

  /* Apresentador 2D/3D integrado ao palco SEM caixinha (entra apenas no Gancho e no CTA) */
  #presenter-wrap {
    position: absolute; right: 14px; bottom: 292px; z-index: 38;
    width: 320px; height: 320px;
    background: transparent;
    border: none;
    box-shadow: none;
    overflow: visible;
    pointer-events: none;
    transform-origin: bottom center;
    display: none;
    opacity: 0;
  }
  #presenter-wrap img.presenter-pose {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: contain; object-position: center bottom;
    opacity: 0;
    ${
        isDark
            ? `-webkit-mask-image: radial-gradient(ellipse 68% 72% at 50% 44%, #000 58%, transparent 100%);
               mask-image: radial-gradient(ellipse 68% 72% at 50% 44%, #000 58%, transparent 100%);
               filter: drop-shadow(0 12px 24px rgba(0,0,0,0.45));`
            : `mix-blend-mode: multiply;
               -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 76%, transparent 100%);
               mask-image: linear-gradient(to bottom, #000 0%, #000 76%, transparent 100%);`
    }
  }

  /* Legendas — SEM backdrop-filter, com pop suave por palavra e espaçamento folgado */
  #cap-wrap {
    position: absolute; left: 48px; right: 48px; bottom: 138px;
    height: 180px; display: flex; align-items: center; justify-content: center;
    z-index: 70; pointer-events: none;
  }
  #cap-box {
    display: none; flex-wrap: wrap; justify-content: center; align-items: center;
    gap: 10px 26px; max-width: 960px; text-align: center;
    padding: ${captionStyle === "stroke-bold" ? "10px 18px" : "16px 30px"};
    border-radius: 26px;
    background: ${captionStyle === "stroke-bold" ? "transparent" : "rgba(15, 23, 42, 0.90)"};
    border: ${captionStyle === "stroke-bold" ? "none" : "3px solid rgba(255, 255, 255, 0.22)"};
    transform-origin: center center;
  }
  .cap-w {
    display: inline-block;
    padding: 0 3px;
    font-size: ${captionStyle === "stroke-bold" ? "54px" : "48px"};
    font-weight: 900; line-height: 1.15;
    color: #ffffff;
    ${
        captionStyle === "stroke-bold"
            ? `-webkit-text-stroke: 11px #0f172a; paint-order: stroke fill; text-shadow: 0 7px 0 #0f172a;`
            : `text-shadow: 0 4px 0 rgba(0,0,0,0.45);`
    }
    transform-origin: center center;
  }
  #ripple-2 {
    position: absolute; left: 50%; top: 50%;
    width: 80px; height: 80px; margin-left: -40px; margin-top: -40px;
    border-radius: 50%; border: 5px solid #ffffff;
    opacity: 0; pointer-events: none;
  }
</style>
</head>
<body>
  <div id="stage">
    ${
        params.environmentDataUrl
            ? `<div id="env-bg"><img id="env-bg-img" src="${params.environmentDataUrl}" alt="Cenário" /></div>
    <div id="env-scrim"></div>
    <div id="env-grid-overlay"></div>`
            : ""
    }
    <div id="top-bar-wrap"><div id="top-bar"></div></div>
    <div id="hud">
      <div class="hud-brand"><span class="hud-dot" id="hud-dot"></span><span>${topTag}</span></div>
      <div class="hud-right">
        <div class="hud-step" id="hud-step">00 / 05</div>
        <div class="hud-initials">${badgeInitials}</div>
      </div>
    </div>

    ${scenesHtml}
    ${
        params.characterPoses
            ? `<div id="presenter-wrap">
      <img class="presenter-pose" id="pose-hook" src="${params.characterPoses.hook}" alt="Gancho" />
      <img class="presenter-pose" id="pose-cta" src="${params.characterPoses.cta}" alt="Oferta" />
    </div>`
            : wpCharHtml
    }

    <div id="cap-wrap">
      <div id="cap-box"></div>
    </div>
  </div>

<script>
  const DATA = ${payloadJson};
  const sceneEls = Array.from(document.querySelectorAll('.scene'));
  const stageEl = document.getElementById('stage');
  const topBar = document.getElementById('top-bar');
  const hudStep = document.getElementById('hud-step');
  const hudDot = document.getElementById('hud-dot');
  const capBox = document.getElementById('cap-box');

  function clamp01(x) { return Math.max(0, Math.min(1, x)); }

  // =========================================================================
  // ENGINE DE CURVAS DE VELOCIDADE PRO (Baseada nos 17 Gráficos After Effects)
  // =========================================================================
  function makeCubicBezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    function sampleX(t) { return ((ax * t + bx) * t + cx) * t; }
    function sampleY(t) { return ((ay * t + by) * t + cy) * t; }
    function sampleDerivX(t) { return (3 * ax * t + 2 * bx) * t + cx; }
    return function(x) {
      const tIn = clamp01(x);
      if (tIn <= 0) return 0;
      if (tIn >= 1) return 1;
      let t = tIn;
      for (let i = 0; i < 6; i++) {
        const err = sampleX(t) - tIn;
        if (Math.abs(err) < 1e-5) break;
        const d = sampleDerivX(t);
        if (Math.abs(d) < 1e-6) break;
        t = clamp01(t - err / d);
      }
      return sampleY(t);
    };
  }

  // #01 Whip Snap (pico agudo central, chicotada cinematográfica)
  const g01_whipSnap = makeCubicBezier(0.86, 0.0, 0.14, 1.0);
  // #02 Smooth S-Curve (aceleração e desaceleração equilibradas — cursor e câmera)
  const g02_smoothS = makeCubicBezier(0.76, 0.0, 0.24, 1.0);
  // #03 Late Whip (saída acelerada exponencial)
  const g03_lateWhip = makeCubicBezier(0.70, 0.0, 0.84, 0.0);
  // #04 Fast-In Smooth-Out ("After Effects Graph Pull" — pico inicial + cauda de seda)
  const g04_aePull = makeCubicBezier(0.16, 1.0, 0.30, 1.0);
  // #05 Asymmetric Flow (entrada elegante com pico no primeiro terço)
  const g05_asymFlow = makeCubicBezier(0.22, 1.0, 0.36, 1.0);
  // #06 Gentle Sine (arco suave contínuo — scanner e flutuação)
  function g06_sineInOut(x) { const t = clamp01(x); return -(Math.cos(Math.PI * t) - 1) / 2; }
  // #07 Sharp Punch (impacto imediato com freio longo — preço e destaque)
  const g07_sharpPunch = makeCubicBezier(0.08, 0.96, 0.18, 1.0);
  // #09 Decel Arc (enchimento orgânico — cilindros líquidos)
  function g09_decelArc(x) { const t = clamp01(x); return 1 - (1 - t) * (1 - t); }
  // #10 Exponential Brake (aterrissagem sedosa sem bater)
  function g10_expoBrake(x) { const t = clamp01(x); return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  // #11 Overshoot / Follow-Through (passa ~6% e assenta macio — badges, pills, palavras)
  const g11_overshoot = makeCubicBezier(0.18, 1.26, 0.32, 1.0);
  // #17 Spring Settle (impulso principal + micro-rebote amortecido físico — cards e botão CTA)
  function g17_springSettle(x) {
    const t = clamp01(x);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.exp(-6.5 * t) * Math.cos(10.5 * t);
  }

  function escapeJsHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  window.__setTime = function(t) {
    const total = Math.max(1, DATA.totalDurationSec);
    // #12 Linear constante na barra global de progresso (crava 100% no último frame)
    topBar.style.width = (clamp01(t / Math.max(1, total - 0.1)) * 100).toFixed(2) + '%';

    // Fundo quadriculado com micro-deriva contínua suave (dá vida cinematográfica ao palco)
    const bgOffX = (t * 14) % 72;
    const bgOffY = (t * 7) % 72;
    stageEl.style.backgroundPosition = bgOffX.toFixed(1) + 'px ' + bgOffY.toFixed(1) + 'px';

    // Cenário fotográfico/3D ao fundo com parallax lento + respiração cinematográfica (#06 Sine)
    const envBgImg = document.getElementById('env-bg-img');
    if (envBgImg) {
      const envScale = 1.04 + (t / total) * 0.08;
      const envPanX = Math.sin(t * 0.45) * 18;
      const envPanY = Math.cos(t * 0.35) * 12;
      envBgImg.style.transform =
        'translate3d(' + envPanX.toFixed(1) + 'px,' + envPanY.toFixed(1) + 'px,0) scale(' + envScale.toFixed(4) + ')';
    }
    const envGridOverlay = document.getElementById('env-grid-overlay');
    if (envGridOverlay) {
      envGridOverlay.style.backgroundPosition = bgOffX.toFixed(1) + 'px ' + bgOffY.toFixed(1) + 'px';
    }

    const sceneDur = DATA.sceneDur;
    const sceneIdx = Math.max(0, Math.min(sceneEls.length - 1, Math.floor(t / sceneDur)));
    const localT = t - sceneIdx * sceneDur;
    const timeLeft = sceneDur - localT;
    const activeColor = DATA.sceneDotColors[sceneIdx] || DATA.accent;

    hudStep.textContent = DATA.stepLabels[sceneIdx] || ('0' + sceneIdx);
    hudDot.style.background = activeColor;
    // Pulso orgânico no ponto do HUD (#06 Sine)
    const dotPulse = 1 + Math.sin(t * 4.5) * 0.16;
    hudDot.style.transform = 'scale(' + dotPulse.toFixed(3) + ')';

    // Transições de cena com #04 AE Pull na entrada e #03 Late Whip na saída
    const enterDur = 0.42;
    const exitDur = 0.24;
    sceneEls.forEach((el, idx) => {
      if (idx !== sceneIdx) {
        el.style.display = 'none';
        el.style.opacity = '0';
        return;
      }
      el.style.display = 'flex';
      let op = 1;
      let sc = 1;
      let tx = 0;
      let ty = 0;

      if (localT < enterDur) {
        const p = g04_aePull(localT / enterDur);
        op = clamp01(g10_expoBrake(localT / (enterDur * 0.65)));
        sc = 0.93 + 0.07 * p;
        tx = (1 - p) * (idx === 0 ? 0 : 48);
        ty = (1 - p) * (idx === 0 ? 34 : 0);
      } else if (idx < sceneEls.length - 1 && timeLeft < exitDur) {
        // #03 Late Whip exit: acelera suave saindo para a esquerda antes do corte
        const ep = g03_lateWhip(1 - timeLeft / exitDur);
        op = clamp01(1 - ep);
        sc = 1 - ep * 0.05;
        tx = -ep * 56;
      }
      el.style.opacity = op.toFixed(3);
      el.style.transform =
        'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) scale(' + sc.toFixed(4) + ')';
    });

    const activeEl = sceneEls[sceneIdx];
    if (activeEl) {
      // Hierarquia coreografada: 1) Kicker (#11 Overshoot) -> 2) Hero Title (#04 AE Pull)
      const kicker = activeEl.querySelector('.kicker');
      if (kicker) {
        const kp = g11_overshoot(localT / 0.44);
        const kop = clamp01(localT / 0.16);
        kicker.style.opacity = kop.toFixed(3);
        kicker.style.transform =
          'translateY(' + ((1 - kp) * -22).toFixed(1) + 'px) scale(' + (0.82 + 0.18 * kp).toFixed(4) + ')';
      }

      const heroTitle = activeEl.querySelector('.hero-title');
      if (heroTitle) {
        const tp = g04_aePull((localT - 0.06) / 0.52);
        const top = clamp01((localT - 0.06) / 0.22);
        heroTitle.style.opacity = top.toFixed(3);
        heroTitle.style.transform = 'translateY(' + ((1 - tp) * 38).toFixed(1) + 'px)';
      }

      // Pain items com #14/#15 Stagger + #04 AE Pull + micro-inclinação física que assenta em 0°
      const pains = activeEl.querySelectorAll('.pain-item');
      pains.forEach((el, pi) => {
        const startT = 0.24 + pi * 0.55;
        const p = g04_aePull((localT - startT) / 0.52);
        const op = clamp01((localT - startT) / 0.18);
        const dir = pi % 2 === 0 ? -72 : 72;
        const rot = (1 - p) * (pi % 2 === 0 ? -2.4 : 2.4);
        el.style.opacity = op.toFixed(3);
        el.style.transform =
          'translate3d(' + ((1 - p) * dir).toFixed(1) + 'px,0,0) rotate(' + rot.toFixed(2) + 'deg)';
      });

      // Foto grande (.img-card): entrada com #17 Spring Settle + flutuação orgânica #06 Sine + Ken Burns
      const imgCard = activeEl.querySelector('.img-card');
      if (imgCard) {
        const sp = g17_springSettle((localT - 0.14) / 0.72);
        const op = clamp01((localT - 0.14) / 0.2);
        const kenBurns = 0.98 + clamp01(localT / sceneDur) * 0.05;
        const floatY = Math.sin(t * 2.2) * 5;
        imgCard.style.opacity = op.toFixed(3);
        imgCard.style.transform =
          'translateY(' + ((1 - sp) * 44 + floatY).toFixed(1) + 'px) scale(' + (0.9 + 0.1 * sp * kenBurns).toFixed(4) + ')';
      }

      // Scan beam na foto da cena 1 usando #06 Gentle Sine (vai e volta como seda!)
      const scan = activeEl.querySelector('#scan-beam');
      if (scan) {
        if (localT >= 0.75 && localT <= 2.55) {
          const sp = g06_sineInOut((localT - 0.75) / 1.8);
          const fadeIn = clamp01((localT - 0.75) / 0.2);
          const fadeOut = clamp01((2.55 - localT) / 0.25);
          scan.style.opacity = Math.min(fadeIn, fadeOut).toFixed(3);
          scan.style.transform = 'translateY(' + (sp * 730).toFixed(1) + 'px)';
        } else if (localT >= 3.2 && localT <= 5.0) {
          const sp = g06_sineInOut((localT - 3.2) / 1.8);
          const fadeIn = clamp01((localT - 3.2) / 0.2);
          const fadeOut = clamp01((5.0 - localT) / 0.25);
          scan.style.opacity = (Math.min(fadeIn, fadeOut) * 0.92).toFixed(3);
          scan.style.transform = 'translateY(' + ((1 - sp) * 730).toFixed(1) + 'px)';
        } else {
          scan.style.opacity = '0';
        }
      }

      // Pills entrando em cascata com #11 Overshoot Brake (elástico profissional)
      const pills = activeEl.querySelectorAll('.pill');
      pills.forEach((el, pi) => {
        const startT = 0.42 + pi * 0.34;
        const p = g11_overshoot((localT - startT) / 0.42);
        const op = clamp01((localT - startT) / 0.15);
        el.style.opacity = op.toFixed(3);
        el.style.transform =
          'translateY(' + ((1 - p) * 20).toFixed(1) + 'px) scale(' + (0.72 + 0.28 * p).toFixed(4) + ')';
      });

      // Cilindros líquidos usando #09 Decel Arc carregando 100% sem frestas + contador animado + pop #11
      const cyls = activeEl.querySelectorAll('.cyl-fill');
      cyls.forEach((cyl, ci) => {
        const target = Number(cyl.getAttribute('data-target') || 100);
        const startAt = 0.22 + ci * 0.26;
        const fillDur = 0.95;
        const rawProg = (localT - startAt) / fillDur;
        const p = g09_decelArc(rawProg);
        const pctVal = Math.max(0, Math.min(100, target * p));
        cyl.style.height = (pctVal >= 99.4 ? 100 : pctVal).toFixed(1) + '%';
        // Remove arredondamento interno superior ao chegar no topo para vedar 100% dentro da cápsula
        cyl.style.borderRadius = pctVal >= 96 ? '0px' : '26px 26px 0 0';

        const pctEl = activeEl.querySelector('[data-cyl-pct="' + ci + '"]');
        if (pctEl) {
          const shown = Math.round(pctVal >= 99.4 ? target : pctVal);
          pctEl.textContent = shown + '%';
          if (rawProg >= 1 && rawProg <= 1.45) {
            const popP = g11_overshoot((rawProg - 1) / 0.45);
            pctEl.style.transform = 'scale(' + (1 + (1 - Math.abs(popP - 1) * 2) * 0.14).toFixed(3) + ')';
          } else {
            pctEl.style.transform = 'scale(1)';
          }
        }
      });

      // Offer Card (Cena 5): card com #17 Spring, preço com #07 Sharp Punch + #17 Spring, OFF com #11 Overshoot, bônus com #05 Asym Flow
      const offerCard = activeEl.querySelector('.offer-card');
      if (offerCard) {
        const cp = g17_springSettle((localT - 0.1) / 0.68);
        offerCard.style.transform = 'translateY(' + ((1 - cp) * 36).toFixed(1) + 'px) scale(' + (0.94 + 0.06 * cp).toFixed(4) + ')';
      }
      const oPrice = activeEl.querySelector('#offer-price');
      const oOff = activeEl.querySelector('#offer-off');
      const oMp = activeEl.querySelector('#offer-mp');
      if (oPrice) {
        const p = g17_springSettle((localT - 0.32) / 0.62);
        const op = clamp01((localT - 0.32) / 0.16);
        oPrice.style.opacity = op.toFixed(3);
        oPrice.style.transform = 'scale(' + (0.68 + 0.32 * p).toFixed(4) + ')';
      }
      if (oOff) {
        const p = g11_overshoot((localT - 0.92) / 0.46);
        const op = clamp01((localT - 0.92) / 0.16);
        oOff.style.opacity = op.toFixed(3);
        oOff.style.transform = 'scale(' + (0.68 + 0.32 * p).toFixed(4) + ')';
      }
      if (oMp) {
        const p = g05_asymFlow((localT - 1.45) / 0.52);
        const op = clamp01((localT - 1.45) / 0.2);
        oMp.style.opacity = op.toFixed(3);
        oMp.style.transform = 'translateY(' + ((1 - p) * 28).toFixed(1) + 'px)';
      }

      // CTA (Cena 6): Cursor em trajetória curva (#02 Smooth S-Curve) + Clique Spring (#17) + Double Ripple (#13)
      const ctaThumb = activeEl.querySelector('.cta-thumb');
      if (ctaThumb) {
        const tp = g17_springSettle((localT - 0.12) / 0.68);
        const fy = Math.sin(t * 2.4) * 5;
        ctaThumb.style.transform = 'translateY(' + ((1 - tp) * 30 + fy).toFixed(1) + 'px) scale(' + (0.92 + 0.08 * tp).toFixed(4) + ')';
      }
      const cursor = activeEl.querySelector('#cursor');
      const ctaBtn = activeEl.querySelector('#cta-btn');
      const ripple = activeEl.querySelector('#ripple');
      const ripple2 = activeEl.querySelector('#ripple-2');
      const ctaDone = activeEl.querySelector('#cta-done');
      if (cursor && ctaBtn) {
        const cStart = Math.min(1.4, sceneDur * 0.25);
        const travelDur = 0.78;
        const clickT = cStart + travelDur + 0.08;
        if (localT >= cStart) {
          const mp = g02_smoothS((localT - cStart) / travelDur);
          const cop = clamp01((localT - cStart) / 0.18);
          // Arco suave (curva parabólica natural de mão humana, nunca linha reta!)
          const arcY = -Math.sin(mp * Math.PI) * 36;
          const cx = (1 - mp) * 180;
          const cy = (1 - mp) * 135 + arcY;
          const clickPress = localT >= clickT && localT < clickT + 0.12 ? 0.84 : 1;
          cursor.style.opacity = cop.toFixed(3);
          cursor.style.transform =
            'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0) scale(' + clickPress + ')';
        } else {
          cursor.style.opacity = '0';
        }

        // Botão CTA: respiração suave antes do clique -> afunda e volta com mola #17 após o clique
        if (localT < clickT) {
          const breathe = 1 + Math.sin(t * 3.8) * 0.022;
          ctaBtn.style.transform = 'scale(' + breathe.toFixed(4) + ')';
        } else if (localT < clickT + 0.11) {
          const down = g07_sharpPunch((localT - clickT) / 0.11);
          ctaBtn.style.transform = 'scale(' + (1 - down * 0.09).toFixed(4) + ')';
        } else {
          const rebound = g17_springSettle((localT - (clickT + 0.11)) / 0.58);
          ctaBtn.style.transform = 'scale(' + (0.91 + 0.09 * rebound).toFixed(4) + ')';
        }

        // #13 Double Ripple concêntrico no clique
        if (ripple) {
          if (localT >= clickT + 0.02 && localT <= clickT + 0.65) {
            const rp = g10_expoBrake((localT - (clickT + 0.02)) / 0.63);
            ripple.style.opacity = ((1 - rp) * 0.92).toFixed(3);
            ripple.style.transform = 'scale(' + (0.4 + rp * 4.2).toFixed(3) + ')';
          } else {
            ripple.style.opacity = '0';
          }
        }
        if (ripple2) {
          if (localT >= clickT + 0.15 && localT <= clickT + 0.8) {
            const rp2 = g10_expoBrake((localT - (clickT + 0.15)) / 0.65);
            ripple2.style.opacity = ((1 - rp2) * 0.65).toFixed(3);
            ripple2.style.transform = 'scale(' + (0.35 + rp2 * 3.5).toFixed(3) + ')';
          } else {
            ripple2.style.opacity = '0';
          }
        }

        if (ctaDone) {
          const dp = g04_aePull((localT - (clickT + 0.22)) / 0.42);
          const dop = clamp01((localT - (clickT + 0.22)) / 0.18);
          ctaDone.style.opacity = dop.toFixed(3);
          ctaDone.style.transform = 'translateY(' + ((1 - dp) * 14).toFixed(1) + 'px)';
        }
      }
    }

    // Apresentador 2D/3D integrado SEM caixinha: aparece apenas no Gancho (cena 0) e no CTA (última cena)
    const presenterWrap = document.getElementById('presenter-wrap');
    if (presenterWrap) {
      const isHookScene = sceneIdx === 0;
      const isCtaScene = sceneIdx === sceneEls.length - 1;
      if (!isHookScene && !isCtaScene) {
        presenterWrap.style.display = 'none';
        presenterWrap.style.opacity = '0';
      } else {
        presenterWrap.style.display = 'block';
        const poseHook = document.getElementById('pose-hook');
        const poseCta = document.getElementById('pose-cta');
        if (poseHook) poseHook.style.opacity = isHookScene ? '1' : '0';
        if (poseCta) poseCta.style.opacity = isCtaScene ? '1' : '0';

        // Entrada com #17 Spring Settle subindo do rodapé + saída #03 Late Whip no fim do Gancho
        const inP = g17_springSettle((localT - 0.16) / 0.68);
        let op = clamp01((localT - 0.16) / 0.22);
        let outShiftY = 0;
        if (isHookScene && timeLeft < 0.28) {
          const ep = g03_lateWhip(1 - timeLeft / 0.28);
          op *= clamp01(1 - ep);
          outShiftY = ep * 90;
        }

        // No CTA, dá um salto alegre (#11 Overshoot) sincronizado com o clique no botão
        let clickBoost = 1;
        if (isCtaScene) {
          const cStart = Math.min(1.4, sceneDur * 0.25);
          const clickT = cStart + 0.78 + 0.08;
          if (localT >= clickT && localT <= clickT + 0.55) {
            const cp = g11_overshoot((localT - clickT) / 0.55);
            clickBoost = 1 + (1 - Math.abs(cp - 1) * 2) * 0.08;
          }
        }

        const bobY = Math.sin(t * 2.5) * 6;
        const tilt = Math.sin(t * 1.7) * 1.8;
        presenterWrap.style.opacity = op.toFixed(3);
        presenterWrap.style.transform =
          'translate3d(0,' + ((1 - inP) * 110 + bobY + outShiftY).toFixed(1) + 'px,0) scale(' + ((0.82 + 0.18 * inP) * clickBoost).toFixed(4) + ') rotate(' + tilt.toFixed(2) + 'deg)';
      }
    }

    // Boneco World-Pan (movimento orgânico #06 Sine + pivô absoluto no ombro + piscada 3.3s)
    const armL = document.getElementById('char-arm-l');
    const armR = document.getElementById('char-arm-r');
    const head = document.getElementById('char-head');
    const eyes = document.getElementById('char-eyes');
    if (armL && armR) {
      const wave = Math.sin(t * 3.6) * 13;
      armL.style.transform = 'rotate(' + (10 + wave).toFixed(1) + 'deg)';
      armR.style.transform = 'rotate(' + (-16 - wave * 1.15).toFixed(1) + 'deg)';
    }
    if (head) head.style.transform = 'rotate(' + (Math.sin(t * 1.9) * 3.8).toFixed(1) + 'deg)';
    if (eyes) eyes.style.opacity = (t % 3.3) > 3.16 ? '0.1' : '1';

    // Legendas sincronizadas: entrada suave #05 Asymmetric Flow + pop elástico #11 Overshoot sem encostar
    const activeChunk = DATA.captions.find((c) => t >= c.start - 0.06 && t <= c.end + 0.12);
    if (activeChunk && activeChunk.words.length > 0) {
      capBox.style.display = 'inline-flex';
      const chunkIn = g05_asymFlow((t - (activeChunk.start - 0.06)) / 0.18);
      const chunkOut = clamp01((activeChunk.end + 0.12 - t) / 0.10);
      capBox.style.opacity = Math.min(clamp01(chunkIn * 1.4), chunkOut).toFixed(3);
      capBox.style.transform = 'translateY(' + ((1 - chunkIn) * 14).toFixed(1) + 'px)';

      capBox.innerHTML = activeChunk.words
        .map((w) => {
          const isActive = t >= w.start - 0.04 && t <= w.end + 0.08;
          if (!isActive) return '<span class="cap-w">' + escapeJsHtml(w.word) + '</span>';
          const wp = g11_overshoot((t - (w.start - 0.04)) / 0.14);
          const wScale = 1.0 + 0.075 * wp;
          return (
            '<span class="cap-w" style="color:' +
            activeColor +
            ';transform:scale(' +
            wScale.toFixed(3) +
            ');">' +
            escapeJsHtml(w.word) +
            '</span>'
          );
        })
        .join('');
    } else {
      capBox.style.display = 'none';
    }
  };

  window.__setTime(0);
</script>
</body>
</html>`;
}
