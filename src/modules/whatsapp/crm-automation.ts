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
const sessionDisconnectedSince = new Map<string, number>();
const sessionDisconnectAlertedAt = new Map<string, number>();
const DISCONNECT_ALERT_GRACE_MS = 5 * 60_000;     // 5 min desconectada antes de alertar
const DISCONNECT_ALERT_COOLDOWN_MS = 4 * 3600_000; // no máximo 1 alerta a cada 4h por sessão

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

async function processDisconnectedSessionAlerts(now: Date) {
    const [sessions, credsRows] = await Promise.all([
        prisma.session.findMany({
            select: {
                id: true,
                sessionId: true,
                name: true,
                status: true,
                userId: true,
                config: true,
                user: { select: { email: true, name: true } },
            },
        }),
        prisma.authState.findMany({
            where: { id: "creds" },
            select: { sessionId: true },
        }),
    ]);

    const sessionsWithCreds = new Set(credsRows.map((r) => r.sessionId));
    const nowMs = now.getTime();
    const connectedByUser = new Map<string, string[]>();
    for (const s of sessions) {
        const inst = waManager.getInstance(s.sessionId);
        const liveConnected = inst?.status === "CONNECTED" && Boolean(inst.socket);
        if (liveConnected) {
            sessionDisconnectedSince.delete(s.id);
            const list = connectedByUser.get(s.userId) || [];
            list.push(s.sessionId);
            connectedByUser.set(s.userId, list);
        }
    }

    for (const s of sessions) {
        // Ignora sessões que nunca tiveram QR escaneado (sem credenciais salvas)
        if (!sessionsWithCreds.has(s.sessionId) && !sessionsWithCreds.has(s.id)) continue;

        const inst = waManager.getInstance(s.sessionId);
        const liveConnected = inst?.status === "CONNECTED" && Boolean(inst.socket);
        if (liveConnected) continue;

        const since = sessionDisconnectedSince.get(s.id);
        if (!since) {
            sessionDisconnectedSince.set(s.id, nowMs);
            continue;
        }
        if (nowMs - since < DISCONNECT_ALERT_GRACE_MS) continue;

        const lastAlerted = sessionDisconnectAlertedAt.get(s.id) || 0;
        if (nowMs - lastAlerted < DISCONNECT_ALERT_COOLDOWN_MS) continue;

        sessionDisconnectAlertedAt.set(s.id, nowMs);
        const sessionLabel = s.name || s.sessionId;
        const reconnectUrl = `${process.env.NEXT_PUBLIC_APP_URL || "https://marcflow.marctech.me"}/dashboard/sessions`;

        // 1. Notificação in-app
        await notifyUserInApp({
            userId: s.userId,
            title: `⚠️ WhatsApp desconectado: ${sessionLabel}`,
            message: `A sessão "${sessionLabel}" está desconectada há mais de 5 minutos. Clique para reconectar o QR Code.`,
            type: "SESSION_DISCONNECTED",
            href: "/dashboard/sessions",
        });

        // 2. Alerta externo via WhatsApp do Dono (usando outra sessão conectada da mesma conta, se disponível)
        const crmCfg = redactCrmSettings((s.config as any)?.crm);
        const ownerPhoneDigits = (crmCfg.weeklyReportPhone || "").replace(/\D/g, "");
        const otherConnected = (connectedByUser.get(s.userId) || []).find((slug) => slug !== s.sessionId);
        if (ownerPhoneDigits.length >= 10 && otherConnected) {
            const otherInst = waManager.getInstance(otherConnected);
            if (otherInst?.socket && otherInst.status === "CONNECTED") {
                const targetDigits = ownerPhoneDigits.startsWith("55") ? ownerPhoneDigits : `55${ownerPhoneDigits}`;
                const alertMsg =
                    `⚠️ *MarcFlow — Alerta de Desconexão*\n\n` +
                    `A sessão *${sessionLabel}* está desconectada há mais de 5 minutos.\n\n` +
                    `👉 Acesse para reconectar o QR Code:\n${reconnectUrl}`;
                await (otherInst.socket as WASocket)
                    .sendMessage(`${targetDigits}@s.whatsapp.net`, { text: alertMsg })
                    .catch((e) => logger.warn("CrmAutomation", `Falha ao enviar alerta WhatsApp de desconexão: ${e}`));
            }
        }

        // 3. Alerta externo por E-mail via Resend (se RESEND_API_KEY estiver configurada no ambiente)
        const resendKey = (process.env.RESEND_API_KEY || "").trim();
        const fromEmail = (process.env.ALERT_FROM_EMAIL || "MarcFlow Alertas <alertas@marctech.me>").trim();
        if (resendKey && s.user?.email) {
            fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${resendKey}`,
                },
                body: JSON.stringify({
                    from: fromEmail,
                    to: [s.user.email],
                    subject: `⚠️ MarcFlow: WhatsApp "${sessionLabel}" desconectado`,
                    html: `<p>Olá ${s.user.name || ""},</p><p>A sessão do WhatsApp <strong>${sessionLabel}</strong> está desconectada há mais de 5 minutos.</p><p><a href="${reconnectUrl}">Clique aqui para reconectar o QR Code</a> e manter seus atendimentos funcionando.</p>`,
                }),
            }).catch((e) => logger.warn("CrmAutomation", `Falha ao enviar e-mail de desconexão: ${e}`));
        }

        logger.warn("CrmAutomation", `Alerta de desconexão disparado para sessão ${sessionLabel} (${s.sessionId})`);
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
        await processDisconnectedSessionAlerts(now);
        await processAppointmentReminders(now, tz);
        await processWeeklyExecutiveReports(now, tz);
    } catch (err) {
        logger.error("CrmAutomation", "Erro no tick de automações de CRM", err);
    } finally {
        crmTickRunning = false;
    }
}
