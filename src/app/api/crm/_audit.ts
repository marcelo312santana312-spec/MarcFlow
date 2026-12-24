import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isLidJid, resolveToPhoneJid } from "@/lib/jid-utils";
import { waManager } from "@/modules/whatsapp/manager";

export const DEAL_INCLUDE = {
    stage: true,
    session: { select: { id: true, sessionId: true, name: true } },
    assignedUser: { select: { id: true, name: true, email: true, role: true } },
    product: { select: { id: true, name: true, priceCents: true, stockQty: true } },
    notes: { orderBy: { createdAt: "desc" as const } },
    attachments: { orderBy: { createdAt: "desc" as const } },
    audits: { orderBy: { createdAt: "desc" as const }, take: 40 },
};

/**
 * Versão leve para listagem do Kanban (evita trafegar centenas de notas/anexos/auditorias a cada 25s).
 * Os detalhes completos são carregados sob demanda via GET /api/crm/deals/[id] ao abrir o card.
 */
export const DEAL_LIST_INCLUDE = {
    stage: true,
    session: { select: { id: true, sessionId: true, name: true } },
    assignedUser: { select: { id: true, name: true, email: true, role: true } },
    product: { select: { id: true, name: true, priceCents: true, stockQty: true } },
    _count: {
        select: {
            notes: true,
            attachments: true,
            audits: true,
        },
    },
};

export function formatCentsBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

export function isStaffRole(role: string): boolean {
    return role === "STAFF";
}

export function canAccessDealRecord(
    user: { id: string; role: string },
    deal: { assignedUserId: string | null }
): boolean {
    if (!isStaffRole(user.role)) return true;
    return deal.assignedUserId === user.id || deal.assignedUserId === null;
}

export async function recordDealAudit(params: {
    dealId: string;
    userId?: string | null;
    actorName: string;
    action: string;
    summary: string;
    metadata?: Record<string, unknown>;
}) {
    try {
        await prisma.dealAuditLog.create({
            data: {
                dealId: params.dealId,
                userId: params.userId || null,
                actorName: params.actorName || "Sistema",
                action: params.action,
                summary: params.summary,
                metadata: (params.metadata as any) || undefined,
            },
        });
    } catch (err) {
        logger.error("CrmAudit", `Falha ao gravar auditoria do negócio ${params.dealId}`, err);
    }
}

function renderStageMessage(
    template: string,
    vars: { nome: string; titulo: string; valor: string; etapa: string }
): string {
    return template
        .replace(/\{nome\}/gi, vars.nome)
        .replace(/\{titulo\}/gi, vars.titulo)
        .replace(/\{valor\}/gi, vars.valor)
        .replace(/\{etapa\}/gi, vars.etapa);
}

export async function triggerStageAutomationAndStock(params: {
    dealId: string;
    sessionDbId: string;
    sessionSlug: string;
    contactJid: string;
    contactName?: string | null;
    dealTitle: string;
    valueCents: number;
    stageName: string;
    stageAutoMessage?: string | null;
    becameWon: boolean;
    productId?: string | null;
    actorName: string;
    userId?: string | null;
}) {
    // 1. Baixa de estoque automática quando o negócio vai para Ganho pela primeira vez
    if (params.becameWon && params.productId) {
        try {
            const decremented = await prisma.product.updateMany({
                where: { id: params.productId, stockQty: { gt: 0 } },
                data: { stockQty: { decrement: 1 } },
            });
            if (decremented.count > 0) {
                await recordDealAudit({
                    dealId: params.dealId,
                    userId: params.userId,
                    actorName: params.actorName,
                    action: "STOCK_DECREMENTED",
                    summary: "Baixa automática de 1 unidade no estoque do produto vinculado ao fechar venda.",
                    metadata: { productId: params.productId },
                });
            }
        } catch (err) {
            logger.error("CrmStock", `Falha na baixa de estoque do produto ${params.productId}`, err);
        }
    }

    // 2. Mensagem automática no WhatsApp ao mover para estágio com gatilho configurado
    const template = params.stageAutoMessage?.trim();
    if (!template) return;

    const inst = waManager.getInstance(params.sessionSlug);
    if (!inst?.socket || inst.status !== "CONNECTED") {
        await recordDealAudit({
            dealId: params.dealId,
            userId: params.userId,
            actorName: "MarcFlow CRM",
            action: "STAGE_AUTOMATION_SKIPPED",
            summary: `Gatilho da etapa "${params.stageName}" não enviado: sessão WhatsApp desconectada.`,
        });
        return;
    }

    const firstName = (params.contactName || "").trim().split(/\s+/)[0] || "cliente";
    const text = renderStageMessage(template, {
        nome: firstName,
        titulo: params.dealTitle,
        valor: formatCentsBRL(params.valueCents),
        etapa: params.stageName,
    });

    try {
        const targetJid = isLidJid(params.contactJid)
            ? await resolveToPhoneJid(params.contactJid, params.sessionDbId, null)
            : params.contactJid;

        await (inst.socket as WASocket).sendMessage(targetJid, { text });

        await Promise.all([
            prisma.dealNote.create({
                data: {
                    dealId: params.dealId,
                    authorName: "MarcFlow Automação",
                    content: `📤 Mensagem automática da etapa "${params.stageName}":\n${text}`,
                },
            }),
            recordDealAudit({
                dealId: params.dealId,
                userId: params.userId,
                actorName: "MarcFlow Automação",
                action: "STAGE_AUTOMATION_SENT",
                summary: `Mensagem automática da etapa "${params.stageName}" enviada no WhatsApp.`,
                metadata: { targetJid },
            }),
        ]);
    } catch (err: any) {
        logger.error("CrmStageAuto", `Erro ao enviar gatilho da etapa ${params.stageName} para ${params.contactJid}`, err);
    }
}
