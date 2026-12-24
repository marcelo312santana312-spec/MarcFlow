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
import { z } from "zod";

const saveGoalsSchema = z.object({
    monthKey: z.string().regex(/^\d{4}-\d{2}$/),
    goals: z.array(
        z.object({
            userId: z.string().min(1),
            targetValueCents: z.number().int().min(0).max(2_000_000_000),
            targetDealsCount: z.number().int().min(0).max(100_000),
        })
    ),
});

function currentMonthKey(): string {
    const now = new Date();
    const brt = new Date(now.getTime() - 3 * 3600_000);
    return `${brt.getUTCFullYear()}-${String(brt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthBounds(monthKey: string) {
    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr); // 1..12
    const daysInMonth = new Date(year, month, 0).getDate();
    const start = new Date(`${yStr}-${mStr}-01T00:00:00.000-03:00`);
    const end = new Date(`${yStr}-${mStr}-${String(daysInMonth).padStart(2, "0")}T23:59:59.999-03:00`);

    const nowBrt = new Date(Date.now() - 3 * 3600_000);
    const nowYear = nowBrt.getUTCFullYear();
    const nowMonth = nowBrt.getUTCMonth() + 1;
    let elapsedDays = daysInMonth;
    if (year === nowYear && month === nowMonth) {
        elapsedDays = Math.max(1, nowBrt.getUTCDate());
    } else if (year > nowYear || (year === nowYear && month > nowMonth)) {
        elapsedDays = 0;
    }

    return { start, end, daysInMonth, elapsedDays };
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
        const rawMonth = searchParams.get("month");
        const monthKey = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : currentMonthKey();
        const pipelineId = searchParams.get("pipelineId");
        const sessionParam = searchParams.get("sessionId");

        const ownerId = await getTeamOwnerId(user.id);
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

        const { start, end, daysInMonth, elapsedDays } = monthBounds(monthKey);
        const staffMode = isStaffRole(user.role);

        const [teamUsers, savedGoals, wonDeals] = await Promise.all([
            prisma.user.findMany({
                where: staffMode
                    ? { id: user.id }
                    : { OR: [{ id: ownerId }, { ownerId }] },
                select: { id: true, name: true, email: true, role: true },
                orderBy: [{ role: "asc" }, { name: "asc" }],
            }),
            prisma.salesGoal.findMany({
                where: { ownerId, monthKey },
            }),
            sessionIds.length > 0
                ? prisma.deal.findMany({
                      where: {
                          sessionId: { in: sessionIds },
                          ...(pipelineId ? { pipelineId } : {}),
                          status: "WON",
                          archivedAt: null,
                          updatedAt: { gte: start, lte: end },
                          ...(staffMode ? { assignedUserId: user.id } : {}),
                      },
                      select: {
                          assignedUserId: true,
                          valueCents: true,
                      },
                  })
                : Promise.resolve([]),
        ]);

        const goalByUser = new Map(savedGoals.map((g) => [g.userId, g]));
        const achievedByUser = new Map<string, { valueCents: number; count: number }>();

        for (const d of wonDeals) {
            const uid = d.assignedUserId || ownerId;
            const cur = achievedByUser.get(uid) || { valueCents: 0, count: 0 };
            cur.valueCents += d.valueCents || 0;
            cur.count += 1;
            achievedByUser.set(uid, cur);
        }

        const projectionFactor = elapsedDays > 0 ? daysInMonth / elapsedDays : 0;

        const members = teamUsers.map((u) => {
            const g = goalByUser.get(u.id);
            const ach = achievedByUser.get(u.id) || { valueCents: 0, count: 0 };
            const targetValueCents = g?.targetValueCents || 0;
            const targetDealsCount = g?.targetDealsCount || 0;

            const valuePct =
                targetValueCents > 0 ? Math.round((ach.valueCents / targetValueCents) * 100) : 0;
            const dealsPct =
                targetDealsCount > 0 ? Math.round((ach.count / targetDealsCount) * 100) : 0;

            const projectedValueCents = Math.round(ach.valueCents * projectionFactor);
            const projectedDealsCount = Math.round(ach.count * projectionFactor);

            const hasGoal = targetValueCents > 0 || targetDealsCount > 0;
            const goalMet =
                hasGoal &&
                (targetValueCents === 0 || ach.valueCents >= targetValueCents) &&
                (targetDealsCount === 0 || ach.count >= targetDealsCount);

            return {
                userId: u.id,
                name: u.name || u.email,
                email: u.email,
                role: u.role,
                targetValueCents,
                targetDealsCount,
                achievedValueCents: ach.valueCents,
                achievedDealsCount: ach.count,
                valuePct,
                dealsPct,
                projectedValueCents,
                projectedDealsCount,
                hasGoal,
                goalMet,
            };
        });

        const teamTargetValueCents = members.reduce((acc, m) => acc + m.targetValueCents, 0);
        const teamAchievedValueCents = members.reduce((acc, m) => acc + m.achievedValueCents, 0);
        const teamTargetDealsCount = members.reduce((acc, m) => acc + m.targetDealsCount, 0);
        const teamAchievedDealsCount = members.reduce((acc, m) => acc + m.achievedDealsCount, 0);

        return NextResponse.json({
            status: true,
            data: {
                monthKey,
                daysInMonth,
                elapsedDays,
                canEdit: !staffMode,
                team: {
                    targetValueCents: teamTargetValueCents,
                    achievedValueCents: teamAchievedValueCents,
                    valuePct:
                        teamTargetValueCents > 0
                            ? Math.round((teamAchievedValueCents / teamTargetValueCents) * 100)
                            : 0,
                    projectedValueCents: Math.round(teamAchievedValueCents * projectionFactor),
                    targetDealsCount: teamTargetDealsCount,
                    achievedDealsCount: teamAchievedDealsCount,
                    dealsPct:
                        teamTargetDealsCount > 0
                            ? Math.round((teamAchievedDealsCount / teamTargetDealsCount) * 100)
                            : 0,
                    projectedDealsCount: Math.round(teamAchievedDealsCount * projectionFactor),
                },
                members,
            },
        });
    } catch (err) {
        console.error("GET /api/crm/goals error:", err);
        return NextResponse.json({ status: false, message: "Erro ao carregar metas" }, { status: 500 });
    }
}

export async function PUT(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (isStaffRole(user.role)) {
            return NextResponse.json(
                { status: false, message: "Apenas gestores/proprietários podem definir metas." },
                { status: 403 }
            );
        }

        const body = await req.json();
        const parsed = saveGoalsSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { status: false, message: "Dados inválidos", error: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const ownerId = await getTeamOwnerId(user.id);
        const { monthKey, goals } = parsed.data;

        await Promise.all(
            goals.map((g) =>
                prisma.salesGoal.upsert({
                    where: {
                        ownerId_userId_monthKey: {
                            ownerId,
                            userId: g.userId,
                            monthKey,
                        },
                    },
                    create: {
                        ownerId,
                        userId: g.userId,
                        monthKey,
                        targetValueCents: g.targetValueCents,
                        targetDealsCount: g.targetDealsCount,
                    },
                    update: {
                        targetValueCents: g.targetValueCents,
                        targetDealsCount: g.targetDealsCount,
                    },
                })
            )
        );

        return NextResponse.json({
            status: true,
            message: "Metas mensais salvas com sucesso!",
        });
    } catch (err) {
        console.error("PUT /api/crm/goals error:", err);
        return NextResponse.json({ status: false, message: "Erro ao salvar metas" }, { status: 500 });
    }
}
