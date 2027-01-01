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

    const payloadJson = JSON.stringify({
        mode: effectiveMode,
        isDark,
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
                const heights = [86, 97, 92];
                const cols = ["#16a34a", "#2563eb", "#d97706"];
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
                                    <div class="cyl-pct">${heights[ci]}%</div>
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
  }
  .cyl-fill { width: 100%; height: 0%; border-radius: 40px 40px 0 0; }
  .cyl-pct { font-size: 34px; font-weight: 900; color: ${textColor}; }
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

  /* Legendas — SEM backdrop-filter (padrão exato do Gemini!) */
  #cap-wrap {
    position: absolute; left: 48px; right: 48px; bottom: 138px;
    height: 180px; display: flex; align-items: center; justify-content: center;
    z-index: 70; pointer-events: none;
  }
  #cap-box {
    display: none; flex-wrap: wrap; justify-content: center; align-items: center;
    gap: 10px 18px; max-width: 960px; text-align: center;
    padding: ${captionStyle === "stroke-bold" ? "10px 18px" : "16px 26px"};
    border-radius: 26px;
    background: ${captionStyle === "stroke-bold" ? "transparent" : "rgba(15, 23, 42, 0.90)"};
    border: ${captionStyle === "stroke-bold" ? "none" : "3px solid rgba(255, 255, 255, 0.22)"};
  }
  .cap-w {
    display: inline-block;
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
</style>
</head>
<body>
  <div id="stage">
    <div id="top-bar-wrap"><div id="top-bar"></div></div>
    <div id="hud">
      <div class="hud-brand"><span class="hud-dot" id="hud-dot"></span><span>${topTag}</span></div>
      <div class="hud-right">
        <div class="hud-step" id="hud-step">00 / 05</div>
        <div class="hud-initials">${badgeInitials}</div>
      </div>
    </div>

    ${scenesHtml}
    ${wpCharHtml}

    <div id="cap-wrap">
      <div id="cap-box"></div>
    </div>
  </div>

<script>
  const DATA = ${payloadJson};
  const sceneEls = Array.from(document.querySelectorAll('.scene'));
  const topBar = document.getElementById('top-bar');
  const hudStep = document.getElementById('hud-step');
  const hudDot = document.getElementById('hud-dot');
  const capBox = document.getElementById('cap-box');

  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function easeOutCubic(x) { return 1 - Math.pow(1 - clamp01(x), 3); }
  function easeOutBack(x) {
    const t = clamp01(x);
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function escapeJsHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  window.__setTime = function(t) {
    const total = Math.max(1, DATA.totalDurationSec);
    topBar.style.width = (clamp01(t / total) * 100).toFixed(2) + '%';

    const sceneDur = DATA.sceneDur;
    const sceneIdx = Math.max(0, Math.min(sceneEls.length - 1, Math.floor(t / sceneDur)));
    const localT = t - sceneIdx * sceneDur;
    const timeLeft = sceneDur - localT;
    const activeColor = DATA.sceneDotColors[sceneIdx] || DATA.accent;

    hudStep.textContent = DATA.stepLabels[sceneIdx] || ('0' + sceneIdx);
    hudDot.style.background = activeColor;

    // Mostra apenas a cena ativa com entrada back.out e saída suave
    sceneEls.forEach((el, idx) => {
      if (idx !== sceneIdx) {
        el.style.display = 'none';
        el.style.opacity = '0';
        return;
      }
      el.style.display = 'flex';
      let op = 1;
      let sc = 1;
      if (localT < 0.28) {
        const p = localT / 0.28;
        op = easeOutCubic(p);
        sc = 0.94 + 0.06 * easeOutBack(p);
      } else if (idx < sceneEls.length - 1 && timeLeft < 0.18) {
        const p = clamp01(timeLeft / 0.18);
        op = p;
        sc = 0.96 + 0.04 * p;
      }
      el.style.opacity = op.toFixed(3);
      el.style.transform = 'scale(' + sc.toFixed(4) + ')';
    });

    const activeEl = sceneEls[sceneIdx];
    if (activeEl) {
      // Pain items deslizando alternadamente da esquerda/direita (igual Gemini)
      const pains = activeEl.querySelectorAll('.pain-item');
      pains.forEach((el, pi) => {
        const p = easeOutCubic((localT - (0.3 + pi * 0.75)) / 0.28);
        const dir = pi % 2 === 0 ? -44 : 44;
        el.style.opacity = p.toFixed(3);
        el.style.transform = 'translateX(' + ((1 - p) * dir).toFixed(1) + 'px)';
      });

      // Scan beam na foto da cena 1
      const scan = activeEl.querySelector('#scan-beam');
      if (scan) {
        if (localT >= 0.7 && localT <= 2.4) {
          const sp = clamp01((localT - 0.7) / 1.5);
          scan.style.opacity = localT > 2.2 ? clamp01((2.4 - localT) / 0.2).toFixed(2) : '1';
          scan.style.transform = 'translateY(' + (sp * 730).toFixed(1) + 'px)';
        } else if (localT >= 3.2 && localT <= 4.8) {
          const sp = clamp01((localT - 3.2) / 1.4);
          scan.style.opacity = localT > 4.6 ? clamp01((4.8 - localT) / 0.2).toFixed(2) : '0.9';
          scan.style.transform = 'translateY(' + ((1 - sp) * 730).toFixed(1) + 'px)';
        } else {
          scan.style.opacity = '0';
        }
      }

      // Micro-zoom nas fotos de produto
      const imgCard = activeEl.querySelector('.img-card');
      if (imgCard) {
        const z = 0.96 + clamp01(localT / sceneDur) * 0.06;
        imgCard.style.transform = 'scale(' + z.toFixed(4) + ')';
      }

      // Pills entrando com bounce
      const pills = activeEl.querySelectorAll('.pill');
      pills.forEach((el, pi) => {
        const p = clamp01((localT - (0.45 + pi * 0.45)) / 0.24);
        el.style.opacity = easeOutCubic(p).toFixed(3);
        el.style.transform = 'scale(' + (0.72 + 0.28 * easeOutBack(p)).toFixed(3) + ')';
      });

      // Cilindros líquidos
      const cyls = activeEl.querySelectorAll('.cyl-fill');
      cyls.forEach((cyl, ci) => {
        const target = Number(cyl.getAttribute('data-target') || 88);
        const p = easeOutCubic((localT - (0.25 + ci * 0.35)) / 1.0);
        cyl.style.height = (target * p).toFixed(1) + '%';
      });

      // Offer Card (Cena 5)
      const oPrice = activeEl.querySelector('#offer-price');
      const oOff = activeEl.querySelector('#offer-off');
      const oMp = activeEl.querySelector('#offer-mp');
      if (oPrice) {
        const p = clamp01((localT - 0.35) / 0.32);
        oPrice.style.opacity = easeOutCubic(p).toFixed(3);
        oPrice.style.transform = 'scale(' + (0.7 + 0.3 * easeOutBack(p)).toFixed(3) + ')';
      }
      if (oOff) {
        const p = clamp01((localT - 1.15) / 0.28);
        oOff.style.opacity = easeOutCubic(p).toFixed(3);
        oOff.style.transform = 'scale(' + (0.7 + 0.3 * easeOutBack(p)).toFixed(3) + ')';
      }
      if (oMp) {
        const p = easeOutCubic((localT - 1.85) / 0.28);
        oMp.style.opacity = p.toFixed(3);
        oMp.style.transform = 'translateY(' + ((1 - p) * 22).toFixed(1) + 'px)';
      }

      // CTA Cursor + Ripple + Done (Cena 6 — igual ao Gemini)
      const cursor = activeEl.querySelector('#cursor');
      const ctaBtn = activeEl.querySelector('#cta-btn');
      const ripple = activeEl.querySelector('#ripple');
      const ctaDone = activeEl.querySelector('#cta-done');
      if (cursor && ctaBtn) {
        const cStart = Math.min(1.6, sceneDur * 0.28);
        const clickT = cStart + 0.75;
        if (localT >= cStart) {
          const mp = easeOutCubic((localT - cStart) / 0.65);
          cursor.style.opacity = mp.toFixed(3);
          cursor.style.transform = 'translate(' + ((1 - mp) * 160).toFixed(1) + 'px, ' + ((1 - mp) * 120).toFixed(1) + 'px)';
        } else {
          cursor.style.opacity = '0';
        }
        if (localT >= clickT && localT < clickT + 0.1) {
          ctaBtn.style.transform = 'scale(0.93)';
        } else if (localT >= clickT + 0.1 && localT < clickT + 0.26) {
          ctaBtn.style.transform = 'scale(1.04)';
        } else {
          ctaBtn.style.transform = 'scale(1)';
        }
        if (ripple) {
          if (localT >= clickT + 0.02 && localT <= clickT + 0.5) {
            const rp = easeOutCubic((localT - (clickT + 0.02)) / 0.45);
            ripple.style.opacity = ((1 - rp) * 0.95).toFixed(3);
            ripple.style.transform = 'scale(' + (0.4 + rp * 3.6).toFixed(3) + ')';
          } else {
            ripple.style.opacity = '0';
          }
        }
        if (ctaDone) {
          const dp = easeOutCubic((localT - (clickT + 0.25)) / 0.25);
          ctaDone.style.opacity = dp.toFixed(3);
          ctaDone.style.transform = 'translateY(' + (-dp * 4).toFixed(1) + 'px)';
        }
      }
    }

    // Boneco World-Pan (pivô absoluto no ombro + piscada 3.3s)
    const armL = document.getElementById('char-arm-l');
    const armR = document.getElementById('char-arm-r');
    const head = document.getElementById('char-head');
    const eyes = document.getElementById('char-eyes');
    if (armL && armR) {
      const wave = Math.sin(t * 4.2) * 14;
      armL.style.transform = 'rotate(' + (12 + wave).toFixed(1) + 'deg)';
      armR.style.transform = 'rotate(' + (-18 - wave * 1.2).toFixed(1) + 'deg)';
    }
    if (head) head.style.transform = 'rotate(' + (Math.sin(t * 2.1) * 4).toFixed(1) + 'deg)';
    if (eyes) eyes.style.opacity = (t % 3.3) > 3.16 ? '0.1' : '1';

    // Legendas sincronizadas mudando de cor conforme a cena ativa (igual ao Gemini!)
    const activeChunk = DATA.captions.find((c) => t >= c.start - 0.06 && t <= c.end + 0.12);
    if (activeChunk && activeChunk.words.length > 0) {
      capBox.style.display = 'inline-flex';
      capBox.innerHTML = activeChunk.words
        .map((w) => {
          const isActive = t >= w.start - 0.04 && t <= w.end + 0.08;
          const styleAttr = isActive
            ? ' style="color:' + activeColor + ';transform:scale(1.12);"'
            : '';
          return '<span class="cap-w"' + styleAttr + '>' + escapeJsHtml(w.word) + '</span>';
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
