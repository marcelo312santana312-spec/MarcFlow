import path from "path";

export interface ZonedDateParts {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    ymd: string;
}

export function getZonedDateParts(
    now: Date = new Date(),
    timeZone: string = "America/Sao_Paulo"
): ZonedDateParts {
    const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);

    const year = get("year");
    const month = get("month");
    const day = get("day");
    const hourRaw = get("hour");
    const hour = hourRaw === 24 ? 0 : hourRaw;
    const minute = get("minute");

    return {
        year,
        month,
        day,
        hour,
        minute,
        ymd: formatYmd(year, month, day),
    };
}

export function formatYmd(year: number, month: number, day: number): string {
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatBrDate(day: number, month: number, year?: number | null): string {
    const d = String(day).padStart(2, "0");
    const m = String(month).padStart(2, "0");
    return year ? `${d}/${m}/${year}` : `${d}/${m}`;
}

export function isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
    if (month === 2) return isLeapYear(year) ? 29 : 28;
    if ([4, 6, 9, 11].includes(month)) return 30;
    return 31;
}

/**
 * Resolve o dia real da data comemorativa dentro de `year`,
 * tratando 29/02 em anos não bissextos como 28/02.
 */
export function resolveEventDayInYear(year: number, month: number, day: number): number {
    const clampedMonth = Math.min(12, Math.max(1, Math.trunc(month)));
    const maxDay = daysInMonth(year, clampedMonth);
    return Math.min(maxDay, Math.max(1, Math.trunc(day)));
}

export interface NextOccurrenceResult {
    year: number;
    month: number;
    day: number;
    ymd: string;
    daysRemaining: number;
}

/**
 * Calcula a próxima ocorrência da data (eventMonth, eventDay) a partir de refDate (inclusive).
 */
export function getNextOccurrence(
    eventMonth: number,
    eventDay: number,
    refParts: { year: number; month: number; day: number }
): NextOccurrenceResult {
    const month = Math.min(12, Math.max(1, Math.trunc(eventMonth)));
    const refUtc = Date.UTC(refParts.year, refParts.month - 1, refParts.day);

    const dayThisYear = resolveEventDayInYear(refParts.year, month, eventDay);
    const candidateThisYearUtc = Date.UTC(refParts.year, month - 1, dayThisYear);

    let targetYear = refParts.year;
    let targetDay = dayThisYear;
    let targetUtc = candidateThisYearUtc;

    if (candidateThisYearUtc < refUtc) {
        targetYear = refParts.year + 1;
        targetDay = resolveEventDayInYear(targetYear, month, eventDay);
        targetUtc = Date.UTC(targetYear, month - 1, targetDay);
    }

    const daysRemaining = Math.round((targetUtc - refUtc) / (24 * 60 * 60 * 1000));
    return {
        year: targetYear,
        month,
        day: targetDay,
        ymd: formatYmd(targetYear, month, targetDay),
        daysRemaining,
    };
}

export interface TriggerEvaluation {
    shouldTrigger: boolean;
    targetYear: number;
    occasionDate: string;
    daysRemaining: number;
}

/**
 * Verifica se hoje (no fuso `timeZone`) faltam exatamente `daysBefore` dias (padrão 7)
 * para a próxima ocorrência da data comemorativa.
 */
export function isTriggerDayBeforeEvent(
    eventMonth: number,
    eventDay: number,
    daysBefore: number = 7,
    now: Date = new Date(),
    timeZone: string = "America/Sao_Paulo"
): TriggerEvaluation {
    const ref = getZonedDateParts(now, timeZone);
    const next = getNextOccurrence(eventMonth, eventDay, ref);
    const expectedDays = Math.max(0, Math.min(90, Math.trunc(daysBefore)));

    return {
        shouldTrigger: next.daysRemaining === expectedDays,
        targetYear: next.year,
        occasionDate: next.ymd,
        daysRemaining: next.daysRemaining,
    };
}

/**
 * Normaliza telefone brasileiro para formato `55XXXXXXXXXXX` e JID WhatsApp.
 */
export function normalizeBrazilianWhatsapp(raw: string): { digits: string; jid: string } | null {
    const clean = String(raw || "").replace(/\D/g, "");
    if (clean.length < 10) return null;

    let digits = clean;
    if (!digits.startsWith("55") && (digits.length === 10 || digits.length === 11)) {
        digits = `55${digits}`;
    }

    return {
        digits,
        jid: `${digits}@s.whatsapp.net`,
    };
}

export function formatBRL(priceCents: number): string {
    return (Number(priceCents || 0) / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

/**
 * Converte imageUrl do catálogo para um caminho legível por `loadMediaBuffer`
 * no agendador WhatsApp (lendo arquivo local diretamente quando for `/api/crm/products/media/...`).
 */
export function resolveProductMediaForWhatsapp(imageUrl?: string | null): string | null {
    const trimmed = imageUrl?.trim();
    if (!trimmed) return null;

    const mediaPrefix = "/api/crm/products/media/";
    if (trimmed.startsWith(mediaPrefix)) {
        const filename = path.basename(trimmed.slice(mediaPrefix.length));
        if (filename && !filename.includes("..")) {
            return `data/product-media/${filename}`;
        }
    }

    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        return trimmed;
    }

    if (trimmed.startsWith("data/product-media/")) {
        return trimmed;
    }

    return null;
}

export function isProductInStock(stockQty: number | null | undefined): boolean {
    return stockQty === null || stockQty === undefined || stockQty > 0;
}

export function applyDiscountCents(priceCents: number, discountPercent?: number | null): number {
    const pct = Math.max(0, Math.min(95, Number(discountPercent || 0)));
    if (pct <= 0) return priceCents;
    return Math.round(priceCents * (1 - pct / 100));
}

export function generateCouponCode(
    customerName: string,
    prefix?: string | null,
    discountPercent?: number | null
): string | null {
    const pct = Math.max(0, Math.min(95, Math.trunc(Number(discountPercent || 0))));
    const cleanPrefix = (prefix || "NIVER")
        .toUpperCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8);
    if (!pct && !prefix?.trim()) return null;

    const firstWord = (customerName || "VIP")
        .trim()
        .split(/\s+/)[0]
        .toUpperCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 10);

    return `${cleanPrefix || "NIVER"}${firstWord || "VIP"}${pct > 0 ? pct : ""}`;
}
