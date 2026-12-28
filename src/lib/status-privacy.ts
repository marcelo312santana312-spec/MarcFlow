export type StatusPrivacyMode = "all_except" | "only_share_with";

export interface StatusPrivacySettings {
    mode: StatusPrivacyMode;
    /** JIDs completos (@s.whatsapp.net ou @lid) ou números com DDD que NÃO podem ver o Status (quando mode = all_except) */
    excludedJids: string[];
    /** Telefones digitados manualmente (ex.: 11999998888) bloqueados no modo all_except */
    excludedPhones: string[];
    /** JIDs permitidos quando mode = only_share_with */
    allowedJids: string[];
    /** Telefones digitados manualmente permitidos quando mode = only_share_with */
    allowedPhones: string[];
}

export const DEFAULT_STATUS_PRIVACY: StatusPrivacySettings = {
    mode: "all_except",
    excludedJids: [],
    excludedPhones: [],
    allowedJids: [],
    allowedPhones: [],
};

function sanitizeStringList(arr: unknown, max = 500): string[] {
    if (!Array.isArray(arr)) return [];
    return Array.from(
        new Set(
            arr
                .map((v) => String(v || "").trim())
                .filter(Boolean)
        )
    ).slice(0, max);
}

function sanitizePhoneList(arr: unknown, max = 500): string[] {
    if (!Array.isArray(arr)) return [];
    return Array.from(
        new Set(
            arr
                .map((v) => String(v || "").replace(/\D/g, ""))
                .filter((d) => d.length >= 8 && d.length <= 15)
        )
    ).slice(0, max);
}

export function resolveStatusPrivacySettings(raw: any): StatusPrivacySettings {
    if (!raw || typeof raw !== "object") return { ...DEFAULT_STATUS_PRIVACY };
    return {
        mode: raw.mode === "only_share_with" ? "only_share_with" : "all_except",
        excludedJids: sanitizeStringList(raw.excludedJids),
        excludedPhones: sanitizePhoneList(raw.excludedPhones),
        allowedJids: sanitizeStringList(raw.allowedJids),
        allowedPhones: sanitizePhoneList(raw.allowedPhones),
    };
}

/**
 * Normaliza telefone brasileiro para comparação robusta (com e sem DDI 55, com e sem 9º dígito).
 */
function phoneSignatureSet(raw: string): string[] {
    const digits = String(raw || "").split("@")[0].split(":")[0].replace(/\D/g, "");
    if (digits.length < 8) return [];
    const out = new Set<string>([digits]);
    if (digits.startsWith("55") && digits.length >= 12) {
        out.add(digits.slice(2));
    } else if (!digits.startsWith("55") && (digits.length === 10 || digits.length === 11)) {
        out.add(`55${digits}`);
    }
    // Últimos 8 dígitos para casar com ou sem 9º dígito (mesmo DDD)
    const noDdi = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
    if (noDdi.length >= 10) {
        const ddd = noDdi.slice(0, 2);
        const last8 = noDdi.slice(-8);
        out.add(`${ddd}${last8}`);
        out.add(`55${ddd}${last8}`);
        out.add(`${ddd}9${last8}`);
        out.add(`55${ddd}9${last8}`);
    }
    return Array.from(out);
}

export function buildStatusPrivacyMatcher(settings: StatusPrivacySettings) {
    const excludedJidSet = new Set<string>();
    const excludedPhoneSigs = new Set<string>();
    for (const j of settings.excludedJids) {
        excludedJidSet.add(j.toLowerCase());
        for (const sig of phoneSignatureSet(j)) excludedPhoneSigs.add(sig);
    }
    for (const p of settings.excludedPhones) {
        for (const sig of phoneSignatureSet(p)) excludedPhoneSigs.add(sig);
    }

    const allowedJidSet = new Set<string>();
    const allowedPhoneSigs = new Set<string>();
    for (const j of settings.allowedJids) {
        allowedJidSet.add(j.toLowerCase());
        for (const sig of phoneSignatureSet(j)) allowedPhoneSigs.add(sig);
    }
    for (const p of settings.allowedPhones) {
        for (const sig of phoneSignatureSet(p)) allowedPhoneSigs.add(sig);
    }

    const matchesSet = (contact: { jid?: string | null; lid?: string | null }, jidSet: Set<string>, phoneSet: Set<string>) => {
        const jid = String(contact.jid || "").trim().toLowerCase();
        const lid = String(contact.lid || "").trim().toLowerCase();
        if (jid && jidSet.has(jid)) return true;
        if (lid && jidSet.has(lid)) return true;
        if (jid) {
            for (const sig of phoneSignatureSet(jid)) {
                if (phoneSet.has(sig)) return true;
            }
        }
        return false;
    };

    return {
        isAllowed(contact: { jid?: string | null; lid?: string | null }): boolean {
            if (settings.mode === "only_share_with") {
                return matchesSet(contact, allowedJidSet, allowedPhoneSigs);
            }
            return !matchesSet(contact, excludedJidSet, excludedPhoneSigs);
        },
        hasRestrictions:
            settings.mode === "only_share_with" ||
            settings.excludedJids.length > 0 ||
            settings.excludedPhones.length > 0,
    };
}
