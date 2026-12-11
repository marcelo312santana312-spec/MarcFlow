import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { applyDiscountCents, formatBRL, formatBrDate, isProductInStock } from "./dates";
import { logger } from "@/lib/logger";
import { decryptNullableSecret } from "@/lib/crypto-secrets";

export interface CelebrationQuestion {
    id: string;
    label: string;
    type: "text" | "select" | "multiselect";
    options?: string[];
    required?: boolean;
    placeholder?: string;
}

export interface ProductCandidate {
    id: string;
    name: string;
    description: string | null;
    priceCents: number;
    pixKey: string | null;
    imageUrl: string | null;
    affiliateUrl?: string | null;
    category: string | null;
    stockQty: number | null;
}

export interface CelebrationAnalysisInput {
    ownerId: string;
    whatsappSessionId?: string | null;
    customerName: string;
    occasionLabel: string;
    eventDay: number;
    eventMonth: number;
    eventYear?: number | null;
    daysBefore: number;
    stepDaysBefore?: number;
    maxProducts?: number;
    aiEnabled?: boolean;
    aiPromptHint?: string | null;
    messageTemplate?: string | null;
    discountPercent?: number | null;
    couponCode?: string | null;
    productCategories?: string[] | null;
    questions: CelebrationQuestion[];
    answers: Record<string, string | string[]>;
    // Optional pre-loaded products (e.g. unit tests)
    productsOverride?: ProductCandidate[];
    apiKeyOverride?: string | null;
}

export interface CelebrationAnalysisResult {
    usedAi: boolean;
    aiSummary: string;
    recommendedProducts: ProductCandidate[];
    recommendedProductIds: string[];
    introMessage: string;
}

function renderFallbackTemplate(
    template: string | null | undefined,
    vars: {
        nome: string;
        ocasiao: string;
        data: string;
        dias: number;
        cupom: string;
        desconto: number;
        produtosResumo: string;
    }
): string {
    let defaultText: string;
    if (vars.dias <= 0) {
        defaultText = vars.cupom
            ? `🎂 Parabéns, {{nome}}! Hoje é o seu {{ocasiao}} ({{data}})! Desejamos um dia incrível — e seu cupom especial *{{cupom}}* (${vars.desconto}% OFF) ainda está ativo hoje para você garantir seu presente:`
            : `🎂 Parabéns, {{nome}}! Hoje é o seu {{ocasiao}} ({{data}})! Desejamos um dia incrível e preparamos essas sugestões especiais do nosso estoque:`;
    } else if (vars.dias <= 3) {
        defaultText = vars.cupom
            ? `⏰ Oi {{nome}}, faltam só {{dias}} dias para o seu {{ocasiao}} ({{data}})! Passando para lembrar do seu cupom *{{cupom}}* (${vars.desconto}% OFF) nos itens abaixo:`
            : `⏰ Oi {{nome}}, faltam apenas {{dias}} dias para o seu {{ocasiao}} ({{data}})! Ainda dá tempo de escolher o item ideal do nosso estoque:`;
    } else {
        defaultText = vars.cupom
            ? `Olá {{nome}}! 🎉 Faltam {{dias}} dias para o seu {{ocasiao}} ({{data}}) e liberamos o cupom *{{cupom}}* (${vars.desconto}% OFF) nos itens do estoque selecionados para você:`
            : `Olá {{nome}}! 🎉 Faltam {{dias}} dias para o seu {{ocasiao}} ({{data}}) e separamos ofertas especiais do nosso estoque que combinam com você:`;
    }

    const base = template?.trim() && vars.dias > 3 ? template.trim() : defaultText;

    return base
        .replace(/\{\{\s*nome\s*\}\}/gi, vars.nome)
        .replace(/\{\{\s*ocasiao\s*\}\}/gi, vars.ocasiao)
        .replace(/\{\{\s*data\s*\}\}/gi, vars.data)
        .replace(/\{\{\s*dias\s*\}\}/gi, String(vars.dias))
        .replace(/\{\{\s*cupom\s*\}\}/gi, vars.cupom)
        .replace(/\{\{\s*desconto\s*\}\}/gi, String(vars.desconto))
        .replace(/\{\{\s*produtos\s*\}\}/gi, vars.produtosResumo);
}

function tokenize(text: string): string[] {
    return text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 3);
}

function extractBudgetCentsHint(answersText: string): number | null {
    const matches = [...answersText.matchAll(/(?:r\$\s*|ate\s*|até\s*|max(?:imo)?\s*)(\d{2,5})(?:[.,](\d{2}))?/gi)];
    if (matches.length === 0) return null;
    const nums = matches
        .map((m) => Number(m[1]) * 100 + Number(m[2] || "0"))
        .filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length === 0) return null;
    return Math.max(...nums);
}

export function filterByCategories(
    products: ProductCandidate[],
    categories?: string[] | null
): ProductCandidate[] {
    const cleanCats = (categories || [])
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean);
    if (cleanCats.length === 0) return products;
    const filtered = products.filter(
        (p) => p.category && cleanCats.includes(p.category.trim().toLowerCase())
    );
    return filtered.length > 0 ? filtered : products;
}

/**
 * Fallback determinístico (sem chave Gemini ou em erro de API):
 * faz pontuação por categoria/palavras-chave das respostas + faixa de preço + disponibilidade em estoque (com foto).
 */
export function fallbackAnalyzeSubmission(
    input: CelebrationAnalysisInput,
    inStockProducts: ProductCandidate[]
): CelebrationAnalysisResult {
    const maxProducts = Math.max(1, Math.min(3, input.maxProducts || 2));
    const effectiveDays = input.stepDaysBefore ?? input.daysBefore;
    const answersEntries = Object.entries(input.answers || {}).map(([k, v]) => {
        const q = input.questions.find((item) => item.id === k);
        const val = Array.isArray(v) ? v.join(", ") : String(v || "");
        return `${q?.label || k}: ${val}`;
    });
    const fullAnswerText = `${input.occasionLabel} ${answersEntries.join(" ")}`;
    const answerTokens = new Set(tokenize(fullAnswerText));
    const budgetCents = extractBudgetCentsHint(fullAnswerText);

    const scored = inStockProducts.map((product) => {
        let score = 0;
        const prodTokens = tokenize(
            `${product.name} ${product.category || ""} ${product.description || ""}`
        );

        for (const tok of prodTokens) {
            if (answerTokens.has(tok)) {
                score += 4;
            }
        }

        if (product.imageUrl) score += 2;
        if (budgetCents && product.priceCents > 0) {
            if (product.priceCents <= budgetCents) {
                score += 3;
            } else {
                score -= 2;
            }
        }

        return { product, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored.slice(0, maxProducts).map((s) => s.product);
    const dataStr = formatBrDate(input.eventDay, input.eventMonth, input.eventYear);
    const firstName = input.customerName.trim().split(/\s+/)[0] || input.customerName;

    const produtosResumo = chosen
        .map((p) => `• ${p.name} — ${formatBRL(applyDiscountCents(p.priceCents, input.discountPercent))}`)
        .join("\n");

    const introMessage = renderFallbackTemplate(input.messageTemplate, {
        nome: firstName,
        ocasiao: input.occasionLabel,
        data: dataStr,
        dias: effectiveDays,
        cupom: input.couponCode || "",
        desconto: Number(input.discountPercent || 0),
        produtosResumo,
    });

    const summary =
        chosen.length > 0
            ? `Seleção automática baseada em estoque disponível e preferências (${chosen
                  .map((c) => `${c.name} (${formatBRL(c.priceCents)})`)
                  .join(", ")}).`
            : "Nenhum produto ativo em estoque disponível no catálogo no momento.";

    return {
        usedAi: false,
        aiSummary: summary,
        recommendedProducts: chosen,
        recommendedProductIds: chosen.map((c) => c.id),
        introMessage,
    };
}

export async function resolveGeminiKeyForOwner(
    ownerId: string,
    whatsappSessionId?: string | null
): Promise<string | null> {
    if (whatsappSessionId) {
        const session = await prisma.session.findFirst({
            where: {
                AND: [
                    { OR: [{ id: whatsappSessionId }, { sessionId: whatsappSessionId }] },
                    {
                        OR: [
                            { userId: ownerId },
                            { sessionAccesses: { some: { userId: ownerId } } },
                        ],
                    },
                ],
            },
            include: { botConfig: true },
        });
        const key = decryptNullableSecret(session?.botConfig?.aiApiKey);
        if (key && !key.startsWith("sk-")) return key;
    }

    const ownerSessionWithKey = await prisma.botConfig.findFirst({
        where: {
            aiApiKey: { not: null },
            session: {
                OR: [
                    { userId: ownerId },
                    { sessionAccesses: { some: { userId: ownerId } } },
                ],
            },
        },
        select: { aiApiKey: true },
    });
    const ownerKey = decryptNullableSecret(ownerSessionWithKey?.aiApiKey);
    if (ownerKey && !ownerKey.startsWith("sk-")) return ownerKey;

    const envKey = process.env.GEMINI_API_KEY?.trim();
    if (envKey && !envKey.startsWith("sk-")) return envKey;

    return null;
}

export async function loadInStockProducts(ownerId: string): Promise<ProductCandidate[]> {
    const products = await prisma.product.findMany({
        where: {
            userId: ownerId,
            isActive: true,
            OR: [{ stockQty: null }, { stockQty: { gt: 0 } }],
        },
        orderBy: [{ createdAt: "desc" }],
        select: {
            id: true,
            name: true,
            description: true,
            priceCents: true,
            pixKey: true,
            imageUrl: true,
            affiliateUrl: true,
            category: true,
            stockQty: true,
        },
    });
    return products.filter((p) => isProductInStock(p.stockQty));
}

export async function analyzeSubmissionWithStock(
    input: CelebrationAnalysisInput
): Promise<CelebrationAnalysisResult> {
    const rawInStock = input.productsOverride
        ? input.productsOverride.filter((p) => isProductInStock(p.stockQty))
        : await loadInStockProducts(input.ownerId);

    const inStockProducts = filterByCategories(rawInStock, input.productCategories);
    const maxProducts = Math.max(1, Math.min(3, input.maxProducts || 2));
    const effectiveDays = input.stepDaysBefore ?? input.daysBefore;

    if (inStockProducts.length === 0 || input.aiEnabled === false) {
        return fallbackAnalyzeSubmission(input, inStockProducts);
    }

    const apiKey =
        input.apiKeyOverride !== undefined
            ? input.apiKeyOverride
            : await resolveGeminiKeyForOwner(input.ownerId, input.whatsappSessionId);

    if (!apiKey) {
        return fallbackAnalyzeSubmission(input, inStockProducts);
    }

    const qaFormatted = (input.questions || []).map((q) => {
        const raw = input.answers?.[q.id];
        const answer = Array.isArray(raw) ? raw.join(", ") : raw || "(não informado)";
        return `- ${q.label}: ${answer}`;
    });

    for (const [k, v] of Object.entries(input.answers || {})) {
        if (!input.questions.some((q) => q.id === k)) {
            const answer = Array.isArray(v) ? v.join(", ") : String(v || "");
            if (answer) qaFormatted.push(`- ${k}: ${answer}`);
        }
    }

    const catalogSnapshot = inStockProducts.slice(0, 40).map((p) => ({
        id: p.id,
        nome: p.name,
        categoria: p.category || "Geral",
        preco: formatBRL(applyDiscountCents(p.priceCents, input.discountPercent)),
        temFoto: Boolean(p.imageUrl),
        descricao: p.description || "",
    }));

    const dataBr = formatBrDate(input.eventDay, input.eventMonth, input.eventYear);
    const firstName = input.customerName.trim().split(/\s+/)[0] || input.customerName;

    const timingNote =
        effectiveDays <= 0
            ? "HOJE é o dia exato da comemoração (parabéns caloroso + convite para aproveitar hoje)."
            : effectiveDays <= 3
              ? `Faltam apenas ${effectiveDays} dias (tom de lembrete amigável de última chance).`
              : `Faltam ${effectiveDays} dias para a data comemorativa.`;

    const couponNote = input.couponCode
        ? `- Cupom exclusivo do cliente: ${input.couponCode}${input.discountPercent ? ` (${input.discountPercent}% OFF)` : ""}`
        : "";

    const prompt = `Você é um especialista em vendas consultivas e relacionamento por WhatsApp no Brasil.
Um cliente preencheu um formulário de data comemorativa. Sua tarefa é analisar as respostas do cliente, cruzar com os produtos EM ESTOQUE listados abaixo, escolher até ${maxProducts} produtos ideais para ele(a) e escrever uma mensagem personalizada e calorosa em Português do Brasil para ser enviada agora (em seguida enviaremos as fotos e preços dos produtos escolhidos).

DADOS DO CLIENTE:
- Nome: ${input.customerName} (primeiro nome: ${firstName})
- Ocasião: ${input.occasionLabel}
- Data comemorada: ${dataBr}
- Momento da régua: ${timingNote}
${couponNote}

RESPOSTAS DO FORMULÁRIO:
${qaFormatted.length > 0 ? qaFormatted.join("\n") : "- Nenhuma resposta extra fornecida"}

${input.aiPromptHint ? `INSTRUÇÕES DA LOJA:\n${input.aiPromptHint}\n` : ""}
ESTOQUE DISPONÍVEL (escolha SOMENTE IDs desta lista; NÃO cite quantidades numéricas de estoque na mensagem):
${JSON.stringify(catalogSnapshot, null, 2)}

Retorne EXCLUSIVAMENTE um JSON válido com este formato:
{
  "selectedProductIds": ["id1"],
  "analysisSummary": "Explicação curta (1 a 2 frases em PT-BR) de por que esses itens do estoque combinam com as respostas do cliente.",
  "introMessage": "Mensagem pronta para enviar no WhatsApp para ${firstName}, respeitando o momento da régua (${effectiveDays <= 0 ? "parabéns hoje" : `faltam ${effectiveDays} dias`}), citando o cupom se houver e apresentando que abaixo estão as fotos e preços selecionados especialmente para ela/ele. Nunca mencione quantidade numérica de estoque. Máximo 2 emojis e 450 caracteres."
}`;

    try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                temperature: 0.35,
            },
        });

        const text = response.text?.trim();
        if (!text) {
            return fallbackAnalyzeSubmission(input, inStockProducts);
        }

        const cleanJson = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(cleanJson) as {
            selectedProductIds?: string[];
            analysisSummary?: string;
            introMessage?: string;
        };

        const validSet = new Set(inStockProducts.map((p) => p.id));
        const chosenIds = (Array.isArray(parsed.selectedProductIds) ? parsed.selectedProductIds : [])
            .filter((id) => validSet.has(id))
            .slice(0, maxProducts);

        const fallback = fallbackAnalyzeSubmission(input, inStockProducts);
        const finalIds = chosenIds.length > 0 ? chosenIds : fallback.recommendedProductIds;
        const recommendedProducts = finalIds
            .map((id) => inStockProducts.find((p) => p.id === id))
            .filter((p): p is ProductCandidate => Boolean(p));

        return {
            usedAi: true,
            aiSummary: parsed.analysisSummary?.trim() || fallback.aiSummary,
            recommendedProducts,
            recommendedProductIds: recommendedProducts.map((p) => p.id),
            introMessage: parsed.introMessage?.trim() || fallback.introMessage,
        };
    } catch (error: any) {
        logger.warn("CelebrationAI", `Falha na análise Gemini, usando fallback: ${error?.message || error}`);
        return fallbackAnalyzeSubmission(input, inStockProducts);
    }
}

export function buildProductOfferCaption(
    product: ProductCandidate,
    opts?: {
        discountPercent?: number | null;
        couponCode?: string | null;
        includeAffiliateLink?: boolean;
    }
): string {
    const pct = Number(opts?.discountPercent || 0);
    const discounted = applyDiscountCents(product.priceCents, pct);

    const lines = [`✨ *${product.name}*`];

    if (pct > 0 && discounted < product.priceCents) {
        lines.push(
            `💰 *De:* ~${formatBRL(product.priceCents)}~ por *${formatBRL(discounted)}* (${pct}% OFF)`
        );
    } else {
        lines.push(`💰 *Valor:* ${formatBRL(product.priceCents)}`);
    }

    if (opts?.couponCode?.trim()) {
        lines.push(`🎟️ *Cupom exclusivo:* \`${opts.couponCode.trim()}\``);
    }
    if (product.description?.trim()) {
        lines.push("", product.description.trim());
    }
    if (opts?.includeAffiliateLink !== false && product.affiliateUrl?.trim()) {
        lines.push("", `🔗 *Garantir agora:* ${product.affiliateUrl.trim()}`);
    }
    if (product.pixKey?.trim()) {
        lines.push("", `🔑 *Chave PIX:* \`${product.pixKey.trim()}\``);
    }
    lines.push("", "Responda esta mensagem se quiser reservar o seu! 🎁");
    return lines.join("\n");
}
