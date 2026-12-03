// Pure helpers used by the engine. No I/O here so they stay testable (scripts/test-flow-logic.ts).
import type { AnswerType, ConditionData, FlowCondition, MenuOption, RandomizerOption, TimeUnit } from "./types";

export const unitMs: Record<TimeUnit, number> = { seconds: 1000, minutes: 60_000, hours: 3_600_000, days: 86_400_000 };

export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Folded text reduced to words separated by single spaces: punctuation and emojis become separators. */
const words = (s: string) => fold(s).replace(/[^a-z0-9]+/g, " ").trim();

/**
 * True when `text` contains any of the comma-separated words/phrases as whole words.
 * A trailing "*" matches a prefix ("reembols*" → reembolso, reembolsar). "Foi" never matches "oi".
 */
export function containsAnyPhrase(text: string, list: string): boolean {
    const t = ` ${words(text)} `;
    return list.split(",").some(raw => {
        const prefix = raw.trim().endsWith("*");
        const p = words(raw);
        return !!p && (prefix ? t.includes(` ${p}`) : t.includes(` ${p} `));
    });
}

/** "{primeiro-nome}" -> value; unknown keys become empty. */
export function renderTemplate(text: string, vars: Record<string, string | undefined>): string {
    return text.replace(/\{([\w\-.À-ÿ]+)\}/g, (_, k) => vars[k] ?? "");
}

/** Accepts "2", "2.", " 2 ", or the option text (case/accent-insensitive). */
export function matchMenuOption(input: string, options: MenuOption[]): MenuOption | null {
    const raw = input.trim().replace(/[.)]$/, "");
    if (/^\d+$/.test(raw)) return options[Number(raw) - 1] ?? null;
    const f = fold(input);
    return options.find(o => fold(o.text) === f) ?? null;
}

/**
 * Matches one or more menu options from input like "1, 3", "1 e 3", "1 2", or option texts separated by comma/newline.
 */
export function matchMultipleMenuOptions(input: string, options: MenuOption[]): MenuOption[] {
    const single = matchMenuOption(input, options);
    if (single) return [single];

    const parts = input
        .split(/[,;\n/+&]+|\s+e\s+/i)
        .map(p => p.trim())
        .filter(Boolean);

    // Também suporta números separados apenas por espaço, ex: "1 3 4"
    const expanded: string[] = [];
    for (const part of parts) {
        const spaceNums = part.split(/\s+/).filter(Boolean);
        if (spaceNums.length > 1 && spaceNums.every(t => /^\d+[.)]?$/.test(t))) {
            expanded.push(...spaceNums);
        } else {
            expanded.push(part);
        }
    }

    const picked: MenuOption[] = [];
    const seen = new Set<string>();
    for (const token of expanded) {
        const opt = matchMenuOption(token, options);
        if (!opt || seen.has(opt.id)) continue;
        seen.add(opt.id);
        picked.push(opt);
    }
    return picked;
}

export function menuText(question: string, options: MenuOption[], allowMultiple?: boolean): string {
    const hint = allowMultiple ? "\n\n_(Pode responder mais de uma opção, ex.: 1 e 3)_" : "";
    return `${question}\n\n${options.map((o, i) => `${i + 1}. ${o.text}`).join("\n")}${hint}`;
}

function validCpf(v: string): boolean {
    const d = v.replace(/\D/g, "");
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    const calc = (len: number) => {
        let sum = 0;
        for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
        const r = (sum * 10) % 11;
        return r === 10 ? 0 : r;
    };
    return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

function parseBrDate(v: string, withTime: boolean): string | null {
    const m = v.trim().match(withTime
        ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,T]+(\d{1,2}):(\d{2})$/
        : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return null;
    const [dd, mm, yyyy] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
    if (dt.getUTCDate() !== dd || dt.getUTCMonth() !== mm - 1) return null;
    const date = `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    if (!withTime) return date;
    const [h, mi] = [Number(m[4]), Number(m[5])];
    if (h > 23 || mi > 59) return null;
    return `${date} ${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
}

export interface IncomingAnswer { text: string; type: string; mediaUrl?: string | null }

/** Returns the value to store, or null when the answer is invalid for the expected type. */
export function validateAnswer(type: AnswerType, a: IncomingAnswer): string | null {
    const t = a.text.trim();
    switch (type) {
        case "text": return t || null;
        case "number": {
            const n = t.replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
            return /^-?\d+(\.\d+)?$/.test(n) ? n : null;
        }
        case "date": return parseBrDate(t, false);
        case "datetime": return parseBrDate(t, true);
        case "email": return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t) ? t.toLowerCase() : null;
        case "cpf": return validCpf(t) ? t.replace(/\D/g, "") : null;
        case "firstName": return t ? t.split(/\s+/)[0] : null;
        case "lastName": { const p = t.split(/\s+/); return p.length > 1 ? p.slice(1).join(" ") : (t || null); }
        case "fullName": return t.split(/\s+/).length >= 1 && t ? t : null;
        case "image": return a.type === "IMAGE" ? (a.mediaUrl || "imagem") : null;
        case "video": return a.type === "VIDEO" ? (a.mediaUrl || "vídeo") : null;
        case "audio": return a.type === "AUDIO" ? (a.mediaUrl || "áudio") : null;
        case "file": return a.type === "DOCUMENT" ? (a.mediaUrl || "arquivo") : null;
    }
}

export interface ConditionContext {
    tagIds: string[];
    weekday: number;   // 0 = Sunday, in the account timezone
    minutes: number;   // minutes since midnight, account timezone
    today: string;     // YYYY-MM-DD, account timezone
    fields: Record<string, string | undefined>;
}

function toMinutes(hhmm: string): number {
    const [h, m] = hhmm.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
}

export function evalCondition(c: FlowCondition, ctx: ConditionContext): boolean {
    switch (c.source) {
        case "tag": {
            const has = ctx.tagIds.includes(c.value);
            return c.op === "isNot" ? !has : has;
        }
        case "weekday": {
            const same = ctx.weekday === Number(c.value);
            return c.op === "isNot" ? !same : same;
        }
        case "time": {
            const v = toMinutes(c.value);
            return c.op === "before" ? ctx.minutes < v : ctx.minutes >= v;
        }
        case "field": {
            const raw = ctx.fields[c.fieldKey || ""];
            const val = raw == null ? "" : String(raw);
            if (c.op === "hasValue") return val.trim() !== "";
            if (c.fieldType === "NUMBER") {
                const a = Number(val.replace(",", ".")), b = Number(String(c.value).replace(",", "."));
                if (val.trim() === "" || isNaN(a) || isNaN(b)) return c.op === "neq";
                return { gt: a > b, gte: a >= b, lt: a < b, lte: a <= b, eq: a === b, neq: a !== b }[c.op as "gt"] ?? false;
            }
            if (c.fieldType === "DATE" || c.fieldType === "DATETIME") {
                const d = val.slice(0, 10), ref = String(c.value).slice(0, 10);
                if (!d) return false;
                return c.op === "after" ? d > ref : c.op === "before" ? d < ref : d === ref;
            }
            const a = fold(val), b = fold(String(c.value));
            switch (c.op) {
                case "is": return a === b;
                case "isNot": return a !== b;
                case "contains": return a.includes(b);
                case "notContains": return !a.includes(b);
                case "startsWith": return a.startsWith(b);
                case "containsAny": return containsAnyPhrase(val, String(c.value));
                default: return false;
            }
        }
    }
}

export function evalConditions(d: ConditionData, ctx: ConditionContext): boolean {
    if (!d.conditions.length) return false;
    return d.logic === "and" ? d.conditions.every(c => evalCondition(c, ctx)) : d.conditions.some(c => evalCondition(c, ctx));
}

/** Weighted pick; `rand` in [0,1). */
export function pickWeighted(options: RandomizerOption[], rand: number): RandomizerOption | null {
    const total = options.reduce((s, o) => s + Math.max(0, Number(o.weight) || 0), 0);
    if (!options.length) return null;
    if (total <= 0) return options[Math.floor(rand * options.length)];
    let x = rand * total;
    for (const o of options) {
        x -= Math.max(0, Number(o.weight) || 0);
        if (x < 0) return o;
    }
    return options[options.length - 1];
}

export function matchKeyword(text: string, keyword: string, matchType: string): boolean {
    if (!keyword) return false;
    if (matchType === "REGEX") {
        try { return new RegExp(keyword, "i").test(text); } catch { return false; }
    }
    if (matchType === "WORD") return containsAnyPhrase(text, keyword);
    const a = fold(text), b = fold(keyword);
    return matchType === "CONTAINS" ? a.includes(b) : a === b;
}

/** Wall-clock parts of `date` in `tz` (no extra deps). */
export function zonedParts(date: Date, tz: string): { weekday: number; minutes: number; today: string } {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
        timeZone: tz, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map(p => [p.type, p.value]));
    const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
    return { weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute), today: `${parts.year}-${parts.month}-${parts.day}` };
}
