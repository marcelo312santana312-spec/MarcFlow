import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { checkPlanFeature } from "@/lib/subscription";
import { batchResolveToPhoneJid, formatPhoneLabel, resolveLidWithOptionalSocket } from "@/lib/jid-utils";
import { waManager } from "@/modules/whatsapp/manager";
import {
    ensureDefaultPipeline,
    getTeamOwnerId,
    getUserAccessibleSessionIds,
    resolveSession,
} from "../_helpers";

export const dynamic = "force-dynamic";

/**
 * POST /api/crm/sync
 * Sincroniza conversas recentes do WhatsApp para Tickets e Negócios (Deals) no CRM.
 * Acessível para qualquer usuário autenticado com acesso à sessão (incluindo STAFF).
 */
export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const crmCheck = await checkPlanFeature(user.id, "crm");
        if (!crmCheck.allowed) {
            return NextResponse.json({ status: false, message: crmCheck.reason }, { status: 403 });
        }

        const body = await req.json().catch(() => ({}));
        const sessionParam = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
        const requestedPipelineId = typeof body?.pipelineId === "string" ? body.pipelineId.trim() : "";
        const createDeals = body?.createDeals !== false;
        const limitPerSession = Math.min(100, Math.max(10, Number(body?.limit) || 50));
        // Por padrão sincroniza apenas os últimos 7 dias para não puxar conversas antigas de meses atrás
        const rawDaysBack = body?.daysBack !== undefined ? Number(body.daysBack) : 7;
        const daysBack = Number.isFinite(rawDaysBack) && rawDaysBack >= 0 ? Math.min(90, rawDaysBack) : 7;
        const cutoffDate = daysBack > 0 ? new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000) : null;

        let targetSessionIds = await getUserAccessibleSessionIds(user.id, user.role);
        if (sessionParam && sessionParam !== "ALL") {
            const resolved = await resolveSession(sessionParam);
            if (!resolved) {
                return NextResponse.json({ status: false, message: "Sessão não encontrada." }, { status: 404 });
            }
            const allowed = await canAccessSession(user.id, user.role, resolved.id);
            if (!allowed) {
                return NextResponse.json({ status: false, message: "Sem permissão para esta sessão." }, { status: 403 });
            }
            targetSessionIds = [resolved.id];
        }

        if (targetSessionIds.length === 0) {
            return NextResponse.json({
                status: true,
                message: "Nenhuma sessão WhatsApp disponível para sincronizar.",
                data: { scanned: 0, syncedTickets: 0, syncedDeals: 0 },
            });
        }

        const ownerId = await getTeamOwnerId(user.id);
        const pipelines = await ensureDefaultPipeline(ownerId);
        const targetPipeline =
            (requestedPipelineId ? pipelines.find((p) => p.id === requestedPipelineId) : pipelines[0]) ||
            pipelines[0];
        const firstStage = targetPipeline?.stages?.[0];

        let scanned = 0;
        let syncedTickets = 0;
        let syncedDeals = 0;

        const dbSessions = await prisma.session.findMany({
            where: { id: { in: targetSessionIds } },
            select: { id: true, sessionId: true },
        });
        const sessionSlugById = new Map(dbSessions.map((s) => [s.id, s.sessionId]));

        for (const dbSessionId of targetSessionIds) {
            // Busca as conversas individuais mais recentes da sessão dentro da janela configurada
            const recentMsgs = await prisma.message.findMany({
                where: {
                    sessionId: dbSessionId,
                    ...(cutoffDate ? { timestamp: { gte: cutoffDate } } : {}),
                    NOT: [
                        { remoteJid: { endsWith: "@g.us" } },
                        { remoteJid: { endsWith: "@newsletter" } },
                        { remoteJid: "status@broadcast" },
                    ],
                },
                orderBy: { timestamp: "desc" },
                take: limitPerSession * 6,
                select: {
                    remoteJid: true,
                    timestamp: true,
                },
            });

            // Deduplica por remoteJid mantendo a última mensagem
            const latestByJid = new Map<string, Date>();
            for (const m of recentMsgs) {
                if (!m.remoteJid || latestByJid.has(m.remoteJid)) continue;
                latestByJid.set(m.remoteJid, m.timestamp);
                if (latestByJid.size >= limitPerSession) break;
            }

            if (latestByJid.size === 0) continue;

            const rawJids = Array.from(latestByJid.keys());
            scanned += rawJids.length;

            // Resolve @lid -> @s.whatsapp.net em lote
            const resolvedMap = await batchResolveToPhoneJid(rawJids, dbSessionId);

            // Busca contatos correspondentes por jid, lid ou remoteJidAlt
            const allLookupJids = Array.from(new Set([...rawJids, ...Array.from(resolvedMap.values())]));
            const contacts = await prisma.contact.findMany({
                where: {
                    sessionId: dbSessionId,
                    OR: [
                        { jid: { in: allLookupJids } },
                        { lid: { in: allLookupJids } },
                        { remoteJidAlt: { in: allLookupJids } },
                    ],
                },
                select: { jid: true, lid: true, remoteJidAlt: true, name: true, notify: true, verifiedName: true },
            });

            const contactNameMap = new Map<string, string>();
            for (const c of contacts) {
                const bestName = (c.name || c.verifiedName || c.notify || "").trim();
                if (!bestName) continue;
                contactNameMap.set(c.jid, bestName);
                if (c.lid) contactNameMap.set(c.lid, bestName);
                if (c.remoteJidAlt) contactNameMap.set(c.remoteJidAlt, bestName);
            }

            // Carrega tickets e deals abertos já existentes nessa sessão
            const [existingTickets, existingDeals] = await Promise.all([
                prisma.conversationTicket.findMany({
                    where: { sessionId: dbSessionId },
                    select: { contactJid: true },
                }),
                prisma.deal.findMany({
                    where: { sessionId: dbSessionId, archivedAt: null },
                    select: { contactJid: true, contactPhone: true },
                }),
            ]);

            const existingTicketSet = new Set(existingTickets.map((t) => t.contactJid));
            const existingDealJidSet = new Set(existingDeals.map((d) => d.contactJid));
            const existingDealPhoneSet = new Set(
                existingDeals.map((d) => (d.contactPhone || "").replace(/\D/g, "")).filter(Boolean)
            );

            const activeSock = waManager.getInstance(sessionSlugById.get(dbSessionId) || "")?.socket;

            for (const rawJid of rawJids) {
                const lastTs = latestByJid.get(rawJid) || new Date();
                let canonicalJid = resolvedMap.get(rawJid) || rawJid;
                if (canonicalJid.endsWith("@lid") && activeSock) {
                    canonicalJid = await resolveLidWithOptionalSocket(canonicalJid, dbSessionId, activeSock).catch(() => canonicalJid);
                }
                const digits = canonicalJid.endsWith("@s.whatsapp.net")
                    ? canonicalJid.split("@")[0].replace(/\D/g, "")
                    : "";
                const displayName =
                    contactNameMap.get(canonicalJid) ||
                    contactNameMap.get(rawJid) ||
                    null;

                if (!existingTicketSet.has(canonicalJid) && !existingTicketSet.has(rawJid)) {
                    await prisma.conversationTicket
                        .create({
                            data: {
                                sessionId: dbSessionId,
                                contactJid: canonicalJid,
                                contactName: displayName,
                                status: "OPEN",
                                lastMessageAt: lastTs,
                            },
                        })
                        .then(() => {
                            existingTicketSet.add(canonicalJid);
                            syncedTickets++;
                        })
                        .catch(() => {});
                }

                const alreadyHasDeal =
                    existingDealJidSet.has(canonicalJid) ||
                    existingDealJidSet.has(rawJid) ||
                    (digits.length >= 8 && existingDealPhoneSet.has(digits));

                if (createDeals && targetPipeline && firstStage && !alreadyHasDeal) {
                    const phoneValue = digits || null;
                    const dealTitle = displayName
                        ? `Lead - ${displayName}`
                        : phoneValue
                        ? `Lead - ${formatPhoneLabel(phoneValue)}`
                        : "Novo Lead (WhatsApp)";

                    await prisma.deal
                        .create({
                            data: {
                                pipelineId: targetPipeline.id,
                                stageId: firstStage.id,
                                sessionId: dbSessionId,
                                contactJid: canonicalJid,
                                contactName: displayName,
                                contactPhone: phoneValue,
                                title: dealTitle,
                                valueCents: 0,
                                status: "OPEN",
                                createdAt: lastTs,
                                lastInteractionAt: lastTs,
                            },
                        })
                        .then(() => {
                            existingDealJidSet.add(canonicalJid);
                            if (digits) existingDealPhoneSet.add(digits);
                            syncedDeals++;
                        })
                        .catch(() => {});
                }
            }
        }

        return NextResponse.json({
            status: true,
            message:
                syncedDeals > 0 || syncedTickets > 0
                    ? `Sincronização concluída: ${syncedDeals} novo(s) card(s) e ${syncedTickets} atendimento(s) importado(s).`
                    : "Tudo já está sincronizado! Nenhuma conversa nova pendente.",
            data: { scanned, syncedTickets, syncedDeals },
        });
    } catch (error) {
        console.error("POST /api/crm/sync error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao sincronizar conversas com o CRM." },
            { status: 500 }
        );
    }
}
