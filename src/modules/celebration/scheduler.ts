import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { getAccessibleSessions } from "@/lib/api-auth";
import { waManager } from "@/modules/whatsapp/manager";
import {
    applyDiscountCents,
    generateCouponCode,
    getZonedDateParts,
    isTriggerDayBeforeEvent,
    normalizeBrazilianWhatsapp,
    resolveProductMediaForWhatsapp,
} from "./dates";
import {
    analyzeSubmissionWithStock,
    buildProductOfferCaption,
    type CelebrationQuestion,
} from "./ai";
import { syncCelebrationToCrm } from "./crm-sync";
import { sendScheduledMessage } from "@/modules/whatsapp/scheduler";

const globalForCel = globalThis as unknown as {
    __celebrationInterval?: NodeJS.Timeout;
    __celebrationBootTimer?: NodeJS.Timeout;
    __celebrationRunning?: boolean;
};

function hasLiveSocket(session: { id: string; sessionId: string; status: string }): boolean {
    const inst = waManager.getInstance(session.sessionId) || waManager.getInstance(session.id);
    if (inst?.socket) return true;
    return session.status === "CONNECTED";
}

async function resolveWhatsappSessionForForm(
    ownerId: string,
    ownerRole: string,
    preferredSessionId?: string | null
) {
    const accessible = await getAccessibleSessions(ownerId, ownerRole);
    if (accessible.length === 0) return null;

    if (preferredSessionId) {
        const preferred = accessible.find(
            (s) => s.id === preferredSessionId || s.sessionId === preferredSessionId
        );
        if (preferred) return preferred;
    }

    const connected = accessible.find((s) => hasLiveSocket(s));
    return connected || accessible[0];
}

export async function dispatchCelebrationForSubmission(opts: {
    submissionId: string;
    targetYear?: number;
    occasionDate?: string;
    stepDaysBefore?: number;
    isTest?: boolean;
    now?: Date;
}): Promise<{ ok: boolean; dispatchId?: string; message: string; productCount?: number }> {
    const now = opts.now || new Date();
    const isTest = Boolean(opts.isTest);

    const submission = await prisma.celebrationSubmission.findUnique({
        where: { id: opts.submissionId },
        include: {
            form: {
                include: {
                    user: { select: { id: true, role: true } },
                },
            },
        },
    });
    if (!submission) {
        return { ok: false, message: "Cadastro não encontrado." };
    }

    const form = submission.form;
    const stepDays = opts.stepDaysBefore ?? form.daysBefore;
    const phone = normalizeBrazilianWhatsapp(submission.whatsapp);
    if (!phone) {
        return { ok: false, message: "Telefone WhatsApp inválido neste cadastro." };
    }

    const targetYear = opts.targetYear ?? getZonedDateParts(now).year;
    const occasionDate =
        opts.occasionDate ??
        `${targetYear}-${String(submission.eventMonth).padStart(2, "0")}-${String(
            submission.eventDay
        ).padStart(2, "0")}`;
    const dispatchKey = isTest
        ? `${submission.id}:test:${now.getTime()}`
        : `${submission.id}:${targetYear}:d${stepDays}`;

    if (!isTest) {
        const existing = await prisma.celebrationDispatch.findUnique({
            where: { dispatchKey },
        });
        if (existing) {
            return { ok: true, dispatchId: existing.id, message: "Já processado nesta etapa anual." };
        }
    }

    const session = await resolveWhatsappSessionForForm(
        form.userId,
        form.user?.role || "OWNER",
        form.whatsappSessionId
    );
    if (!session) {
        const failed = await prisma.celebrationDispatch
            .create({
                data: {
                    submissionId: submission.id,
                    dispatchKey,
                    stepDaysBefore: stepDays,
                    targetYear,
                    occasionDate,
                    messageText: "",
                    status: "FAILED",
                    errorMessage: "Nenhuma sessão de WhatsApp cadastrada para enviar a campanha.",
                    scheduledAt: now,
                },
            })
            .catch(() => null);
        return {
            ok: false,
            dispatchId: failed?.id,
            message: "Nenhuma sessão do WhatsApp configurada para esta conta.",
        };
    }

    const couponCode =
        submission.couponCode ||
        generateCouponCode(submission.customerName, form.couponPrefix, form.discountPercent);

    const questions = Array.isArray(form.questions)
        ? (form.questions as unknown as CelebrationQuestion[])
        : [];
    const answers =
        submission.answers && typeof submission.answers === "object"
            ? (submission.answers as Record<string, string | string[]>)
            : {};
    const productCategories = Array.isArray(form.productCategories)
        ? (form.productCategories as string[])
        : null;

    const analysis = await analyzeSubmissionWithStock({
        ownerId: form.userId,
        whatsappSessionId: session.id,
        customerName: submission.customerName,
        occasionLabel: submission.occasionLabel,
        eventDay: submission.eventDay,
        eventMonth: submission.eventMonth,
        eventYear: submission.eventYear,
        daysBefore: form.daysBefore,
        stepDaysBefore: stepDays,
        maxProducts: form.maxProducts,
        aiEnabled: form.aiEnabled,
        aiPromptHint: form.aiPromptHint,
        messageTemplate: form.messageTemplate,
        discountPercent: form.discountPercent,
        couponCode,
        productCategories,
        questions,
        answers,
    });

    await prisma.celebrationSubmission.update({
        where: { id: submission.id },
        data: {
            ...(couponCode ? { couponCode } : {}),
            aiSummary: analysis.aiSummary,
            recommendedProductIds: analysis.recommendedProductIds,
            aiMessagePreview: analysis.introMessage,
            aiAnalyzedAt: now,
        },
    });

    const createdScheduleIds: string[] = [];
    const baseSendAt = isTest ? new Date(now.getTime() + 60_000) : now;

    // 1. Intro message (texto personalizado pela IA / régua)
    const introSched = await prisma.scheduledMessage.create({
        data: {
            sessionId: session.id,
            jid: phone.jid,
            content: analysis.introMessage,
            sendAt: baseSendAt,
            status: "PENDING",
        },
    });
    createdScheduleIds.push(introSched.id);

    // 2. Product cards (foto + preço/desconto + cupom + link afiliado + PIX)
    const prodListForStep =
        stepDays < form.daysBefore && analysis.recommendedProducts.length > 1
            ? analysis.recommendedProducts.slice(0, 1)
            : analysis.recommendedProducts;

    for (let i = 0; i < prodListForStep.length; i++) {
        const prod = prodListForStep[i];
        const caption = buildProductOfferCaption(prod, {
            discountPercent: form.discountPercent,
            couponCode,
            includeAffiliateLink: form.includeAffiliateLink,
        });
        const mediaPath = resolveProductMediaForWhatsapp(prod.imageUrl);
        const sendAt = new Date(baseSendAt.getTime() + (i + 1) * 2500);

        const prodSched = await prisma.scheduledMessage.create({
            data: {
                sessionId: session.id,
                jid: phone.jid,
                content: caption,
                mediaUrl: mediaPath,
                mediaType: mediaPath ? "image" : null,
                sendAt,
                status: "PENDING",
            },
        });
        createdScheduleIds.push(prodSched.id);
    }

    let finalStatus = isTest ? "TEST" : "QUEUED";
    let errorMessage: string | null = null;

    if (isTest) {
        let allSent = true;
        for (const schedId of createdScheduleIds) {
            const res = await sendScheduledMessage(schedId);
            if (!res.success) {
                allSent = false;
                errorMessage = res.error || "Falha ao enviar teste pelo WhatsApp.";
            }
        }
        finalStatus = allSent ? "SENT" : "FAILED";
    }

    const dispatch = await prisma.celebrationDispatch.create({
        data: {
            submissionId: submission.id,
            dispatchKey,
            stepDaysBefore: stepDays,
            targetYear,
            occasionDate,
            matchedProductIds: analysis.recommendedProductIds,
            aiAnalysis: analysis.aiSummary,
            messageText: analysis.introMessage,
            status: finalStatus,
            errorMessage,
            scheduledAt: now,
        },
    });

    // Sincronizar CRM (Funil Kanban + Etiqueta no Chat)
    if (finalStatus !== "FAILED") {
        const totalValueCents = analysis.recommendedProducts.reduce(
            (sum, p) => sum + applyDiscountCents(p.priceCents, form.discountPercent),
            0
        );
        await syncCelebrationToCrm({
            ownerId: form.userId,
            sessionId: session.id,
            contactJid: phone.jid,
            whatsappDigits: phone.digits,
            customerName: submission.customerName,
            occasionLabel: submission.occasionLabel,
            occasionDate,
            couponCode,
            totalValueCents,
            summaryText: analysis.aiSummary,
            productNames: analysis.recommendedProducts.map((p) => p.name),
            labelName: form.labelName,
            autoCreateDeal: form.autoCreateDeal,
        });
    }

    return {
        ok: finalStatus !== "FAILED",
        dispatchId: dispatch.id,
        productCount: prodListForStep.length,
        message:
            finalStatus === "FAILED"
                ? errorMessage || "Falha no disparo de teste."
                : isTest
                  ? `Mensagem personalizada + ${prodListForStep.length} produto(s) enviados agora no WhatsApp!`
                  : `Campanha (${stepDays}d antes) enfileirada com ${prodListForStep.length} produto(s).`,
    };
}

export async function processCelebrationTick(now: Date = new Date()): Promise<{ checked: number; dispatched: number }> {
    const brNow = getZonedDateParts(now, "America/Sao_Paulo");

    const activeForms = await prisma.celebrationForm.findMany({
        where: { isActive: true },
        include: {
            submissions: {
                where: { isActive: true },
            },
        },
    });

    let checked = 0;
    let dispatched = 0;

    for (const form of activeForms) {
        if (brNow.hour < form.sendHourBr) {
            continue;
        }

        const extraDays = Array.isArray(form.followUpDays)
            ? (form.followUpDays as unknown[])
                  .map((d) => Number(d))
                  .filter((d) => Number.isFinite(d) && d >= 0 && d < form.daysBefore)
            : [];
        const stepDaysList = Array.from(new Set([form.daysBefore, ...extraDays])).sort((a, b) => b - a);

        for (const sub of form.submissions) {
            // Se já houve conversão/venda registrada neste cadastro recentemente (mesmo ano), pula follow-ups automáticos
            if (sub.convertedAt && sub.convertedAt.getFullYear() === brNow.year) {
                continue;
            }

            for (const stepDays of stepDaysList) {
                checked++;
                const trig = isTriggerDayBeforeEvent(
                    sub.eventMonth,
                    sub.eventDay,
                    stepDays,
                    now,
                    "America/Sao_Paulo"
                );

                if (!trig.shouldTrigger) continue;

                const dispatchKey = `${sub.id}:${trig.targetYear}:d${stepDays}`;
                const legacyKey = stepDays === form.daysBefore ? `${sub.id}:${trig.targetYear}` : null;

                const already = await prisma.celebrationDispatch.findFirst({
                    where: {
                        OR: [
                            { dispatchKey },
                            ...(legacyKey ? [{ dispatchKey: legacyKey }] : []),
                        ],
                    },
                    select: { id: true },
                });
                if (already) continue;

                const result = await dispatchCelebrationForSubmission({
                    submissionId: sub.id,
                    targetYear: trig.targetYear,
                    occasionDate: trig.occasionDate,
                    stepDaysBefore: stepDays,
                    isTest: false,
                    now,
                });

                if (result.ok) {
                    dispatched++;
                    logger.success(
                        "Celebration",
                        `Disparo (${stepDays}d antes) enfileirado para ${sub.customerName} (${trig.occasionDate})`
                    );
                } else {
                    logger.warn(
                        "Celebration",
                        `Falha ao enfileirar ${sub.customerName}: ${result.message}`
                    );
                }
            }
        }
    }

    return { checked, dispatched };
}

export function startCelebrationScheduler() {
    if (globalForCel.__celebrationInterval) {
        clearInterval(globalForCel.__celebrationInterval);
    }
    if (globalForCel.__celebrationBootTimer) {
        clearTimeout(globalForCel.__celebrationBootTimer);
    }

    const runTick = async () => {
        if (globalForCel.__celebrationRunning) return;
        globalForCel.__celebrationRunning = true;
        try {
            await processCelebrationTick(new Date());
        } catch (err) {
            logger.error("Celebration", "Erro no agendador de aniversários/datas comemorativas:", err);
        } finally {
            globalForCel.__celebrationRunning = false;
        }
    };

    globalForCel.__celebrationBootTimer = setTimeout(() => {
        runTick();
    }, 25 * 1000);

    globalForCel.__celebrationInterval = setInterval(runTick, 5 * 60 * 1000);
    logger.info("Celebration", "Agendador de Aniversários & Forms IA iniciado (verificação a cada 5 min).");
}
