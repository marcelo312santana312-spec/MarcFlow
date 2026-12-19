import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { normalizeBrPhoneDigits, normalizeJid } from "@/lib/jid-utils";
import { waManager } from "@/modules/whatsapp/manager";

// Rate-limit em memória por IP (máx. 10 envios a cada 10 minutos)
const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX_REQ = 10;
const ipHits = new Map<string, number[]>();

function checkIpRateLimit(ip: string): boolean {
    const now = Date.now();
    const list = (ipHits.get(ip) || []).filter((ts) => now - ts <= RATE_WINDOW_MS);
    if (list.length >= RATE_MAX_REQ) {
        ipHits.set(ip, list);
        return false;
    }
    list.push(now);
    ipHits.set(ip, list);
    if (ipHits.size > 2000) {
        const firstKey = ipHits.keys().next().value;
        if (firstKey) ipHits.delete(firstKey);
    }
    return true;
}

const submissionSchema = z.object({
    name: z.string().trim().min(2, "Informe seu nome").max(120),
    phone: z.string().trim().min(8, "Informe seu WhatsApp com DDD").max(30),
    category: z.string().trim().max(80).optional().default("Solicitação"),
    extraValue: z.string().trim().max(150).optional().default(""),
    customValues: z.record(z.string(), z.string().max(1000)).optional().default({}),
    description: z.string().trim().min(5, "Descreva sua solicitação com mais detalhes").max(2000),
    urgency: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
});

export async function GET(
    _req: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const { slug } = await context.params;
        const form = await prisma.crmPublicForm.findUnique({
            where: { slug },
            select: {
                id: true,
                slug: true,
                title: true,
                subtitle: true,
                locationLabel: true,
                extraFieldLabel: true,
                extraFieldRequired: true,
                customFieldsJson: true,
                categoriesJson: true,
                isActive: true,
                user: {
                    select: {
                        brandName: true,
                        brandLogoUrl: true,
                        brandPrimaryColor: true,
                    },
                },
            },
        });

        if (!form || !form.isActive) {
            return NextResponse.json(
                { status: false, message: "Formulário não encontrado ou desativado." },
                { status: 404 }
            );
        }

        const categories = Array.isArray(form.categoriesJson)
            ? form.categoriesJson.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            : [];

        const rawCustomFields = Array.isArray(form.customFieldsJson) ? (form.customFieldsJson as any[]) : null;
        const customFields =
            rawCustomFields !== null
                ? rawCustomFields
                : form.extraFieldLabel
                ? [{ id: "extra", label: form.extraFieldLabel, type: "text", required: form.extraFieldRequired, placeholder: "" }]
                : [];

        return NextResponse.json({
            status: true,
            data: {
                id: form.id,
                slug: form.slug,
                title: form.title,
                subtitle: form.subtitle,
                locationLabel: form.locationLabel,
                extraFieldLabel: form.extraFieldLabel,
                extraFieldRequired: form.extraFieldRequired,
                customFields,
                categories,
                brand: {
                    name: form.user?.brandName || null,
                    logoUrl: form.user?.brandLogoUrl || null,
                    primaryColor: form.user?.brandPrimaryColor || "#0E8A4F",
                },
            },
        });
    } catch (err) {
        console.error("GET /api/public/forms/[slug] error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar formulário" }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const ip =
            req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            req.headers.get("x-real-ip") ||
            "unknown";
        if (!checkIpRateLimit(ip)) {
            return NextResponse.json(
                { status: false, message: "Muitos envios seguidos. Aguarde alguns minutos e tente novamente." },
                { status: 429 }
            );
        }

        const { slug } = await context.params;
        const form = await prisma.crmPublicForm.findUnique({
            where: { slug },
            include: {
                session: { select: { id: true, sessionId: true, status: true } },
                stage: { select: { id: true, name: true } },
            },
        });

        if (!form || !form.isActive) {
            return NextResponse.json(
                { status: false, message: "Formulário indisponível ou desativado." },
                { status: 404 }
            );
        }

        const body = await req.json().catch(() => ({}));
        const parsed = submissionSchema.safeParse(body);
        if (!parsed.success) {
            const firstErr = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
            return NextResponse.json(
                { status: false, message: firstErr || "Verifique os campos preenchidos." },
                { status: 400 }
            );
        }

        const input = parsed.data;
        const definedFields: Array<{ id: string; label: string; required?: boolean }> = Array.isArray(form.customFieldsJson)
            ? (form.customFieldsJson as any[])
            : form.extraFieldLabel
            ? [{ id: "extra", label: form.extraFieldLabel, required: form.extraFieldRequired }]
            : [];

        const resolvedCustomEntries: Array<{ label: string; value: string }> = [];
        for (const f of definedFields) {
            const val = (input.customValues?.[f.id] ?? (f.id === "extra" ? input.extraValue : "") ?? "").trim();
            if (f.required && !val) {
                return NextResponse.json(
                    { status: false, message: `O campo "${f.label}" é obrigatório.` },
                    { status: 400 }
                );
            }
            if (val) resolvedCustomEntries.push({ label: f.label, value: val });
        }

        const digits = normalizeBrPhoneDigits(input.phone);
        if (!digits || digits.length < 10) {
            return NextResponse.json(
                { status: false, message: "Informe um número de WhatsApp válido com DDD." },
                { status: 400 }
            );
        }

        const contactJid = normalizeJid(`${digits}@s.whatsapp.net`);
        const protocol = `REQ-${Date.now().toString(36).slice(-5).toUpperCase()}`;
        const category = input.category?.trim() || "Solicitação";
        const extraStr = resolvedCustomEntries[0]?.value || input.extraValue?.trim() || "";

        const titleParts = [`[${category}]`];
        if (extraStr) titleParts.push(extraStr);
        titleParts.push(`— ${input.name}`);
        const dealTitle = titleParts.join(" ").slice(0, 180);

        const priority = input.urgency || form.defaultPriority || "NORMAL";
        const now = new Date();

        const noteLines = [
            `📋 *Solicitação via QR Code / Formulário Público* (${protocol})`,
            `• Formulário: ${form.title}`,
            ...(form.locationLabel ? [`• Local / Origem: ${form.locationLabel}`] : []),
            `• Categoria: ${category}`,
            ...resolvedCustomEntries.map((e) => `• ${e.label}: ${e.value}`),
            `• Solicitante: ${input.name} (${digits})`,
            "",
            `📝 Descrição:`,
            input.description,
        ];

        const createdDeal = await prisma.deal.create({
            data: {
                pipelineId: form.pipelineId,
                stageId: form.stageId,
                sessionId: form.sessionId,
                contactJid,
                contactName: input.name,
                contactPhone: digits,
                title: dealTitle,
                valueCents: 0,
                status: "OPEN",
                priority,
                lastInteractionAt: now,
            },
        });

        await Promise.all([
            prisma.dealNote.create({
                data: {
                    dealId: createdDeal.id,
                    authorName: form.locationLabel ? `QR Code (${form.locationLabel})` : "Formulário Público",
                    content: noteLines.join("\n"),
                },
            }),
            prisma.dealAuditLog.create({
                data: {
                    dealId: createdDeal.id,
                    actorName: "Formulário Público QR",
                    action: "CREATED",
                    summary: `Solicitação ${protocol} recebida pelo formulário "${form.title}"${
                        form.locationLabel ? ` (${form.locationLabel})` : ""
                    }.`,
                },
            }),
            prisma.crmPublicForm.update({
                where: { id: form.id },
                data: { submissionCount: { increment: 1 } },
            }),
        ]);

        // Confirmação automática opcional no WhatsApp do morador/cliente
        let whatsappSent = false;
        if (form.sendWhatsappConfirm && form.session?.sessionId) {
            const inst = waManager.getInstance(form.session.sessionId);
            if (inst?.socket && inst.status === "CONNECTED") {
                const firstName = input.name.split(/\s+/)[0] || input.name;
                const template =
                    form.confirmMessage?.trim() ||
                    "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) — Protocolo *{protocolo}*. Nossa equipe já está cuidando disso!";
                const text = template
                    .replace(/\{nome\}/gi, firstName)
                    .replace(/\{categoria\}/gi, category)
                    .replace(/\{extra\}/gi, extraStr || form.locationLabel || "sua solicitação")
                    .replace(/\{protocolo\}/gi, protocol);
                try {
                    await (inst.socket as WASocket).sendMessage(contactJid, { text });
                    whatsappSent = true;
                } catch (err) {
                    logger.warn("CrmPublicForm", `Falha ao enviar confirmação WhatsApp (${protocol}):`, err);
                }
            }
        }

        return NextResponse.json(
            {
                status: true,
                message: "Solicitação registrada com sucesso!",
                data: {
                    protocol,
                    dealId: createdDeal.id,
                    whatsappSent,
                },
            },
            { status: 201 }
        );
    } catch (err) {
        console.error("POST /api/public/forms/[slug] error:", err);
        return NextResponse.json(
            { status: false, message: "Erro ao enviar solicitação. Tente novamente." },
            { status: 500 }
        );
    }
}
