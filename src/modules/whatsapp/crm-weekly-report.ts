import moment from "moment-timezone";
import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { getTeamOwnerId } from "@/lib/crm-pipeline";
import { redactCrmSettings } from "@/lib/crm-settings";
import { normalizeBrPhoneDigits, normalizeJid } from "@/lib/jid-utils";
import { waManager } from "./manager";

function fmtBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

export interface WeeklyReportSummary {
    periodLabel: string;
    newDealsCount: number;
    prevNewDealsCount: number;
    wonCount: number;
    wonCents: number;
    lostCount: number;
    conversionRate: number;
    openCount: number;
    openCents: number;
    stalledCount: number;
    stalledCents: number;
    unassignedCount: number;
    overdueFollowUpsCount: number;
    topAgents: Array<{ name: string; wonCount: number; wonCents: number; openCount: number }>;
    messageText: string;
}

export async function buildWeeklyExecutiveReport(params: {
    ownerId: string;
    stalledHours?: number;
    tz?: string;
    companyName?: string | null;
}): Promise<WeeklyReportSummary> {
    const tz = params.tz || "America/Sao_Paulo";
    const stalledHours = params.stalledHours && params.stalledHours >= 12 ? params.stalledHours : 48;
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600_000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 3600_000);
    const stalledCutoff = new Date(now.getTime() - stalledHours * 3600_000);

    const pipelines = await prisma.pipeline.findMany({
        where: { userId: params.ownerId },
        select: { id: true },
    });
    const pipelineIds = pipelines.map((p) => p.id);

    const allDeals = pipelineIds.length
        ? await prisma.deal.findMany({
              where: {
                  pipelineId: { in: pipelineIds },
                  archivedAt: null,
              },
              select: {
                  id: true,
                  status: true,
                  valueCents: true,
                  createdAt: true,
                  updatedAt: true,
                  lastInteractionAt: true,
                  followUpAt: true,
                  assignedUserId: true,
                  assignedUser: { select: { name: true, email: true } },
              },
          })
        : [];

    const newDeals = allDeals.filter((d) => d.createdAt >= sevenDaysAgo);
    const prevNewDeals = allDeals.filter((d) => d.createdAt >= fourteenDaysAgo && d.createdAt < sevenDaysAgo);

    const wonWeek = allDeals.filter((d) => d.status === "WON" && d.updatedAt >= sevenDaysAgo);
    const lostWeek = allDeals.filter((d) => d.status === "LOST" && d.updatedAt >= sevenDaysAgo);
    const closedWeek = wonWeek.length + lostWeek.length;
    const conversionRate = closedWeek > 0 ? Math.round((wonWeek.length / closedWeek) * 100) : 0;

    const openDeals = allDeals.filter((d) => d.status === "OPEN");
    const openCents = openDeals.reduce((sum, d) => sum + d.valueCents, 0);
    const wonCents = wonWeek.reduce((sum, d) => sum + d.valueCents, 0);

    const stalledDeals = openDeals.filter((d) => {
        const refDate = d.lastInteractionAt || d.createdAt;
        return refDate < stalledCutoff;
    });
    const stalledCents = stalledDeals.reduce((sum, d) => sum + d.valueCents, 0);
    const unassignedCount = openDeals.filter((d) => !d.assignedUserId).length;
    const overdueFollowUpsCount = openDeals.filter((d) => d.followUpAt && d.followUpAt <= now).length;

    // Ranking por consultor (ganhos da semana + abertos atuais)
    const agentMap = new Map<string, { name: string; wonCount: number; wonCents: number; openCount: number }>();
    for (const d of wonWeek) {
        if (!d.assignedUserId) continue;
        const label = d.assignedUser?.name || d.assignedUser?.email || "Consultor";
        const cur = agentMap.get(d.assignedUserId) || { name: label, wonCount: 0, wonCents: 0, openCount: 0 };
        cur.wonCount += 1;
        cur.wonCents += d.valueCents;
        agentMap.set(d.assignedUserId, cur);
    }
    for (const d of openDeals) {
        if (!d.assignedUserId) continue;
        const label = d.assignedUser?.name || d.assignedUser?.email || "Consultor";
        const cur = agentMap.get(d.assignedUserId) || { name: label, wonCount: 0, wonCents: 0, openCount: 0 };
        cur.openCount += 1;
        agentMap.set(d.assignedUserId, cur);
    }
    const topAgents = [...agentMap.values()]
        .sort((a, b) => b.wonCents - a.wonCents || b.wonCount - a.wonCount || b.openCount - a.openCount)
        .slice(0, 5);

    const startStr = moment(sevenDaysAgo).tz(tz).format("DD/MM");
    const endStr = moment(now).tz(tz).format("DD/MM");
    const periodLabel = `${startStr} a ${endStr}`;

    const deltaLeads =
        prevNewDeals.length > 0
            ? Math.round(((newDeals.length - prevNewDeals.length) / prevNewDeals.length) * 100)
            : null;
    const deltaLabel =
        deltaLeads === null
            ? ""
            : deltaLeads > 0
            ? ` (+${deltaLeads}% vs semana passada)`
            : deltaLeads < 0
            ? ` (${deltaLeads}% vs semana passada)`
            : " (estável vs semana passada)";

    // Recomendação prática automática
    let tip = "Mantenha a cadência de follow-ups em dia para acelerar o fechamento da próxima semana.";
    if (stalledDeals.length > 0) {
        tip = `Você tem *${stalledDeals.length} negócio(s) parado(s) há +${stalledHours}h* (${fmtBRL(stalledCents)}). Abra o *Radar de Dinheiro Parado* no CRM e dispare uma retomada hoje!`;
    } else if (unassignedCount > 0) {
        tip = `Existem *${unassignedCount} lead(s) aberto(s) sem responsável*. Distribua no Kanban para não esfriar o atendimento.`;
    } else if (overdueFollowUpsCount > 0) {
        tip = `Há *${overdueFollowUpsCount} follow-up(s) vencido(s)* aguardando retorno no CRM.`;
    } else if (wonWeek.length > 0) {
        tip = `Excelente ritmo! Aproveite os *${wonWeek.length} cliente(s) fechado(s)* esta semana para pedir avaliação 5 estrelas no Google e indicações.`;
    }

    const headerTitle = params.companyName
        ? `📊 *Resumo Executivo Semanal — ${params.companyName}*`
        : "📊 *Resumo Executivo Semanal — CRM*";

    const lines: string[] = [
        headerTitle,
        `🗓️ Período: *${periodLabel}*`,
        "",
        "💼 *Desempenho da Semana*",
        `• Novos leads: *${newDeals.length}*${deltaLabel}`,
        `• Vendas fechadas (Ganho): *${wonWeek.length}* (${fmtBRL(wonCents)})`,
        `• Perdidos na semana: *${lostWeek.length}* | Conversão: *${conversionRate}%*`,
        "",
        "🧭 *Radar do Funil Agora*",
        `• Total em aberto: *${openDeals.length} negócio(s)* (${fmtBRL(openCents)})`,
        `• ❄️ Parados há +${stalledHours}h: *${stalledDeals.length}* (${fmtBRL(stalledCents)})`,
        `• ⏰ Follow-ups vencidos: *${overdueFollowUpsCount}* | Sem resp.: *${unassignedCount}*`,
    ];

    if (topAgents.length > 0) {
        lines.push("", "🏆 *Destaques da Equipe*");
        topAgents.forEach((a, idx) => {
            lines.push(
                `${idx + 1}. *${a.name}* — ${a.wonCount} ganho(s) (${fmtBRL(a.wonCents)}) • ${a.openCount} em aberto`
            );
        });
    }

    lines.push("", `💡 *Ação recomendada:* ${tip}`);

    return {
        periodLabel,
        newDealsCount: newDeals.length,
        prevNewDealsCount: prevNewDeals.length,
        wonCount: wonWeek.length,
        wonCents,
        lostCount: lostWeek.length,
        conversionRate,
        openCount: openDeals.length,
        openCents,
        stalledCount: stalledDeals.length,
        stalledCents,
        unassignedCount,
        overdueFollowUpsCount,
        topAgents,
        messageText: lines.join("\n"),
    };
}

export async function sendWeeklyExecutiveReportForSession(params: {
    sessionDbId: string;
    tz?: string;
    customPhone?: string;
    markWeekKey?: string | null;
}): Promise<{ ok: boolean; targetJid?: string; summary?: WeeklyReportSummary; error?: string }> {
    const session = await prisma.session.findUnique({
        where: { id: params.sessionDbId },
        select: {
            id: true,
            sessionId: true,
            name: true,
            userId: true,
            config: true,
        },
    });
    if (!session) return { ok: false, error: "Sessão não encontrada." };

    const inst = waManager.getInstance(session.sessionId);
    if (!inst?.socket || inst.status !== "CONNECTED") {
        return { ok: false, error: `Sessão WhatsApp "${session.name || session.sessionId}" não está conectada.` };
    }

    const currentConfig = ((session.config as any) || {}) as Record<string, any>;
    const crmCfg = redactCrmSettings(currentConfig.crm);
    const rawPhone = (params.customPhone || crmCfg.weeklyReportPhone || "").trim();
    const digits = normalizeBrPhoneDigits(rawPhone);
    if (!digits || digits.length < 10) {
        return { ok: false, error: "Informe um número de WhatsApp válido (com DDD) para receber o relatório." };
    }

    const targetJid = normalizeJid(`${digits}@s.whatsapp.net`);
    const ownerId = await getTeamOwnerId(session.userId);
    const ownerUser = await prisma.user.findUnique({
        where: { id: ownerId },
        select: { brandName: true, name: true },
    });

    const summary = await buildWeeklyExecutiveReport({
        ownerId,
        stalledHours: crmCfg.stalledHours,
        tz: params.tz || "America/Sao_Paulo",
        companyName: ownerUser?.brandName || session.name || null,
    });

    try {
        await (inst.socket as WASocket).sendMessage(targetJid, { text: summary.messageText });

        if (params.markWeekKey) {
            const updatedCrm = {
                ...(currentConfig.crm || {}),
                weeklyReportLastSentWeek: params.markWeekKey,
            };
            await prisma.session.update({
                where: { id: session.id },
                data: { config: { ...currentConfig, crm: updatedCrm } as any },
            });
        }

        logger.info("CrmWeeklyReport", `Relatório semanal enviado para ${targetJid} via sessão ${session.sessionId}`);
        return { ok: true, targetJid, summary };
    } catch (err: any) {
        logger.error("CrmWeeklyReport", `Erro ao enviar relatório semanal pela sessão ${session.sessionId}`, err);
        return { ok: false, error: err?.message || "Falha ao enviar mensagem no WhatsApp." };
    }
}
