import { prisma } from "@/lib/prisma";
import { ensureDefaultPipeline } from "@/app/api/crm/_helpers";
import { logger } from "@/lib/logger";

export async function syncCelebrationToCrm(opts: {
    ownerId: string;
    sessionId: string;
    contactJid: string;
    whatsappDigits: string;
    customerName: string;
    occasionLabel: string;
    occasionDate: string;
    couponCode?: string | null;
    totalValueCents: number;
    summaryText: string;
    productNames: string[];
    labelName?: string | null;
    autoCreateDeal?: boolean;
}) {
    try {
        // 1. Etiqueta automática no chat do WhatsApp
        const tag = opts.labelName?.trim();
        if (tag) {
            const label = await prisma.label.upsert({
                where: { sessionId_name: { sessionId: opts.sessionId, name: tag } },
                create: {
                    sessionId: opts.sessionId,
                    name: tag,
                    color: 2,
                    colorHex: "#10b981",
                },
                update: {},
            });

            await prisma.chatLabel.upsert({
                where: { labelId_chatJid: { labelId: label.id, chatJid: opts.contactJid } },
                create: { labelId: label.id, chatJid: opts.contactJid },
                update: {},
            });
        }

        // 2. Card automático no Funil Kanban (CRM) se não houver negócio aberto recente
        if (opts.autoCreateDeal !== false) {
            const pipelines = await ensureDefaultPipeline(opts.ownerId);
            const pipeline = pipelines[0];
            const firstStage = pipeline?.stages?.[0];
            if (!pipeline || !firstStage) return;

            const existingOpenDeal = await prisma.deal.findFirst({
                where: {
                    pipelineId: pipeline.id,
                    contactJid: opts.contactJid,
                    status: "OPEN",
                },
                orderBy: { createdAt: "desc" },
            });

            const noteLines = [
                `🎂 Campanha: ${opts.occasionLabel} (${opts.occasionDate})`,
                opts.productNames.length > 0 ? `🎁 Recomendados: ${opts.productNames.join(", ")}` : null,
                opts.couponCode ? `🎟️ Cupom: ${opts.couponCode}` : null,
                opts.summaryText ? `🤖 IA: ${opts.summaryText}` : null,
            ].filter(Boolean);

            if (existingOpenDeal) {
                await prisma.deal.update({
                    where: { id: existingOpenDeal.id },
                    data: {
                        lastInteractionAt: new Date(),
                        ...(opts.totalValueCents > 0 && existingOpenDeal.valueCents === 0
                            ? { valueCents: opts.totalValueCents }
                            : {}),
                    },
                });
                await prisma.dealNote.create({
                    data: {
                        dealId: existingOpenDeal.id,
                        authorName: "MarcFlow IA",
                        content: noteLines.join("\n"),
                    },
                });
            } else {
                const deal = await prisma.deal.create({
                    data: {
                        pipelineId: pipeline.id,
                        stageId: firstStage.id,
                        sessionId: opts.sessionId,
                        contactJid: opts.contactJid,
                        contactName: opts.customerName,
                        contactPhone: opts.whatsappDigits,
                        title: `🎂 ${opts.occasionLabel} - ${opts.customerName}`,
                        valueCents: opts.totalValueCents,
                        status: "OPEN",
                    },
                });

                await prisma.dealNote.create({
                    data: {
                        dealId: deal.id,
                        authorName: "MarcFlow IA",
                        content: noteLines.join("\n"),
                    },
                });
            }
        }
    } catch (err) {
        logger.warn("CelebrationCRM", "Falha ao sincronizar etiqueta/CRM (não bloqueante):", err);
    }
}

export async function markCelebrationSaleConverted(opts: {
    submissionId: string;
    productId?: string | null;
    ownerId: string;
}) {
    const submission = await prisma.celebrationSubmission.findUnique({
        where: { id: opts.submissionId },
        include: { form: true },
    });
    if (!submission) {
        throw new Error("Cadastro não encontrado.");
    }

    const chosenProductId =
        opts.productId ||
        (Array.isArray(submission.recommendedProductIds) && submission.recommendedProductIds.length > 0
            ? String(submission.recommendedProductIds[0])
            : null);

    const decrementedProduct = await prisma.$transaction(async (tx) => {
        let resultProd: { id: string; name: string; stockQty: number | null; priceCents: number } | null = null;
        if (chosenProductId) {
            const prod = await tx.product.findUnique({ where: { id: chosenProductId } });
            if (prod && prod.userId === opts.ownerId) {
                if (prod.stockQty !== null && prod.stockQty > 0) {
                    resultProd = await tx.product.update({
                        where: { id: prod.id },
                        data: { stockQty: prod.stockQty - 1 },
                        select: { id: true, name: true, stockQty: true, priceCents: true },
                    });
                } else {
                    resultProd = {
                        id: prod.id,
                        name: prod.name,
                        stockQty: prod.stockQty,
                        priceCents: prod.priceCents,
                    };
                }
            }
        }

        await tx.celebrationSubmission.update({
            where: { id: submission.id },
            data: {
                convertedAt: new Date(),
                convertedProductId: chosenProductId,
            },
        });
        return resultProd;
    });

    // Marca negócio aberto correspondente no CRM como ganho (WON) se existir
    try {
        const cleanDigits = submission.whatsapp.replace(/\D/g, "");
        const jid = `${cleanDigits}@s.whatsapp.net`;
        const openDeal = await prisma.deal.findFirst({
            where: {
                pipeline: { userId: opts.ownerId },
                contactJid: jid,
                status: "OPEN",
            },
            include: { pipeline: { include: { stages: true } } },
        });
        if (openDeal) {
            const wonStage = openDeal.pipeline.stages.find((s) => s.isWon);
            await prisma.deal.update({
                where: { id: openDeal.id },
                data: {
                    status: "WON",
                    ...(wonStage ? { stageId: wonStage.id } : {}),
                    lastInteractionAt: new Date(),
                },
            });
        }
    } catch (err) {
        logger.warn("CelebrationCRM", "Não foi possível atualizar Deal para WON:", err);
    }

    return {
        submissionId: submission.id,
        product: decrementedProduct,
    };
}
