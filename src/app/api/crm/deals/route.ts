import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { checkPlanFeature } from "@/lib/subscription";
import { batchResolveToPhoneJid, formatPhoneLabel, normalizeBrPhoneDigits, normalizeJid, resolveLidWithOptionalSocket, resolveToPhoneJid } from "@/lib/jid-utils";
import { waManager } from "@/modules/whatsapp/manager";
import { z } from "zod";
import {
    cleanPhoneFromJid,
    ensureDefaultPipeline,
    getTeamOwnerId,
    getUserAccessibleSessionIds,
    resolveSession,
} from "../_helpers";
import {
    DEAL_INCLUDE,
    DEAL_LIST_INCLUDE,
    formatCentsBRL,
    isStaffRole,
    recordDealAudit,
    triggerStageAutomationAndStock,
} from "../_audit";

const createDealSchema = z.object({
    sessionId: z.string().min(1),
    contactJid: z.string().optional().default(""),
    contactName: z.string().optional().nullable(),
    contactPhone: z.string().optional().nullable(),
    title: z.string().min(1),
    valueCents: z.number().int().min(0).max(2_000_000_000).optional().default(0),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional().default("NORMAL"),
    pipelineId: z.string().optional(),
    stageId: z.string().optional(),
    assignedUserId: z.string().optional().nullable(),
    productId: z.string().optional().nullable(),
    pauseFollowUpOnReply: z.boolean().optional().default(true),
    followUpAt: z.string().datetime().optional().nullable(),
});

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const crmCheck = await checkPlanFeature(user.id, "crm");
        if (!crmCheck.allowed) {
            return NextResponse.json(
                { status: false, message: crmCheck.reason },
                { status: 403 }
            );
        }

        const { searchParams } = new URL(req.url);
        const sessionParam = searchParams.get("sessionId");
        const pipelineId = searchParams.get("pipelineId");
        const stageId = searchParams.get("stageId");
        const status = searchParams.get("status");
        const contactJid = searchParams.get("contactJid");
        const assignedUserId = searchParams.get("assignedUserId");
        const includeArchived = searchParams.get("includeArchived") === "true";
        const search = searchParams.get("search")?.trim();

        let sessionIds = await getUserAccessibleSessionIds(user.id, user.role);

        if (sessionParam) {
            const resolved = await resolveSession(sessionParam);
            if (!resolved) {
                return NextResponse.json({ status: true, data: [] });
            }
            const canAccess = await canAccessSession(
                user.id,
                user.role,
                resolved.id
            );
            if (!canAccess) {
                return NextResponse.json(
                    { status: false, message: "Sem permissão para esta sessão" },
                    { status: 403 }
                );
            }
            sessionIds = [resolved.id];
        }

        if (sessionIds.length === 0) {
            return NextResponse.json({ status: true, data: [] });
        }

        const where: Record<string, unknown> = {
            sessionId: { in: sessionIds },
            ...(includeArchived ? {} : { archivedAt: null }),
        };

        if (isStaffRole(user.role)) {
            if (assignedUserId === "UNASSIGNED") {
                where.assignedUserId = null;
                where.stage = { adminOnly: false };
            } else if (assignedUserId === "MINE") {
                where.assignedUserId = user.id;
            } else {
                where.OR = [
                    { assignedUserId: user.id },
                    { assignedUserId: null, stage: { adminOnly: false } },
                ];
            }
        } else if (assignedUserId === "UNASSIGNED") {
            where.assignedUserId = null;
        } else if (assignedUserId && assignedUserId !== "ALL") {
            where.assignedUserId = assignedUserId;
        }

        if (pipelineId) where.pipelineId = pipelineId;
        if (stageId) where.stageId = stageId;
        if (status && status !== "ALL") where.status = status;
        if (contactJid) where.contactJid = contactJid;
        if (search) {
            const searchOr = [
                { title: { contains: search } },
                { contactName: { contains: search } },
                { contactPhone: { contains: search } },
                { contactJid: { contains: search } },
            ];
            if (where.OR) {
                where.AND = [{ OR: where.OR }, { OR: searchOr }];
                delete where.OR;
            } else {
                where.OR = searchOr;
            }
        }

        const rawDeals = await prisma.deal.findMany({
            where,
            orderBy: [{ updatedAt: "desc" }],
            include: DEAL_LIST_INCLUDE,
        });

        // Regra de carteira: ocultar cards PERDIDOS do consultor (STAFF) após X dias configurados no funil
        let deals = rawDeals;
        if (isStaffRole(user.role) && rawDeals.some((d) => d.status === "LOST")) {
            const plIds = [...new Set(rawDeals.map((d) => d.pipelineId))];
            const pls = await prisma.pipeline.findMany({
                where: { id: { in: plIds } },
                select: { id: true, hideLostFromStaffAfterDays: true },
            });
            const hideMap = new Map(pls.map((p) => [p.id, p.hideLostFromStaffAfterDays || 0]));
            const nowMs = Date.now();
            deals = rawDeals.filter((d) => {
                if (d.status !== "LOST") return true;
                const maxDays = hideMap.get(d.pipelineId) || 0;
                if (maxDays <= 0) return true;
                const ageMs = nowMs - new Date(d.updatedAt).getTime();
                return ageMs <= maxDays * 24 * 3600_000;
            });
        }

        // Resolve @lid contacts to real phone numbers in batch for display
        const lidBySession = new Map<string, string[]>();
        for (const d of deals) {
            if (d.contactJid.endsWith("@lid")) {
                const list = lidBySession.get(d.sessionId) || [];
                list.push(d.contactJid);
                lidBySession.set(d.sessionId, list);
            }
        }
        const resolvedBySession = new Map<string, Map<string, string>>();
        await Promise.all(
            Array.from(lidBySession.entries()).map(async ([sessId, jids]) => {
                const map = await batchResolveToPhoneJid(jids, sessId).catch(() => new Map<string, string>());
                resolvedBySession.set(sessId, map);
            })
        );

        const enrichedDeals = await Promise.all(
            deals.map(async (d) => {
                if (!d.contactJid.endsWith("@lid")) return d;
                let resolvedJid = resolvedBySession.get(d.sessionId)?.get(d.contactJid);
                if (!resolvedJid || resolvedJid.endsWith("@lid")) {
                    const sock = waManager.getInstance(d.session?.sessionId)?.socket;
                    resolvedJid = await resolveLidWithOptionalSocket(d.contactJid, d.sessionId, sock).catch(() => d.contactJid);
                }
                if (resolvedJid && resolvedJid.endsWith("@s.whatsapp.net")) {
                    const digits = resolvedJid.split("@")[0].replace(/\D/g, "");
                    const lidRaw = d.contactJid.split("@")[0];
                    const cleanTitle =
                        digits && d.title.includes(lidRaw)
                            ? d.title.replace(lidRaw, formatPhoneLabel(digits))
                            : d.title;
                    return {
                        ...d,
                        title: cleanTitle,
                        contactPhone: digits || d.contactPhone,
                    };
                }
                // Never expose raw @lid numeric ID as if it were a phone number
                const lidRaw = d.contactJid.split("@")[0];
                return {
                    ...d,
                    contactPhone: d.contactPhone === lidRaw ? null : d.contactPhone,
                };
            })
        );

        // Carrega contadores de mensagens não lidas do WhatsApp (ChatState) em uma única consulta
        const unreadStates =
            sessionIds.length > 0
                ? await prisma.chatState
                      .findMany({
                          where: { sessionId: { in: sessionIds }, unreadCount: { gt: 0 } },
                          select: { sessionId: true, jid: true, unreadCount: true },
                      })
                      .catch(() => [])
                : [];

        const unreadByExact = new Map<string, number>();
        const unreadByLast8 = new Map<string, number>();
        for (const st of unreadStates) {
            const exactKey = `${st.sessionId}:${st.jid}`;
            unreadByExact.set(exactKey, Math.max(unreadByExact.get(exactKey) || 0, st.unreadCount));
            if (st.jid.endsWith("@s.whatsapp.net")) {
                const digits = st.jid.split("@")[0].replace(/\D/g, "");
                if (digits.length >= 8) {
                    const last8Key = `${st.sessionId}:${digits.slice(-8)}`;
                    unreadByLast8.set(last8Key, Math.max(unreadByLast8.get(last8Key) || 0, st.unreadCount));
                }
            }
        }

        const dealsWithUnread = enrichedDeals.map((d) => {
            let unreadCount = unreadByExact.get(`${d.sessionId}:${d.contactJid}`) || 0;
            if (!unreadCount) {
                const resolved = resolvedBySession.get(d.sessionId)?.get(d.contactJid);
                if (resolved) {
                    unreadCount = unreadByExact.get(`${d.sessionId}:${resolved}`) || 0;
                }
            }
            if (!unreadCount) {
                const digits = (d.contactPhone || d.contactJid.split("@")[0] || "").replace(/\D/g, "");
                if (digits.length >= 8 && !d.contactJid.endsWith("@manual")) {
                    unreadCount = unreadByLast8.get(`${d.sessionId}:${digits.slice(-8)}`) || 0;
                }
            }
            return { ...d, unreadCount };
        });

        return NextResponse.json({
            status: true,
            data: dealsWithUnread,
        });
    } catch (error) {
        console.error("GET /api/crm/deals error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao buscar negócios" },
            { status: 500 }
        );
    }
}

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const body = await req.json();
        const parsed = createDealSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                {
                    status: false,
                    message: "Dados inválidos",
                    error: parsed.error.flatten(),
                },
                { status: 400 }
            );
        }

        const input = parsed.data;
        const resolvedSession = await resolveSession(input.sessionId);
        if (!resolvedSession) {
            return NextResponse.json(
                { status: false, message: "Sessão não encontrada" },
                { status: 404 }
            );
        }

        const canAccess = await canAccessSession(
            user.id,
            user.role,
            resolvedSession.id
        );
        if (!canAccess) {
            return NextResponse.json(
                { status: false, message: "Sem permissão para esta sessão" },
                { status: 403 }
            );
        }

        const ownerId = await getTeamOwnerId(user.id);
        let pipelineId = input.pipelineId;
        let stageId = input.stageId;

        if (!pipelineId || !stageId) {
            const pipelines = await ensureDefaultPipeline(ownerId);
            const targetPipeline =
                (pipelineId
                    ? pipelines.find((p) => p.id === pipelineId)
                    : pipelines[0]) || pipelines[0];
            pipelineId = targetPipeline.id;
            const targetStage =
                (stageId
                    ? targetPipeline.stages.find((s) => s.id === stageId)
                    : targetPipeline.stages[0]) || targetPipeline.stages[0];
            if (!targetStage) {
                return NextResponse.json(
                    { status: false, message: "Funil sem estágios configurados" },
                    { status: 400 }
                );
            }
            stageId = targetStage.id;
        }

        const stage = await prisma.pipelineStage.findFirst({
            where: { id: stageId, pipelineId },
        });
        if (!stage) {
            return NextResponse.json(
                { status: false, message: "Estágio inválido para este funil" },
                { status: 400 }
            );
        }

        const initialStatus = stage.isWon ? "WON" : stage.isLost ? "LOST" : "OPEN";
        let resolvedValueCents = input.valueCents;
        let resolvedProductId: string | null = input.productId || null;

        if (resolvedProductId) {
            const product = await prisma.product.findFirst({
                where: { id: resolvedProductId, userId: ownerId },
                select: { id: true, priceCents: true },
            });
            if (!product) {
                resolvedProductId = null;
            } else if (isStaffRole(user.role) || resolvedValueCents === 0) {
                resolvedValueCents = product.priceCents;
            }
        }

        const rawPhoneDigits = normalizeBrPhoneDigits(input.contactPhone);
        let finalJid = (input.contactJid || "").trim();
        if (!finalJid) {
            finalJid = rawPhoneDigits
                ? `${rawPhoneDigits}@s.whatsapp.net`
                : `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@manual`;
        } else if (finalJid.endsWith("@lid")) {
            const resolvedPhoneJid = await resolveToPhoneJid(finalJid, resolvedSession.id).catch(() => null);
            if (resolvedPhoneJid && resolvedPhoneJid.endsWith("@s.whatsapp.net")) {
                finalJid = normalizeJid(resolvedPhoneJid);
            }
        } else {
            finalJid = normalizeJid(finalJid);
        }

        const finalPhone =
            rawPhoneDigits ||
            (finalJid.endsWith("@s.whatsapp.net") ? normalizeBrPhoneDigits(cleanPhoneFromJid(finalJid)) : null);

        let assignedUserId: string | null = input.assignedUserId ?? null;
        if (isStaffRole(user.role) && !assignedUserId) {
            assignedUserId = user.id;
        }
        if (assignedUserId && user.role !== "SUPERADMIN") {
            const validMember = await prisma.user.findFirst({
                where: { id: assignedUserId, OR: [{ id: ownerId }, { ownerId }] },
                select: { id: true },
            });
            if (!validMember) assignedUserId = isStaffRole(user.role) ? user.id : null;
        }

        const deal = await prisma.deal.create({
            data: {
                pipelineId,
                stageId,
                sessionId: resolvedSession.id,
                contactJid: finalJid,
                contactName: input.contactName?.trim() || null,
                contactPhone: finalPhone,
                title: input.title,
                valueCents: resolvedValueCents,
                status: initialStatus,
                priority: input.priority || "NORMAL",
                assignedUserId,
                productId: resolvedProductId,
                pauseFollowUpOnReply: input.pauseFollowUpOnReply,
                followUpAt: input.followUpAt ? new Date(input.followUpAt) : null,
            },
            include: DEAL_INCLUDE,
        });

        // Sync saved contact name into the session Contacts book when linked to a real WhatsApp JID
        if (deal.contactName && deal.contactJid.endsWith("@s.whatsapp.net")) {
            prisma.contact
                .upsert({
                    where: { sessionId_jid: { sessionId: resolvedSession.id, jid: deal.contactJid } },
                    create: { sessionId: resolvedSession.id, jid: deal.contactJid, name: deal.contactName },
                    update: { name: deal.contactName },
                })
                .catch(() => undefined);
        }

        const actorName = user.name || user.email;
        await recordDealAudit({
            dealId: deal.id,
            userId: user.id,
            actorName,
            action: "CREATED",
            summary: `Negócio criado na etapa "${stage.name}" no valor de ${formatCentsBRL(deal.valueCents)}.`,
            metadata: { stageId: stage.id, valueCents: deal.valueCents, assignedUserId },
        });

        await triggerStageAutomationAndStock({
            dealId: deal.id,
            sessionDbId: resolvedSession.id,
            sessionSlug: resolvedSession.sessionId,
            contactJid: deal.contactJid,
            contactName: deal.contactName,
            dealTitle: deal.title,
            valueCents: deal.valueCents,
            stageName: stage.name,
            stageAutoMessage: stage.autoMessage,
            becameWon: initialStatus === "WON",
            productId: deal.productId,
            actorName,
            userId: user.id,
        });

        const freshDeal = await prisma.deal.findUnique({
            where: { id: deal.id },
            include: DEAL_INCLUDE,
        });

        return NextResponse.json(
            {
                status: true,
                message: "Negócio criado com sucesso",
                data: freshDeal || deal,
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/crm/deals error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao criar negócio" },
            { status: 500 }
        );
    }
}
