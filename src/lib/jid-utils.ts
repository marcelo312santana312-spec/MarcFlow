import { prisma } from "./prisma";
import { logger } from "./logger";

/**
 * Check if a JID is in @lid format (WhatsApp Linked ID)
 */
export function isLidJid(jid: string | undefined | null): boolean {
    if (!jid) return false;
    return jid.endsWith("@lid");
}

/**
 * Normalize Brazilian phone digits by prepending country code "55" when the
 * user entered only DDD + number (10 or 11 digits, optionally with a leading 0).
 */
export function normalizeBrPhoneDigits(raw: string | undefined | null): string {
    if (!raw) return "";
    let digits = raw.replace(/\D/g, "");
    if (!digits) return "";
    // Strip leading trunk zero (e.g. 011999998888 -> 11999998888)
    if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
        digits = digits.slice(1);
    }
    // Brazilian DDD (11-99) + 8 or 9 digit subscriber number without DDI 55
    if ((digits.length === 10 || digits.length === 11) && /^[1-9][1-9]/.test(digits)) {
        return `55${digits}`;
    }
    return digits;
}

/**
 * Normalize a JID to standard format.
 * - Converts @c.us to @s.whatsapp.net
 * - Prepends DDI 55 to Brazilian 10/11-digit phone JIDs (e.g. 11999998888@s.whatsapp.net -> 5511999998888@s.whatsapp.net)
 * - Does not touch @g.us, @lid, @broadcast, @newsletter, or @manual.
 */
export function normalizeJid(jid: string | undefined | null): string {
    if (!jid) return "";
    const trimmed = jid.trim();
    if (!trimmed) return "";
    if (
        trimmed.endsWith("@g.us") ||
        trimmed.endsWith("@lid") ||
        trimmed.endsWith("@broadcast") ||
        trimmed.endsWith("@newsletter") ||
        trimmed.endsWith("@manual")
    ) {
        return trimmed;
    }
    let normalized = trimmed.endsWith("@c.us")
        ? trimmed.replace("@c.us", "@s.whatsapp.net")
        : trimmed;

    if (normalized.endsWith("@s.whatsapp.net")) {
        const userPart = normalized.slice(0, -"@s.whatsapp.net".length);
        // Preserve device suffix if present (e.g. 5511999998888:1)
        const [rawNumber, deviceSuffix] = userPart.split(":");
        const normalizedNumber = normalizeBrPhoneDigits(rawNumber);
        if (normalizedNumber) {
            return `${normalizedNumber}${deviceSuffix ? `:${deviceSuffix}` : ""}@s.whatsapp.net`;
        }
    } else if (!normalized.includes("@")) {
        const normalizedNumber = normalizeBrPhoneDigits(normalized);
        if (normalizedNumber) {
            return `${normalizedNumber}@s.whatsapp.net`;
        }
    }
    return normalized;
}

/**
 * Resolve a @lid JID to @s.whatsapp.net phone number JID.
 * 
 * Resolution strategy:
 *   1. Inline remoteJidAlt (from Baileys message key) if provided
 *   2. DB Contact lookup (contact.remoteJidAlt or matching by lid field)
 *   3. Falls back to the original JID if no resolution is found
 *
 * For non-LID JIDs: returns the original JID unchanged.
 * For group JIDs (@g.us) or broadcast: returns unchanged.
 */
export async function resolveToPhoneJid(
    jid: string,
    dbSessionId: string,
    inlineAlt?: string | null
): Promise<string> {
    if (!jid) return jid;

    // Only resolve if it's a @lid JID
    if (!isLidJid(jid)) return jid;

    // 1. Use inline remoteJidAlt if provided
    if (inlineAlt && !isLidJid(inlineAlt)) {
        return inlineAlt;
    }

    // 2. Try DB lookup
    try {
        const contact = await prisma.contact.findFirst({
            where: {
                sessionId: dbSessionId,
                OR: [
                    { jid: jid },
                    { lid: jid }
                ]
            },
            select: { jid: true, remoteJidAlt: true, lid: true }
        });

        if (contact) {
            // If remoteJidAlt is a phone JID, use it
            if (contact.remoteJidAlt && !isLidJid(contact.remoteJidAlt)) {
                return contact.remoteJidAlt;
            }
            // If the primary jid is a phone JID, use it
            if (contact.jid && !isLidJid(contact.jid)) {
                return contact.jid;
            }
        }
    } catch (e) {
        logger.error("JID", `resolveToPhoneJid: DB lookup failed for ${jid}`, e);
    }

    // 3. Fallback: return original JID
    return jid;
}

/**
 * Format a numeric phone string cleanly for display in titles and cards.
 */
export function formatPhoneLabel(raw: string | undefined | null): string {
    const digits = (raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
        const ddd = digits.slice(2, 4);
        const rest = digits.slice(4);
        return `+55 (${ddd}) ${rest.slice(0, rest.length - 4)}-${rest.slice(-4)}`;
    }
    return `+${digits}`;
}

/**
 * Resolve a @lid JID using inlineAlt, an active Baileys socket lidMapping,
 * and finally the Contact DB table.
 */
export async function resolveLidWithOptionalSocket(
    jid: string,
    dbSessionId: string,
    sock?: any,
    inlineAlt?: string | null
): Promise<string> {
    if (!jid || !isLidJid(jid)) return normalizeJid(jid) || jid;

    if (inlineAlt && !isLidJid(inlineAlt)) {
        return normalizeJid(inlineAlt) || inlineAlt;
    }

    try {
        const lidMapping = sock?.signalRepository?.lidMapping;
        if (lidMapping && typeof lidMapping.getPNForLID === "function") {
            const pn = await lidMapping.getPNForLID(jid);
            if (pn) {
                const digits = String(pn).split("@")[0].split(":")[0].replace(/\D/g, "");
                if (digits.length >= 8 && digits.length <= 15) {
                    return normalizeJid(`${digits}@s.whatsapp.net`);
                }
            }
        }
    } catch {
        // Fallback to DB lookup below
    }

    return resolveToPhoneJid(jid, dbSessionId, inlineAlt);
}

/**
 * Resolve a @lid JID using sessionId (string, e.g., "session-01") instead of dbSessionId (cuid).
 * This is a convenience wrapper that first looks up the DB session ID.
 */
export async function resolveToPhoneJidBySessionId(
    jid: string,
    sessionId: string,
    inlineAlt?: string | null
): Promise<string> {
    if (!jid || !isLidJid(jid)) return jid;

    // 1. Use inline remoteJidAlt if provided
    if (inlineAlt && !isLidJid(inlineAlt)) {
        return inlineAlt;
    }

    try {
        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });

        if (session) {
            return resolveToPhoneJid(jid, session.id, inlineAlt);
        }
    } catch (e) {
        logger.error("JID", `resolveToPhoneJidBySessionId: Session lookup failed for ${sessionId}`, e);
    }

    return jid;
}

/**
 * Batch resolve multiple JIDs at once (efficient for lists).
 * Builds a LID→Phone lookup map from the Contact table in a single query,
 * then applies it to all provided JIDs.
 */
export async function batchResolveToPhoneJid(
    jids: string[],
    dbSessionId: string
): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const lids = jids.filter(j => isLidJid(j));

    // No LIDs to resolve, return identity map
    if (lids.length === 0) {
        jids.forEach(j => result.set(j, j));
        return result;
    }

    // Batch query: find contacts that match any of the LID JIDs
    try {
        const contacts = await prisma.contact.findMany({
            where: {
                sessionId: dbSessionId,
                OR: [
                    { jid: { in: lids } },
                    { lid: { in: lids } }
                ]
            },
            select: { jid: true, lid: true, remoteJidAlt: true }
        });

        // Build lookup map
        for (const c of contacts) {
            const phoneJid = (c.remoteJidAlt && !isLidJid(c.remoteJidAlt))
                ? c.remoteJidAlt
                : (!isLidJid(c.jid) ? c.jid : null);

            if (phoneJid) {
                // Map by jid (if it's a LID)
                if (isLidJid(c.jid)) {
                    result.set(c.jid, phoneJid);
                }
                // Map by lid field
                if (c.lid && isLidJid(c.lid)) {
                    result.set(c.lid, phoneJid);
                }
            }
        }
    } catch (e) {
        logger.error("JID", `batchResolveToPhoneJid: DB query failed`, e);
    }

    // Fill in any un-resolved JIDs with themselves
    for (const jid of jids) {
        if (!result.has(jid)) {
            result.set(jid, jid);
        }
    }

    return result;
}

/** Chat URL segment -> jid. Groups keep their full id ("…@g.us", or the old "owner-timestamp" form). */
export function chatJidFromPath(raw: string): string {
    const v = decodeURIComponent(raw);
    if (v.includes("@")) return v;
    if (/^\d+-\d+$/.test(v)) return `${v}@g.us`;
    let clean = v.replace(/\D/g, "");
    const defaultDdi = process.env.DEFAULT_COUNTRY_CODE || "55";
    if (clean.startsWith("0")) clean = defaultDdi + clean.substring(1);
    return `${clean}@s.whatsapp.net`;
}

/** jid -> chat URL segment: plain number for people, full id for groups and LIDs. */
export function chatPathFromJid(jid: string): string {
    return jid.endsWith("@s.whatsapp.net") ? jid.split("@")[0] : encodeURIComponent(jid);
}
