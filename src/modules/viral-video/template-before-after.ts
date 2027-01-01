import type { ViralSceneSpec, WordTimestamp } from "./types";
import type { RenderHtmlParams } from "./templates";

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

function buildCompactCaptions(words: WordTimestamp[]): CaptionChunk[] {
    const chunks: CaptionChunk[] = [];
    if (!words || words.length === 0) return chunks;
    let buf: WordTimestamp[] = [];
    let charLen = 0;
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const nextLen = charLen + w.word.length + (buf.length > 0 ? 1 : 0);
        const endsPunct = /[.!?,]$/.test(w.word);
        const longGapAfter = i + 1 < words.length && words[i + 1].start - w.end > 0.34;

        if (buf.length > 0 && (buf.length >= 3 || nextLen > 21)) {
            chunks.push({ start: buf[0].start, end: buf[buf.length - 1].end, words: buf });
            buf = [];
            charLen = 0;
        }
        buf.push(w);
        charLen += w.word.length + (buf.length > 1 ? 1 : 0);
        if ((endsPunct && buf.length >= 2) || longGapAfter) {
            chunks.push({ start: buf[0].start, end: buf[buf.length - 1].end, words: buf });
            buf = [];
            charLen = 0;
        }
    }
    if (buf.length > 0) {
        chunks.push({ start: buf[0].start, end: buf[buf.length - 1].end, words: buf });
    }
    for (let i = 0; i < chunks.length - 1; i++) {
        const gap = chunks[i + 1].start - chunks[i].end;
        if (gap > 0 && gap < 0.32) {
            chunks[i].end = chunks[i + 1].start - 0.01;
        }
    }
    return chunks;
}

function extractCtaKeyword(ctaText: string): { prefix: string; keyword: string } {
    const clean = (ctaText || "Comenta QUERO").replace(/[→➔➜►]+/g, "").trim();
    const m = clean.match(/comenta\w*\s+["']?([A-Za-zÀ-ÿ0-9_-]{2,18})["']?/i);
    if (m?.[1]) {
        return { prefix: "Comenta", keyword: m[1].toUpperCase() };
    }
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return { prefix: parts[0], keyword: parts.slice(1).join(" ").slice(0, 16).toUpperCase() };
    }
    return { prefix: "Garanta", keyword: (clean || "AGORA").slice(0, 14).toUpperCase() };
}

/**
 * Renderizador dedicado do modo "Antes vs Depois (Dark Pro)" — inspirado quadro a quadro
 * no formato viral @zeusporai:
 * - Fundo #07070b + chão grade 3D em perspectiva dourada + partículas + anel luminoso
 * - Timer circular regressivo dourado no topo direito + barra segmentada dourada
 * - Cards 3D inclinados ANTES (vermelho com carimbo) vs DEPOIS (verde neon com micro-animações)
 * - Transições carrossel horizontal 3D a 30fps (curvas After Effects)
 * - Avatar Pixel-Art 2D articulado (boca sincronizada com a fala + piscada) sem caixinha
 * - Legendas branco + amarelo elétrico (#facc15) à direita do avatar
 * - CTA final com raios dourados giratórios + barra digitando letra por letra + card "Chegou no seu direct"
 */
export function buildBeforeAfterHtml(params: RenderHtmlParams): string {
    const scale = params.width / 1080;
    const totalDur = Math.max(10, params.totalDurationSec);
    const scenes = params.script.scenes;
    const sceneCount = scenes.length || 6;
    const sceneDur = totalDur / sceneCount;
    const captions = buildCompactCaptions(params.words);
    const images = params.productImagesBase64.slice(0, 5);

    const topTag = escapeHtml((params.brand.topTag || "MARCFLOW • IA").slice(0, 42));
    const ctaRaw = params.brand.ctaText || "Comenta QUERO";
    const { prefix: ctaPrefix, keyword: ctaKeyword } = extractCtaKeyword(ctaRaw);
    const ctaBannerText = escapeHtml(
        ctaRaw.length > 10 ? ctaRaw : `${ctaPrefix} ${ctaKeyword} que eu te mando o link`
    );
    const priceDisplay = escapeHtml(params.priceText || scenes[4]?.afterMetric || scenes[4]?.metric || "R$ 49/mês");
    const discountDisplay = escapeHtml(params.discountText || scenes[3]?.afterBadge || "ECONOMIA REAL");

    const payloadJson = JSON.stringify({
        totalDurationSec: totalDur,
        sceneDur,
        sceneCount,
        ctaKeyword,
        words: params.words,
        captions,
    }).replace(/</g, "\\u003c");

    const scenesHtml = scenes
        .map((sc: ViralSceneSpec, idx: number) => {
            const bTitle = escapeHtml(sc.beforeTitle || (idx === 0 ? "Sem método" : idx === 3 ? "Preço comum" : "Jeito antigo"));
            const bMetric = escapeHtml(sc.beforeMetric || (idx === 0 ? "0" : idx === 3 ? "R$ 348" : "0 de 5"));
            const bStamp = escapeHtml(sc.beforeStamp || (idx === 0 ? "NINGUÉM FICOU" : idx === 3 ? "CARO?" : idx === 4 ? "NINGUÉM VIU" : "TRAVADO"));
            const aTitle = escapeHtml(sc.afterTitle || (idx === 0 ? "Com o sistema" : idx === 3 ? "Oferta hoje" : "Jeito inteligente"));
            const aMetric = escapeHtml(sc.afterMetric || sc.metric || (idx === 0 ? "881" : priceDisplay));
            const aBadge = escapeHtml(sc.afterBadge || (idx === 0 ? "+1 NOVO" : idx === 1 ? "✓ PRONTO" : idx === 2 ? "É MEU!" : idx === 3 ? discountDisplay : "DESTAQUE"));
            const bullets = (sc.bullets || []).filter(Boolean);
            const imgSrc = images.length > 0 ? images[idx % images.length] : null;

            // CENA 0: ABERTURA EXPLOSIVA (Número + Faixa Amarela + ANTES 0 vs DEPOIS 881 subindo!)
            if (idx === 0) {
                const headlineWords = sc.headline.split(/\s+/);
                const topLine = escapeHtml(headlineWords.slice(0, Math.ceil(headlineWords.length / 2)).join(" "));
                const highlightLine = escapeHtml(
                    headlineWords.slice(Math.ceil(headlineWords.length / 2)).join(" ") || sc.badge
                );
                const numericTarget = parseInt((sc.afterMetric || "881").replace(/\D/g, ""), 10) || 881;
                return `<section class="ba-scene" id="sc-0" data-idx="0">
                  <div class="hook-head">
                    <div class="hook-big-num">${sceneCount - 1}</div>
                    <div class="hook-titles">
                      <div class="hook-top-line">${topLine}</div>
                      <div class="hook-hl-bar">${highlightLine}</div>
                    </div>
                  </div>
                  <div class="compare-stage">
                    <div class="pulse-ring pulse-green" id="ring-0"></div>
                    <div class="ba-col col-before">
                      <div class="ba-label lbl-before">ANTES</div>
                      <div class="ba-card card-before">
                        <div class="mini-sub">${bTitle}</div>
                        <div class="big-zero">${bMetric}</div>
                        <svg class="flat-chart" viewBox="0 0 260 90" fill="none">
                          <path d="M10 42 Q45 55 82 46 T155 58 T248 68" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/>
                        </svg>
                        <div class="red-stamp" id="stamp-0">${bStamp}</div>
                      </div>
                    </div>
                    <div class="ba-col col-after">
                      <div class="ba-label lbl-after">DEPOIS</div>
                      <div class="ba-card card-after">
                        <div class="mini-sub">${aTitle}</div>
                        <div class="big-win" id="hook-counter" data-target="${numericTarget}">0</div>
                        <svg class="rise-chart" viewBox="0 0 260 110" fill="none">
                          <path id="hook-line" d="M12 96 Q75 88 128 62 T245 14" stroke="#22c55e" stroke-width="7" stroke-linecap="round" stroke-dasharray="340" stroke-dashoffset="340"/>
                          <circle id="hook-dot" cx="245" cy="14" r="9" fill="#ffffff" stroke="#22c55e" stroke-width="5" opacity="0"/>
                        </svg>
                        <div class="plus-pop" id="pop-0-1">+1</div>
                        <div class="plus-pop p2" id="pop-0-2">+1</div>
                        <div class="plus-pop p3" id="pop-0-3">+1</div>
                        <div class="green-chip">${aBadge}</div>
                      </div>
                    </div>
                  </div>
                </section>`;
            }

            // CENA 1: REGRA 1 — MOMENTO UAU (ANTES dor/risco real vs DEPOIS foto real ou preview pronto!)
            if (idx === 1) {
                const beforeDetail = escapeHtml(
                    sc.beforeMetric || sc.subtext || "Sem solução prática no dia a dia"
                );
                return `<section class="ba-scene" id="sc-1" data-idx="1">
                  <div class="rule-head">
                    <div class="rule-num">1</div>
                    <div class="rule-title">${escapeHtml(sc.headline)}</div>
                  </div>
                  <div class="compare-stage">
                    <div class="pulse-ring pulse-green" id="ring-1"></div>
                    <div class="ba-col col-before">
                      <div class="ba-label lbl-before">ANTES</div>
                      <div class="ba-card card-before">
                        <div class="ui-head-red">${bTitle}</div>
                        <div class="before-alert-box">
                          <div class="before-alert-ico">⚠️</div>
                          <div class="before-alert-val">${beforeDetail}</div>
                        </div>
                        <div class="wire-line w80"></div>
                        <div class="wire-line w60"></div>
                        <div class="red-stamp" id="stamp-1">${bStamp}</div>
                      </div>
                    </div>
                    <div class="ba-col col-after">
                      <div class="ba-label lbl-after">DEPOIS</div>
                      <div class="ba-card card-after">
                        <div class="ui-pill-top">${aTitle}</div>
                        ${
                            imgSrc
                                ? `<div class="after-photo-box"><img src="${imgSrc}" alt="Produto" /><div class="scan-gold" id="scan-1"></div></div>`
                                : `<div class="after-wow-box">
                                     <div class="wow-bar-track"><div class="wow-bar-fill" id="wow-fill-1"></div></div>
                                     <div class="wow-metric">${aMetric}</div>
                                   </div>`
                        }
                        <div class="green-chip done-chip" id="done-1">${aBadge}</div>
                      </div>
                    </div>
                  </div>
                </section>`;
            }

            // CENA 2: REGRA 2 — EFEITO IKEA / PERSONALIZAÇÃO COM CURSOR CLICANDO + CORAÇÕES
            if (idx === 2) {
                const items = bullets.length >= 3 ? bullets.slice(0, 3) : ["Rápido", "Prático", "Personalizado"];
                return `<section class="ba-scene" id="sc-2" data-idx="2">
                  <div class="rule-head">
                    <div class="rule-num">2</div>
                    <div class="rule-title">${escapeHtml(sc.headline)}</div>
                  </div>
                  <div class="compare-stage">
                    <div class="pulse-ring pulse-green" id="ring-2"></div>
                    <div class="ba-col col-before">
                      <div class="ba-label lbl-before">ANTES</div>
                      <div class="ba-card card-before">
                        <div class="ui-head-red">${bTitle}</div>
                        <div class="wire-box"></div>
                        <div class="wire-line w80"></div>
                        <div class="wire-line w60"></div>
                        <div class="wire-line w70"></div>
                        <div class="red-stamp" id="stamp-2">${bStamp}</div>
                      </div>
                    </div>
                    <div class="ba-col col-after">
                      <div class="ba-label lbl-after">DEPOIS</div>
                      <div class="ba-card card-after" id="ikea-card">
                        <div class="ikea-banner" id="ikea-banner">${aTitle}</div>
                        <div class="check-list">
                          ${items
                              .map(
                                  (it, ci) =>
                                      `<div class="check-row" id="chk-2-${ci}"><span class="chk-dot">✓</span><span>${escapeHtml(it)}</span></div>`
                              )
                              .join("")}
                        </div>
                        <div class="swatch-row">
                          <span class="swatch s1"></span>
                          <span class="swatch s2"></span>
                          <span class="swatch s3" id="sw-target"></span>
                          <span class="swatch s4"></span>
                        </div>
                        <div class="float-heart h1" id="heart-1">♥</div>
                        <div class="float-heart h2" id="heart-2">★</div>
                        <div class="green-chip" id="ikea-badge">${aBadge}</div>
                        <div class="ba-cursor" id="cur-2">
                          <svg width="52" height="52" viewBox="0 0 28 28" fill="none"><path d="M6 3L22 14.5L14.5 16L11.5 23.5L6 3Z" fill="#ffffff" stroke="#07070b" stroke-width="2.4" stroke-linejoin="round"/></svg>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>`;
            }

            // CENA 3: REGRA 3 — ANCORAGEM DE PREÇO / BARRAS COMPARATIVAS COM CARIMBO "CARO?"
            if (idx === 3) {
                return `<section class="ba-scene" id="sc-3" data-idx="3">
                  <div class="rule-head">
                    <div class="rule-num">3</div>
                    <div class="rule-title">${escapeHtml(sc.headline)}</div>
                  </div>
                  <div class="compare-stage">
                    <div class="pulse-ring pulse-gold" id="ring-3"></div>
                    <div class="ba-col col-before">
                      <div class="ba-label lbl-before">ANTES</div>
                      <div class="ba-card card-before">
                        <div class="mini-sub">${bTitle}</div>
                        <div class="big-price-red">${bMetric}</div>
                        <div class="fake-btn-off">Pagar caro</div>
                        <div class="red-stamp tilted" id="stamp-3">${bStamp}</div>
                      </div>
                    </div>
                    <div class="ba-col col-after">
                      <div class="ba-label lbl-after">DEPOIS</div>
                      <div class="ba-card card-after">
                        <div class="bars-wrap">
                          <div class="bar-col">
                            <div class="bar-val green-txt">${priceDisplay}</div>
                            <div class="bar-track"><div class="bar-fill bar-green" id="bar-3-a"></div></div>
                            <div class="bar-lbl">${aTitle}</div>
                          </div>
                          <div class="bar-col">
                            <div class="bar-val muted-txt">${bMetric}</div>
                            <div class="bar-track"><div class="bar-fill bar-gray" id="bar-3-b"></div></div>
                            <div class="bar-lbl">Comum</div>
                          </div>
                        </div>
                        <div class="gold-callout" id="callout-3">${aBadge}</div>
                      </div>
                    </div>
                  </div>
                </section>`;
            }

            // CENA 4: REGRA 4 — PROVA SOCIAL / DESTAQUE COM BOTÃO AMARELO CLICADO PELO CURSOR
            if (idx === 4) {
                const quote = escapeHtml(sc.subtext || "Resultado real já nos primeiros dias de uso!");
                return `<section class="ba-scene" id="sc-4" data-idx="4">
                  <div class="rule-head">
                    <div class="rule-num">4</div>
                    <div class="rule-title">${escapeHtml(sc.headline)}</div>
                  </div>
                  <div class="compare-stage">
                    <div class="pulse-ring pulse-gold" id="ring-4"></div>
                    <div class="ba-col col-before">
                      <div class="ba-label lbl-before">ANTES</div>
                      <div class="ba-card card-before">
                        <div class="mini-sub">${bTitle}</div>
                        <div class="fake-btn-off">Começar</div>
                        <div class="wire-line w80" style="margin-top:24px;"></div>
                        <div class="wire-line w60"></div>
                        <div class="red-stamp tilted" id="stamp-4">${bStamp}</div>
                      </div>
                    </div>
                    <div class="ba-col col-after">
                      <div class="ba-label lbl-after">DEPOIS</div>
                      <div class="ba-card card-after card-gold-accent">
                        <div class="proof-bubble">
                          <div class="proof-top"><span class="proof-av">★</span><span><strong>Cliente Verificado</strong> • 5.0</span></div>
                          <div class="proof-txt">"${quote}"</div>
                        </div>
                        <div class="yellow-cta-mini" id="mini-btn-4">
                          <span>${aBadge}</span>
                          <div class="ba-cursor" id="cur-4">
                            <svg width="52" height="52" viewBox="0 0 28 28" fill="none"><path d="M6 3L22 14.5L14.5 16L11.5 23.5L6 3Z" fill="#ffffff" stroke="#07070b" stroke-width="2.4" stroke-linejoin="round"/></svg>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>`;
            }

            // CENA 5 (ÚLTIMA): CTA COM RAIOS DOURADOS + DIGITAÇÃO + "CHEGOU NO SEU DIRECT"
            const dmBullets =
                bullets.length >= 2
                    ? bullets.slice(0, 3)
                    : [
                          params.priceText ? `Oferta especial: ${params.priceText}` : "Acesso imediato ao passo a passo",
                          params.discountText ? `Condição: ${params.discountText}` : "Pronto para aplicar hoje mesmo",
                          params.brand.ctaSubtext || "Link oficial enviado na hora",
                      ];

            return `<section class="ba-scene cta-scene" id="sc-${idx}" data-idx="${idx}">
              <div class="cta-sunburst" id="cta-sunburst"></div>
              <div class="cta-prefix">${escapeHtml(ctaPrefix)}</div>
              <div class="cta-keyword-big" id="cta-kw-big">${escapeHtml(ctaKeyword)}</div>
              <div class="comment-sim" id="comment-sim">
                <div class="comment-left">
                  <span class="bolt-ico">⚡</span>
                  <span id="typed-kw"></span><span class="type-caret" id="type-caret">|</span>
                </div>
                <div class="send-pill" id="send-pill">
                  <span>Enviar</span>
                  <div class="send-ripple" id="send-ripple"></div>
                  <div class="ba-cursor" id="cur-cta">
                    <svg width="54" height="54" viewBox="0 0 28 28" fill="none"><path d="M6 3L22 14.5L14.5 16L11.5 23.5L6 3Z" fill="#ffffff" stroke="#07070b" stroke-width="2.4" stroke-linejoin="round"/></svg>
                  </div>
                </div>
              </div>
              <div class="dm-card" id="dm-card">
                <div class="dm-title">Chegou no seu direct</div>
                <ul class="dm-list">
                  ${dmBullets.map((b) => `<li>• ${escapeHtml(b)}</li>`).join("")}
                </ul>
              </div>
            </section>`;
        })
        .join("\n");

    const progressSegmentsHtml = Array.from({ length: sceneCount })
        .map((_, i) => `<div class="seg-item" id="seg-${i}"></div>`)
        .join("");

    // Avatar Pixel-Art 2D Articulado (canto inferior esquerdo, SEM caixinha, boca sincronizada + piscada!)
    const pixelAvatarSvg = `<svg viewBox="0 0 64 64" width="168" height="168" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
      <g id="px-body">
        <!-- Ombros / Jaqueta escura + camisa clara -->
        <rect x="14" y="46" width="36" height="18" fill="#181b26"/>
        <rect x="10" y="50" width="44" height="14" fill="#181b26"/>
        <rect x="24" y="46" width="16" height="18" fill="#e2e8f0"/>
        <rect x="28" y="46" width="8" height="6" fill="#cbd5e1"/>
        <!-- Lapelas -->
        <rect x="20" y="46" width="4" height="16" fill="#272c3f"/>
        <rect x="40" y="46" width="4" height="16" fill="#272c3f"/>
        <!-- Pescoço -->
        <rect x="27" y="40" width="10" height="7" fill="#d99b6c"/>
      </g>
      <g id="px-head" style="transform-origin:32px 42px;">
        <!-- Cabelo -->
        <rect x="18" y="10" width="28" height="10" fill="#1f1a17"/>
        <rect x="16" y="14" width="32" height="10" fill="#1f1a17"/>
        <rect x="22" y="8" width="20" height="4" fill="#2c2521"/>
        <!-- Orelhas -->
        <rect x="15" y="25" width="4" height="7" fill="#d99b6c"/>
        <rect x="45" y="25" width="4" height="7" fill="#d99b6c"/>
        <!-- Rosto -->
        <rect x="18" y="18" width="28" height="23" fill="#f0b688"/>
        <rect x="20" y="38" width="24" height="4" fill="#e3a474"/>
        <!-- Barba limpa estilo @zeusporai -->
        <rect x="18" y="32" width="4" height="8" fill="#2c231e"/>
        <rect x="42" y="32" width="4" height="8" fill="#2c231e"/>
        <rect x="20" y="36" width="24" height="6" fill="#2c231e"/>
        <rect x="24" y="32" width="16" height="3" fill="#2c231e"/>
        <!-- Sobrancelhas -->
        <rect x="21" y="21" width="8" height="2" fill="#1f1a17"/>
        <rect x="35" y="21" width="8" height="2" fill="#1f1a17"/>
        <!-- Óculos retangulares -->
        <g id="px-eyes">
          <rect x="20" y="24" width="10" height="6" fill="#0f172a"/>
          <rect x="34" y="24" width="10" height="6" fill="#0f172a"/>
          <rect x="30" y="26" width="4" height="2" fill="#0f172a"/>
          <rect x="22" y="25" width="6" height="4" fill="#ffffff"/>
          <rect x="36" y="25" width="6" height="4" fill="#ffffff"/>
          <rect x="25" y="26" width="3" height="3" fill="#0f172a"/>
          <rect x="39" y="26" width="3" height="3" fill="#0f172a"/>
        </g>
        <!-- Olhos piscando -->
        <g id="px-eyes-blink" opacity="0">
          <rect x="20" y="24" width="10" height="6" fill="#0f172a"/>
          <rect x="34" y="24" width="10" height="6" fill="#0f172a"/>
          <rect x="30" y="26" width="4" height="2" fill="#0f172a"/>
          <rect x="22" y="27" width="6" height="2" fill="#f0b688"/>
          <rect x="36" y="27" width="6" height="2" fill="#f0b688"/>
        </g>
        <!-- Nariz -->
        <rect x="31" y="28" width="2" height="4" fill="#d49363"/>
        <!-- Boca sincronizada com a fala -->
        <rect id="px-mouth-closed" x="27" y="35" width="10" height="2" fill="#ffffff"/>
        <rect id="px-mouth-mid" x="27" y="35" width="10" height="3" fill="#ffffff" opacity="0"/>
        <g id="px-mouth-open" opacity="0">
          <rect x="26" y="34" width="12" height="5" fill="#7f1d1d"/>
          <rect x="27" y="34" width="10" height="2" fill="#ffffff"/>
        </g>
      </g>
    </svg>`;

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${params.width}px; height: ${params.height}px; overflow: hidden;
    background: #07070b;
    font-family: "Inter", "Segoe UI", "DejaVu Sans", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #stage {
    position: relative; width: 1080px; height: 1920px; overflow: hidden;
    transform-origin: top left; transform: scale(${scale});
    background: radial-gradient(circle at 50% 14%, rgba(250, 204, 21, 0.10) 0%, rgba(7, 7, 11, 0.96) 52%, #050508 100%);
    color: #ffffff;
  }

  /* Chão em grade 3D em perspectiva dourada/oliva (assinatura @zeusporai) */
  #grid-floor-wrap {
    position: absolute; left: -240px; right: -240px; bottom: -160px; height: 680px;
    perspective: 520px; z-index: 2; pointer-events: none; overflow: hidden;
  }
  #grid-floor {
    width: 100%; height: 140%;
    transform: rotateX(68deg);
    transform-origin: center top;
    background-image:
      linear-gradient(to right, rgba(250, 204, 21, 0.28) 2px, transparent 2px),
      linear-gradient(to bottom, rgba(250, 204, 21, 0.28) 2px, transparent 2px);
    background-size: 92px 92px;
    -webkit-mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 35%, #000 100%);
    mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 35%, #000 100%);
  }

  /* Partículas douradas sutis */
  .spark {
    position: absolute; width: 6px; height: 6px; border-radius: 50%;
    background: #facc15; opacity: 0.45; z-index: 3; pointer-events: none;
    box-shadow: 0 0 12px rgba(250,204,21,0.7);
  }

  /* HUD Persistente */
  #hud {
    position: absolute; top: 68px; left: 54px; right: 54px;
    display: flex; align-items: flex-start; justify-content: space-between;
    z-index: 60;
  }
  .hud-left { display: flex; flex-direction: column; gap: 14px; }
  .hud-brand {
    font-size: 26px; font-weight: 800; color: #f8fafc; letter-spacing: 0.01em;
    display: inline-flex; align-items: center; gap: 10px;
  }
  .hud-star { color: #facc15; font-size: 28px; }
  #hud-cta-pill {
    display: inline-flex; align-items: center;
    background: rgba(15, 23, 42, 0.78);
    border: 2px solid rgba(250, 204, 21, 0.45);
    border-radius: 14px; padding: 10px 18px;
    font-size: 22px; font-weight: 800; color: #f8fafc;
    max-width: 640px;
  }

  /* Timer circular regressivo dourado */
  #timer-wrap {
    position: relative; width: 112px; height: 112px;
    display: flex; align-items: center; justify-content: center;
  }
  #timer-wrap svg { position: absolute; inset: 0; transform: rotate(-90deg); }
  #timer-num {
    font-size: 40px; font-weight: 900; color: #ffffff;
    font-variant-numeric: tabular-nums;
  }

  /* Barra segmentada dourada */
  #seg-bar {
    position: absolute; top: 204px; left: 54px; right: 54px;
    display: flex; gap: 12px; z-index: 55;
  }
  .seg-item {
    flex: 1; height: 10px; border-radius: 999px;
    background: rgba(255, 255, 255, 0.16);
  }
  .seg-item.lit {
    background: #facc15;
    box-shadow: 0 0 16px rgba(250, 204, 21, 0.75);
  }

  /* Carrossel de Cenas 3D */
  #scenes-deck {
    position: absolute; top: 245px; left: 0; width: 1080px; height: 1080px;
    perspective: 1400px; z-index: 25;
  }
  .ba-scene {
    position: absolute; inset: 0;
    display: none; opacity: 0;
    flex-direction: column; align-items: center; justify-content: flex-start;
    padding: 20px 44px 0;
    transform-origin: center center;
  }

  /* Cabeçalho Hook */
  .hook-head {
    display: flex; align-items: center; gap: 22px; width: 100%; margin-bottom: 42px;
  }
  .hook-big-num {
    font-size: 148px; font-weight: 900; line-height: 0.88; color: #facc15;
    text-shadow: 0 0 36px rgba(250, 204, 21, 0.35);
    flex-shrink: 0;
  }
  .hook-titles { display: flex; flex-direction: column; gap: 10px; flex: 1; }
  .hook-top-line { font-size: 46px; font-weight: 900; line-height: 1.08; color: #ffffff; }
  .hook-hl-bar {
    display: inline-block; align-self: flex-start;
    background: #facc15; color: #07070b;
    padding: 8px 20px; border-radius: 12px;
    font-size: 46px; font-weight: 900; line-height: 1.08;
  }

  /* Cabeçalho Regra 1..4 */
  .rule-head {
    display: flex; align-items: center; gap: 22px; width: 100%; margin-bottom: 44px;
  }
  .rule-num {
    width: 112px; height: 112px; border-radius: 26px;
    background: #facc15; color: #07070b;
    display: flex; align-items: center; justify-content: center;
    font-size: 68px; font-weight: 900; flex-shrink: 0;
    box-shadow: 0 0 30px rgba(250, 204, 21, 0.38);
  }
  .rule-title {
    font-size: 54px; font-weight: 900; line-height: 1.08; color: #ffffff;
    letter-spacing: -0.02em;
  }

  /* Palco Comparativo ANTES vs DEPOIS */
  .compare-stage {
    position: relative; width: 100%; display: flex; gap: 26px;
    align-items: stretch; justify-content: center;
    perspective: 1100px;
  }
  .pulse-ring {
    position: absolute; left: 54%; top: 50%;
    width: 580px; height: 580px; margin-left: -290px; margin-top: -290px;
    border-radius: 50%; pointer-events: none; z-index: 1; opacity: 0.7;
  }
  .pulse-green {
    border: 5px solid rgba(34, 197, 94, 0.65);
    box-shadow: 0 0 55px rgba(34, 197, 94, 0.25), inset 0 0 55px rgba(34, 197, 94, 0.14);
  }
  .pulse-gold {
    border: 5px solid rgba(250, 204, 21, 0.72);
    box-shadow: 0 0 55px rgba(250, 204, 21, 0.28), inset 0 0 55px rgba(250, 204, 21, 0.14);
  }

  .ba-col {
    position: relative; z-index: 5; flex: 1; display: flex; flex-direction: column; gap: 14px;
  }
  .ba-label {
    font-size: 28px; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase;
    padding-left: 8px;
  }
  .lbl-before { color: #ef4444; }
  .lbl-after { color: #22c55e; }

  .ba-card {
    position: relative; height: 630px; border-radius: 34px; padding: 30px 26px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    overflow: hidden;
  }
  .card-before {
    background: rgba(17, 17, 24, 0.88);
    border: 3px solid rgba(239, 68, 68, 0.65);
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
    transform: rotateY(7deg) rotateZ(-1.6deg) scale(0.95);
    opacity: 0.82;
  }
  .card-after {
    background: linear-gradient(180deg, rgba(16, 28, 24, 0.96) 0%, rgba(10, 14, 18, 0.98) 100%);
    border: 4px solid #22c55e;
    box-shadow: 0 0 42px rgba(34, 197, 94, 0.28), 0 22px 44px rgba(0, 0, 0, 0.65);
    transform: rotateY(-6deg) rotateZ(1.4deg) scale(1.03);
  }
  .card-gold-accent {
    border-color: #facc15;
    box-shadow: 0 0 42px rgba(250, 204, 21, 0.28), 0 22px 44px rgba(0, 0, 0, 0.65);
  }

  .mini-sub { font-size: 26px; font-weight: 700; color: #94a3b8; margin-bottom: 10px; text-align: center; }
  .big-zero { font-size: 120px; font-weight: 900; color: #ef4444; line-height: 1; margin-bottom: 14px; }
  .big-win { font-size: 118px; font-weight: 900; color: #22c55e; line-height: 1; margin-bottom: 12px; font-variant-numeric: tabular-nums; }
  .flat-chart, .rise-chart { width: 100%; height: 118px; margin-bottom: 14px; }

  .plus-pop {
    position: absolute; font-size: 32px; font-weight: 900; color: #4ade80;
    left: 34px; top: 360px; opacity: 0; pointer-events: none;
  }
  .plus-pop.p2 { left: 190px; top: 410px; color: #facc15; }
  .plus-pop.p3 { left: 320px; top: 330px; }

  .red-stamp {
    margin-top: 16px;
    background: rgba(127, 29, 29, 0.85); color: #fecaca;
    border: 3px solid #ef4444; border-radius: 14px;
    padding: 10px 22px; font-size: 28px; font-weight: 900; letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .red-stamp.tilted { transform: rotate(-6deg); }

  .green-chip {
    margin-top: 16px;
    background: rgba(20, 83, 45, 0.9); color: #bbf7d0;
    border: 3px solid #22c55e; border-radius: 999px;
    padding: 10px 24px; font-size: 26px; font-weight: 900; letter-spacing: 0.03em;
  }

  /* UI Mockups Internos */
  .ui-head-red { font-size: 28px; font-weight: 900; color: #fca5a5; margin-bottom: 20px; text-align: center; }
  .ui-pill-top {
    background: rgba(34, 197, 94, 0.16); color: #86efac; border: 2px solid rgba(34, 197, 94, 0.45);
    border-radius: 999px; padding: 8px 20px; font-size: 22px; font-weight: 800; margin-bottom: 18px;
  }
  .fake-input {
    width: 100%; background: rgba(255,255,255,0.06); border: 2px solid rgba(255,255,255,0.12);
    border-radius: 14px; padding: 14px 16px; color: #64748b; font-size: 22px; font-weight: 700;
    margin-bottom: 12px;
  }
  .fake-btn-off {
    width: 100%; text-align: center; background: rgba(255,255,255,0.10); color: #94a3b8;
    border-radius: 14px; padding: 15px; font-size: 24px; font-weight: 800; margin-top: 8px;
  }
  .before-alert-box {
    width: 100%; background: rgba(239, 68, 68, 0.10); border: 2px solid rgba(239, 68, 68, 0.35);
    border-radius: 20px; padding: 24px 18px; margin-bottom: 20px;
    display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center;
  }
  .before-alert-ico { font-size: 46px; line-height: 1; }
  .before-alert-val { font-size: 32px; font-weight: 900; color: #fecaca; line-height: 1.15; }
  .after-photo-box {
    position: relative; width: 100%; height: 350px; border-radius: 22px;
    overflow: hidden; border: 3px solid rgba(34,197,94,0.6); background: #0f172a;
  }
  .after-photo-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .scan-gold {
    position: absolute; left: 0; top: 0; width: 100%; height: 8px;
    background: linear-gradient(90deg, transparent, #facc15, #22c55e, transparent);
    box-shadow: 0 0 22px 6px rgba(250, 204, 21, 0.55); opacity: 0;
  }
  .after-wow-box {
    width: 100%; padding: 34px 20px; border-radius: 22px;
    background: rgba(34, 197, 94, 0.12); border: 2px solid rgba(34, 197, 94, 0.4);
    display: flex; flex-direction: column; align-items: center; gap: 22px;
  }
  .wow-bar-track { width: 100%; height: 18px; border-radius: 999px; background: rgba(255,255,255,0.12); overflow: hidden; }
  .wow-bar-fill { width: 0%; height: 100%; background: linear-gradient(90deg, #22c55e, #facc15); border-radius: 999px; }
  .wow-metric { font-size: 62px; font-weight: 900; color: #ffffff; text-align: center; }

  /* Cena 2: Wireframe vs Personalizado */
  .wire-box { width: 100%; height: 110px; border-radius: 18px; background: rgba(255,255,255,0.08); margin-bottom: 18px; }
  .wire-line { height: 18px; border-radius: 999px; background: rgba(255,255,255,0.10); margin-bottom: 14px; align-self: flex-start; }
  .w80 { width: 82%; } .w60 { width: 58%; } .w70 { width: 70%; }

  .ikea-banner {
    width: 100%; text-align: center; background: #0ea5e9; color: #07070b;
    border-radius: 18px; padding: 16px; font-size: 28px; font-weight: 900; margin-bottom: 18px;
  }
  .check-list { width: 100%; display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }
  .check-row {
    display: flex; align-items: center; gap: 12px;
    background: rgba(255,255,255,0.07); border-radius: 14px; padding: 12px 16px;
    font-size: 23px; font-weight: 800; color: #f8fafc; opacity: 0.35;
  }
  .chk-dot {
    width: 30px; height: 30px; border-radius: 50%; background: #22c55e; color: #07070b;
    display: inline-flex; align-items: center; justify-content: center; font-weight: 900; flex-shrink: 0;
  }
  .swatch-row { display: flex; gap: 14px; margin-bottom: 10px; }
  .swatch { width: 38px; height: 38px; border-radius: 50%; border: 3px solid rgba(255,255,255,0.6); }
  .s1 { background: #ffffff; } .s2 { background: #38bdf8; } .s3 { background: #facc15; } .s4 { background: #fb923c; }
  .float-heart { position: absolute; font-size: 40px; color: #fb7185; right: 26px; top: 80px; opacity: 0; }
  .float-heart.h2 { left: 26px; top: 120px; color: #facc15; }

  /* Cena 3: Ancoragem / Barras */
  .big-price-red { font-size: 74px; font-weight: 900; color: #e2e8f0; margin: 16px 0 22px; text-align: center; }
  .bars-wrap { width: 100%; height: 360px; display: flex; gap: 24px; align-items: flex-end; justify-content: center; margin-bottom: 20px; }
  .bar-col { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 10px; }
  .bar-val { font-size: 28px; font-weight: 900; text-align: center; }
  .green-txt { color: #4ade80; } .muted-txt { color: #94a3b8; }
  .bar-track { width: 112px; height: 240px; border-radius: 18px; background: rgba(255,255,255,0.06); display: flex; align-items: flex-end; overflow: hidden; }
  .bar-fill { width: 100%; height: 0%; border-radius: 16px 16px 0 0; }
  .bar-green { background: linear-gradient(180deg, #4ade80 0%, #16a34a 100%); }
  .bar-gray { background: linear-gradient(180deg, #64748b 0%, #334155 100%); }
  .bar-lbl { font-size: 22px; font-weight: 800; color: #cbd5e1; }
  .gold-callout {
    background: #07070b; color: #facc15; border: 4px solid #facc15; border-radius: 16px;
    padding: 12px 24px; font-size: 28px; font-weight: 900;
    box-shadow: 0 0 26px rgba(250, 204, 21, 0.45);
  }

  /* Cena 4: Prova Social + Botão Amarelo */
  .proof-bubble {
    width: 100%; background: rgba(255,255,255,0.08); border: 2px solid rgba(255,255,255,0.16);
    border-radius: 22px; padding: 22px; margin-bottom: 26px;
  }
  .proof-top { display: flex; align-items: center; gap: 10px; font-size: 22px; color: #facc15; margin-bottom: 10px; }
  .proof-av {
    width: 34px; height: 34px; border-radius: 50%; background: #facc15; color: #07070b;
    display: inline-flex; align-items: center; justify-content: center; font-weight: 900;
  }
  .proof-txt { font-size: 25px; font-weight: 700; color: #f8fafc; line-height: 1.3; }
  .yellow-cta-mini {
    position: relative; width: 100%; text-align: center;
    background: #facc15; color: #07070b; border-radius: 20px;
    padding: 22px; font-size: 32px; font-weight: 900;
    box-shadow: 0 0 32px rgba(250, 204, 21, 0.45);
  }

  .ba-cursor {
    position: absolute; right: 24px; bottom: -26px; width: 52px; height: 52px;
    opacity: 0; pointer-events: none; z-index: 25;
  }

  /* Cena 5: CTA Raios Dourados + Digitação + Direct */
  .cta-scene { justify-content: center; padding-top: 0; }
  .cta-sunburst {
    position: absolute; left: 50%; top: 44%; width: 1600px; height: 1600px;
    margin-left: -800px; margin-top: -800px; z-index: -1; pointer-events: none;
    background: repeating-conic-gradient(
      from 0deg,
      rgba(250, 204, 21, 0.19) 0deg 14deg,
      transparent 14deg 28deg
    );
    -webkit-mask-image: radial-gradient(circle, #000 18%, transparent 68%);
    mask-image: radial-gradient(circle, #000 18%, transparent 68%);
  }
  .cta-prefix { font-size: 62px; font-weight: 900; color: #ffffff; margin-bottom: 4px; }
  .cta-keyword-big {
    font-size: 132px; font-weight: 900; color: #facc15; line-height: 0.96;
    text-shadow: 0 0 48px rgba(250, 204, 21, 0.55);
    margin-bottom: 46px; letter-spacing: -0.02em;
  }
  .comment-sim {
    width: 900px; background: rgba(10, 12, 18, 0.92);
    border: 4px solid #facc15; border-radius: 999px;
    padding: 16px 20px 16px 34px;
    display: flex; align-items: center; justify-content: space-between;
    box-shadow: 0 0 40px rgba(250, 204, 21, 0.32);
    margin-bottom: 34px;
  }
  .comment-left { display: flex; align-items: center; gap: 14px; font-size: 42px; font-weight: 900; color: #ffffff; }
  .bolt-ico {
    width: 54px; height: 54px; border-radius: 50%; background: rgba(250, 204, 21, 0.2);
    border: 2px solid #facc15; display: inline-flex; align-items: center; justify-content: center;
    font-size: 28px;
  }
  .type-caret { color: #facc15; font-weight: 900; }
  .send-pill {
    position: relative; background: #facc15; color: #07070b;
    border-radius: 999px; padding: 16px 40px; font-size: 34px; font-weight: 900;
  }
  .send-ripple {
    position: absolute; left: 50%; top: 50%; width: 70px; height: 70px;
    margin-left: -35px; margin-top: -35px; border-radius: 50%;
    border: 5px solid #ffffff; opacity: 0; pointer-events: none;
  }
  .dm-card {
    width: 820px; background: rgba(10, 20, 32, 0.92);
    border: 3px solid #38bdf8; border-radius: 28px; padding: 30px 36px;
    box-shadow: 0 0 36px rgba(56, 189, 248, 0.25);
    opacity: 0;
  }
  .dm-title { font-size: 30px; font-weight: 900; color: #38bdf8; margin-bottom: 14px; }
  .dm-list { list-style: none; display: flex; flex-direction: column; gap: 10px; font-size: 28px; font-weight: 800; color: #f8fafc; }

  /* Rodapé: Avatar Pixel-Art sem caixinha (esquerda) + Legenda limpa branco/amarelo (direita) */
  #bottom-row {
    position: absolute; left: 48px; right: 48px; bottom: 258px;
    display: flex; align-items: center; gap: 26px; z-index: 70; pointer-events: none;
  }
  #pixel-avatar-wrap {
    width: 176px; height: 176px; flex-shrink: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
    filter: drop-shadow(0 12px 24px rgba(0, 0, 0, 0.75));
  }
  #cap-inline {
    flex: 1; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start;
    gap: 8px 22px; min-height: 120px;
  }
  .cap-w {
    display: inline-block; font-size: 52px; font-weight: 900; line-height: 1.12;
    color: #ffffff;
    text-shadow: 0 6px 18px rgba(0, 0, 0, 0.92), 0 3px 0 #050508;
    transform-origin: center center;
  }
</style>
</head>
<body>
  <div id="stage">
    <div id="grid-floor-wrap"><div id="grid-floor"></div></div>
    <div class="spark" id="sp-1" style="left:160px;top:420px;"></div>
    <div class="spark" id="sp-2" style="left:890px;top:560px;"></div>
    <div class="spark" id="sp-3" style="left:240px;top:1160px;"></div>
    <div class="spark" id="sp-4" style="left:820px;top:1280px;"></div>

    <div id="hud">
      <div class="hud-left">
        <div class="hud-brand"><span class="hud-star">✦</span><span>${topTag}</span></div>
        <div id="hud-cta-pill">${ctaBannerText}</div>
      </div>
      <div id="timer-wrap">
        <svg width="112" height="112" viewBox="0 0 112 112">
          <circle cx="56" cy="56" r="48" fill="rgba(10,10,16,0.82)" stroke="rgba(255,255,255,0.16)" stroke-width="7"/>
          <circle id="timer-ring" cx="56" cy="56" r="48" fill="none" stroke="#facc15" stroke-width="7" stroke-linecap="round" stroke-dasharray="301.59" stroke-dashoffset="0"/>
        </svg>
        <div id="timer-num">${Math.ceil(totalDur)}</div>
      </div>
    </div>

    <div id="seg-bar">${progressSegmentsHtml}</div>

    <div id="scenes-deck">${scenesHtml}</div>

    <div id="bottom-row">
      <div id="pixel-avatar-wrap">${pixelAvatarSvg}</div>
      <div id="cap-inline"></div>
    </div>
  </div>

<script>
  const DATA = ${payloadJson};
  const sceneEls = Array.from(document.querySelectorAll('.ba-scene'));
  const segEls = Array.from(document.querySelectorAll('.seg-item'));
  const gridFloor = document.getElementById('grid-floor');
  const timerRing = document.getElementById('timer-ring');
  const timerNum = document.getElementById('timer-num');
  const hudCtaPill = document.getElementById('hud-cta-pill');
  const capInline = document.getElementById('cap-inline');
  const pxHead = document.getElementById('px-head');
  const pxEyes = document.getElementById('px-eyes');
  const pxEyesBlink = document.getElementById('px-eyes-blink');
  const mClosed = document.getElementById('px-mouth-closed');
  const mMid = document.getElementById('px-mouth-mid');
  const mOpen = document.getElementById('px-mouth-open');

  function clamp01(x) { return Math.max(0, Math.min(1, x)); }

  // Solver Cubic-Bezier After Effects Speed Graphs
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

  const g02_smoothS = makeCubicBezier(0.76, 0.0, 0.24, 1.0);
  const g03_lateWhip = makeCubicBezier(0.70, 0.0, 0.84, 0.0);
  const g04_aePull = makeCubicBezier(0.16, 1.0, 0.30, 1.0);
  const g05_asymFlow = makeCubicBezier(0.22, 1.0, 0.36, 1.0);
  const g07_sharpPunch = makeCubicBezier(0.08, 0.96, 0.18, 1.0);
  const g11_overshoot = makeCubicBezier(0.18, 1.26, 0.32, 1.0);
  function g09_decelArc(x) { const t = clamp01(x); return 1 - (1 - t) * (1 - t); }
  function g10_expoBrake(x) { const t = clamp01(x); return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  function g17_springSettle(x) {
    const t = clamp01(x);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.exp(-6.5 * t) * Math.cos(10.5 * t);
  }
  function escapeJsHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  const RING_CIRC = 301.59;

  window.__setTime = function(t) {
    const total = Math.max(1, DATA.totalDurationSec);
    const prog = clamp01(t / total);

    // 1) Chão 3D deslizando continuamente para frente
    gridFloor.style.backgroundPosition = '0px ' + ((t * 58) % 92).toFixed(1) + 'px';

    // Partículas flutuando suavemente
    for (let s = 1; s <= 4; s++) {
      const sp = document.getElementById('sp-' + s);
      if (sp) {
        sp.style.transform = 'translate3d(' + (Math.sin(t * 1.1 + s) * 22).toFixed(1) + 'px,' + (Math.cos(t * 0.9 + s * 2) * 28).toFixed(1) + 'px,0)';
      }
    }

    // 2) Timer regressivo circular dourado (total -> 0)
    const remaining = Math.max(0, Math.ceil(total - t - 0.05));
    timerNum.textContent = String(remaining);
    timerRing.style.strokeDashoffset = (RING_CIRC * prog).toFixed(2);

    // Pílula de gancho no HUD visível nos primeiros 5 segundos
    if (hudCtaPill) {
      const pOp = t < 4.5 ? clamp01(t / 0.35) : clamp01((5.1 - t) / 0.6);
      hudCtaPill.style.opacity = pOp.toFixed(3);
      hudCtaPill.style.transform = 'translateY(' + ((1 - pOp) * -10).toFixed(1) + 'px)';
    }

    // 3) Cena ativa + barra segmentada dourada
    const sceneDur = DATA.sceneDur;
    const sceneIdx = Math.max(0, Math.min(sceneEls.length - 1, Math.floor(t / sceneDur)));
    const localT = t - sceneIdx * sceneDur;
    const timeLeft = sceneDur - localT;

    segEls.forEach((seg, si) => {
      if (si <= sceneIdx) seg.classList.add('lit');
      else seg.classList.remove('lit');
    });

    // 4) Transição Carrossel Horizontal 3D entre cenas (igual @zeusporai!)
    const transDur = 0.44;
    sceneEls.forEach((el, idx) => {
      const isCurr = idx === sceneIdx;
      const isPrevExiting = idx === sceneIdx - 1 && localT < transDur;

      if (!isCurr && !isPrevExiting) {
        el.style.display = 'none';
        el.style.opacity = '0';
        return;
      }

      el.style.display = 'flex';
      if (isPrevExiting) {
        const ep = g03_lateWhip(localT / transDur);
        const tx = -ep * 1120;
        const ry = ep * 22;
        el.style.opacity = clamp01(1 - ep * 1.15).toFixed(3);
        el.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,0,0) rotateY(' + ry.toFixed(1) + 'deg) scale(' + (1 - ep * 0.08).toFixed(4) + ')';
      } else {
        const ip = idx === 0 ? g04_aePull(localT / 0.48) : g04_aePull(localT / transDur);
        const tx = idx === 0 ? 0 : (1 - ip) * 1080;
        const ty = idx === 0 ? (1 - ip) * 44 : 0;
        const ry = idx === 0 ? 0 : (1 - ip) * -18;
        el.style.opacity = clamp01(g10_expoBrake(localT / 0.24)).toFixed(3);
        el.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) rotateY(' + ry.toFixed(1) + 'deg) scale(' + (0.94 + 0.06 * ip).toFixed(4) + ')';
      }
    });

    // 5) Micro-animações internas de cada cena
    if (sceneIdx === 0) {
      const ring = document.getElementById('ring-0');
      if (ring) ring.style.transform = 'scale(' + (0.94 + Math.sin(t * 2.6) * 0.06).toFixed(4) + ')';

      const counter = document.getElementById('hook-counter');
      if (counter) {
        const target = Number(counter.getAttribute('data-target') || 881);
        const cp = g09_decelArc((localT - 0.35) / 2.2);
        counter.textContent = String(Math.round(target * cp));
      }
      const hLine = document.getElementById('hook-line');
      if (hLine) {
        const lp = g04_aePull((localT - 0.35) / 1.9);
        hLine.setAttribute('stroke-dashoffset', (340 * (1 - lp)).toFixed(1));
      }
      const hDot = document.getElementById('hook-dot');
      if (hDot) hDot.setAttribute('opacity', localT > 1.8 ? '1' : '0');

      ['pop-0-1', 'pop-0-2', 'pop-0-3'].forEach((pid, pi) => {
        const el = document.getElementById(pid);
        if (!el) return;
        const pt = (localT - (0.65 + pi * 0.55)) / 0.9;
        if (pt >= 0 && pt <= 1) {
          el.style.opacity = Math.sin(pt * Math.PI).toFixed(3);
          el.style.transform = 'translateY(' + (-pt * 65).toFixed(1) + 'px) scale(' + (0.85 + 0.25 * g11_overshoot(pt * 2)).toFixed(3) + ')';
        } else {
          el.style.opacity = '0';
        }
      });

      const stamp0 = document.getElementById('stamp-0');
      if (stamp0) {
        const sp = g07_sharpPunch((localT - 0.55) / 0.32);
        stamp0.style.opacity = clamp01((localT - 0.55) / 0.12).toFixed(3);
        stamp0.style.transform = 'scale(' + (1.35 - 0.35 * sp).toFixed(3) + ') rotate(-5deg)';
      }
    }

    if (sceneIdx === 1) {
      const scan = document.getElementById('scan-1');
      if (scan) {
        const sp = clamp01((localT - 0.5) / 1.8);
        scan.style.opacity = localT >= 0.5 && localT <= 2.5 ? '0.95' : '0';
        scan.style.transform = 'translateY(' + (sp * 340).toFixed(1) + 'px)';
      }
      const fill = document.getElementById('wow-fill-1');
      if (fill) fill.style.width = (g09_decelArc((localT - 0.35) / 1.5) * 100).toFixed(1) + '%';
      const done1 = document.getElementById('done-1');
      if (done1) {
        const dp = g11_overshoot((localT - 1.35) / 0.45);
        done1.style.opacity = clamp01((localT - 1.35) / 0.16).toFixed(3);
        done1.style.transform = 'scale(' + (0.72 + 0.28 * dp).toFixed(3) + ')';
      }
    }

    if (sceneIdx === 2) {
      [0, 1, 2].forEach((ci) => {
        const row = document.getElementById('chk-2-' + ci);
        if (row) {
          const on = localT >= 0.45 + ci * 0.52;
          row.style.opacity = on ? '1' : '0.32';
          row.style.borderLeft = on ? '5px solid #22c55e' : '5px solid transparent';
        }
      });
      const cur2 = document.getElementById('cur-2');
      const ikeaBanner = document.getElementById('ikea-banner');
      if (cur2) {
        const clickT = 1.65;
        const mp = g02_smoothS((localT - 0.85) / 0.75);
        const arcY = -Math.sin(mp * Math.PI) * 34;
        cur2.style.opacity = clamp01((localT - 0.85) / 0.18).toFixed(3);
        cur2.style.transform =
          'translate3d(' + ((1 - mp) * 140 - 150).toFixed(1) + 'px,' + ((1 - mp) * 120 - 105 + arcY).toFixed(1) + 'px,0) scale(' + (localT >= clickT && localT < clickT + 0.14 ? 0.84 : 1) + ')';
        if (ikeaBanner && localT >= clickT) {
          ikeaBanner.style.background = '#facc15';
        }
        ['heart-1', 'heart-2'].forEach((hid, hi) => {
          const h = document.getElementById(hid);
          if (!h) return;
          const ht = (localT - (clickT + hi * 0.18)) / 1.1;
          if (ht >= 0 && ht <= 1) {
            h.style.opacity = Math.sin(ht * Math.PI).toFixed(3);
            h.style.transform = 'translateY(' + (-ht * 70).toFixed(1) + 'px) scale(' + (0.8 + ht * 0.4).toFixed(2) + ')';
          } else {
            h.style.opacity = '0';
          }
        });
      }
    }

    if (sceneIdx === 3) {
      const barA = document.getElementById('bar-3-a');
      const barB = document.getElementById('bar-3-b');
      if (barA) barA.style.height = (g09_decelArc((localT - 0.35) / 1.0) * 58).toFixed(1) + '%';
      if (barB) barB.style.height = (g09_decelArc((localT - 0.55) / 1.0) * 96).toFixed(1) + '%';
      const stamp3 = document.getElementById('stamp-3');
      if (stamp3) {
        const sp = g07_sharpPunch((localT - 0.5) / 0.28);
        stamp3.style.opacity = clamp01((localT - 0.5) / 0.12).toFixed(3);
        stamp3.style.transform = 'scale(' + (1.45 - 0.45 * sp).toFixed(3) + ') rotate(-7deg)';
      }
      const call3 = document.getElementById('callout-3');
      if (call3) {
        const cp = g17_springSettle((localT - 1.15) / 0.55);
        call3.style.opacity = clamp01((localT - 1.15) / 0.18).toFixed(3);
        call3.style.transform = 'scale(' + (0.72 + 0.28 * cp).toFixed(3) + ')';
      }
    }

    if (sceneIdx === 4) {
      const cur4 = document.getElementById('cur-4');
      const btn4 = document.getElementById('mini-btn-4');
      if (cur4 && btn4) {
        const clickT = 1.65;
        const mp = g02_smoothS((localT - 0.85) / 0.75);
        const arcY = -Math.sin(mp * Math.PI) * 30;
        cur4.style.opacity = clamp01((localT - 0.85) / 0.18).toFixed(3);
        cur4.style.transform = 'translate3d(' + ((1 - mp) * 140).toFixed(1) + 'px,' + ((1 - mp) * 110 + arcY).toFixed(1) + 'px,0)';
        if (localT >= clickT && localT < clickT + 0.14) {
          btn4.style.transform = 'scale(0.93)';
        } else if (localT >= clickT + 0.14) {
          const rb = g17_springSettle((localT - (clickT + 0.14)) / 0.45);
          btn4.style.transform = 'scale(' + (0.93 + 0.07 * rb).toFixed(4) + ')';
        }
      }
    }

    if (sceneIdx === sceneEls.length - 1) {
      const sun = document.getElementById('cta-sunburst');
      if (sun) sun.style.transform = 'rotate(' + (t * 14).toFixed(1) + 'deg)';

      // Digitação letra por letra da palavra-chave na barra amarela
      const typedEl = document.getElementById('typed-kw');
      const caretEl = document.getElementById('type-caret');
      const kw = DATA.ctaKeyword || 'QUERO';
      const typeProg = clamp01((localT - 0.35) / 1.05);
      const chars = Math.round(kw.length * typeProg);
      if (typedEl) typedEl.textContent = kw.slice(0, chars);
      if (caretEl) caretEl.style.opacity = Math.floor(t * 4) % 2 === 0 ? '1' : '0';

      // Cursor clica em Enviar -> ripple -> abre card "Chegou no seu direct"
      const cStart = 1.15;
      const clickT = cStart + 0.78 + 0.08;
      const curCta = document.getElementById('cur-cta');
      const sendPill = document.getElementById('send-pill');
      const sendRipple = document.getElementById('send-ripple');
      const dmCard = document.getElementById('dm-card');

      if (curCta) {
        const mp = g02_smoothS((localT - cStart) / 0.78);
        const arcY = -Math.sin(mp * Math.PI) * 32;
        curCta.style.opacity = clamp01((localT - cStart) / 0.18).toFixed(3);
        curCta.style.transform = 'translate3d(' + ((1 - mp) * 160).toFixed(1) + 'px,' + ((1 - mp) * 120 + arcY).toFixed(1) + 'px,0) scale(' + (localT >= clickT && localT < clickT + 0.12 ? 0.84 : 1) + ')';
      }
      if (sendPill) {
        if (localT >= clickT && localT < clickT + 0.11) {
          sendPill.style.transform = 'scale(0.92)';
        } else if (localT >= clickT + 0.11) {
          const rb = g17_springSettle((localT - (clickT + 0.11)) / 0.5);
          sendPill.style.transform = 'scale(' + (0.92 + 0.08 * rb).toFixed(4) + ')';
        }
      }
      if (sendRipple) {
        if (localT >= clickT + 0.02 && localT <= clickT + 0.65) {
          const rp = g10_expoBrake((localT - (clickT + 0.02)) / 0.63);
          sendRipple.style.opacity = ((1 - rp) * 0.9).toFixed(3);
          sendRipple.style.transform = 'scale(' + (0.4 + rp * 3.8).toFixed(3) + ')';
        } else {
          sendRipple.style.opacity = '0';
        }
      }
      if (dmCard) {
        const dp = g17_springSettle((localT - (clickT + 0.18)) / 0.65);
        const dop = clamp01((localT - (clickT + 0.18)) / 0.2);
        dmCard.style.opacity = dop.toFixed(3);
        dmCard.style.transform = 'translateY(' + ((1 - dp) * 44).toFixed(1) + 'px) scale(' + (0.92 + 0.08 * dp).toFixed(4) + ')';
      }
    }

    // 6) Avatar Pixel-Art articulado: boca sincronizada com fala + piscada + movimento de cabeça!
    const speakingWord = DATA.words.find((w) => t >= w.start - 0.02 && t <= w.end + 0.02);
    const isSpeaking = Boolean(speakingWord);
    const mouthPhase = isSpeaking ? Math.floor(t * 14) % 3 : 0;
    if (mClosed) mClosed.setAttribute('opacity', mouthPhase === 0 ? '1' : '0');
    if (mMid) mMid.setAttribute('opacity', mouthPhase === 1 ? '1' : '0');
    if (mOpen) mOpen.setAttribute('opacity', mouthPhase === 2 ? '1' : '0');

    const isBlinking = (t % 3.1) > 2.97;
    if (pxEyes) pxEyes.setAttribute('opacity', isBlinking ? '0' : '1');
    if (pxEyesBlink) pxEyesBlink.setAttribute('opacity', isBlinking ? '1' : '0');
    if (pxHead) {
      const nod = isSpeaking ? Math.sin(t * 6.5) * 2.2 : Math.sin(t * 1.8) * 1.0;
      pxHead.style.transform = 'rotate(' + nod.toFixed(2) + 'deg)';
    }

    // 7) Legendas limpas branco + amarelo elétrico (#facc15) à direita do avatar
    const activeChunk = DATA.captions.find((c) => t >= c.start - 0.05 && t <= c.end + 0.10);
    if (activeChunk && activeChunk.words.length > 0) {
      const chunkIn = g05_asymFlow((t - (activeChunk.start - 0.05)) / 0.16);
      const chunkOut = clamp01((activeChunk.end + 0.10 - t) / 0.09);
      capInline.style.opacity = Math.min(clamp01(chunkIn * 1.4), chunkOut).toFixed(3);
      capInline.style.transform = 'translateY(' + ((1 - chunkIn) * 12).toFixed(1) + 'px)';

      capInline.innerHTML = activeChunk.words
        .map((w) => {
          const isActive = t >= w.start - 0.03 && t <= w.end + 0.06;
          if (!isActive) return '<span class="cap-w">' + escapeJsHtml(w.word) + '</span>';
          const wp = g11_overshoot((t - (w.start - 0.03)) / 0.14);
          const sc = 1.0 + 0.065 * wp;
          return '<span class="cap-w" style="color:#facc15;transform:scale(' + sc.toFixed(3) + ');">' + escapeJsHtml(w.word) + '</span>';
        })
        .join('');
    } else {
      capInline.style.opacity = '0';
      capInline.innerHTML = '';
    }
  };

  window.__setTime(0);
</script>
</body>
</html>`;
}
