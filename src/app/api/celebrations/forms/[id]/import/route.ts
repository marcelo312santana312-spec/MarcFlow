import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, hasRole, isAdmin } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { z } from "zod";
import {
    generateCouponCode,
    normalizeBrazilianWhatsapp,
    resolveEventDayInYear,
} from "@/modules/celebration/dates";
import { analyzeSubmissionWithStock, type CelebrationQuestion } from "@/modules/celebration/ai";

const importRowSchema = z.object({
    customerName: z.string().min(1),
    whatsapp: z.string().min(8),
    eventDay: z.number().int().min(1).max(31),
    eventMonth: z.number().int().min(1).max(12),
    eventYear: z.number().int().min(1900).max(2100).nullable().optional(),
    occasionLabel: z.string().optional().default("Aniversário"),
    preferences: z.string().optional(),
});

const importBodySchema = z.object({
    rows: z.array(importRowSchema).min(1).max(500),
});

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { id } = await params;
        const form = await prisma.celebrationForm.findUnique({ where: { id } });
        if (!form) {
            return NextResponse.json({ status: false, message: "Formulário não encontrado" }, { status: 404 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        if (form.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const body = await req.json();
        const parsed = importBodySchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Formato inválido de importação.", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const existingRows = await prisma.celebrationSubmission.findMany({
            where: { formId: form.id },
            select: { whatsapp: true },
        });
        const existingPhones = new Set(existingRows.map((r) => r.whatsapp));

        const questions = Array.isArray(form.questions)
            ? (form.questions as unknown as CelebrationQuestion[])
            : [];
        const productCategories = Array.isArray(form.productCategories)
            ? (form.productCategories as string[])
            : null;

        let imported = 0;
        let skipped = 0;

        for (const row of parsed.data.rows) {
            const phone = normalizeBrazilianWhatsapp(row.whatsapp);
            if (!phone) {
                skipped++;
                continue;
            }
            if (existingPhones.has(phone.digits)) {
                skipped++;
                continue;
            }

            const safeDay = resolveEventDayInYear(row.eventYear || 2024, row.eventMonth, row.eventDay);
            const couponCode = generateCouponCode(
                row.customerName.trim(),
                form.couponPrefix,
                form.discountPercent
            );
            const answers: Record<string, string> = row.preferences?.trim()
                ? { preferencias_importadas: row.preferences.trim() }
                : {};

            // Usa fallback rápido durante importação em massa (usuário pode clicar "Reanalisar com IA" individualmente ou no envio)
            const analysis = await analyzeSubmissionWithStock({
                ownerId: form.userId,
                whatsappSessionId: form.whatsappSessionId,
                customerName: row.customerName.trim(),
                occasionLabel: row.occasionLabel.trim() || "Aniversário",
                eventDay: safeDay,
                eventMonth: row.eventMonth,
                eventYear: row.eventYear || null,
                daysBefore: form.daysBefore,
                maxProducts: form.maxProducts,
                aiEnabled: false,
                aiPromptHint: form.aiPromptHint,
                messageTemplate: form.messageTemplate,
                discountPercent: form.discountPercent,
                couponCode,
                productCategories,
                questions,
                answers,
            });

            await prisma.celebrationSubmission.create({
                data: {
                    formId: form.id,
                    customerName: row.customerName.trim(),
                    whatsapp: phone.digits,
                    occasionLabel: row.occasionLabel.trim() || "Aniversário",
                    eventDay: safeDay,
                    eventMonth: row.eventMonth,
                    eventYear: row.eventYear || null,
                    answers,
                    couponCode,
                    aiSummary: analysis.aiSummary,
                    recommendedProductIds: analysis.recommendedProductIds,
                    aiMessagePreview: analysis.introMessage,
                    aiAnalyzedAt: new Date(),
                    isActive: true,
                },
            });

            existingPhones.add(phone.digits);
            imported++;
        }

        return NextResponse.json({
            status: true,
            message: `${imported} cliente(s) importado(s) com sucesso${skipped > 0 ? ` (${skipped} ignorado(s)/duplicado(s))` : ""}.`,
            data: { imported, skipped },
        });
    } catch (error) {
        console.error("POST /api/celebrations/forms/[id]/import error:", error);
        return NextResponse.json({ status: false, message: "Erro ao importar planilha" }, { status: 500 });
    }
}
