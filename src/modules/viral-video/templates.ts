import type {
    ViralSceneSpec,
    ViralVideoBrandConfig,
    ViralVideoCustomStyle,
    ViralVideoMode,
    ViralVideoScript,
    WordTimestamp,
} from "./types";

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
        const endsSentence = /[.!?]$/.test(w.word);

        if (buf.length > 0 && (buf.length >= 4 || nextLen > 24)) {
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

        if (endsSentence && buf.length >= 2) {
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

    // Estende ligeiramente o fim de cada bloco até o início do próximo (máx 0.25s) para evitar piscar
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
    priceText?: string | null;
    discountText?: string | null;
}

/**
 * Gera o documento HTML autocontido com animações determinísticas controladas por `window.__setTime(t)`.
 * Suporta integralmente os 2 modos da skill `videos-virais-reels` v3:
 *  - Modo A: `infinite-canvas` (palco claro quadriculado, cabos conectando 6 estações, zoom contínuo, cilindros/radar/cursor)
 *  - Modo B: `world-pan` (dark tech com parallax, plano-sequência lateral 6 estações, boneco SVG com pivô correto nos ombros)
 */
export function buildViralVideoHtml(params: RenderHtmlParams): string {
    const scale = params.width / 1080; // Mantém proporção idêntica em 720p (0.6667) e 1080p (1.0)
    const cs = params.customStyle || null;
    const effectiveMode: ViralVideoMode = cs?.baseMode || params.mode;
    const isDark = cs ? cs.theme === "dark" : effectiveMode === "world-pan";
    const accent = cs?.accentColor
        ? cs.accentColor
        : /^#[0-9a-fA-F]{6}$/.test(params.brand.accentColor || "")
          ? params.brand.accentColor
          : isDark
            ? "#f5b935"
            : "#10b981";
    const bgColor = cs?.bgColor || (isDark ? "#07070d" : "#f8fafc");
    const cardBgColor = cs?.cardBgColor || (isDark ? "#111322" : "#ffffff");
    const textColor = cs?.textColor || (isDark ? "#ffffff" : "#0f172a");
    const subtextColor = cs?.subtextColor || (isDark ? "#cbd5e1" : "#475569");
    const bgPattern = cs?.bgPattern || "grid";
    const captionStyle = cs?.captionStyle || (isDark ? "dark-pill" : "stroke-bold");

    const badgeInitials = escapeHtml((params.brand.badgeInitials || "MS").slice(0, 4).toUpperCase());
    const topTag = escapeHtml((params.brand.topTag || "IA • BRASIL").slice(0, 30).toUpperCase());
    const ctaText = escapeHtml(params.brand.ctaText || "Link no Status →");
    const ctaSubtext = escapeHtml(params.brand.ctaSubtext || "Oferta por tempo limitado");
    const captions = buildCaptionChunks(params.words);
    const sceneCount = params.script.scenes.length || 6;
    const sceneDur = params.totalDurationSec / sceneCount;

    const payloadJson = JSON.stringify({
        mode: effectiveMode,
        totalDurationSec: params.totalDurationSec,
        sceneDur,
        accent,
        scenes: params.script.scenes,
        captions,
        images: params.productImagesBase64.slice(0, 5),
        priceText: params.priceText || "",
        discountText: params.discountText || "",
        ctaText: params.brand.ctaText || "Link no Status →",
        ctaSubtext: params.brand.ctaSubtext || "",
    }).replace(/</g, "\\u003c");

    const bgPatternCss =
        bgPattern === "dots"
            ? `radial-gradient(${isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.13)"} 3px, transparent 3px)`
            : bgPattern === "solid"
              ? "none"
              : bgPattern === "gradient"
                ? `radial-gradient(circle at 20% 20%, ${accent}33 0%, transparent 55%), radial-gradient(circle at 80% 80%, ${accent}24 0%, transparent 50%)`
                : isDark
                  ? `linear-gradient(to right, rgba(255,255,255,0.05) 2px, transparent 2px),
                     linear-gradient(to bottom, rgba(255,255,255,0.05) 2px, transparent 2px)`
                  : `linear-gradient(to right, rgba(15,23,42,0.06) 2px, transparent 2px),
                     linear-gradient(to bottom, rgba(15,23,42,0.06) 2px, transparent 2px)`;

    // Posições das 6 estações no Infinite Canvas (coordenadas em px no palco 1080x1920)
    // ou no World-Pan (horizontal contínuo 6 * 1080 = 6480px)
    const stationCardsHtml = params.script.scenes
        .map((scene: ViralSceneSpec, idx: number) => {
            const imgSrc =
                params.productImagesBase64.length > 0
                    ? params.productImagesBase64[idx % params.productImagesBase64.length]
                    : null;
            const bullets = (scene.bullets || []).slice(0, 3);
            const palette = ["#10b981", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", accent];
            const cardBorder = isDark ? accent : palette[idx % palette.length];

            let visualBlock = "";
            if (scene.visualType === "product" || (idx === 1 && imgSrc)) {
                visualBlock = imgSrc
                    ? `<div class="prod-frame" data-anim="float">
                          <img src="${imgSrc}" class="prod-img" />
                          ${scene.metric ? `<div class="prod-pill" style="background:${cardBorder}">${escapeHtml(scene.metric)}</div>` : ""}
                       </div>`
                    : `<div class="metric-hero" style="color:${cardBorder}">${escapeHtml(scene.metric || "TOP 1")}</div>
                       <div class="metric-sub">${escapeHtml(scene.metricLabel || "Destaque")}</div>`;
            } else if (scene.visualType === "bullets") {
                if (isDark) {
                    // 3 cabines numeradas (1 • 2 • 3) típicas do World-Pan
                    const items = bullets.length > 0 ? bullets : ["Prático", "Rápido", "Seguro"];
                    visualBlock = `<div class="cabins-row">
                        ${items
                            .map(
                                (b, bi) => `
                            <div class="cabin" data-cabin="${bi}">
                                <div class="cabin-num" style="background:${accent};color:#07070d">${bi + 1}</div>
                                <div class="cabin-txt">${escapeHtml(b)}</div>
                            </div>`
                            )
                            .join("")}
                    </div>`;
                } else {
                    const items = bullets.length > 0 ? bullets : ["Fácil de usar", "Alta qualidade", "Melhor preço"];
                    visualBlock = `<div class="check-list">
                        ${items
                            .map(
                                (b, bi) => `
                            <div class="check-row" data-check="${bi}">
                                <span class="check-dot" style="background:${cardBorder}">✓</span>
                                <span class="check-text">${escapeHtml(b)}</span>
                            </div>`
                            )
                            .join("")}
                    </div>`;
                }
            } else if (scene.visualType === "gauges") {
                const labels = bullets.length >= 3 ? bullets : ["Praticidade", "Qualidade", "Economia"];
                const heights = [84, 96, 91];
                const cols = ["#10b981", "#3b82f6", "#f59e0b"];
                visualBlock = `<div class="cylinders-wrap">
                    ${labels
                        .slice(0, 3)
                        .map(
                            (lbl, ci) => `
                        <div class="cyl-col">
                            <div class="cyl-tube">
                                <div class="cyl-fill" data-cyl="${ci}" data-target="${heights[ci]}" style="background:${cols[ci]}"></div>
                            </div>
                            <div class="cyl-pct">${heights[ci]}%</div>
                            <div class="cyl-lbl">${escapeHtml(lbl)}</div>
                        </div>`
                        )
                        .join("")}
                </div>`;
            } else if (scene.visualType === "radar") {
                visualBlock = `<div class="radar-wrap">
                    <div class="radar-ring r1" style="border-color:${cardBorder}"></div>
                    <div class="radar-ring r2" style="border-color:${cardBorder}"></div>
                    <div class="radar-ring r3" style="border-color:${cardBorder}"></div>
                    <div class="radar-core" style="background:${cardBorder}">
                        ${imgSrc ? `<img src="${imgSrc}" class="radar-thumb" />` : `<span>✓</span>`}
                    </div>
                    <div class="radar-badge">${escapeHtml(scene.metric || "ESCOLHIDO ✓")}</div>
                </div>`;
            } else if (scene.visualType === "cta" || idx === 5) {
                visualBlock = `<div class="cta-box">
                    ${imgSrc ? `<img src="${imgSrc}" class="cta-thumb" />` : ""}
                    ${params.priceText ? `<div class="cta-price">por apenas <strong>${escapeHtml(params.priceText)}</strong></div>` : ""}
                    ${params.discountText ? `<div class="cta-disc">${escapeHtml(params.discountText)}</div>` : ""}
                    <div class="cta-btn" id="cta-btn-el" style="background:${accent}">
                        <span>${ctaText}</span>
                    </div>
                    ${ctaSubtext ? `<div class="cta-sub">${ctaSubtext}</div>` : ""}
                    <svg class="cta-cursor" id="cta-cursor-el" viewBox="0 0 36 36" width="54" height="54">
                        <path d="M7 4 L7 29 L14 22 L19 32 L23 30 L18 20 L28 20 Z" fill="#ffffff" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>
                    </svg>
                </div>`;
            } else {
                // hook / default
                visualBlock = `<div class="hook-visual">
                    ${
                        imgSrc
                            ? `<div class="hook-img-wrap" style="border-color:${cardBorder}"><img src="${imgSrc}" class="hook-img"/></div>`
                            : `<div class="hook-orb" style="background:${cardBorder}"><span>⚡</span></div>`
                    }
                    ${scene.metric ? `<div class="hook-metric" style="color:${cardBorder}">${escapeHtml(scene.metric)}</div>` : ""}
                </div>`;
            }

            // Personagem SVG articulado no World-Pan (pivô absoluto no ombro 44 118 e 136 118 — gotcha v3!)
            const characterHtml = isDark
                ? `<svg class="wp-char" data-char="${idx}" viewBox="0 0 180 220" width="190" height="232">
                    <ellipse cx="90" cy="208" rx="46" ry="8" fill="rgba(0,0,0,0.45)"/>
                    <g class="char-body">
                        <rect x="52" y="108" width="76" height="72" rx="22" fill="#1e293b" stroke="${accent}" stroke-width="3.5"/>
                        <circle cx="90" cy="144" r="14" fill="${accent}" opacity="0.25"/>
                        <rect x="64" y="176" width="18" height="28" rx="8" fill="#334155"/>
                        <rect x="98" y="176" width="18" height="28" rx="8" fill="#334155"/>
                    </g>
                    <g class="char-arm-l" style="transform-origin: 44px 118px;">
                        <rect x="30" y="112" width="22" height="58" rx="11" fill="#334155" stroke="${accent}" stroke-width="2.5"/>
                    </g>
                    <g class="char-arm-r" style="transform-origin: 136px 118px;">
                        <rect x="128" y="112" width="22" height="58" rx="11" fill="#334155" stroke="${accent}" stroke-width="2.5"/>
                    </g>
                    <g class="char-head" style="transform-origin: 90px 88px;">
                        <circle cx="90" cy="64" r="34" fill="#f8fafc" stroke="${accent}" stroke-width="3.5"/>
                        <g class="char-eyes">
                            <circle cx="78" cy="60" r="5" fill="#0f172a"/>
                            <circle cx="102" cy="60" r="5" fill="#0f172a"/>
                        </g>
                        <path d="M78 76 Q90 85 102 76" fill="none" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>
                    </g>
                </svg>`
                : "";

            return `<section class="station" data-station="${idx}">
                <div class="station-card" style="border-color:${cardBorder}">
                    <div class="station-top">
                        <span class="station-badge" style="background:${cardBorder};color:${isDark ? "#07070d" : "#ffffff"}">${escapeHtml(scene.badge)}</span>
                        <span class="station-step">${escapeHtml(scene.stepLabel)}</span>
                    </div>
                    <h2 class="station-headline">${escapeHtml(scene.headline)}</h2>
                    <p class="station-subtext">${escapeHtml(scene.subtext)}</p>
                    <div class="station-visual">${visualBlock}</div>
                </div>
                ${characterHtml}
            </section>`;
        })
        .join("\n");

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
  .viewport {
    position: relative;
    width: 1080px;
    height: 1920px;
    transform: scale(${scale.toFixed(6)});
    transform-origin: top left;
    overflow: hidden;
    background: ${bgColor};
  }

  /* Fundo Infinite Canvas (quadriculado) ou World-Pan (dark tech parallax) ou Estilo Clonado */
  .bg-grid {
    position: absolute;
    inset: -600px;
    background-image: ${bgPatternCss};
    background-size: ${bgPattern === "dots" ? "44px 44px" : bgPattern === "gradient" ? "100% 100%" : "64px 64px"};
    will-change: transform;
  }
  .bg-glow {
    position: absolute;
    width: 900px;
    height: 900px;
    border-radius: 999px;
    top: 260px;
    left: 90px;
    background: radial-gradient(circle, ${accent}${isDark ? "28" : "1c"} 0%, transparent 70%);
    pointer-events: none;
  }

  /* HUD Superior Fixo */
  .hud-top {
    position: absolute;
    top: 56px;
    left: 48px;
    right: 48px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    z-index: 30;
  }
  .hud-left {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .hud-pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 12px 22px;
    border-radius: 999px;
    font-size: 24px;
    font-weight: 800;
    letter-spacing: 0.06em;
    background: ${isDark ? "#141625" : "#ffffff"};
    color: ${isDark ? "#f8fafc" : "#0f172a"};
    border: 3px solid ${isDark ? "rgba(255,255,255,0.16)" : "#e2e8f0"};
    box-shadow: 0 10px 24px rgba(0,0,0,${isDark ? "0.4" : "0.08"});
  }
  .hud-dot {
    width: 14px;
    height: 14px;
    border-radius: 999px;
    background: ${accent};
  }
  .hud-step {
    padding: 12px 20px;
    border-radius: 999px;
    font-size: 24px;
    font-weight: 900;
    background: ${accent};
    color: ${isDark ? "#07070d" : "#ffffff"};
    box-shadow: 0 8px 20px rgba(0,0,0,0.18);
  }
  .hud-badge {
    width: 78px;
    height: 78px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 28px;
    font-weight: 900;
    letter-spacing: 0.04em;
    background: ${isDark ? accent : "#0f172a"};
    color: ${isDark ? "#07070d" : "#ffffff"};
    border: 4px solid ${isDark ? "#ffffff" : accent};
    box-shadow: 0 12px 26px rgba(0,0,0,0.22);
  }

  /* Barra de progresso fina no topo */
  .progress-track {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 12px;
    background: ${isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)"};
    z-index: 40;
  }
  .progress-bar {
    height: 100%;
    width: 0%;
    background: ${accent};
  }

  /* Palco de câmera (World-Pan = 6480px horizontal; Infinite Canvas = mapa 2D com cabos) */
  .camera-layer {
    position: absolute;
    inset: 0;
    z-index: 10;
    transform-origin: 540px 840px;
    will-change: transform;
  }
  .world-track {
    position: absolute;
    top: 0;
    left: 0;
    width: ${sceneCount * 1080}px;
    height: 1920px;
  }
  .cables-svg {
    position: absolute;
    top: 0;
    left: 0;
    width: ${sceneCount * 1080}px;
    height: 1920px;
    pointer-events: none;
  }

  .station {
    position: absolute;
    top: 190px;
    width: 1080px;
    height: 1240px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0 64px;
  }
  .station-card {
    width: 100%;
    background: ${cardBgColor};
    border: 6px solid ${accent};
    border-radius: 42px;
    padding: 46px 44px;
    box-shadow: ${isDark ? "0 28px 60px rgba(0,0,0,0.6)" : "0 24px 50px rgba(15,23,42,0.12)"};
    position: relative;
  }
  .station-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
  }
  .station-badge {
    display: inline-block;
    padding: 10px 22px;
    border-radius: 999px;
    font-size: 22px;
    font-weight: 900;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .station-step {
    font-size: 24px;
    font-weight: 800;
    color: ${isDark ? "#94a3b8" : "#64748b"};
  }
  .station-headline {
    font-size: 56px;
    line-height: 1.1;
    font-weight: 900;
    letter-spacing: -0.02em;
    margin-bottom: 18px;
    color: ${textColor};
  }
  .station-subtext {
    font-size: 32px;
    line-height: 1.3;
    font-weight: 600;
    color: ${subtextColor};
    margin-bottom: 34px;
  }
  .station-visual {
    min-height: 430px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    position: relative;
  }

  /* Visuals */
  .prod-frame {
    position: relative;
    width: 460px;
    height: 420px;
    border-radius: 32px;
    background: ${isDark ? "#0b0d17" : "#f8fafc"};
    border: 4px solid ${isDark ? "rgba(255,255,255,0.12)" : "#e2e8f0"};
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .prod-img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: 20px;
  }
  .prod-pill {
    position: absolute;
    top: -18px;
    right: -18px;
    padding: 14px 26px;
    border-radius: 999px;
    font-size: 28px;
    font-weight: 900;
    color: ${isDark ? "#07070d" : "#ffffff"};
    box-shadow: 0 12px 24px rgba(0,0,0,0.25);
  }
  .hook-visual {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 24px;
  }
  .hook-img-wrap {
    width: 390px;
    height: 360px;
    border-radius: 36px;
    border: 6px solid ${accent};
    background: ${isDark ? "#0b0d17" : "#f8fafc"};
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
    overflow: hidden;
  }
  .hook-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 22px; }
  .hook-orb {
    width: 240px;
    height: 240px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 112px;
    box-shadow: 0 24px 50px rgba(0,0,0,0.22);
  }
  .hook-metric {
    font-size: 48px;
    font-weight: 900;
    letter-spacing: 0.04em;
  }
  .metric-hero { font-size: 120px; font-weight: 900; line-height: 1; }
  .metric-sub { font-size: 30px; font-weight: 700; color: ${isDark ? "#94a3b8" : "#64748b"}; margin-top: 12px; }

  /* Checklist Infinite Canvas */
  .check-list { width: 100%; display: flex; flex-direction: column; gap: 22px; }
  .check-row {
    display: flex;
    align-items: center;
    gap: 22px;
    padding: 24px 28px;
    border-radius: 24px;
    background: #f1f5f9;
    border: 3px solid #e2e8f0;
    opacity: 0;
    transform: translateY(24px);
  }
  .check-dot {
    width: 54px;
    height: 54px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    font-size: 30px;
    font-weight: 900;
    flex-shrink: 0;
  }
  .check-text { font-size: 32px; font-weight: 800; color: #0f172a; }

  /* 3 Cabines numeradas World-Pan */
  .cabins-row { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
  .cabin {
    background: #1a1e33;
    border: 3px solid rgba(255,255,255,0.14);
    border-radius: 26px;
    padding: 28px 18px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 18px;
    opacity: 0;
    transform: translateY(30px);
  }
  .cabin-num {
    width: 68px;
    height: 68px;
    border-radius: 999px;
    font-size: 34px;
    font-weight: 900;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cabin-txt { font-size: 26px; font-weight: 800; line-height: 1.25; color: #f8fafc; }

  /* Cilindros líquidos */
  .cylinders-wrap { width: 100%; display: flex; justify-content: space-around; align-items: flex-end; padding-top: 10px; }
  .cyl-col { display: flex; flex-direction: column; align-items: center; gap: 14px; width: 240px; }
  .cyl-tube {
    width: 112px;
    height: 290px;
    border-radius: 56px;
    background: ${isDark ? "#1e293b" : "#e2e8f0"};
    border: 4px solid ${isDark ? "rgba(255,255,255,0.15)" : "#cbd5e1"};
    overflow: hidden;
    position: relative;
    display: flex;
    align-items: flex-end;
  }
  .cyl-fill {
    width: 100%;
    height: 0%;
    border-radius: 40px 40px 0 0;
  }
  .cyl-pct { font-size: 34px; font-weight: 900; }
  .cyl-lbl { font-size: 24px; font-weight: 700; color: ${isDark ? "#cbd5e1" : "#475569"}; text-align: center; }

  /* Radar isométrico */
  .radar-wrap {
    position: relative;
    width: 420px;
    height: 400px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .radar-ring {
    position: absolute;
    border-radius: 999px;
    border: 5px solid ${accent};
    opacity: 0.35;
  }
  .r1 { width: 390px; height: 390px; }
  .r2 { width: 290px; height: 290px; opacity: 0.55; }
  .r3 { width: 200px; height: 200px; opacity: 0.8; }
  .radar-core {
    width: 150px;
    height: 150px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 64px;
    font-weight: 900;
    color: #ffffff;
    overflow: hidden;
    z-index: 2;
    box-shadow: 0 18px 36px rgba(0,0,0,0.28);
  }
  .radar-thumb { width: 100%; height: 100%; object-fit: cover; }
  .radar-badge {
    position: absolute;
    bottom: 8px;
    padding: 14px 32px;
    border-radius: 999px;
    background: ${isDark ? "#f8fafc" : "#0f172a"};
    color: ${isDark ? "#07070d" : "#ffffff"};
    font-size: 32px;
    font-weight: 900;
    z-index: 3;
    box-shadow: 0 12px 28px rgba(0,0,0,0.3);
  }

  /* CTA + Cursor animado */
  .cta-box {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    position: relative;
  }
  .cta-thumb {
    width: 210px;
    height: 210px;
    object-fit: contain;
    border-radius: 28px;
    background: ${isDark ? "#0b0d17" : "#f8fafc"};
    padding: 12px;
    border: 4px solid ${isDark ? "rgba(255,255,255,0.15)" : "#e2e8f0"};
  }
  .cta-price {
    font-size: 38px;
    font-weight: 800;
    color: ${isDark ? "#f8fafc" : "#0f172a"};
  }
  .cta-price strong {
    font-size: 56px;
    color: ${accent};
  }
  .cta-disc {
    padding: 8px 22px;
    border-radius: 999px;
    background: #ef4444;
    color: #ffffff;
    font-size: 24px;
    font-weight: 900;
  }
  .cta-btn {
    padding: 28px 54px;
    border-radius: 999px;
    font-size: 38px;
    font-weight: 900;
    color: ${isDark ? "#07070d" : "#ffffff"};
    box-shadow: 0 18px 40px rgba(0,0,0,0.3);
    transform-origin: center;
  }
  .cta-sub {
    font-size: 24px;
    font-weight: 700;
    color: ${isDark ? "#94a3b8" : "#64748b"};
  }
  .cta-cursor {
    position: absolute;
    bottom: -10px;
    right: 110px;
    z-index: 10;
    filter: drop-shadow(0 8px 12px rgba(0,0,0,0.35));
  }

  /* Boneco World-Pan */
  .wp-char {
    position: absolute;
    bottom: -40px;
    right: 68px;
    z-index: 5;
  }

  /* Legendas (SEM backdrop-filter: blur — gotcha v3!) */
  .caption-zone {
    position: absolute;
    left: 44px;
    right: 44px;
    bottom: 240px;
    min-height: 150px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    z-index: 35;
    pointer-events: none;
  }
  .caption-box {
    display: inline-flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: baseline;
    gap: 10px 14px;
    padding: ${captionStyle === "stroke-bold" ? "10px 18px" : "22px 32px"};
    border-radius: 26px;
    background: ${captionStyle === "dark-pill" ? "#0d101d" : captionStyle === "highlight-box" ? "#0f172a" : "transparent"};
    border: ${captionStyle === "dark-pill" ? "3px solid rgba(255,255,255,0.14)" : captionStyle === "highlight-box" ? `4px solid ${accent}` : "none"};
    box-shadow: ${captionStyle === "stroke-bold" ? "none" : "0 18px 40px rgba(0,0,0,0.65)"};
  }
  .cap-word {
    font-size: ${captionStyle === "stroke-bold" ? "56px" : "48px"};
    font-weight: 900;
    line-height: 1.15;
    color: #ffffff;
    ${
        captionStyle === "stroke-bold"
            ? `-webkit-text-stroke: 12px #0f172a; paint-order: stroke fill; text-shadow: 0 8px 0 #0f172a;`
            : `text-shadow: 0 4px 10px rgba(0,0,0,0.8);`
    }
    display: inline-block;
  }
  .cap-word.active {
    ${
        captionStyle === "highlight-box"
            ? `background: ${accent}; color: #07070d; padding: 2px 12px; border-radius: 12px; text-shadow: none;`
            : `color: ${accent}; transform: scale(1.1);`
    }
  }
</style>
</head>
<body>
  <div class="viewport">
    <div class="progress-track"><div class="progress-bar" id="progress-bar"></div></div>
    <div class="bg-grid" id="bg-grid"></div>
    <div class="bg-glow"></div>

    <div class="hud-top">
      <div class="hud-left">
        <div class="hud-pill"><span class="hud-dot"></span><span>${topTag}</span></div>
        <div class="hud-step" id="hud-step">01 / 06</div>
      </div>
      <div class="hud-badge">${badgeInitials}</div>
    </div>

    <div class="camera-layer" id="camera-layer">
      <div class="world-track" id="world-track">
        <svg class="cables-svg" viewBox="0 0 ${sceneCount * 1080} 1920">
          ${Array.from({ length: sceneCount - 1 })
              .map((_, i) => {
                  const x1 = i * 1080 + 960;
                  const x2 = (i + 1) * 1080 + 120;
                  const y1 = 800 + (i % 2 === 0 ? -40 : 40);
                  const y2 = 800 + ((i + 1) % 2 === 0 ? -40 : 40);
                  const cx = (x1 + x2) / 2;
                  return `<path d="M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}" fill="none" stroke="${isDark ? accent : "#0f172a"}" stroke-width="7" stroke-dasharray="18 14" opacity="${isDark ? "0.45" : "0.28"}" />`;
              })
              .join("")}
        </svg>
        ${stationCardsHtml}
      </div>
    </div>

    <div class="caption-zone">
      <div class="caption-box" id="caption-box" style="display:none"></div>
    </div>
  </div>

<script>
  const DATA = ${payloadJson};
  const stations = Array.from(document.querySelectorAll('.station'));
  stations.forEach((el, idx) => {
    el.style.left = (idx * 1080) + 'px';
  });

  const progressBar = document.getElementById('progress-bar');
  const hudStep = document.getElementById('hud-step');
  const cameraLayer = document.getElementById('camera-layer');
  const worldTrack = document.getElementById('world-track');
  const bgGrid = document.getElementById('bg-grid');
  const captionBox = document.getElementById('caption-box');
  const ctaBtn = document.getElementById('cta-btn-el');
  const ctaCursor = document.getElementById('cta-cursor-el');

  function easeOutCubic(x) { return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3); }
  function easeInOutCubic(x) {
    const t = Math.max(0, Math.min(1, x));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function escapeJsHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  window.__setTime = function(t) {
    const total = Math.max(1, DATA.totalDurationSec);
    const pct = Math.max(0, Math.min(1, t / total));
    progressBar.style.width = (pct * 100).toFixed(2) + '%';

    const sceneDur = DATA.sceneDur;
    const rawIdx = t / sceneDur;
    const sceneIdx = Math.max(0, Math.min(DATA.scenes.length - 1, Math.floor(rawIdx)));
    const localT = t - sceneIdx * sceneDur;
    const localPct = Math.max(0, Math.min(1, localT / sceneDur));

    hudStep.textContent = '0' + (sceneIdx + 1) + ' / 0' + DATA.scenes.length;

    // Transição suave da câmera nos primeiros 0.65s de cada estação + Ken Burns contínuo
    const transDur = 0.65;
    let camStationPos = sceneIdx;
    let zoom = 1.0 + localPct * 0.035;

    if (sceneIdx > 0 && localT < transDur) {
      const p = easeInOutCubic(localT / transDur);
      camStationPos = (sceneIdx - 1) + p;
      // Zoom-out sutil durante a travessia do cabo (estilo Infinite Canvas)
      if (DATA.mode === 'infinite-canvas') {
        zoom = 1.0 - Math.sin(p * Math.PI) * 0.11;
      }
    }

    const camX = -camStationPos * 1080;
    const camY = DATA.mode === 'infinite-canvas' ? Math.sin(camStationPos * 1.4) * 14 : 0;
    worldTrack.style.transform = 'translate3d(' + camX.toFixed(1) + 'px, ' + camY.toFixed(1) + 'px, 0)';
    cameraLayer.style.transform = 'scale(' + zoom.toFixed(4) + ')';

    // Parallax do fundo quadriculado
    bgGrid.style.transform = 'translate3d(' + (camX * 0.35).toFixed(1) + 'px, 0, 0)';

    // Animações internas da estação ativa
    const activeStation = stations[sceneIdx];
    if (activeStation) {
      // Float de produto
      const prodFrame = activeStation.querySelector('.prod-frame');
      if (prodFrame) {
        const floatY = Math.sin(t * 2.6) * 10;
        const enterScale = 0.92 + 0.08 * easeOutCubic(localT / 0.5);
        prodFrame.style.transform = 'translateY(' + floatY.toFixed(1) + 'px) scale(' + enterScale.toFixed(3) + ')';
      }

      // Checklists sequenciais
      const checks = activeStation.querySelectorAll('.check-row');
      checks.forEach((row, bi) => {
        const p = easeOutCubic((localT - (0.25 + bi * 0.55)) / 0.45);
        row.style.opacity = p.toFixed(3);
        row.style.transform = 'translateY(' + ((1 - p) * 26).toFixed(1) + 'px)';
      });

      // 3 Cabines World-Pan
      const cabins = activeStation.querySelectorAll('.cabin');
      cabins.forEach((cab, bi) => {
        const p = easeOutCubic((localT - (0.2 + bi * 0.45)) / 0.45);
        cab.style.opacity = p.toFixed(3);
        cab.style.transform = 'translateY(' + ((1 - p) * 32).toFixed(1) + 'px)';
      });

      // Cilindros líquidos enchendo
      const cyls = activeStation.querySelectorAll('.cyl-fill');
      cyls.forEach((cyl, ci) => {
        const target = Number(cyl.getAttribute('data-target') || 85);
        const p = easeOutCubic((localT - (0.2 + ci * 0.35)) / 1.1);
        cyl.style.height = (target * p).toFixed(1) + '%';
      });

      // Radar pulsante
      const rings = activeStation.querySelectorAll('.radar-ring');
      rings.forEach((r, ri) => {
        const pulse = 1 + Math.sin(t * 3.5 + ri * 1.1) * 0.06;
        r.style.transform = 'scale(' + pulse.toFixed(3) + ')';
      });

      // Personagem World-Pan: braços (pivô absoluto no ombro) + cabeça + piscada a cada 3.3s
      const armL = activeStation.querySelector('.char-arm-l');
      const armR = activeStation.querySelector('.char-arm-r');
      const head = activeStation.querySelector('.char-head');
      const eyes = activeStation.querySelector('.char-eyes');
      if (armL && armR) {
        const wave = Math.sin(t * 4.2) * 14;
        armL.style.transform = 'rotate(' + (12 + wave).toFixed(1) + 'deg)';
        armR.style.transform = 'rotate(' + (-18 - wave * 1.2).toFixed(1) + 'deg)';
      }
      if (head) {
        head.style.transform = 'rotate(' + (Math.sin(t * 2.1) * 4).toFixed(1) + 'deg)';
      }
      if (eyes) {
        const blinkPhase = t % 3.3;
        eyes.style.opacity = blinkPhase > 3.16 ? '0.1' : '1';
      }
    }

    // Animação do cursor clicando no botão CTA na última cena
    if (sceneIdx === DATA.scenes.length - 1 && ctaBtn && ctaCursor) {
      const moveP = easeInOutCubic((localT - 0.8) / 1.1);
      const cx = (1 - moveP) * 160;
      const cy = (1 - moveP) * 120;
      const clickPhase = localT > 1.95 && localT < 2.35;
      const btnScale = clickPhase ? 0.92 : 1 + Math.sin(t * 5) * 0.025;
      ctaCursor.style.transform = 'translate(' + cx.toFixed(1) + 'px, ' + cy.toFixed(1) + 'px) scale(' + (clickPhase ? '0.84' : '1') + ')';
      ctaBtn.style.transform = 'scale(' + btnScale.toFixed(3) + ')';
    }

    // Legendas sincronizadas palavra por palavra
    const activeChunk = DATA.captions.find((c) => t >= c.start - 0.08 && t <= c.end + 0.12);
    if (activeChunk && activeChunk.words.length > 0) {
      captionBox.style.display = 'inline-flex';
      captionBox.innerHTML = activeChunk.words
        .map((w) => {
          const isActive = t >= w.start - 0.05 && t <= w.end + 0.08;
          return '<span class="cap-word' + (isActive ? ' active' : '') + '">' + escapeJsHtml(w.word) + '</span>';
        })
        .join('');
    } else {
      captionBox.style.display = 'none';
    }
  };

  window.__setTime(0);
</script>
</body>
</html>`;
}
