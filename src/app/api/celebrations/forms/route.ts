import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, hasRole, getAccessibleSessions, canAccessSession } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { z } from "zod";
import crypto from "crypto";
import { getNextOccurrence, getZonedDateParts } from "@/modules/celebration/dates";

const questionSchema = z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    type: z.enum(["text", "select", "multiselect"]),
    options: z.array(z.string()).optional(),
    required: z.boolean().optional(),
    placeholder: z.string().optional(),
});

const createFormSchema = z.object({
    title: z.string().min(2, "Título é obrigatório"),
    slug: z.string().optional(),
    description: z.string().nullable().optional(),
    whatsappSessionId: z.string().nullable().optional(),
    daysBefore: z.number().int().min(0).max(90).optional().default(7),
    followUpDays: z.array(z.number().int().min(0).max(90)).optional().default([2, 0]),
    sendHourBr: z.number().int().min(0).max(23).optional().default(9),
    maxProducts: z.number().int().min(1).max(3).optional().default(2),
    aiEnabled: z.boolean().optional().default(true),
    aiPromptHint: z.string().nullable().optional(),
    messageTemplate: z.string().nullable().optional(),
    discountPercent: z.number().int().min(0).max(95).nullable().optional(),
    couponPrefix: z.string().max(16).nullable().optional(),
    autoCreateDeal: z.boolean().optional().default(true),
    labelName: z.string().max(40).nullable().optional().default("Aniversariante"),
    productCategories: z.array(z.string()).nullable().optional(),
    includeAffiliateLink: z.boolean().optional().default(true),
    themeColor: z.string().optional().default("#10b981"),
    isActive: z.boolean().optional().default(true),
    questions: z.array(questionSchema).optional(),
});

const DEFAULT_QUESTIONS = [
    {
        id: "preferencia_estilo",
        label: "Qual estilo ou categoria de produto você mais gosta?",
        type: "text" as const,
        required: true,
        placeholder: "Ex: Perfumes doces, amadeirados, kits presente, eletrônicos...",
    },
    {
        id: "faixa_orcamento",
        label: "Qual faixa de valor costuma preferir para presentes/ofertas?",
        type: "select" as const,
        required: false,
        options: ["Até R$ 100", "Entre R$ 100 e R$ 250", "Acima de R$ 250", "Sem preferência"],
    },
    {
        id: "observacoes",
        label: "Alguma preferência especial ou recado que devemos considerar?",
        type: "text" as const,
        required: false,
        placeholder: "Ex: Adoro novidades, prefiro opções masculinas/femininas...",
    },
];

function slugify(text: string): string {
    const clean = text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 36);
    const suffix = crypto.randomBytes(2).toString("hex");
    return `${clean || "form-aniversario"}-${suffix}`;
}

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Acesso restrito a administradores" }, { status: 403 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const nowParts = getZonedDateParts(new Date(), "America/Sao_Paulo");

        const [forms, accessibleSessions, products] = await Promise.all([
            prisma.celebrationForm.findMany({
                where: { userId: ownerId },
                orderBy: { createdAt: "desc" },
                include: {
                    submissions: {
                        orderBy: { createdAt: "desc" },
                        include: {
                            dispatches: {
                                orderBy: { createdAt: "desc" },
                                take: 5,
                            },
                        },
                    },
                },
            }),
            getAccessibleSessions(user.id, user.role),
            prisma.product.findMany({
                where: { userId: ownerId },
                orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
            }),
        ]);

        const sessions = accessibleSessions.map((s) => ({
            id: s.id,
            sessionId: s.sessionId,
            name: s.name,
            status: s.status,
        }));

        const enrichedForms = forms.map((f) => ({
            ...f,
            submissions: f.submissions.map((sub) => {
                const next = getNextOccurrence(sub.eventMonth, sub.eventDay, nowParts);
                return {
                    ...sub,
                    nextOccasionDate: next.ymd,
                    daysRemaining: next.daysRemaining,
                    willNotifySoon: next.daysRemaining <= f.daysBefore && next.daysRemaining >= 0,
                };
            }),
        }));

        return NextResponse.json({
            status: true,
            data: {
                forms: enrichedForms,
                sessions,
                products,
            },
        });
    } catch (error) {
        console.error("GET /api/celebrations/forms error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao carregar formulários de datas comemorativas" },
            { status: 500 }
        );
    }
}

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Acesso restrito a administradores" }, { status: 403 });
        }

        const body = await req.json();
        const parsed = createFormSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Dados inválidos", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const ownerId = await getTeamOwnerId(user.id);
        const input = parsed.data;
        if (input.whatsappSessionId) {
            const canWa = await canAccessSession(user.id, user.role, input.whatsappSessionId);
            if (!canWa) {
                return NextResponse.json({ status: false, message: "Sem permissão para esta sessão do WhatsApp." }, { status: 403 });
            }
        }
        const baseSlug = input.slug?.trim() ? slugify(input.slug.trim()) : slugify(input.title);

        const created = await prisma.celebrationForm.create({
            data: {
                userId: ownerId,
                title: input.title.trim(),
                slug: baseSlug,
                description: input.description?.trim() || null,
                whatsappSessionId: input.whatsappSessionId || null,
                daysBefore: input.daysBefore,
                followUpDays: input.followUpDays,
                sendHourBr: input.sendHourBr,
                maxProducts: input.maxProducts,
                aiEnabled: input.aiEnabled,
                aiPromptHint: input.aiPromptHint?.trim() || null,
                messageTemplate: input.messageTemplate?.trim() || null,
                discountPercent: input.discountPercent ?? null,
                couponPrefix: input.couponPrefix?.trim() || null,
                autoCreateDeal: input.autoCreateDeal,
                labelName: input.labelName?.trim() || null,
                productCategories: input.productCategories && input.productCategories.length > 0 ? input.productCategories : undefined,
                includeAffiliateLink: input.includeAffiliateLink,
                themeColor: input.themeColor || "#10b981",
                isActive: input.isActive,
                questions: input.questions && input.questions.length > 0 ? input.questions : DEFAULT_QUESTIONS,
            },
        });

        return NextResponse.json(
            { status: true, message: "Formulário criado com sucesso!", data: created },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/celebrations/forms error:", error);
        return NextResponse.json({ status: false, message: "Erro ao criar formulário" }, { status: 500 });
    }
}
