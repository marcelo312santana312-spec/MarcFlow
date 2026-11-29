import { prisma } from "@/lib/prisma";
import { applyDiscountCents, formatBRL, formatBrDate } from "./dates";
import { filterByCategories, loadInStockProducts } from "./ai";

/**
 * Busca contexto de aniversário / formulário preenchido + catálogo em estoque
 * para enriquecer o systemPrompt da IA quando o cliente responde no WhatsApp.
 */
export async function buildCelebrationChatContext(
    sessionOwnerId: string,
    remoteJidOrPhone: string
): Promise<string | null> {
    const rawDigits = String(remoteJidOrPhone || "").split("@")[0].replace(/\D/g, "");
    if (rawDigits.length < 8) return null;

    const tailDigits = rawDigits.slice(-8);

    const submission = await prisma.celebrationSubmission.findFirst({
        where: {
            isActive: true,
            whatsapp: { endsWith: tailDigits },
            form: {
                isActive: true,
                OR: [
                    { userId: sessionOwnerId },
                    { user: { ownerId: sessionOwnerId } },
                ],
            },
        },
        orderBy: { updatedAt: "desc" },
        include: { form: true },
    });

    if (!submission) return null;

    const inStock = await loadInStockProducts(submission.form.userId);
    const categories = Array.isArray(submission.form.productCategories)
        ? (submission.form.productCategories as string[])
        : null;
    const filteredCatalog = filterByCategories(inStock, categories).slice(0, 15);

    const recIds = new Set(
        Array.isArray(submission.recommendedProductIds)
            ? (submission.recommendedProductIds as string[])
            : []
    );

    const catalogLines = filteredCatalog.map((p) => {
        const finalPrice = applyDiscountCents(p.priceCents, submission.form.discountPercent);
        const priceInfo =
            submission.form.discountPercent && finalPrice < p.priceCents
                ? `De ${formatBRL(p.priceCents)} por ${formatBRL(finalPrice)} (${submission.form.discountPercent}% OFF)`
                : formatBRL(p.priceCents);
        const recMark = recIds.has(p.id) ? "[RECOMENDADO] " : "";
        const pix = p.pixKey ? ` | PIX: ${p.pixKey}` : "";
        const link =
            submission.form.includeAffiliateLink !== false && p.affiliateUrl
                ? ` | Link: ${p.affiliateUrl}`
                : "";
        return `- ${recMark}${p.name} (${p.category || "Geral"}): ${priceInfo}${pix}${link}`;
    });

    const dataStr = formatBrDate(submission.eventDay, submission.eventMonth, submission.eventYear);
    const answersText = submission.answers && typeof submission.answers === "object"
        ? JSON.stringify(submission.answers)
        : "{}";

    return [
        "",
        "[CONTEXTO DE CAMPANHA DE ANIVERSÁRIO & ESTOQUE ATUAL]",
        `Este contato está cadastrado na campanha "${submission.form.title}".`,
        `- Nome do cliente: ${submission.customerName}`,
        `- Data / Ocasião: ${submission.occasionLabel} (${dataStr})`,
        submission.couponCode
            ? `- Cupom exclusivo ativo: ${submission.couponCode}${submission.form.discountPercent ? ` (${submission.form.discountPercent}% OFF)` : ""}`
            : null,
        `- Preferências respondidas no formulário: ${answersText}`,
        submission.aiSummary ? `- Análise prévia: ${submission.aiSummary}` : null,
        "PRODUTOS DISPONÍVEIS NO CATÁLOGO (nunca informe quantidade numérica de estoque ao cliente):",
        ...(catalogLines.length > 0 ? catalogLines : ["- Nenhum produto cadastrado no catálogo no momento."]),
        "Use esse contexto para ajudar o cliente a escolher ou fechar o pedido com o preço, link ou chave PIX acima.",
    ]
        .filter((l): l is string => l !== null)
        .join("\n");
}
