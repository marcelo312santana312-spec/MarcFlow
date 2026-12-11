import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, hasRole } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { z } from "zod";
import { getPublicBaseUrl } from "@/modules/instagram/validation";
import { processInstagramIncomingEvent } from "@/modules/instagram/automation";

const createRuleSchema = z.object({
    accountId: z.string().min(1),
    name: z.string().min(2),
    triggerType: z.enum(["COMMENT", "DM", "BOTH"]).default("COMMENT"),
    keyword: z.string().min(1),
    matchMode: z.enum(["CONTAINS", "EXACT", "ANY"]).default("CONTAINS"),
    publicReplyText: z.string().nullable().optional(),
    dmMessageText: z.string().min(2),
    mediaId: z.string().nullable().optional(),
    isActive: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const [rules, logs] = await Promise.all([
            prisma.instagramKeywordRule.findMany({
                where: { userId: ownerId },
                orderBy: { createdAt: "desc" },
                include: {
                    account: { select: { id: true, username: true, igUserId: true } },
                },
            }),
            prisma.instagramAutomationLog.findMany({
                where: { account: { userId: ownerId } },
                orderBy: { createdAt: "desc" },
                take: 25,
                include: {
                    rule: { select: { id: true, name: true } },
                    account: { select: { id: true, username: true } },
                },
            }),
        ]);

        const verifyToken =
            user.role === "SUPERADMIN"
                ? (
                      process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN ||
                      process.env.WEBHOOK_VERIFY_TOKEN ||
                      ""
                  ).trim()
                : "";

        return NextResponse.json({
            status: true,
            data: {
                rules,
                logs,
                webhookUrl: `${getPublicBaseUrl()}/api/instagram/webhook`,
                verifyToken,
            },
        });
    } catch (error) {
        console.error("GET /api/instagram/automations error:", error);
        return NextResponse.json({ status: false, message: "Erro ao carregar automações" }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const body = await req.json();

        if (body?.action === "simulate") {
            const accountId = String(body.accountId || "");
            const eventType = body.eventType === "DM" ? "DM" : "COMMENT";
            const text = String(body.text || "EU QUERO");
            const acc = await prisma.instagramAccount.findFirst({
                where: { id: accountId, userId: ownerId },
            });
            if (!acc) {
                return NextResponse.json({ status: false, message: "Conta Instagram não encontrada" }, { status: 404 });
            }

            const res = await processInstagramIncomingEvent({
                accountId: acc.id,
                igUserId: acc.igUserId,
                eventType,
                externalEventId: `sim_${Date.now()}`,
                senderUsername: "cliente_teste",
                text,
                dryRun: true,
            });

            return NextResponse.json({
                status: res.matched,
                message:
                    res.message ||
                    "Nenhuma regra ativa casou com o texto simulado. Confira a palavra-chave!",
                data: res,
            });
        }

        const parsed = createRuleSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Dados inválidos", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const input = parsed.data;
        const account = await prisma.instagramAccount.findFirst({
            where: { id: input.accountId, userId: ownerId },
        });
        if (!account) {
            return NextResponse.json({ status: false, message: "Conta do Instagram não encontrada" }, { status: 404 });
        }

        const rule = await prisma.instagramKeywordRule.create({
            data: {
                userId: ownerId,
                accountId: account.id,
                name: input.name.trim(),
                triggerType: input.triggerType,
                keyword: input.keyword.trim(),
                matchMode: input.matchMode,
                publicReplyText: input.publicReplyText?.trim() || null,
                dmMessageText: input.dmMessageText.trim(),
                mediaId: input.mediaId?.trim() || null,
                isActive: input.isActive,
            },
            include: {
                account: { select: { id: true, username: true, igUserId: true } },
            },
        });

        return NextResponse.json({ status: true, message: "Regra criada com sucesso!", data: rule }, { status: 201 });
    } catch (error) {
        console.error("POST /api/instagram/automations error:", error);
        return NextResponse.json({ status: false, message: "Erro ao salvar automação" }, { status: 500 });
    }
}
