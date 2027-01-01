import { GoogleGenAI } from "@google/genai";
import { logger } from "@/lib/logger";
import { validateAndResolveCandidateUrl } from "@/modules/affiliate/url-validator";
import type {
    ViralSceneSpec,
    ViralVideoBrandConfig,
    ViralVideoCustomStyle,
    ViralVideoDurationTarget,
    ViralVideoMode,
    ViralVideoScript,
} from "./types";

export interface FetchedProductPreview {
    title: string;
    imageBase64: string | null;
    imageUrl: string | null;
    priceText: string | null;
    platform: "mercadolivre" | "shopee" | "other";
    canonicalUrl: string;
}

/**
 * Busca automaticamente título, foto real e preço (quando disponível) a partir de um link do
 * Mercado Livre, Shopee ou página de produto.
 */
export async function fetchProductMetadataForVideo(rawUrl: string): Promise<FetchedProductPreview | null> {
    const cleanUrl = (rawUrl || "").trim();
    if (!cleanUrl) return null;

    try {
        const validation = await validateAndResolveCandidateUrl(cleanUrl);
        let title = "";
        let imageUrl: string | null = validation.hintImageUrl || null;
        let priceText: string | null = null;
        const canonicalUrl = validation.canonicalProductUrl || cleanUrl;
        const platform =
            validation.platform === "mercadolivre" || validation.platform === "shopee"
                ? validation.platform
                : "other";

        // Tenta extrair og:title, og:image e preço do HTML da página (com timeout curto)
        try {
            const pageRes = await fetch(canonicalUrl, {
                headers: {
                    "User-Agent":
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
                    Accept: "text/html,application/xhtml+xml",
                    "Accept-Language": "pt-BR,pt;q=0.9",
                },
                redirect: "follow",
                signal: AbortSignal.timeout(10_000),
            });
            if (pageRes.ok) {
                const html = (await pageRes.text()).slice(0, 180_000);
                const ogTitle =
                    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
                    html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
                    "";
                if (ogTitle) {
                    title = ogTitle
                        .replace(/\s*[-|–]\s*(Mercado Livre|Shopee).*$/i, "")
                        .replace(/&amp;/g, "&")
                        .replace(/&#x27;|&apos;/g, "'")
                        .replace(/&quot;/g, '"')
                        .trim();
                }

                if (!imageUrl) {
                    const ogImg =
                        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
                        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
                        null;
                    if (ogImg && ogImg.startsWith("http")) {
                        imageUrl = ogImg.replace(/&amp;/g, "&");
                    }
                }

                const priceMatch =
                    html.match(/"price"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/i) ||
                    html.match(/itemprop=["']price["'][^>]+content=["'](\d+(?:[.,]\d{1,2})?)["']/i);
                if (priceMatch?.[1]) {
                    const numeric = Number(priceMatch[1].replace(",", "."));
                    if (Number.isFinite(numeric) && numeric > 0 && numeric < 100_000) {
                        priceText = `R$ ${numeric.toFixed(2).replace(".", ",")}`;
                    }
                }
            }
        } catch {
            // segue com o que já temos
        }

        // Se tivermos imageUrl, baixa e converte em data URL base64 para embutir no vídeo
        let imageBase64: string | null = null;
        if (imageUrl) {
            try {
                const imgRes = await fetch(imageUrl, {
                    headers: {
                        "User-Agent": "Mozilla/5.0",
                        Accept: "image/*,*/*;q=0.8",
                    },
                    signal: AbortSignal.timeout(10_000),
                });
                if (imgRes.ok) {
                    const contentType = (imgRes.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
                    if (contentType.startsWith("image/")) {
                        const buf = Buffer.from(await imgRes.arrayBuffer());
                        if (buf.length > 500 && buf.length < 12 * 1024 * 1024) {
                            imageBase64 = `data:${contentType};base64,${buf.toString("base64")}`;
                        }
                    }
                }
            } catch {
                // segue sem imagem embutida
            }
        }

        return {
            title: title || "Produto em Oferta",
            imageBase64,
            imageUrl,
            priceText,
            platform,
            canonicalUrl,
        };
    } catch (err: any) {
        logger.warn("ViralVideo", `Falha ao extrair metadados do produto: ${err?.message || err}`);
        return null;
    }
}

function buildFallbackScript(params: {
    topicOrAngle: string;
    productTitle?: string | null;
    priceText?: string | null;
    discountText?: string | null;
    brand: ViralVideoBrandConfig;
    durationTarget: ViralVideoDurationTarget;
}): ViralVideoScript {
    const subject = (params.productTitle || params.topicOrAngle || "Oferta Imperdível").trim();
    const shortTitle = subject.slice(0, 60);
    const price = (params.priceText || "").trim();
    const discount = (params.discountText || "").trim();
    const cta = (params.brand.ctaText || "Link no Status →").trim();
    const isLong = params.durationTarget >= 55;

    const priceSentence = price
        ? `E o melhor: hoje ele está saindo por apenas ${price}${discount ? `, com ${discount}` : ""}.`
        : "E hoje está com uma condição especial que vale muito a pena conferir.";

    const narration = isLong
        ? `Você já parou para pensar em quanto tempo e dinheiro perde todos os dias sem resolver isso? Muita gente passa por esse problema em casa e acaba gastando muito mais do que precisava. A solução prática que está bombando agora é o ${shortTitle}. Ele foi feito para facilitar a sua rotina de verdade, com praticidade imediata, excelente acabamento e ótimo custo-benefício. Quem já comprou destaca a facilidade de usar no dia a dia e a diferença já nos primeiros minutos. ${priceSentence} Se você estava esperando o momento certo para garantir o seu com segurança e entrega rápida, a hora é agora. ${cta}!`
        : `Você ainda sofre com isso no dia a dia? Olha a solução que está viralizando agora: ${shortTitle}. Prático, eficiente e pensado para resolver seu problema em segundos sem complicação. ${priceSentence} Não deixa passar porque o estoque promocional acaba rápido. ${cta}!`;

    const scenes: ViralSceneSpec[] = [
        {
            index: 1,
            stepLabel: "01 / 06",
            badge: "ATENÇÃO",
            headline: "Pare de perder tempo!",
            subtext: params.topicOrAngle.slice(0, 72) || "Veja a solução que está bombando hoje",
            metric: "NOVO",
            metricLabel: "Em alta agora",
            visualType: "hook",
            sfx: "impact",
        },
        {
            index: 2,
            stepLabel: "02 / 06",
            badge: "O DESTAQUE",
            headline: shortTitle.slice(0, 42),
            subtext: "Praticidade real no seu dia a dia sem complicação",
            metric: discount || "TOP 1",
            metricLabel: "Mais procurado",
            visualType: "product",
            sfx: "whoosh",
        },
        {
            index: 3,
            stepLabel: "03 / 06",
            badge: "BENEFÍCIOS",
            headline: "Por que vale a pena?",
            subtext: "Três motivos que fazem toda diferença na prática",
            bullets: ["Fácil de usar no dia a dia", "Ótimo custo-benefício", "Qualidade aprovada"],
            visualType: "bullets",
            sfx: "pop",
        },
        {
            index: 4,
            stepLabel: "04 / 06",
            badge: "DESEMPENHO",
            headline: "Eficiência comprovada",
            subtext: "Economia de tempo e resultado imediato",
            metric: "98%",
            metricLabel: "Aprovação dos clientes",
            bullets: ["Praticidade", "Durabilidade", "Economia"],
            visualType: "gauges",
            sfx: "ping",
        },
        {
            index: 5,
            stepLabel: "05 / 06",
            badge: "CONDIÇÃO ESPECIAL",
            headline: price ? `Por apenas ${price}` : "Oferta por tempo limitado",
            subtext: discount ? `Economize ${discount} garantindo hoje` : "Estoque promocional sujeito a alteração",
            metric: price || "OFERTA",
            metricLabel: discount || "Melhor momento",
            visualType: "radar",
            sfx: "whoosh",
        },
        {
            index: 6,
            stepLabel: "06 / 06",
            badge: "GARANTA AGORA ✓",
            headline: cta,
            subtext: params.brand.ctaSubtext || "Clique no link e aproveite antes de acabar",
            metric: price || "APROVEITE",
            metricLabel: "Entrega rápida",
            visualType: "cta",
            sfx: "click",
        },
    ];

    const caption = `🔥 ${shortTitle}${price ? ` por apenas ${price}` : ""}${discount ? ` (${discount})` : ""}! Confira no vídeo e garanta o seu antes de acabar! 👇`;

    return {
        title: shortTitle,
        narration,
        caption,
        scenes,
    };
}

function normalizeScriptJson(raw: any, fallback: ViralVideoScript): ViralVideoScript {
    if (!raw || typeof raw !== "object") return fallback;
    const title = String(raw.title || fallback.title).trim().slice(0, 90);
    const narration = String(raw.narration || "").trim();
    const caption = String(raw.caption || fallback.caption).trim().slice(0, 320);

    if (narration.split(/\s+/).length < 30) {
        return fallback;
    }

    const validVisuals = new Set(["hook", "product", "bullets", "gauges", "radar", "conveyor", "cta"]);
    const validSfx = new Set(["impact", "whoosh", "pop", "ping", "click"]);
    const defaultVisualOrder: ViralSceneSpec["visualType"][] = [
        "hook",
        "product",
        "bullets",
        "gauges",
        "radar",
        "cta",
    ];
    const defaultSfxOrder: ViralSceneSpec["sfx"][] = ["impact", "whoosh", "pop", "ping", "whoosh", "click"];

    const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
    const scenes: ViralSceneSpec[] = [];
    for (let i = 0; i < 6; i++) {
        const s = rawScenes[i] || fallback.scenes[i];
        const fb = fallback.scenes[i];
        const vt = validVisuals.has(s?.visualType) ? s.visualType : defaultVisualOrder[i];
        const sfx = validSfx.has(s?.sfx) ? s.sfx : defaultSfxOrder[i];
        const bullets = Array.isArray(s?.bullets)
            ? s.bullets.map((b: any) => String(b || "").trim()).filter(Boolean).slice(0, 3)
            : fb.bullets;

        scenes.push({
            index: i + 1,
            stepLabel: `0${i + 1} / 06`,
            badge: String(s?.badge || fb.badge).trim().slice(0, 28),
            headline: String(s?.headline || fb.headline).trim().slice(0, 56),
            subtext: String(s?.subtext || fb.subtext).trim().slice(0, 105),
            metric: s?.metric ? String(s.metric).trim().slice(0, 24) : fb.metric,
            metricLabel: s?.metricLabel ? String(s.metricLabel).trim().slice(0, 36) : fb.metricLabel,
            bullets,
            visualType: i === 5 ? "cta" : vt,
            sfx,
            beforeTitle: s?.beforeTitle ? String(s.beforeTitle).trim().slice(0, 34) : undefined,
            beforeMetric: s?.beforeMetric ? String(s.beforeMetric).trim().slice(0, 24) : undefined,
            beforeStamp: s?.beforeStamp ? String(s.beforeStamp).trim().slice(0, 22) : undefined,
            afterTitle: s?.afterTitle ? String(s.afterTitle).trim().slice(0, 34) : undefined,
            afterMetric: s?.afterMetric ? String(s.afterMetric).trim().slice(0, 24) : undefined,
            afterBadge: s?.afterBadge ? String(s.afterBadge).trim().slice(0, 26) : undefined,
        });
    }

    return { title, narration, caption, scenes };
}

function extractJsonObject(text: string): any {
    const cleaned = text.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first === -1 || last === -1 || last <= first) return null;
    try {
        return JSON.parse(cleaned.slice(first, last + 1));
    } catch {
        return null;
    }
}

export async function generateViralVideoScript(params: {
    mode: ViralVideoMode;
    durationTarget: ViralVideoDurationTarget;
    topicOrAngle: string;
    productTitle?: string | null;
    priceText?: string | null;
    discountText?: string | null;
    brand: ViralVideoBrandConfig;
    customStyle?: ViralVideoCustomStyle | null;
    geminiApiKey?: string | null;
    groqApiKey?: string | null;
    openRouterApiKey?: string | null;
}): Promise<ViralVideoScript> {
    const fallback = buildFallbackScript(params);
    const wordRange = params.durationTarget >= 55 ? "155 a 185 palavras" : "95 a 120 palavras";
    const isProduct = Boolean(params.productTitle || params.priceText);
    const cs = params.customStyle;
    const styleDnaBlock = cs
        ? `\nESTILO CLONADO ATIVO ("${cs.name}") — REPRODUZA ESTE ESTILO COM FIDELIDADE:
- Tom e energia da narração: ${cs.narrationTone}
- Ritmo de fala alvo: ~${cs.pacingWpm} palavras/minuto
- Padrão de gancho (primeiros 3s): ${cs.hookPattern}
- Expressões / bordões característicos para usar naturalmente no texto: ${cs.signatureExpressions.join(", ")}
- Estilo de chamada para ação (CTA): ${cs.ctaStyle}`
        : "";

    const beforeAfterInstruction =
        params.mode === "before-after"
            ? `\nMODO "ANTES VS DEPOIS DARK PRO" ATIVO:
Para CADA uma das 6 cenas, inclua também os campos de contraste visual:
- "beforeTitle": título curto do lado ruim/ANTES (ex: "Sem automação", "Preço comum")
- "beforeMetric": número/estado ruim (ex: "0 vendas", "R$ 348", "0 de 5")
- "beforeStamp": carimbo vermelho curto de impacto (ex: "CARO?", "NINGUÉM VIU", "PERDEU TEMPO")
- "afterTitle": título curto do lado bom/DEPOIS (ex: "Com MarcFlow", "Oferta Hoje")
- "afterMetric": número/resultado forte (ex: "881", "R$ 49/mês", "5 de 5")
- "afterBadge": selo verde/amarelo curto vencedor (ex: "+1 VENDA", "ECONOMIA REAL", "✓ PRONTO")`
            : "";

    const systemPrompt = `Você é um roteirista especialista em vídeos curtos virais 9:16 (Reels, TikTok e WhatsApp Status) no estilo Infinite Canvas / World-Pan / Antes vs Depois Dark Pro em Português do Brasil.
REGRAS ESTRITAS:
1. Retorne APENAS um JSON válido (sem markdown, sem comentários) no formato exato solicitado.
2. A narração ("narration") deve ter entre ${wordRange}, em PT-BR natural, conversacional, sem emojis e sem links, ritmo envolvente.
3. Comece com um GANCHO FORTE nos primeiros 3 segundos (uma dor real, curiosidade ou alerta).
4. ${params.priceText ? `OBRIGATÓRIO: fale o preço "${params.priceText}" na narração de forma natural (e destaque no card da cena 5 e cena 6).` : "Foque em benefícios práticos e desejáveis."}
5. ${params.discountText ? `Destaque também o desconto "${params.discountText}".` : ""}
6. Termine a narração com uma chamada direta para "${params.brand.ctaText}".
7. Crie EXATAMENTE 6 cenas ("scenes") que acompanham a ordem da narração, com headlines bem curtos (3 a 6 palavras) que ficam lindos na tela do celular.${beforeAfterInstruction}${styleDnaBlock}`;

    const userPrompt = `Crie o roteiro JSON para um vídeo viral (${params.mode}, duração alvo ${params.durationTarget}s):
- Tipo: ${isProduct ? "Vídeo de venda de produto / afiliado" : "Vídeo informativo / viral"}
- Produto / Tema: ${params.productTitle || params.topicOrAngle}
- Ângulo / Contexto do usuário: ${params.topicOrAngle}
- Preço: ${params.priceText || "não informado"}
- Desconto / Condição: ${params.discountText || "não informado"}
- CTA final: ${params.brand.ctaText}

Formato JSON exato:
{
  "title": "Título curto (até 55 chars)",
  "narration": "Texto falado completo em PT-BR (${wordRange}, sem emojis, sem asteriscos)",
  "caption": "Legenda curta persuasiva com 2 emojis para WhatsApp Status/Reels (sem URL)",
  "scenes": [
    {
      "badge": "SELO CURTO (ex: O PROBLEMA)",
      "headline": "Título curto (3-6 palavras)",
      "subtext": "Complemento curto (até 12 palavras)",
      "metric": "Número ou destaque curto (ex: 98% ou R$ 57,97)",
      "metricLabel": "Legenda do destaque",
      "bullets": ["Ponto 1 curto", "Ponto 2 curto", "Ponto 3 curto"],
      "visualType": "hook|product|bullets|gauges|radar|conveyor|cta",
      "sfx": "impact|whoosh|pop|ping|click"
    }
  ]
}
Garanta que "scenes" tenha exatamente 6 itens, com cena 1 = "hook", cena 2 = "${isProduct ? "product" : "bullets"}", cena 6 = "cta".`;

    // 1. Tenta Groq Llama 3.3 70B (ultrarrápido e gratuito)
    const groqKey = (params.groqApiKey || process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
        try {
            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${groqKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    model: "llama-3.3-70b-versatile",
                    temperature: 0.7,
                    response_format: { type: "json_object" },
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userPrompt },
                    ],
                }),
                signal: AbortSignal.timeout(25_000),
            });
            if (res.ok) {
                const data = await res.json();
                const content = data?.choices?.[0]?.message?.content || "";
                const parsed = extractJsonObject(content);
                if (parsed) {
                    logger.info("ViralVideo", "Roteiro viral gerado via Groq Llama 3.3 70B");
                    return normalizeScriptJson(parsed, fallback);
                }
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Groq roteiro falhou: ${err?.message?.slice(0, 80)}`);
        }
    }

    // 2. Tenta Gemini Flash
    const geminiKey = (params.geminiApiKey || process.env.GEMINI_API_KEY || "").trim();
    if (geminiKey && !geminiKey.startsWith("sk-")) {
        try {
            const ai = new GoogleGenAI({ apiKey: geminiKey });
            const res = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: `${systemPrompt}\n\n${userPrompt}`,
                config: { responseMimeType: "application/json" },
            });
            const parsed = extractJsonObject(res.text || "");
            if (parsed) {
                logger.info("ViralVideo", "Roteiro viral gerado via Gemini 2.5 Flash");
                return normalizeScriptJson(parsed, fallback);
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `Gemini roteiro falhou: ${err?.message?.slice(0, 80)}`);
        }
    }

    // 3. Tenta OpenRouter
    const orKey = (params.openRouterApiKey || process.env.OPENROUTER_API_KEY || "").trim();
    if (orKey) {
        try {
            const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${orKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    model: "google/gemini-2.5-flash-lite",
                    temperature: 0.7,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userPrompt },
                    ],
                }),
                signal: AbortSignal.timeout(25_000),
            });
            if (res.ok) {
                const data = await res.json();
                const content = data?.choices?.[0]?.message?.content || "";
                const parsed = extractJsonObject(content);
                if (parsed) {
                    logger.info("ViralVideo", "Roteiro viral gerado via OpenRouter");
                    return normalizeScriptJson(parsed, fallback);
                }
            }
        } catch (err: any) {
            logger.warn("ViralVideo", `OpenRouter roteiro falhou: ${err?.message?.slice(0, 80)}`);
        }
    }

    logger.info("ViralVideo", "Usando roteiro estruturado padrão (fallback local)");
    return fallback;
}
