import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";

export interface NormalizedAgendaSettings {
    workingDays: number[]; // 0=Dom ... 6=Sáb
    openTime: string; // "09:00"
    closeTime: string; // "19:00"
    breakStart: string | null; // "12:00"
    breakEnd: string | null; // "13:00"
    slotDurationMin: number;
    maxConcurrent: number;
    minLeadMinutes: number;
    maxAdvanceDays: number;
}

export const DEFAULT_AGENDA_SETTINGS: NormalizedAgendaSettings = {
    workingDays: [1, 2, 3, 4, 5, 6],
    openTime: "09:00",
    closeTime: "19:00",
    breakStart: null,
    breakEnd: null,
    slotDurationMin: 60,
    maxConcurrent: 1,
    minLeadMinutes: 30,
    maxAdvanceDays: 30,
};

function parseHm(hm: string | null | undefined, fallbackMin: number): number {
    if (!hm) return fallbackMin;
    const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
    if (!m) return fallbackMin;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return fallbackMin;
    return h * 60 + min;
}

export async function getOrDefaultAgendaSettings(ownerId: string): Promise<NormalizedAgendaSettings> {
    const row = await prisma.agendaSettings.findUnique({ where: { userId: ownerId } });
    if (!row) return { ...DEFAULT_AGENDA_SETTINGS };
    const days = Array.isArray(row.workingDaysJson)
        ? row.workingDaysJson.filter((d): d is number => typeof d === "number" && d >= 0 && d <= 6)
        : DEFAULT_AGENDA_SETTINGS.workingDays;
    return {
        workingDays: days.length ? [...new Set(days)].sort((a, b) => a - b) : DEFAULT_AGENDA_SETTINGS.workingDays,
        openTime: row.openTime || "09:00",
        closeTime: row.closeTime || "19:00",
        breakStart: row.breakStart || null,
        breakEnd: row.breakEnd || null,
        slotDurationMin: Math.max(15, Math.min(240, row.slotDurationMin || 60)),
        maxConcurrent: Math.max(1, Math.min(50, row.maxConcurrent || 1)),
        minLeadMinutes: Math.max(0, Math.min(1440, row.minLeadMinutes ?? 30)),
        maxAdvanceDays: Math.max(1, Math.min(180, row.maxAdvanceDays || 30)),
    };
}

function foldPt(s: string): string {
    return s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
}

const WEEKDAY_MAP: Record<string, number> = {
    domingo: 0,
    dom: 0,
    segunda: 1,
    "segunda-feira": 1,
    seg: 1,
    terca: 2,
    "terca-feira": 2,
    ter: 2,
    quarta: 3,
    "quarta-feira": 3,
    qua: 3,
    quinta: 4,
    "quinta-feira": 4,
    qui: 4,
    sexta: 5,
    "sexta-feira": 5,
    sex: 5,
    sabado: 6,
    sab: 6,
};

/**
 * Interpreta entradas naturais em português ("hoje", "amanhã", "sexta", "22/12", "22/12/2026", "dia 25").
 * Retorna YYYY-MM-DD no fuso configurado ou null se não reconhecer.
 */
export function parseBrazilianDateInput(raw: string, tz = "America/Sao_Paulo"): string | null {
    const clean = foldPt(raw);
    if (!clean) return null;
    const today = moment().tz(tz).startOf("day");

    if (clean === "hoje" || clean.includes("para hoje")) {
        return today.format("YYYY-MM-DD");
    }
    if (clean.includes("depois de amanha")) {
        return today.clone().add(2, "days").format("YYYY-MM-DD");
    }
    if (clean === "amanha" || clean.includes("para amanha")) {
        return today.clone().add(1, "days").format("YYYY-MM-DD");
    }

    // Dia da semana (ex.: "sexta", "sabado", "proxima terca")
    for (const [word, targetDay] of Object.entries(WEEKDAY_MAP)) {
        const re = new RegExp(`(^|\\b)${word}(\\b|$)`);
        if (re.test(clean)) {
            let diff = (targetDay - today.day() + 7) % 7;
            if (diff === 0 && clean.includes("proxim")) diff = 7;
            return today.clone().add(diff, "days").format("YYYY-MM-DD");
        }
    }

    // Formato DD/MM ou DD/MM/AAAA ou DD-MM
    const dmy = clean.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
    if (dmy) {
        const day = Number(dmy[1]);
        const month = Number(dmy[2]);
        let year = dmy[3] ? Number(dmy[3]) : today.year();
        if (year < 100) year += 2000;
        const candidate = moment.tz(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, "YYYY-MM-DD", true, tz);
        if (!candidate.isValid()) return null;
        // Se o usuário digitou "05/01" em dezembro, assume próximo ano
        if (!dmy[3] && candidate.isBefore(today, "day")) {
            const nextYear = candidate.clone().add(1, "year");
            if (nextYear.isValid()) return nextYear.format("YYYY-MM-DD");
        }
        return candidate.format("YYYY-MM-DD");
    }

    // Formato "dia 22" ou apenas "22"
    const onlyDay = clean.match(/^(?:dia\s+)?(\d{1,2})$/);
    if (onlyDay) {
        const day = Number(onlyDay[1]);
        if (day >= 1 && day <= 31) {
            let cand = today.clone().date(day);
            if (cand.date() !== day || cand.isBefore(today, "day")) {
                cand = today.clone().add(1, "month").date(day);
            }
            if (cand.isValid() && cand.date() === day) {
                return cand.format("YYYY-MM-DD");
            }
        }
    }

    return null;
}

export interface AvailableSlot {
    label: string; // "09:00"
    iso: string;   // ISO timestamp UTC
}

export interface DateAvailabilityResult {
    dateYmd: string;
    dateLabel: string; // "22/12 (terça-feira)"
    available: boolean;
    reason?: string;
    slots: AvailableSlot[];
    durationMin: number;
}

const WEEKDAY_NAMES_PT = [
    "domingo",
    "segunda-feira",
    "terça-feira",
    "quarta-feira",
    "quinta-feira",
    "sexta-feira",
    "sábado",
];

export async function getAvailableSlotsForDate(params: {
    ownerId: string;
    dateYmd: string;
    tz?: string;
    durationOverrideMin?: number;
}): Promise<DateAvailabilityResult> {
    const tz = params.tz || "America/Sao_Paulo";
    const settings = await getOrDefaultAgendaSettings(params.ownerId);
    const durationMin =
        params.durationOverrideMin && params.durationOverrideMin >= 15
            ? params.durationOverrideMin
            : settings.slotDurationMin;

    const dayStart = moment.tz(params.dateYmd, "YYYY-MM-DD", tz).startOf("day");
    const dayEnd = dayStart.clone().endOf("day");
    const dateLabel = `${dayStart.format("DD/MM")} (${WEEKDAY_NAMES_PT[dayStart.day()]})`;
    const now = moment().tz(tz);

    if (dayStart.isBefore(now.clone().startOf("day"))) {
        return {
            dateYmd: params.dateYmd,
            dateLabel,
            available: false,
            reason: "Essa data já passou. Por favor, escolha hoje ou uma data futura.",
            slots: [],
            durationMin,
        };
    }

    const maxDate = now.clone().startOf("day").add(settings.maxAdvanceDays, "days");
    if (dayStart.isAfter(maxDate)) {
        return {
            dateYmd: params.dateYmd,
            dateLabel,
            available: false,
            reason: `Só abrimos agenda com até ${settings.maxAdvanceDays} dias de antecedência. Escolha uma data mais próxima.`,
            slots: [],
            durationMin,
        };
    }

    if (!settings.workingDays.includes(dayStart.day())) {
        return {
            dateYmd: params.dateYmd,
            dateLabel,
            available: false,
            reason: `Não atendemos aos ${WEEKDAY_NAMES_PT[dayStart.day()]}s. Por favor, escolha outro dia!`,
            slots: [],
            durationMin,
        };
    }

    const [blocks, appointments] = await Promise.all([
        prisma.agendaBlock.findMany({
            where: {
                userId: params.ownerId,
                startAt: { lte: dayEnd.toDate() },
                endAt: { gte: dayStart.toDate() },
            },
            orderBy: { startAt: "asc" },
        }),
        prisma.appointment.findMany({
            where: {
                userId: params.ownerId,
                status: { in: ["SCHEDULED", "CONFIRMED"] },
                scheduledAt: {
                    gte: dayStart.toDate(),
                    lte: dayEnd.toDate(),
                },
            },
            select: { scheduledAt: true, durationMin: true },
        }),
    ]);

    // Se existe um bloqueio de dia inteiro cobrindo essa data
    const fullDayBlock = blocks.find(
        (b) => b.allDay || (b.startAt <= dayStart.toDate() && b.endAt >= dayEnd.toDate())
    );
    if (fullDayBlock) {
        return {
            dateYmd: params.dateYmd,
            dateLabel,
            available: false,
            reason: `Estamos fechados em ${dateLabel} (*${fullDayBlock.title}*). Por favor, escolha outra data!`,
            slots: [],
            durationMin,
        };
    }

    const openMin = parseHm(settings.openTime, 9 * 60);
    const closeMin = parseHm(settings.closeTime, 19 * 60);
    const breakStartMin = settings.breakStart ? parseHm(settings.breakStart, -1) : -1;
    const breakEndMin = settings.breakEnd ? parseHm(settings.breakEnd, -1) : -1;
    const minStartMoment = now.clone().add(settings.minLeadMinutes, "minutes");

    const slots: AvailableSlot[] = [];

    for (let m = openMin; m + durationMin <= closeMin; m += durationMin) {
        // Pula intervalo de almoço/pausa
        if (breakStartMin >= 0 && breakEndMin > breakStartMin) {
            if (m < breakEndMin && m + durationMin > breakStartMin) continue;
        }

        const slotStart = dayStart.clone().add(m, "minutes");
        const slotEnd = slotStart.clone().add(durationMin, "minutes");

        if (slotStart.isBefore(minStartMoment)) continue;

        const slotStartDate = slotStart.toDate();
        const slotEndDate = slotEnd.toDate();

        // Verifica bloqueios parciais (por faixa de horário)
        const blockedByRange = blocks.some(
            (b) => b.startAt < slotEndDate && b.endAt > slotStartDate
        );
        if (blockedByRange) continue;

        // Conta agendamentos simultâneos que colidem com este horário
        const overlappingCount = appointments.filter((a) => {
            const aStart = a.scheduledAt.getTime();
            const aEnd = aStart + Math.max(15, a.durationMin || 60) * 60_000;
            return aStart < slotEndDate.getTime() && aEnd > slotStartDate.getTime();
        }).length;

        if (overlappingCount < settings.maxConcurrent) {
            slots.push({
                label: slotStart.format("HH:mm"),
                iso: slotStartDate.toISOString(),
            });
        }
    }

    if (slots.length === 0) {
        const blockReason = blocks[0] ? ` (${blocks[0].title})` : "";
        return {
            dateYmd: params.dateYmd,
            dateLabel,
            available: false,
            reason: `Todos os horários de ${dateLabel} já estão preenchidos${blockReason}. Por favor, escolha outra data!`,
            slots: [],
            durationMin,
        };
    }

    return {
        dateYmd: params.dateYmd,
        dateLabel,
        available: true,
        slots,
        durationMin,
    };
}

export async function bookAppointmentSlot(params: {
    ownerId: string;
    dbSessionId: string;
    contactJid: string;
    contactName?: string | null;
    title: string;
    notes?: string | null;
    slotIso: string;
    durationMin: number;
    tz?: string;
}): Promise<{ ok: boolean; appointmentId?: string; error?: string }> {
    const tz = params.tz || "America/Sao_Paulo";
    const slotMoment = moment(params.slotIso).tz(tz);
    const dateYmd = slotMoment.format("YYYY-MM-DD");

    // Revalida disponibilidade no momento exato do agendamento (anti-conflito)
    const availability = await getAvailableSlotsForDate({
        ownerId: params.ownerId,
        dateYmd,
        tz,
        durationOverrideMin: params.durationMin,
    });
    const stillFree = availability.slots.some((s) => s.iso === params.slotIso);
    if (!stillFree) {
        return {
            ok: false,
            error: "Ops! Esse horário acabou de ser ocupado. Escolha outro horário disponível.",
        };
    }

    const created = await prisma.appointment.create({
        data: {
            userId: params.ownerId,
            sessionId: params.dbSessionId,
            contactJid: params.contactJid,
            contactName: params.contactName || null,
            title: params.title.slice(0, 180),
            notes: params.notes || null,
            scheduledAt: new Date(params.slotIso),
            durationMin: params.durationMin,
            status: "CONFIRMED",
        },
    });

    return { ok: true, appointmentId: created.id };
}
