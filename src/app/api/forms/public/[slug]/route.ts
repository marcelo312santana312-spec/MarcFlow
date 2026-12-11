import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import {
    generateCouponCode,
    normalizeBrazilianWhatsapp,
    resolveEventDayInYear,
} from "@/modules/celebration/dates";
import { analyzeSubmissionWithStock, type CelebrationQuestion } from "@/modules/celebration/ai";

const publicSubmitSchema = z.object({
    customerName: z.string().min(2, "Por favor, informe seu nome completo."),
    whatsapp: z.string().min(10, "Informe um WhatsApp válido com DDD."),
    occasionLabel: z.string().min(2).max(60).optional().default("Aniversário"),
    eventDay: z.number().int().min(1).max(31),
    eventMonth: z.number().int().min(1).max(12),
    eventYear: z.number().int().min(1920).max(2100).nullable().optional(),
    answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional().default({}),
});

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ slug: string }> }
) {
    try {
        const { slug } = await params;
        const form = await prisma.celebrationForm.findUnique({
            where: { slug },
            select: {
                id: true,
                slug: true,
                title: true,
                description: true,
                daysBefore: true,
                themeColor: true,
                questions: true,
                isActive: true,
            },
        });

        if (!form || !form.isActive) {
            return NextResponse.json(
                { status: false, message: "Formulário não encontrado ou indisponível." },
                { status: 404 }
            );
        }

        return NextResponse.json({ status: true, data: form });
    } catch (error) {
        console.error("GET /api/forms/public/[slug] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao carregar formulário" }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ slug: string }> }
) {
    try {
        const { slug } = await params;
        const form = await prisma.celebrationForm.findUnique({
            where: { slug },
        });

        if (!form || !form.isActive) {
            return NextResponse.json(
                { status: false, message: "Este formulário não está mais aceitando respostas." },
                { status: 404 }
            );
        }

        const body = await req.json();
        const parsed = publicSubmitSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Verifique os campos preenchidos.", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const input = parsed.data;
        const phone = normalizeBrazilianWhatsapp(input.whatsapp);
        if (!phone) {
            return NextResponse.json(
                { status: false, message: "Número de WhatsApp inválido. Use DDD + número." },
                { status: 400 }
            );
        }

        const existingSub = await prisma.celebrationSubmission.findFirst({
            where: { formId: form.id, whatsapp: phone.digits, isActive: true },
            select: { id: true, couponCode: true },
        });
        if (existingSub) {
            return NextResponse.json(
                {
                    status: false,
                    message: "Este WhatsApp já está cadastrado nesta campanha.",
                },
                { status: 409 }
            );
        }

        const safeDay = resolveEventDayInYear(
            input.eventYear || 2024,
            input.eventMonth,
            input.eventDay
        );

        const questions = Array.isArray(form.questions)
            ? (form.questions as unknown as CelebrationQuestion[])
            : [];

        const couponCode = generateCouponCode(
            input.customerName.trim(),
            form.couponPrefix,
            form.discountPercent
        );
        const productCategories = Array.isArray(form.productCategories)
            ? (form.productCategories as string[])
            : null;

        // Run immediate AI analysis against current stock so dashboard shows recommendation immediately
        const analysis = await analyzeSubmissionWithStock({
            ownerId: form.userId,
            whatsappSessionId: form.whatsappSessionId,
            customerName: input.customerName.trim(),
            occasionLabel: input.occasionLabel.trim(),
            eventDay: safeDay,
            eventMonth: input.eventMonth,
            eventYear: input.eventYear || null,
            daysBefore: form.daysBefore,
            maxProducts: form.maxProducts,
            aiEnabled: form.aiEnabled,
            aiPromptHint: form.aiPromptHint,
            messageTemplate: form.messageTemplate,
            discountPercent: form.discountPercent,
            couponCode,
            productCategories,
            questions,
            answers: input.answers,
        });

        const submission = await prisma.celebrationSubmission.create({
            data: {
                formId: form.id,
                customerName: input.customerName.trim(),
                whatsapp: phone.digits,
                occasionLabel: input.occasionLabel.trim(),
                eventDay: safeDay,
                eventMonth: input.eventMonth,
                eventYear: input.eventYear || null,
                answers: input.answers,
                couponCode,
                aiSummary: analysis.aiSummary,
                recommendedProductIds: analysis.recommendedProductIds,
                aiMessagePreview: analysis.introMessage,
                aiAnalyzedAt: new Date(),
                isActive: true,
            },
        });

        return NextResponse.json(
            {
                status: true,
                message: `Cadastro confirmado! Você receberá uma seleção especial no WhatsApp ${form.daysBefore} dias antes da sua data.`,
                data: {
                    id: submission.id,
                    daysBefore: form.daysBefore,
                },
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/forms/public/[slug] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao enviar resposta" }, { status: 500 });
    }
}
