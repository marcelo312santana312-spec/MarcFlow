import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { checkPlanFeature } from "@/lib/subscription";
import {
    getTeamOwnerId,
    getUserAccessibleSessionIds,
    resolveSession,
} from "../_helpers";
import { isStaffRole } from "../_audit";

function parseDateBoundary(dateStr: string | null, endOfDay: boolean): Date | null {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
    // Interpret YYYY-MM-DD in BRT (UTC-3) so Brazilian business days align cleanly
    const iso = endOfDay
        ? `${dateStr.trim()}T23:59:59.999-03:00`
        : `${dateStr.trim()}T00:00:00.000-03:00`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
}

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
        const pipelineParam = searchParams.get("pipelineId");
        const agentParam = searchParams.get("agentId");
        const fromParam = searchParams.get("from");
        const toParam = searchParams.get("to");
        const includeArchived = searchParams.get("includeArchived") !== "false";

        let sessionIds = await getUserAccessibleSessionIds(user.id, user.role);
        if (sessionParam && sessionParam !== "ALL") {
            const resolved = await resolveSession(sessionParam);
            if (!resolved) {
                return NextResponse.json({ status: true, data: null });
            }
            const canAccess = await canAccessSession(user.id, user.role, resolved.id);
            if (!canAccess) {
                return NextResponse.json(
                    { status: false, message: "Sem permissão para esta sessão" },
                    { status: 403 }
                );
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

        const baseWhere: any = {
            pipelineId: pipeline.id,
            sessionId: { in: sessionIds },
        };

        if (!includeArchived) {
            baseWhere.archivedAt = null;
        }

        if (fromDate || toDate) {
            baseWhere.createdAt = {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
            };
        }

        const staffMode = isStaffRole(user.role);
        if (staffMode) {
            baseWhere.assignedUserId = user.id;
        } else if (agentParam === "UNASSIGNED") {
            baseWhere.assignedUserId = null;
        } else if (agentParam && agentParam !== "ALL") {
            baseWhere.assignedUserId = agentParam;
        }

        const stages = pipeline.stages;
        const firstStage = stages[0] || null;
        const proposalStages = stages.filter((s) => /proposta|or[çc]amento/i.test(s.name));
        const attendanceStages = stages.filter((s) => /atendimento|qualifica|contato|negocia/i.test(s.name) && !/suporte/i.test(s.name));
        const wonStages = stages.filter((s) => s.isWon);

        const proposalStageIds = proposalStages.map((s) => s.id);
        const proposalStageNames = proposalStages.map((s) => s.name);
        const attendanceStageIds = attendanceStages.map((s) => s.id);

        const [
            rangeAgg,
            activeCount,
            archivedCount,
            workedCount,
            proposalsSentCount,
            wonCount,
            lostCount,
            proposalsInProgressCount,
            attendanceInProgressCount,
            wonValueAgg,
            openProposalValueAgg,
            dealsByStage,
        ] = await Promise.all([
            prisma.deal.aggregate({
                where: baseWhere,
                _min: { createdAt: true },
                _max: { createdAt: true },
                _count: { _all: true },
            }),
            prisma.deal.count({
                where: { ...baseWhere, archivedAt: null },
            }),
            prisma.deal.count({
                where: { ...baseWhere, archivedAt: { not: null } },
            }),
            prisma.deal.count({
                where: {
                    ...baseWhere,
                    OR: [
                        ...(firstStage ? [{ stageId: { not: firstStage.id } }] : []),
                        { assignedUserId: { not: null } },
                        { notes: { some: {} } },
                        {
                            audits: {
                                some: {
                                    action: { in: ["STAGE_CHANGED", "ASSIGNED", "STATUS_CHANGED"] },
                                },
                            },
                        },
                    ],
                },
            }),
            proposalStageIds.length > 0
                ? prisma.deal.count({
                      where: {
                          ...baseWhere,
                          OR: [
                              { stageId: { in: proposalStageIds } },
                              ...proposalStageNames.map((name) => ({
                                  audits: { some: { summary: { contains: name } } },
                              })),
                          ],
                      },
                  })
                : Promise.resolve(0),
            prisma.deal.count({
                where: { ...baseWhere, status: "WON" },
            }),
            prisma.deal.count({
                where: { ...baseWhere, status: "LOST" },
            }),
            proposalStageIds.length > 0
                ? prisma.deal.count({
                      where: {
                          ...baseWhere,
                          archivedAt: null,
                          status: "OPEN",
                          stageId: { in: proposalStageIds },
                      },
                  })
                : prisma.deal.count({
                      where: {
                          ...baseWhere,
                          archivedAt: null,
                          status: "OPEN",
                          ...(firstStage ? { stageId: { not: firstStage.id } } : {}),
                      },
                  }),
            attendanceStageIds.length > 0
                ? prisma.deal.count({
                      where: {
                          ...baseWhere,
                          archivedAt: null,
                          status: "OPEN",
                          stageId: { in: attendanceStageIds },
                      },
                  })
                : Promise.resolve(0),
            prisma.deal.aggregate({
                where: { ...baseWhere, status: "WON" },
                _sum: { valueCents: true },
            }),
            proposalStageIds.length > 0
                ? prisma.deal.aggregate({
                      where: {
                          ...baseWhere,
                          archivedAt: null,
                          status: "OPEN",
                          stageId: { in: proposalStageIds },
                      },
                      _sum: { valueCents: true },
                  })
                : Promise.resolve({ _sum: { valueCents: 0 } }),
            prisma.deal.findMany({
                where: baseWhere,
                select: {
                    stageId: true,
                    status: true,
                    archivedAt: true,
                    valueCents: true,
                },
            }),
        ]);

        const stageMap = new Map<
            string,
            {
                id: string;
                name: string;
                color: string;
                order: number;
                isWon: boolean;
                isLost: boolean;
                total: number;
                active: number;
                archived: number;
                open: number;
                won: number;
                lost: number;
                valueCents: number;
            }
        >();

        for (const s of stages) {
            stageMap.set(s.id, {
                id: s.id,
                name: s.name,
                color: s.color,
                order: s.order,
                isWon: s.isWon,
                isLost: s.isLost,
                total: 0,
                active: 0,
                archived: 0,
                open: 0,
                won: 0,
                lost: 0,
                valueCents: 0,
            });
        }

        for (const d of dealsByStage) {
            const entry = stageMap.get(d.stageId);
            if (!entry) continue;
            entry.total += 1;
            if (d.archivedAt) entry.archived += 1;
            else entry.active += 1;
            if (d.status === "OPEN" && !d.archivedAt) entry.open += 1;
            if (d.status === "WON") entry.won += 1;
            if (d.status === "LOST") entry.lost += 1;
            entry.valueCents += d.valueCents || 0;
        }

        const totalLeads = rangeAgg._count._all;
        const workedPct = totalLeads > 0 ? Math.round((workedCount / totalLeads) * 100) : 0;
        const wonOverLeadsPct = totalLeads > 0 ? Math.round((wonCount / totalLeads) * 100) : 0;
        const wonOverProposalsPct =
            proposalsSentCount > 0 ? Math.round((wonCount / proposalsSentCount) * 100) : 0;

        // If there are multiple stages marked as isWon, expose the primary "Fechado/Ganho" stage count too
        const primaryWonStage =
            wonStages.find((s) => /fechado|ganho|venda|won/i.test(s.name)) || wonStages[0] || null;
        const primaryWonCount = primaryWonStage ? (stageMap.get(primaryWonStage.id)?.won ?? wonCount) : wonCount;

        return NextResponse.json({
            status: true,
            data: {
                pipeline: {
                    id: pipeline.id,
                    name: pipeline.name,
                },
                filters: {
                    from: fromParam || null,
                    to: toParam || null,
                    includeArchived,
                },
                period: {
                    firstDealAt: rangeAgg._min.createdAt?.toISOString() || null,
                    lastDealAt: rangeAgg._max.createdAt?.toISOString() || null,
                },
                totals: {
                    leads: totalLeads,
                    activeLeads: activeCount,
                    archivedLeads: archivedCount,
                    workedLeads: workedCount,
                    workedPct,
                    proposalsSent: proposalsSentCount,
                    proposalsWon: wonCount,
                    primaryWonStageName: primaryWonStage?.name || null,
                    primaryWonCount,
                    proposalsInProgress: proposalsInProgressCount,
                    attendanceInProgress: attendanceInProgressCount,
                    lost: lostCount,
                    wonOverLeadsPct,
                    wonOverProposalsPct,
                    wonValueCents: wonValueAgg._sum.valueCents || 0,
                    openProposalValueCents: openProposalValueAgg._sum.valueCents || 0,
                },
                multipleWonStages: wonStages.length > 1 ? wonStages.map((s) => s.name) : [],
                stagesBreakdown: [...stageMap.values()],
            },
        });
    } catch (err) {
        console.error("GET /api/crm/kpis error:", err);
        return NextResponse.json(
            { status: false, message: "Erro ao gerar relatório executivo de KPIs" },
            { status: 500 }
        );
    }
}
