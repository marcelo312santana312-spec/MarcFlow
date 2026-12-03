import { prisma } from "@/lib/prisma";

/**
 * Resolve o ID do proprietário da conta/equipe para compartilhamento de funis do CRM.
 */
export async function getTeamOwnerId(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, ownerId: true },
    });
    return user?.ownerId || userId;
}

export const DEFAULT_PIPELINE_STAGES = [
    { name: "Novo Lead", color: "#3B82F6", order: 0, isWon: false, isLost: false },
    { name: "Em Atendimento", color: "#F59E0B", order: 1, isWon: false, isLost: false },
    { name: "Proposta Enviada", color: "#8B5CF6", order: 2, isWon: false, isLost: false },
    { name: "Fechado (Ganho)", color: "#10B981", order: 3, isWon: true, isLost: false },
    { name: "Perdido", color: "#EF4444", order: 4, isWon: false, isLost: true },
];

/**
 * Retorna os funis do usuário/equipe ou cria o funil padrão na primeira utilização.
 */
export async function ensureDefaultPipeline(ownerId: string) {
    const existing = await prisma.pipeline.findMany({
        where: { userId: ownerId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        include: {
            stages: { orderBy: { order: "asc" } },
        },
    });

    if (existing.length > 0) {
        return existing;
    }

    const created = await prisma.pipeline.create({
        data: {
            userId: ownerId,
            name: "Funil de Vendas",
            isDefault: true,
            stages: {
                create: DEFAULT_PIPELINE_STAGES,
            },
        },
        include: {
            stages: { orderBy: { order: "asc" } },
        },
    });

    return [created];
}

export function cleanPhoneFromJid(jid: string): string {
    return jid.split("@")[0] || jid;
}
