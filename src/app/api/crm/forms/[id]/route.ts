import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/lib/crm-pipeline";

const customFieldSchema = z.object({
    id: z.string().min(1).max(60),
    label: z.string().trim().min(1).max(120),
    type: z.enum(["text", "textarea", "number", "date", "select"]).default("text"),
    required: z.boolean().default(false),
    placeholder: z.string().trim().max(150).optional().default(""),
    options: z.array(z.string().trim().min(1).max(80)).max(25).optional(),
});

const updateFormSchema = z.object({
    title: z.string().trim().min(2).max(180).optional(),
    subtitle: z.string().trim().max(500).nullable().optional(),
    locationLabel: z.string().trim().max(120).nullable().optional(),
    pipelineId: z.string().min(1).optional(),
    stageId: z.string().min(1).optional(),
    sessionId: z.string().min(1).optional(),
    extraFieldLabel: z.string().trim().max(120).nullable().optional(),
    extraFieldRequired: z.boolean().optional(),
    customFields: z.array(customFieldSchema).max(20).optional(),
    categories: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
    defaultPriority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    sendWhatsappConfirm: z.boolean().optional(),
    confirmMessage: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
});

export async function PATCH(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { id } = await context.params;
        const ownerId = await getTeamOwnerId(user.id);
        const existing = await prisma.crmPublicForm.findFirst({
            where: { id, userId: ownerId },
        });
        if (!existing) {
            return NextResponse.json({ status: false, message: "Formulário não encontrado" }, { status: 404 });
        }

        const body = await req.json();
        const parsed = updateFormSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Dados inválidos" }, { status: 400 });
        }

        const input = parsed.data;
        let resolvedSessionDbId: string | undefined;
        if (input.sessionId) {
            const ok = await canAccessSession(user.id, user.role, input.sessionId);
            if (!ok) {
                return NextResponse.json({ status: false, message: "Sem permissão para esta sessão" }, { status: 403 });
            }
            const sess = await prisma.session.findFirst({
                where: { OR: [{ id: input.sessionId }, { sessionId: input.sessionId }] },
                select: { id: true },
            });
            if (!sess) {
                return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
            }
            resolvedSessionDbId = sess.id;
        }

        const updated = await prisma.crmPublicForm.update({
            where: { id: existing.id },
            data: {
                ...(input.title !== undefined && { title: input.title }),
                ...(input.subtitle !== undefined && { subtitle: input.subtitle }),
                ...(input.locationLabel !== undefined && { locationLabel: input.locationLabel }),
                ...(input.pipelineId !== undefined && { pipelineId: input.pipelineId }),
                ...(input.stageId !== undefined && { stageId: input.stageId }),
                ...(resolvedSessionDbId !== undefined && { sessionId: resolvedSessionDbId }),
                ...(input.extraFieldLabel !== undefined && { extraFieldLabel: input.extraFieldLabel }),
                ...(input.extraFieldRequired !== undefined && { extraFieldRequired: input.extraFieldRequired }),
                ...(input.customFields !== undefined && {
                    customFieldsJson: input.customFields,
                    extraFieldLabel: input.customFields[0]?.label ?? null,
                    extraFieldRequired: input.customFields[0]?.required ?? false,
                }),
                ...(input.categories !== undefined && { categoriesJson: input.categories }),
                ...(input.defaultPriority !== undefined && { defaultPriority: input.defaultPriority }),
                ...(input.sendWhatsappConfirm !== undefined && { sendWhatsappConfirm: input.sendWhatsappConfirm }),
                ...(input.confirmMessage !== undefined && { confirmMessage: input.confirmMessage }),
                ...(input.isActive !== undefined && { isActive: input.isActive }),
            },
            include: {
                pipeline: { select: { id: true, name: true } },
                stage: { select: { id: true, name: true, color: true } },
                session: { select: { id: true, sessionId: true, name: true, status: true } },
            },
        });

        return NextResponse.json({ status: true, message: "Formulário atualizado", data: updated });
    } catch (err) {
        console.error("PATCH /api/crm/forms/[id] error:", err);
        return NextResponse.json({ status: false, message: "Erro ao atualizar formulário" }, { status: 500 });
    }
}

export async function DELETE(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { id } = await context.params;
        const ownerId = await getTeamOwnerId(user.id);
        const existing = await prisma.crmPublicForm.findFirst({
            where: { id, userId: ownerId },
            select: { id: true },
        });
        if (!existing) {
            return NextResponse.json({ status: false, message: "Formulário não encontrado" }, { status: 404 });
        }

        await prisma.crmPublicForm.delete({ where: { id: existing.id } });
        return NextResponse.json({ status: true, message: "Formulário excluído" });
    } catch (err) {
        console.error("DELETE /api/crm/forms/[id] error:", err);
        return NextResponse.json({ status: false, message: "Erro ao excluir formulário" }, { status: 500 });
    }
}
