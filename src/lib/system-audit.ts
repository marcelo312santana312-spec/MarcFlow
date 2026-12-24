import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export type AuditResourceType = "FLOW" | "SESSION" | "DEAL" | "TEAM" | "SETTINGS";

export async function recordSystemAudit(params: {
    ownerId: string;
    actorId?: string | null;
    actorName: string;
    action: string;
    resourceType: AuditResourceType;
    resourceId?: string | null;
    resourceName?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
}) {
    try {
        await prisma.systemAuditLog.create({
            data: {
                ownerId: params.ownerId,
                actorId: params.actorId || null,
                actorName: params.actorName || "Sistema",
                action: params.action,
                resourceType: params.resourceType,
                resourceId: params.resourceId || null,
                resourceName: params.resourceName || null,
                summary: params.summary,
                metadata: (params.metadata as any) || undefined,
            },
        });
    } catch (err) {
        logger.warn("SystemAudit", `Falha ao registrar auditoria (${params.action}):`, err);
    }
}
