import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/lib/crm-pipeline";

const createBlockSchema = z.object({
    title: z.string().trim().min(2, "Informe o motivo (ex.: Férias, Recesso)").max(160),
    startAt: z.string().min(1),
    endAt: z.string().min(1),
    allDay: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        const ownerId = await getTeamOwnerId(user.id);
        const blocks = await prisma.agendaBlock.findMany({
            where: { userId: ownerId },
            orderBy: { startAt: "asc" },
        });
        return NextResponse.json({ status: true, data: blocks });
    } catch (err) {
        console.error("GET /api/agenda/blocks error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar bloqueios" }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        if (user.role === "STAFF") {
            return NextResponse.json({ status: false, message: "Apenas administradores podem bloquear a agenda." }, { status: 403 });
        }

        const body = await req.json();
        const parsed = createBlockSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Dados inválidos" }, { status: 400 });
        }

        const startDate = new Date(parsed.data.startAt);
        const endDate = new Date(parsed.data.endAt);
        if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
            return NextResponse.json({ status: false, message: "Período inválido: a data final deve ser igual ou após a inicial." }, { status: 400 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const created = await prisma.agendaBlock.create({
            data: {
                userId: ownerId,
                title: parsed.data.title,
                startAt: startDate,
                endAt: endDate,
                allDay: parsed.data.allDay,
            },
        });

        return NextResponse.json({ status: true, message: "Bloqueio de agenda criado!", data: created }, { status: 201 });
    } catch (err) {
        console.error("POST /api/agenda/blocks error:", err);
        return NextResponse.json({ status: false, message: "Erro ao criar bloqueio" }, { status: 500 });
    }
}
