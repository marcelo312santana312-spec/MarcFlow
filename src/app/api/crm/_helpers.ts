import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/api-auth";

export async function resolveSession(sessionIdOrSlug: string) {
    if (!sessionIdOrSlug) return null;
    return prisma.session.findFirst({
        where: {
            OR: [{ id: sessionIdOrSlug }, { sessionId: sessionIdOrSlug }],
        },
        select: { id: true, sessionId: true, name: true, userId: true },
    });
}

export async function getUserAccessibleSessionIds(userId: string, userRole: string): Promise<string[]> {
    if (isAdmin(userRole)) {
        const all = await prisma.session.findMany({ select: { id: true } });
        return all.map((s) => s.id);
    }

    const [owned, shared] = await Promise.all([
        prisma.session.findMany({ where: { userId }, select: { id: true } }),
        prisma.sessionAccess.findMany({ where: { userId }, select: { sessionId: true } }),
    ]);

    const ids = new Set<string>();
    for (const s of owned) ids.add(s.id);
    for (const a of shared) ids.add(a.sessionId);
    return Array.from(ids);
}

export {
    getTeamOwnerId,
    DEFAULT_PIPELINE_STAGES,
    ensureDefaultPipeline,
    cleanPhoneFromJid,
} from "@/lib/crm-pipeline";
