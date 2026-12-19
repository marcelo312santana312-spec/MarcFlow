import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/lib/crm-pipeline";
import { getOrDefaultAgendaSettings } from "@/lib/agenda-availability";

const hmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const settingsSchema = z.object({
    workingDays: z.array(z.number().int().min(0).max(6)).min(1),
    openTime: z.string().regex(hmRegex, "Horário de abertura inválido (HH:MM)"),
    closeTime: z.string().regex(hmRegex, "Horário de fechamento inválido (HH:MM)"),
    breakStart: z.string().regex(hmRegex).nullable().optional(),
    breakEnd: z.string().regex(hmRegex).nullable().optional(),
    slotDurationMin: z.number().int().min(15).max(240),
    maxConcurrent: z.number().int().min(1).max(50),
    minLeadMinutes: z.number().int().min(0).max(1440).optional(),
    maxAdvanceDays: z.number().int().min(1).max(180).optional(),
});

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        const ownerId = await getTeamOwnerId(user.id);
        const settings = await getOrDefaultAgendaSettings(ownerId);
        return NextResponse.json({ status: true, data: settings });
    } catch (err) {
        console.error("GET /api/agenda/settings error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar expediente" }, { status: 500 });
    }
}

export async function PUT(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Apenas administradores podem alterar o expediente." }, { status: 403 });
        }

        const body = await req.json();
        const parsed = settingsSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Dados inválidos", error: parsed.error.flatten() }, { status: 400 });
        }

        const d = parsed.data;
        if (d.openTime >= d.closeTime) {
            return NextResponse.json({ status: false, message: "Horário de fechamento deve ser após a abertura." }, { status: 400 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        await prisma.agendaSettings.upsert({
            where: { userId: ownerId },
            create: {
                userId: ownerId,
                workingDaysJson: [...new Set(d.workingDays)].sort((a, b) => a - b),
                openTime: d.openTime,
                closeTime: d.closeTime,
                breakStart: d.breakStart || null,
                breakEnd: d.breakEnd || null,
                slotDurationMin: d.slotDurationMin,
                maxConcurrent: d.maxConcurrent,
                minLeadMinutes: d.minLeadMinutes ?? 30,
                maxAdvanceDays: d.maxAdvanceDays ?? 30,
            },
            update: {
                workingDaysJson: [...new Set(d.workingDays)].sort((a, b) => a - b),
                openTime: d.openTime,
                closeTime: d.closeTime,
                breakStart: d.breakStart || null,
                breakEnd: d.breakEnd || null,
                slotDurationMin: d.slotDurationMin,
                maxConcurrent: d.maxConcurrent,
                ...(d.minLeadMinutes !== undefined && { minLeadMinutes: d.minLeadMinutes }),
                ...(d.maxAdvanceDays !== undefined && { maxAdvanceDays: d.maxAdvanceDays }),
            },
        });

        const updated = await getOrDefaultAgendaSettings(ownerId);
        return NextResponse.json({ status: true, message: "Expediente salvo!", data: updated });
    } catch (err) {
        console.error("PUT /api/agenda/settings error:", err);
        return NextResponse.json({ status: false, message: "Erro ao salvar expediente" }, { status: 500 });
    }
}
