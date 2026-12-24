import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { getTeamOwnerId, getUserAccessibleSessionIds } from "@/app/api/crm/_helpers";

export async function GET(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas gestores/proprietários podem acessar Auditoria & Lixeira." },
                { status: 403 }
            );
        }

        const { searchParams } = new URL(req.url);
        const resourceType = searchParams.get("resourceType") || "ALL";

        const ownerId = await getTeamOwnerId(user.id);
        const sessionIds = await getUserAccessibleSessionIds(user.id, user.role);

        const [logs, deletedFlows, archivedDeals] = await Promise.all([
            prisma.systemAuditLog.findMany({
                where: {
                    ownerId,
                    ...(resourceType !== "ALL" ? { resourceType } : {}),
                },
                orderBy: { createdAt: "desc" },
                take: 150,
            }),
            sessionIds.length > 0
                ? prisma.flow.findMany({
                      where: {
                          sessionId: { in: sessionIds },
                          deletedAt: { not: null },
                      },
                      orderBy: { deletedAt: "desc" },
                      select: {
                          id: true,
                          name: true,
                          status: true,
                          deletedAt: true,
                          updatedAt: true,
                          session: { select: { id: true, sessionId: true, name: true } },
                      },
                  })
                : Promise.resolve([]),
            sessionIds.length > 0
                ? prisma.deal.findMany({
                      where: {
                          sessionId: { in: sessionIds },
                          archivedAt: { not: null },
                      },
                      orderBy: { archivedAt: "desc" },
                      take: 150,
                      select: {
                          id: true,
                          title: true,
                          contactName: true,
                          contactPhone: true,
                          valueCents: true,
                          status: true,
                          archivedAt: true,
                          stage: { select: { name: true, color: true } },
                          session: { select: { sessionId: true, name: true } },
                          assignedUser: { select: { name: true, email: true } },
                      },
                  })
                : Promise.resolve([]),
        ]);

        return NextResponse.json({
            status: true,
            data: {
                logs,
                deletedFlows,
                archivedDeals,
            },
        });
    } catch (err) {
        console.error("GET /api/audit-trash error:", err);
        return NextResponse.json(
            { status: false, message: "Erro ao carregar auditoria e lixeira" },
            { status: 500 }
        );
    }
}
