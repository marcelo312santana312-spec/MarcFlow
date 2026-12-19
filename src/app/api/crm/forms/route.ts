import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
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

const createFormSchema = z.object({
    title: z.string().trim().min(2).max(180),
    subtitle: z.string().trim().max(500).optional().nullable(),
    locationLabel: z.string().trim().max(120).optional().nullable(),
    pipelineId: z.string().min(1),
    stageId: z.string().min(1),
    sessionId: z.string().min(1),
    extraFieldLabel: z.string().trim().max(120).optional().nullable(),
    extraFieldRequired: z.boolean().optional(),
    customFields: z.array(customFieldSchema).max(20).optional(),
    categories: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
    defaultPriority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    sendWhatsappConfirm: z.boolean().optional(),
    confirmMessage: z.string().trim().max(1000).optional().nullable(),
    slug: z.string().trim().max(80).optional(),
});

function slugify(text: string): string {
    const base = text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
    return base || "solicitacao";
}

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const forms = await prisma.crmPublicForm.findMany({
            where: { userId: ownerId },
            include: {
                pipeline: { select: { id: true, name: true } },
                stage: { select: { id: true, name: true, color: true } },
                session: { select: { id: true, sessionId: true, name: true, status: true } },
            },
            orderBy: { createdAt: "desc" },
        });

        return NextResponse.json({ status: true, data: forms });
    } catch (err) {
        console.error("GET /api/crm/forms error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar formulários" }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas administradores podem criar formulários públicos." },
                { status: 403 }
            );
        }

        const body = await req.json();
        const parsed = createFormSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Dados inválidos", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const input = parsed.data;
        const ownerId = await getTeamOwnerId(user.id);

        const pipeline = await prisma.pipeline.findFirst({
            where: { id: input.pipelineId, userId: ownerId },
            include: { stages: true },
        });
        if (!pipeline) {
            return NextResponse.json({ status: false, message: "Funil não encontrado" }, { status: 404 });
        }

        const stage = pipeline.stages.find((s) => s.id === input.stageId);
        if (!stage) {
            return NextResponse.json({ status: false, message: "Etapa não pertence a este funil" }, { status: 400 });
        }

        const canAccess = await canAccessSession(user.id, user.role, input.sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão para esta sessão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ id: input.sessionId }, { sessionId: input.sessionId }] },
            select: { id: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão WhatsApp não encontrada" }, { status: 404 });
        }

        const baseSlug = slugify(input.slug || input.locationLabel || input.title);
        let finalSlug = baseSlug;
        const existing = await prisma.crmPublicForm.findUnique({ where: { slug: finalSlug }, select: { id: true } });
        if (existing) {
            finalSlug = `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;
        }

        const categories =
            input.categories && input.categories.length > 0
                ? input.categories
                : ["Manutenção", "Reclamação", "Sugestão", "Encomenda / Portaria", "Reserva de Área Comum"];

        const created = await prisma.crmPublicForm.create({
            data: {
                slug: finalSlug,
                userId: ownerId,
                pipelineId: pipeline.id,
                stageId: stage.id,
                sessionId: session.id,
                title: input.title,
                subtitle: input.subtitle || null,
                locationLabel: input.locationLabel || null,
                extraFieldLabel: input.extraFieldLabel !== undefined ? input.extraFieldLabel || null : (input.customFields?.[0]?.label ?? "Bloco / Apartamento"),
                extraFieldRequired: input.extraFieldRequired ?? input.customFields?.[0]?.required ?? true,
                ...(input.customFields !== undefined ? { customFieldsJson: input.customFields } : {}),
                categoriesJson: categories,
                defaultPriority: input.defaultPriority || "NORMAL",
                sendWhatsappConfirm: input.sendWhatsappConfirm ?? true,
                confirmMessage:
                    input.confirmMessage ||
                    "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) referente a *{extra}* — Protocolo *{protocolo}*. Nossa equipe já está analisando e te atualiza por aqui!",
                isActive: true,
            },
            include: {
                pipeline: { select: { id: true, name: true } },
                stage: { select: { id: true, name: true, color: true } },
                session: { select: { id: true, sessionId: true, name: true, status: true } },
            },
        });

        return NextResponse.json({ status: true, message: "Formulário criado!", data: created }, { status: 201 });
    } catch (err) {
        console.error("POST /api/crm/forms error:", err);
        return NextResponse.json({ status: false, message: "Erro ao criar formulário" }, { status: 500 });
    }
}
