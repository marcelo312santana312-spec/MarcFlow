import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { formatBRL, formatBrDate, isProductInStock } from "./dates";
import { logger } from "@/lib/logger";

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
    maxProducts?: number;
    aiEnabled?: boolean;
    aiPromptHint?: string | null;
    messageTemplate?: string | null;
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
    vars: { nome: string; ocasiao: string; data: string; dias: number; produtosResumo: string }
): string {
    const base =
        template?.trim() ||
        "Olá {{nome}}! 🎉 Falta apenas {{dias}} dias para o seu {{ocasiao}} ({{data}}) e separamos ofertas especiais do nosso estoque que combinam com você:";

    return base
        .replace(/\{\{\s*nome\s*\}\}/gi, vars.nome)
        .replace(/\{\{\s*ocasiao\s*\}\}/gi, vars.ocasiao)
        .replace(/\{\{\s*data\s*\}\}/gi, vars.data)
        .replace(/\{\{\s*dias\s*\}\}/gi, String(vars.dias))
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

/**
 * Fallback determinístico (sem chave Gemini ou em erro de API):
 * faz pontuação por categoria/palavras-chave das respostas + faixa de preço + disponibilidade em estoque (com foto).
 */
export function fallbackAnalyzeSubmission(
    input: CelebrationAnalysisInput,
    inStockProducts: ProductCandidate[]
): CelebrationAnalysisResult {
    const maxProducts = Math.max(1, Math.min(3, input.maxProducts || 2));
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
        .map((p) => `• ${p.name} — ${formatBRL(p.priceCents)}`)
        .join("\n");

    const introMessage = renderFallbackTemplate(input.messageTemplate, {
        nome: firstName,
        ocasiao: input.occasionLabel,
        data: dataStr,
        dias: input.daysBefore,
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
                OR: [{ id: whatsappSessionId }, { sessionId: whatsappSessionId }],
            },
            include: { botConfig: true },
        });
        const key = session?.botConfig?.aiApiKey?.trim();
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
    const ownerKey = ownerSessionWithKey?.aiApiKey?.trim();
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
            category: true,
            stockQty: true,
        },
    });
    return products.filter((p) => isProductInStock(p.stockQty));
}

export async function analyzeSubmissionWithStock(
    input: CelebrationAnalysisInput
): Promise<CelebrationAnalysisResult> {
    const inStockProducts = input.productsOverride
        ? input.productsOverride.filter((p) => isProductInStock(p.stockQty))
        : await loadInStockProducts(input.ownerId);

    const maxProducts = Math.max(1, Math.min(3, input.maxProducts || 2));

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

    // Include any extra keys that weren't in questions definition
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
        preco: formatBRL(p.priceCents),
        estoque: p.stockQty === null ? "Disponível (ilimitado)" : `${p.stockQty} un.`,
        temFoto: Boolean(p.imageUrl),
        descricao: p.description || "",
    }));

    const dataBr = formatBrDate(input.eventDay, input.eventMonth, input.eventYear);
    const firstName = input.customerName.trim().split(/\s+/)[0] || input.customerName;

    const prompt = `Você é um especialista em vendas consultivas e relacionamento por WhatsApp no Brasil.
Um cliente preencheu um formulário de data comemorativa. Sua tarefa é analisar as respostas do cliente, cruzar com os produtos EM ESTOQUE listados abaixo, escolher até ${maxProducts} produtos ideais para ele(a) e escrever uma mensagem personalizada e calorosa em Português do Brasil para ser enviada ${input.daysBefore} dias antes da data comemorada (em seguida enviaremos as fotos e preços dos produtos escolhidos).

DADOS DO CLIENTE:
- Nome: ${input.customerName} (primeiro nome: ${firstName})
- Ocasião: ${input.occasionLabel}
- Data comemorada: ${dataBr}
- Dias de antecedência do envio: ${input.daysBefore} dias

RESPOSTAS DO FORMULÁRIO:
${qaFormatted.length > 0 ? qaFormatted.join("\n") : "- Nenhuma resposta extra fornecida"}

${input.aiPromptHint ? `INSTRUÇÕES DA LOJA:\n${input.aiPromptHint}\n` : ""}
ESTOQUE DISPONÍVEL (escolha SOMENTE IDs desta lista):
${JSON.stringify(catalogSnapshot, null, 2)}

Retorne EXCLUSIVAMENTE um JSON válido com este formato:
{
  "selectedProductIds": ["id1"],
  "analysisSummary": "Explicação curta (1 a 2 frases em PT-BR) de por que esses itens do estoque combinam com as respostas do cliente.",
  "introMessage": "Mensagem pronta para enviar no WhatsApp para ${firstName}, citando a ocasião (${input.occasionLabel}), que faltam ${input.daysBefore} dias, e apresentando que abaixo estão as fotos e preços selecionados especialmente para ela/ele. Sem markdown pesado, use no máximo 2 emojis, máximo 450 caracteres."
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

export function buildProductOfferCaption(product: ProductCandidate): string {
    const lines = [
        `✨ *${product.name}*`,
        `💰 *Valor:* ${formatBRL(product.priceCents)}`,
    ];
    if (product.stockQty !== null && product.stockQty !== undefined) {
        lines.push(`📦 *Estoque:* ${product.stockQty} un. disponível(is)`);
    }
    if (product.description?.trim()) {
        lines.push("", product.description.trim());
    }
    if (product.pixKey?.trim()) {
        lines.push("", `🔑 *Chave PIX:* \`${product.pixKey.trim()}\``);
    }
    lines.push("", "Responda esta mensagem se quiser reservar o seu! 🎁");
    return lines.join("\n");
}
