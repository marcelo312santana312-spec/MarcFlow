import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { checkPlanFeature } from "@/lib/subscription";
import { batchResolveToPhoneJid, formatPhoneLabel } from "@/lib/jid-utils";
import {
    getTeamOwnerId,
    getUserAccessibleSessionIds,
    resolveSession,
} from "../_helpers";
import { isStaffRole } from "../_audit";

function parseDateBoundary(dateStr: string | null, endOfDay: boolean): Date | null {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
    const iso = endOfDay
        ? `${dateStr.trim()}T23:59:59.999-03:00`
        : `${dateStr.trim()}T00:00:00.000-03:00`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
}

function shortDateBR(date: Date): string {
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    return `${d}/${m}`;
}

function cleanPhoneDisplay(contactJid: string, contactPhone: string | null, resolvedJid?: string): string {
    if (contactJid.endsWith("@manual") && !contactPhone) return "Sem WhatsApp";
    const src =
        (contactPhone && contactPhone.replace(/\D/g, "")) ||
        (resolvedJid && resolvedJid.endsWith("@s.whatsapp.net")
            ? resolvedJid.split("@")[0].replace(/\D/g, "")
            : "") ||
        (contactJid.endsWith("@s.whatsapp.net")
            ? contactJid.split("@")[0].replace(/\D/g, "")
            : "");
    if (!src) return "—";
    return formatPhoneLabel(src);
}

function buildStageJourney(
    createdAt: Date,
    currentStageName: string,
    audits: Array<{ action: string; summary: string; metadata: any; createdAt: Date }>
): Array<{ stage: string; date: string; at: string }> {
    const steps: Array<{ stage: string; date: string; at: string }> = [];

    const pushIfNew = (stageName: string, dt: Date) => {
        const clean = stageName.trim();
        if (!clean) return;
        const last = steps[steps.length - 1];
        if (last && last.stage.toLowerCase() === clean.toLowerCase()) return;
        steps.push({ stage: clean, date: shortDateBR(dt), at: dt.toISOString() });
    };

    for (const a of audits) {
        const meta = (a.metadata || {}) as Record<string, any>;
        if (a.action === "CREATED") {
            if (typeof meta.stageName === "string" && meta.stageName) {
                pushIfNew(meta.stageName, a.createdAt);
            } else {
                const m = a.summary.match(/etapa\s+"([^"]+)"/i);
                if (m?.[1]) pushIfNew(m[1], a.createdAt);
            }
        } else if (a.action === "STAGE_CHANGED") {
            if (typeof meta.fromStage === "string" && meta.fromStage && steps.length === 0) {
                pushIfNew(meta.fromStage, createdAt);
            }
            if (typeof meta.toStage === "string" && meta.toStage) {
                pushIfNew(meta.toStage, a.createdAt);
            } else {
                // Pattern: Movido de "X" para "Y"
                const mFromTo = a.summary.match(/de\s+"([^"]+)"\s+para\s+"([^"]+)"/i);
                if (mFromTo) {
                    if (steps.length === 0) pushIfNew(mFromTo[1], createdAt);
                    pushIfNew(mFromTo[2], a.createdAt);
                } else {
                    const mTo = a.summary.match(/para\s+"([^"]+)"/i);
                    if (mTo?.[1]) pushIfNew(mTo[1], a.createdAt);
                }
            }
        }
    }

    if (steps.length === 0) {
        pushIfNew(currentStageName, createdAt);
    } else {
        const last = steps[steps.length - 1];
        if (last.stage.toLowerCase() !== currentStageName.toLowerCase()) {
            pushIfNew(currentStageName, createdAt);
        }
    }

    return steps;
}

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const crmCheck = await checkPlanFeature(user.id, "crm");
        if (!crmCheck.allowed) {
            return NextResponse.json({ status: false, message: crmCheck.reason }, { status: 403 });
        }

        const { searchParams } = new URL(req.url);
        const sessionParam = searchParams.get("sessionId");
        const pipelineParam = searchParams.get("pipelineId");
        const agentParam = searchParams.get("agentId");
        const stageParam = searchParams.get("stageId");
        const conclusionParam = (searchParams.get("conclusion") || "ALL").toUpperCase();
        const fromParam = searchParams.get("from");
        const toParam = searchParams.get("to");
        const includeArchived = searchParams.get("includeArchived") !== "false";
        const search = searchParams.get("search")?.trim().toLowerCase() || "";

        let sessionIds = await getUserAccessibleSessionIds(user.id, user.role);
        if (sessionParam && sessionParam !== "ALL") {
            const resolved = await resolveSession(sessionParam);
            if (!resolved) {
                return NextResponse.json({ status: true, data: null });
            }
            const canAccess = await canAccessSession(user.id, user.role, resolved.id);
            if (!canAccess) {
                return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
            }
            sessionIds = [resolved.id];
        }

        if (sessionIds.length === 0) {
            return NextResponse.json({ status: true, data: null });
        }

        const teamOwnerId = await getTeamOwnerId(user.id);
        const pipeline = pipelineParam
            ? await prisma.pipeline.findFirst({
                  where: { id: pipelineParam, userId: teamOwnerId },
                  include: { stages: { orderBy: { order: "asc" } } },
              })
            : await prisma.pipeline.findFirst({
                  where: { userId: teamOwnerId },
                  orderBy: { createdAt: "asc" },
                  include: { stages: { orderBy: { order: "asc" } } },
              });

        if (!pipeline) {
            return NextResponse.json({ status: true, data: null });
        }

        const fromDate = parseDateBoundary(fromParam, false);
        const toDate = parseDateBoundary(toParam, true);

        const where: any = {
            pipelineId: pipeline.id,
            sessionId: { in: sessionIds },
        };

        if (conclusionParam === "ARCHIVED") {
            where.archivedAt = { not: null };
        } else {
            if (!includeArchived) {
                where.archivedAt = null;
            }
            if (conclusionParam === "OPEN" || conclusionParam === "WON" || conclusionParam === "LOST") {
                where.status = conclusionParam;
            }
        }

        if (stageParam && stageParam !== "ALL") {
            where.stageId = stageParam;
        }

        if (fromDate || toDate) {
            where.createdAt = {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
            };
        }

        if (isStaffRole(user.role)) {
            where.assignedUserId = user.id;
        } else if (agentParam === "UNASSIGNED") {
            where.assignedUserId = null;
        } else if (agentParam && agentParam !== "ALL") {
            where.assignedUserId = agentParam;
        }

        const deals = await prisma.deal.findMany({
            where,
            orderBy: [{ createdAt: "desc" }],
            take: 2500,
            include: {
                stage: { select: { id: true, name: true, color: true, isWon: true, isLost: true, order: true } },
                session: { select: { id: true, sessionId: true, name: true } },
                assignedUser: { select: { id: true, name: true, email: true } },
                product: { select: { id: true, name: true } },
                notes: { orderBy: { createdAt: "desc" }, take: 1, select: { content: true, createdAt: true, authorName: true } },
                audits: {
                    where: { action: { in: ["CREATED", "STAGE_CHANGED", "STATUS_CHANGED"] } },
                    orderBy: { createdAt: "asc" },
                    select: { action: true, summary: true, metadata: true, createdAt: true },
                },
                _count: {
                    select: { notes: true, attachments: true },
                },
            },
        });

        // Resolve @lid contacts in batch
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

        const nowMs = Date.now();
        const rawRows = deals.map((d) => {
            const resolvedJid = d.contactJid.endsWith("@lid")
                ? resolvedBySession.get(d.sessionId)?.get(d.contactJid)
                : undefined;
            const phone = cleanPhoneDisplay(d.contactJid, d.contactPhone, resolvedJid);
            const journeySteps = buildStageJourney(d.createdAt, d.stage.name, d.audits);
            const journeyText = journeySteps.map((s) => `${s.stage} (${s.date})`).join(" → ");
            const refMs = new Date(d.lastInteractionAt || d.createdAt).getTime();
            const daysSinceContact = Math.max(0, Math.floor((nowMs - refMs) / (24 * 3600_000)));
            const conclusion = d.archivedAt
                ? "Arquivado"
                : d.status === "WON"
                  ? "Fechado (Ganho)"
                  : d.status === "LOST"
                    ? "Perdido"
                    : "Em Aberto";
            const lastNote = d.notes[0]?.content?.trim() || "";

            return {
                id: d.id,
                createdAt: d.createdAt.toISOString(),
                lastInteractionAt: (d.lastInteractionAt || d.createdAt).toISOString(),
                daysSinceContact,
                title: d.title,
                contactName: d.contactName || "",
                contactPhone: phone,
                contactJid: resolvedJid || d.contactJid,
                sessionSlug: d.session.sessionId,
                sessionName: d.session.name || d.session.sessionId,
                agentName: d.assignedUser?.name || d.assignedUser?.email || "Sem responsável",
                stageId: d.stage.id,
                stageName: d.stage.name,
                stageColor: d.stage.color,
                journeySteps,
                journeyText,
                status: d.status as "OPEN" | "WON" | "LOST",
                archived: Boolean(d.archivedAt),
                conclusion,
                lostReason: d.lostReason || "",
                priority: d.priority || "NORMAL",
                valueCents: d.valueCents || 0,
                followUpAt: d.followUpAt ? d.followUpAt.toISOString() : null,
                notesCount: d._count.notes,
                attachmentsCount: d._count.attachments,
                lastNote,
                productName: d.product?.name || "",
            };
        });

        const rows = search
            ? rawRows.filter((r) =>
                  [
                      r.title,
                      r.contactName,
                      r.contactPhone,
                      r.agentName,
                      r.stageName,
                      r.journeyText,
                      r.lostReason,
                      r.lastNote,
                  ]
                      .join(" ")
                      .toLowerCase()
                      .includes(search)
              )
            : rawRows;

        // Summary by stage
        const stageSummaryMap = new Map<
            string,
            { name: string; total: number; open: number; won: number; lost: number; archived: number; valueCents: number }
        >();
        for (const s of pipeline.stages) {
            stageSummaryMap.set(s.id, {
                name: s.name,
                total: 0,
                open: 0,
                won: 0,
                lost: 0,
                archived: 0,
                valueCents: 0,
            });
        }
        // Summary by agent
        const agentSummaryMap = new Map<
            string,
            { name: string; total: number; open: number; won: number; lost: number; archived: number; valueCents: number; wonValueCents: number }
        >();

        let openCount = 0;
        let wonCount = 0;
        let lostCount = 0;
        let archivedCount = 0;
        let totalValueCents = 0;
        let wonValueCents = 0;

        for (const r of rows) {
            totalValueCents += r.valueCents;
            if (r.archived) archivedCount++;
            else if (r.status === "WON") {
                wonCount++;
                wonValueCents += r.valueCents;
            } else if (r.status === "LOST") {
                lostCount++;
            } else {
                openCount++;
            }

            const st = stageSummaryMap.get(r.stageId);
            if (st) {
                st.total++;
                st.valueCents += r.valueCents;
                if (r.archived) st.archived++;
                else if (r.status === "WON") st.won++;
                else if (r.status === "LOST") st.lost++;
                else st.open++;
            }

            const ag = agentSummaryMap.get(r.agentName) || {
                name: r.agentName,
                total: 0,
                open: 0,
                won: 0,
                lost: 0,
                archived: 0,
                valueCents: 0,
                wonValueCents: 0,
            };
            ag.total++;
            ag.valueCents += r.valueCents;
            if (r.archived) ag.archived++;
            else if (r.status === "WON") {
                ag.won++;
                ag.wonValueCents += r.valueCents;
            } else if (r.status === "LOST") ag.lost++;
            else ag.open++;
            agentSummaryMap.set(r.agentName, ag);
        }

        return NextResponse.json({
            status: true,
            data: {
                pipeline: { id: pipeline.id, name: pipeline.name },
                stages: pipeline.stages.map((s) => ({ id: s.id, name: s.name, color: s.color })),
                totals: {
                    total: rows.length,
                    open: openCount,
                    won: wonCount,
                    lost: lostCount,
                    archived: archivedCount,
                    totalValueCents,
                    wonValueCents,
                },
                rows,
                summaryByStage: [...stageSummaryMap.values()],
                summaryByAgent: [...agentSummaryMap.values()].sort((a, b) => b.total - a.total),
            },
        });
    } catch (err) {
        console.error("GET /api/crm/portfolio-report error:", err);
        return NextResponse.json(
            { status: false, message: "Erro ao gerar relatório de carteira" },
            { status: 500 }
        );
    }
}
