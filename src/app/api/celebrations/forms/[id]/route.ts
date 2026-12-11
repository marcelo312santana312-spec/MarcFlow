import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, hasRole, isAdmin, canAccessSession } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { z } from "zod";

const questionSchema = z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    type: z.enum(["text", "select", "multiselect"]),
    options: z.array(z.string()).optional(),
    required: z.boolean().optional(),
    placeholder: z.string().optional(),
});

const updateFormSchema = z.object({
    title: z.string().min(2).optional(),
    description: z.string().nullable().optional(),
    whatsappSessionId: z.string().nullable().optional(),
    daysBefore: z.number().int().min(0).max(90).optional(),
    followUpDays: z.array(z.number().int().min(0).max(90)).nullable().optional(),
    sendHourBr: z.number().int().min(0).max(23).optional(),
    maxProducts: z.number().int().min(1).max(3).optional(),
    aiEnabled: z.boolean().optional(),
    aiPromptHint: z.string().nullable().optional(),
    messageTemplate: z.string().nullable().optional(),
    discountPercent: z.number().int().min(0).max(95).nullable().optional(),
    couponPrefix: z.string().max(16).nullable().optional(),
    autoCreateDeal: z.boolean().optional(),
    labelName: z.string().max(40).nullable().optional(),
    productCategories: z.array(z.string()).nullable().optional(),
    includeAffiliateLink: z.boolean().optional(),
    themeColor: z.string().optional(),
    isActive: z.boolean().optional(),
    questions: z.array(questionSchema).optional(),
});

export async function PATCH(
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
        const existing = await prisma.celebrationForm.findUnique({ where: { id } });
        if (!existing) {
            return NextResponse.json({ status: false, message: "Formulário não encontrado" }, { status: 404 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        if (existing.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const body = await req.json();
        const parsed = updateFormSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Dados inválidos", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const input = parsed.data;
        if (input.whatsappSessionId) {
            const canWa = await canAccessSession(user.id, user.role, input.whatsappSessionId);
            if (!canWa) {
                return NextResponse.json({ status: false, message: "Sem permissão para esta sessão do WhatsApp." }, { status: 403 });
            }
        }
        const updated = await prisma.celebrationForm.update({
            where: { id },
            data: {
                ...(input.title !== undefined && { title: input.title.trim() }),
                ...(input.description !== undefined && { description: input.description?.trim() || null }),
                ...(input.whatsappSessionId !== undefined && { whatsappSessionId: input.whatsappSessionId || null }),
                ...(input.daysBefore !== undefined && { daysBefore: input.daysBefore }),
                ...(input.followUpDays !== undefined && { followUpDays: input.followUpDays ?? [] }),
                ...(input.sendHourBr !== undefined && { sendHourBr: input.sendHourBr }),
                ...(input.maxProducts !== undefined && { maxProducts: input.maxProducts }),
                ...(input.aiEnabled !== undefined && { aiEnabled: input.aiEnabled }),
                ...(input.aiPromptHint !== undefined && { aiPromptHint: input.aiPromptHint?.trim() || null }),
                ...(input.messageTemplate !== undefined && { messageTemplate: input.messageTemplate?.trim() || null }),
                ...(input.discountPercent !== undefined && { discountPercent: input.discountPercent }),
                ...(input.couponPrefix !== undefined && { couponPrefix: input.couponPrefix?.trim() || null }),
                ...(input.autoCreateDeal !== undefined && { autoCreateDeal: input.autoCreateDeal }),
                ...(input.labelName !== undefined && { labelName: input.labelName?.trim() || null }),
                ...(input.productCategories !== undefined && {
                    productCategories: input.productCategories ?? [],
                }),
                ...(input.includeAffiliateLink !== undefined && {
                    includeAffiliateLink: input.includeAffiliateLink,
                }),
                ...(input.themeColor !== undefined && { themeColor: input.themeColor }),
                ...(input.isActive !== undefined && { isActive: input.isActive }),
                ...(input.questions !== undefined && { questions: input.questions }),
            },
        });

        return NextResponse.json({ status: true, message: "Formulário atualizado!", data: updated });
    } catch (error) {
        console.error("PATCH /api/celebrations/forms/[id] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao atualizar formulário" }, { status: 500 });
    }
}

export async function DELETE(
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
        const existing = await prisma.celebrationForm.findUnique({ where: { id } });
        if (!existing) {
            return NextResponse.json({ status: false, message: "Formulário não encontrado" }, { status: 404 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        if (existing.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        await prisma.celebrationForm.delete({ where: { id } });
        return NextResponse.json({ status: true, message: "Formulário removido com sucesso" });
    } catch (error) {
        console.error("DELETE /api/celebrations/forms/[id] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao excluir formulário" }, { status: 500 });
    }
}
