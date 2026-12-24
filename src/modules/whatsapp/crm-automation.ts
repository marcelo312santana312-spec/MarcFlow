import moment from "moment-timezone";
import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isLidJid, resolveToPhoneJid } from "@/lib/jid-utils";
import { redactCrmSettings } from "@/lib/crm-settings";
import { sendWeeklyExecutiveReportForSession } from "./crm-weekly-report";
import { waManager } from "./manager";

let crmTickRunning = false;
const notifiedDueAppointments = new Set<string>();

export async function notifyUserInApp(params: {
    userId: string;
    title: string;
    message: string;
    type: string;
    href?: string;
}) {
    try {
        const notif = await prisma.notification.create({
            data: {
                userId: params.userId,
                title: params.title,
                message: params.message,
                type: params.type,
                href: params.href || null,
            },
        });
        const io = (global as any).io;
        if (io) {
            io.to(`user:${params.userId}`).emit("notification:new", notif);
        }
    } catch (err) {
        logger.warn("CrmAutomation", "Falha ao emitir notificação in-app:", err);
    }
}

function firstNameOf(name?: string | null): string {
    const clean = (name || "").trim();
    if (!clean) return "";
    return ` ${clean.split(/\s+/)[0]}`;
}

async function getSystemTz(): Promise<string> {
    try {
        const cfg = await prisma.systemConfig.findUnique({ where: { id: "default" }, select: { timezone: true } });
        return cfg?.timezone || process.env.TZ || "America/Sao_Paulo";
    } catch {
        return "America/Sao_Paulo";
    }
}

async function processDealFollowUps(now: Date) {
    const dueDeals = await prisma.deal.findMany({
        where: {
            status: "OPEN",
            archivedAt: null,
            followUpAt: { lte: now },
            followUpCount: { lt: 3 },
        },
        include: {
            session: { select: { id: true, sessionId: true, userId: true, config: true } },
        },
        orderBy: { followUpAt: "asc" },
        take: 25,
    });

    for (const deal of dueDeals) {
        const crmCfg = redactCrmSettings((deal.session.config as any)?.crm);
        const valor = (deal.valueCents / 100).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL",
        });

        // Modo "Somente Alerta na Tela" (sem envio automático de mensagem no WhatsApp)
        if (!crmCfg.autoSendFollowUpMessage) {
            try {
                const targetJid = isLidJid(deal.contactJid)
                    ? await resolveToPhoneJid(deal.contactJid, deal.session.id, null)
                    : deal.contactJid;
                const contactLabel = deal.contactName || deal.contactPhone || targetJid.split("@")[0];
                const chatHref = `/dashboard/chat?sessionId=${encodeURIComponent(deal.session.sessionId)}&jid=${encodeURIComponent(targetJid)}`;
                await Promise.all([
                    prisma.deal.update({
                        where: { id: deal.id },
                        data: { followUpAt: null },
                    }),
                    prisma.dealAuditLog.create({
                        data: {
                            dealId: deal.id,
                            actorName: "MarcFlow Follow-up",
                            action: "FOLLOWUP_REMINDER_SHOWN",
                            summary: `Lembrete de follow-up exibido na tela para envio manual (${contactLabel}).`,
                        },
                    }),
                ]);
                const notifyTargetId = deal.assignedUserId || deal.session.userId;
                await notifyUserInApp({
                    userId: notifyTargetId,
                    title: `⏰ Lembrete de Follow-up (Envio Manual): ${deal.title}`,
                    message: `Hora de mandar mensagem personalizada para ${contactLabel} (${valor}). Clique em "Abrir conversa" para ir direto ao chat.`,
                    type: "CRM_FOLLOWUP",
                    href: chatHref,
                });
                logger.info("CrmAutomation", `Lembrete manual de follow-up exibido na tela para deal ${deal.id}`);
            } catch (err) {
                logger.error("CrmAutomation", `Falha ao exibir lembrete manual de follow-up do deal ${deal.id}`, err);
            }
            continue;
        }

        const inst = waManager.getInstance(deal.session.sessionId);
        if (!inst?.socket || inst.status !== "CONNECTED") continue;

        const optedOut = await prisma.broadcastOptOut.findUnique({
            where: { sessionId_jid: { sessionId: deal.session.sessionId, jid: deal.contactJid } },
        });
        if (optedOut) {
            await prisma.deal.update({ where: { id: deal.id }, data: { followUpAt: null } });
            continue;
        }

        const nome = firstNameOf(deal.contactName);
        const tplIndex = Math.min(deal.followUpCount, 2);
        const rawTpl = crmCfg.followUpTemplates[tplIndex];
        const text = rawTpl
            .replace(/\{nome\}/gi, nome)
            .replace(/\{titulo\}/gi, deal.title)
            .replace(/\{valor\}/gi, valor);

        try {
            const targetJid = isLidJid(deal.contactJid)
                ? await resolveToPhoneJid(deal.contactJid, deal.session.id, null)
                : deal.contactJid;

            await (inst.socket as WASocket).sendMessage(targetJid, { text });
            const nextCount = deal.followUpCount + 1;
            const nextFollowUp =
                nextCount === 1
                    ? new Date(now.getTime() + 48 * 3600_000) // D+3 após D+1
                    : nextCount === 2
                      ? new Date(now.getTime() + 72 * 3600_000)
                      : null;

            await Promise.all([
                prisma.deal.update({
                    where: { id: deal.id },
                    data: {
                        followUpCount: nextCount,
                        followUpAt: nextFollowUp,
                        lastInteractionAt: now,
                    },
                }),
                prisma.dealNote.create({
                    data: {
                        dealId: deal.id,
                        authorName: "MarcFlow Follow-up",
                        content: `🤖 Follow-up automático #${nextCount} enviado no WhatsApp:\n${text}`,
                    },
                }),
                prisma.dealAuditLog.create({
                    data: {
                        dealId: deal.id,
                        actorName: "MarcFlow Follow-up",
                        action: "FOLLOWUP_SENT",
                        summary: `Follow-up automático #${nextCount} enviado para ${targetJid}.`,
                    },
                }),
            ]);
            logger.info("CrmAutomation", `Follow-up #${nextCount} enviado para deal ${deal.id} (${targetJid})`);
            const notifyTargetId = deal.assignedUserId || deal.session.userId;
            const chatHref = `/dashboard/chat?sessionId=${encodeURIComponent(deal.session.sessionId)}&jid=${encodeURIComponent(targetJid)}`;
            await notifyUserInApp({
                userId: notifyTargetId,
                title: `⏰ Follow-up / Agendamento: ${deal.title}`,
                message: `Chegou o horário agendado para ${deal.contactName || targetJid.split("@")[0]} (${valor}).`,
                type: "CRM_FOLLOWUP",
                href: chatHref,
            });
        } catch (err) {
            logger.error("CrmAutomation", `Falha ao enviar follow-up do deal ${deal.id}`, err);
        }
    }
}

async function processAppointmentReminders(now: Date, tz: string) {
    const in24h = new Date(now.getTime() + 24 * 3600_000);
    const in2h = new Date(now.getTime() + 2 * 3600_000);

    const dueAppointments = await prisma.appointment.findMany({
        where: {
            status: { in: ["SCHEDULED", "CONFIRMED"] },
            scheduledAt: { gt: now, lte: in24h },
            OR: [
                { reminder24hSent: false },
                { AND: [{ scheduledAt: { lte: in2h } }, { reminder2hSent: false }] },
            ],
        },
        include: {
            session: { select: { sessionId: true } },
        },
        orderBy: { scheduledAt: "asc" },
        take: 25,
    });

    for (const appt of dueAppointments) {
        const inst = waManager.getInstance(appt.session.sessionId);
        if (!inst?.socket || inst.status !== "CONNECTED") continue;

        const nome = firstNameOf(appt.contactName);
        const dt = moment(appt.scheduledAt).tz(tz);
        const dataStr = dt.format("DD/MM");
        const horaStr = dt.format("HH:mm");
        const isWithin2h = appt.scheduledAt.getTime() <= in2h.getTime();

        try {
            if (isWithin2h && !appt.reminder2hSent) {
                if (!appt.contactJid.endsWith("@manual")) {
                    const text = `Olá${nome}! ⏰ Lembrete: seu agendamento *${appt.title}* é daqui a pouco, hoje às *${horaStr}*.\n\nNos vemos em breve!`;
                    await (inst.socket as WASocket).sendMessage(appt.contactJid, { text });
                }
                await prisma.appointment.update({
                    where: { id: appt.id },
                    data: { reminder2hSent: true, reminder24hSent: true },
                });
                await notifyUserInApp({
                    userId: appt.userId,
                    title: `📅 Compromisso em breve: ${appt.title}`,
                    message: `Agendado para hoje (${dataStr}) às ${horaStr} com ${appt.contactName || appt.contactJid.split("@")[0]}.`,
                    type: "APPOINTMENT_REMINDER",
                    href: "/dashboard/agenda",
                });
                logger.info("CrmAutomation", `Lembrete 2h enviado para agendamento ${appt.id}`);
            } else if (!appt.reminder24hSent) {
                if (!appt.contactJid.endsWith("@manual")) {
                    const text = `Olá${nome}! 📅 Confirmando seu agendamento *${appt.title}* para *${dataStr}* às *${horaStr}*.\n\nResponda *SIM* para confirmar ou nos avise se precisar reagendar!`;
                    await (inst.socket as WASocket).sendMessage(appt.contactJid, { text });
                }
                await prisma.appointment.update({
                    where: { id: appt.id },
                    data: { reminder24hSent: true },
                });
                logger.info("CrmAutomation", `Confirmação 24h enviada para agendamento ${appt.id}`);
            }
        } catch (err) {
            logger.error("CrmAutomation", `Falha ao enviar lembrete do agendamento ${appt.id}`, err);
        }
    }

    // Pop-up imediato no painel quando faltar <= 15 minutos para o horário do agendamento
    const in15m = new Date(now.getTime() + 15 * 60_000);
    const imminent = await prisma.appointment.findMany({
        where: {
            status: { in: ["SCHEDULED", "CONFIRMED"] },
            scheduledAt: { gte: new Date(now.getTime() - 2 * 60_000), lte: in15m },
        },
        take: 20,
    });
    for (const appt of imminent) {
        if (notifiedDueAppointments.has(appt.id)) continue;
        notifiedDueAppointments.add(appt.id);
        const dt = moment(appt.scheduledAt).tz(tz);
        await notifyUserInApp({
            userId: appt.userId,
            title: `🔔 Horário de Atendimento: ${appt.title}`,
            message: `Agendamento às ${dt.format("HH:mm")} com ${appt.contactName || appt.contactJid.split("@")[0]}.`,
            type: "APPOINTMENT_REMINDER",
            href: "/dashboard/agenda",
        });
    }
    if (notifiedDueAppointments.size > 500) {
        notifiedDueAppointments.clear();
    }
}

async function processWeeklyExecutiveReports(now: Date, tz: string) {
    const localNow = moment(now).tz(tz);
    const currentDay = localNow.day(); // 0=Dom ... 6=Sáb
    const currentHour = localNow.hour();
    const currentWeekKey = `${localNow.isoWeekYear()}-W${String(localNow.isoWeek()).padStart(2, "0")}`;

    const sessions = await prisma.session.findMany({
        where: { status: "CONNECTED" },
        select: { id: true, sessionId: true, config: true },
    });

    for (const s of sessions) {
        const crmCfg = redactCrmSettings((s.config as any)?.crm);
        if (!crmCfg.weeklyReportEnabled || !crmCfg.weeklyReportPhone) continue;
        if (crmCfg.weeklyReportLastSentWeek === currentWeekKey) continue;
        if (currentDay !== crmCfg.weeklyReportDay || currentHour < crmCfg.weeklyReportHour) continue;

        await sendWeeklyExecutiveReportForSession({
            sessionDbId: s.id,
            tz,
            markWeekKey: currentWeekKey,
        });
    }
}

async function processAutoRenewals(now: Date) {
    const pipelines = await prisma.pipeline.findMany({
        where: {
            autoRenewalEnabled: true,
            autoRenewalTargetStageId: { not: null },
        },
        select: {
            id: true,
            name: true,
            autoRenewalAfterDays: true,
            autoRenewalTargetStageId: true,
            autoRenewalFollowUpDays: true,
            stages: { select: { id: true, name: true } },
        },
    });

    for (const pl of pipelines) {
        const targetStage = pl.stages.find((s) => s.id === pl.autoRenewalTargetStageId);
        if (!targetStage) continue;

        const afterDays = Math.max(1, pl.autoRenewalAfterDays || 30);
        const followUpDays = Math.max(1, pl.autoRenewalFollowUpDays || 330);
        const cutoff = new Date(now.getTime() - afterDays * 24 * 3600_000);

        const wonDeals = await prisma.deal.findMany({
            where: {
                pipelineId: pl.id,
                status: "WON",
                archivedAt: null,
                renewalMovedAt: null,
                stageId: { not: targetStage.id },
                updatedAt: { lte: cutoff },
            },
            include: {
                session: { select: { userId: true } },
            },
            take: 25,
        });

        for (const deal of wonDeals) {
            const baseDate = deal.updatedAt || deal.createdAt;
            let nextFollowUp = new Date(baseDate.getTime() + followUpDays * 24 * 3600_000);
            if (nextFollowUp.getTime() <= now.getTime()) {
                nextFollowUp = new Date(now.getTime() + 24 * 3600_000);
            }

            try {
                await Promise.all([
                    prisma.deal.update({
                        where: { id: deal.id },
                        data: {
                            stageId: targetStage.id,
                            status: "OPEN",
                            followUpAt: nextFollowUp,
                            followUpCount: 0,
                            renewalMovedAt: now,
                        },
                    }),
                    prisma.dealNote.create({
                        data: {
                            dealId: deal.id,
                            authorName: "MarcFlow Pós-Venda",
                            content: `🔄 Card movido automaticamente para "${targetStage.name}" após ${afterDays} dias do fechamento. Follow-up de renovação agendado para ${nextFollowUp.toLocaleDateString("pt-BR")}.`,
                        },
                    }),
                    prisma.dealAuditLog.create({
                        data: {
                            dealId: deal.id,
                            actorName: "MarcFlow Pós-Venda",
                            action: "AUTO_RENEWAL_MOVED",
                            summary: `Movido automaticamente para "${targetStage.name}" (${afterDays}d pós-fechamento) com follow-up em ${nextFollowUp.toLocaleDateString("pt-BR")}.`,
                        },
                    }),
                ]);

                const notifyUserId = deal.assignedUserId || deal.session.userId;
                await notifyUserInApp({
                    userId: notifyUserId,
                    title: `🔄 Renovação agendada: ${deal.title}`,
                    message: `Card movido para "${targetStage.name}" com follow-up em ${nextFollowUp.toLocaleDateString("pt-BR")}.`,
                    type: "CRM_RENEWAL",
                    href: "/dashboard/crm",
                });
                logger.info("CrmAutomation", `Deal ${deal.id} movido automaticamente para renovação (${targetStage.name})`);
            } catch (err) {
                logger.error("CrmAutomation", `Falha ao mover deal ${deal.id} para renovação`, err);
            }
        }
    }
}

export async function runCrmAutomationsTick(): Promise<void> {
    if (crmTickRunning) return;
    crmTickRunning = true;
    try {
        const now = new Date();
        const tz = await getSystemTz();
        await processDealFollowUps(now);
        await processAutoRenewals(now);
        await processAppointmentReminders(now, tz);
        await processWeeklyExecutiveReports(now, tz);
    } catch (err) {
        logger.error("CrmAutomation", "Erro no tick de automações de CRM", err);
    } finally {
        crmTickRunning = false;
    }
}
