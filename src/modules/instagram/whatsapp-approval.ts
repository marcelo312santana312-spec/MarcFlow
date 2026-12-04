import crypto from "crypto";
import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isLidJid, resolveToPhoneJid } from "@/lib/jid-utils";

export const DEFAULT_ADMIN_WHATSAPP_PHONE = "5511946268146";
const QUICK_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

/**
 * Normaliza telefone brasileiro garantindo DDI 55 quando informado apenas DDD + número (10 ou 11 dígitos).
 */
export function normalizeBrazilAdminPhone(raw: string | null | undefined): string {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return DEFAULT_ADMIN_WHATSAPP_PHONE;
    if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
        return `55${digits}`;
    }
    return digits;
}

/**
 * Compara dois números brasileiros tolerando variação do nono dígito no WhatsApp (ex.: 5511946268146 vs 551146268146).
 */
export function isSameBrazilPhone(phoneA: string, phoneB: string): boolean {
    const clean = (p: string) => {
        const d = p.replace(/\D/g, "");
        const withDdi = d.length === 10 || d.length === 11 ? `55${d}` : d;
        // Chave canônica: DDI(2) + DDD(2) + últimos 8 dígitos
        if (withDdi.startsWith("55") && (withDdi.length === 12 || withDdi.length === 13)) {
            return `${withDdi.slice(0, 4)}${withDdi.slice(-8)}`;
        }
        return withDdi;
    };
    const a = clean(phoneA);
    const b = clean(phoneB);
    return Boolean(a && b && a === b);
}

/**
 * Gera token HMAC-SHA256 com expiração para aprovação/recusa em 1 toque pelo WhatsApp.
 */
export function signInstagramApprovalToken(params: {
    requestId: string;
    action: "approve" | "reject";
    expiresAtMs?: number;
    secretOverride?: string;
}): string {
    const secret = params.secretOverride || process.env.AUTH_SECRET || "";
    if (!secret) throw new Error("AUTH_SECRET ausente para assinar token de aprovação");
    const exp = params.expiresAtMs ?? Date.now() + QUICK_TOKEN_TTL_MS;
    const payload = `${params.requestId}:${params.action}:${exp}`;
    const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
    return `${exp}.${sig}`;
}

/**
 * Valida token HMAC-SHA256 de aprovação rápida com comparação em tempo constante.
 */
export function verifyInstagramApprovalToken(params: {
    token: string;
    requestId: string;
    action: "approve" | "reject";
    nowMs?: number;
    secretOverride?: string;
}): { valid: boolean; reason?: string } {
    const secret = params.secretOverride || process.env.AUTH_SECRET || "";
    if (!secret || !params.token) return { valid: false, reason: "Token inválido." };

    const dotIdx = params.token.indexOf(".");
    if (dotIdx <= 0) return { valid: false, reason: "Formato de token inválido." };

    const expStr = params.token.slice(0, dotIdx);
    const providedSig = params.token.slice(dotIdx + 1);
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < (params.nowMs ?? Date.now())) {
        return { valid: false, reason: "Este link de aprovação expirou." };
    }

    const payload = `${params.requestId}:${params.action}:${exp}`;
    const expectedSig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");

    const bufA = Buffer.from(providedSig);
    const bufB = Buffer.from(expectedSig);
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
        return { valid: false, reason: "Assinatura inválida." };
    }

    return { valid: true };
}

export interface ParsedWhatsappApprovalCommand {
    decision: "APPROVED" | "REJECTED";
    igUsername?: string;
    reason?: string;
}

/**
 * Interpreta comandos diretos enviados no WhatsApp pelo administrador:
 * Ex.: "APROVAR", "APROVAR @loja", "LIBERAR @loja", "RECUSAR @loja conta pessoal"
 */
export function parseWhatsappApprovalCommand(text: string): ParsedWhatsappApprovalCommand | null {
    const trimmed = text.trim();
    if (!trimmed) return null;

    const match = trimmed.match(/^(aprovar|liberar|recusar|rejeitar)(?:\s+@?([a-zA-Z0-9._]{1,30}))?(?:\s+([\s\S]+))?$/i);
    if (!match) return null;

    const verb = match[1].toLowerCase();
    const decision = verb === "aprovar" || verb === "liberar" ? "APPROVED" : "REJECTED";
    const igUsername = match[2] ? match[2].toLowerCase() : undefined;
    const reason = match[3]?.trim() || undefined;

    return { decision, igUsername, reason };
}

export async function getAdminWhatsappConfig(): Promise<{
    phone: string;
    preferredSessionId: string | null;
}> {
    const cfg = await prisma.systemConfig
        .findUnique({
            where: { id: "default" },
            select: { adminWhatsappPhone: true, adminWhatsappSessionId: true },
        })
        .catch(() => null);

    const rawPhone = cfg?.adminWhatsappPhone || process.env.ADMIN_WHATSAPP_PHONE || DEFAULT_ADMIN_WHATSAPP_PHONE;
    return {
        phone: normalizeBrazilAdminPhone(rawPhone),
        preferredSessionId: cfg?.adminWhatsappSessionId || process.env.ADMIN_WHATSAPP_SESSION_ID || "hebrom123",
    };
}

/**
 * Aplica decisão (APPROVED / REJECTED) na solicitação de Instagram e notifica o cliente no painel.
 */
export async function decideInstagramAccessRequest(params: {
    requestId: string;
    status: "APPROVED" | "REJECTED" | "PENDING" | "COMPLETED";
    adminNote?: string | null;
    approvedById?: string | null;
}) {
    const existing = await prisma.instagramAccessRequest.findUnique({
        where: { id: params.requestId },
    });
    if (!existing) return null;

    const now = new Date();
    const updated = await prisma.instagramAccessRequest.update({
        where: { id: params.requestId },
        data: {
            status: params.status,
            adminNote:
                params.adminNote !== undefined ? params.adminNote?.trim() || null : existing.adminNote,
            approvedById:
                params.status === "APPROVED" ? params.approvedById ?? existing.approvedById : existing.approvedById,
            approvedAt:
                params.status === "APPROVED"
                    ? now
                    : params.status === "PENDING"
                    ? null
                    : existing.approvedAt,
            completedAt: params.status === "COMPLETED" ? now : existing.completedAt,
        },
        include: {
            user: { select: { id: true, name: true, email: true } },
        },
    });

    if (params.status === "APPROVED" || params.status === "REJECTED") {
        const isApproved = params.status === "APPROVED";
        const title = isApproved
            ? `Instagram @${updated.igUsername} liberado!`
            : `Solicitação @${updated.igUsername} recusada`;
        const message = isApproved
            ? `O administrador adicionou @${updated.igUsername}. Acesse a aba Instagram para aceitar o convite e concluir a conexão.`
            : updated.adminNote || `Sua solicitação para @${updated.igUsername} foi recusada. Verifique se a conta é Profissional.`;
        const href = "/dashboard/instagram";
        const type = isApproved ? "SUCCESS" : "WARNING";

        const notif = await prisma.notification.create({
            data: {
                userId: updated.userId,
                title,
                message,
                type,
                href,
            },
        });

        const io = (global as unknown as { io?: { to: (room: string) => { emit: (ev: string, data: unknown) => void } } }).io;
        if (io) {
            io.to(`user:${updated.userId}`).emit("notification:new", {
                id: notif.id,
                userId: updated.userId,
                title,
                message,
                type,
                href,
                createdAt: notif.createdAt,
            });
        }
    }

    return updated;
}

/**
 * Localiza apenas sessões do próprio administrador (nunca sessões de clientes terceiros) para enviar alertas.
 */
async function resolveAdminSenderSocket(preferredSessionId: string | null): Promise<{
    sessionId: string;
    sock: WASocket;
} | null> {
    const { waManager } = await import("@/modules/whatsapp/manager");

    if (preferredSessionId) {
        const preferred = waManager.getInstance(preferredSessionId);
        if (preferred?.socket && preferred.status === "CONNECTED") {
            return { sessionId: preferredSessionId, sock: preferred.socket as WASocket };
        }
    }

    // Fallback seguro: somente sessões pertencentes a usuários SUPERADMIN
    const adminSessions = await prisma.session.findMany({
        where: {
            user: { role: "SUPERADMIN" },
        },
        select: { sessionId: true },
    });

    for (const s of adminSessions) {
        const inst = waManager.getInstance(s.sessionId);
        if (inst?.socket && inst.status === "CONNECTED") {
            return { sessionId: s.sessionId, sock: inst.socket as WASocket };
        }
    }

    return null;
}

/**
 * Envia notificação no WhatsApp do administrador (11946268146) com instruções e link seguro para aprovar em 1 toque.
 */
export async function notifyAdminWhatsappInstagramRequest(params: {
    requestId: string;
    igUsername: string;
    requesterName: string | null;
    requesterEmail: string;
    baseUrl?: string;
    trackSent?: (sent: { key?: { id?: string | null } } | undefined | null) => void;
}): Promise<{ sent: boolean; reason?: string }> {
    try {
        const { phone, preferredSessionId } = await getAdminWhatsappConfig();
        const sender = await resolveAdminSenderSocket(preferredSessionId);
        if (!sender) {
            logger.warn(
                "InstagramApproval",
                `Nenhuma sessão administrativa conectada (${preferredSessionId || "SUPERADMIN"}) para enviar alerta ao WhatsApp ${phone}.`
            );
            return { sent: false, reason: "Sessão administrativa desconectada" };
        }

        let targetJid = `${phone}@s.whatsapp.net`;
        try {
            const checked = await sender.sock.onWhatsApp(phone);
            if (checked?.[0]?.exists && checked[0].jid) {
                targetJid = checked[0].jid;
            }
        } catch {
            // mantém JID padrão se onWhatsApp falhar momentaneamente
        }

        const appUrl = (
            params.baseUrl ||
            process.env.NEXTAUTH_URL ||
            process.env.NEXT_PUBLIC_APP_URL ||
            "https://marcflow.marctech.me"
        ).replace(/\/+$/, "");

        const approveToken = signInstagramApprovalToken({
            requestId: params.requestId,
            action: "approve",
        });
        const rejectToken = signInstagramApprovalToken({
            requestId: params.requestId,
            action: "reject",
        });

        const approveUrl = `${appUrl}/api/instagram/access-requests/${params.requestId}/quick-action?action=approve&token=${encodeURIComponent(approveToken)}`;
        const rejectUrl = `${appUrl}/api/instagram/access-requests/${params.requestId}/quick-action?action=reject&token=${encodeURIComponent(rejectToken)}`;

        const requesterLabel = params.requesterName
            ? `${params.requesterName} (${params.requesterEmail})`
            : params.requesterEmail;

        const text = [
            "📸 *Nova Solicitação de Conexão Instagram*",
            "",
            `• *Instagram:* @${params.igUsername}`,
            `• *Solicitante:* ${requesterLabel}`,
            "",
            "✅ *Aprovar com 1 toque:*",
            approveUrl,
            "",
            "❌ *Recusar:*",
            rejectUrl,
            "",
            `💬 _Ou responda aqui mesmo:_ *APROVAR @${params.igUsername}* _ou_ *RECUSAR @${params.igUsername}*`,
        ].join("\n");

        const sentMsg = await sender.sock.sendMessage(targetJid, { text });
        params.trackSent?.(sentMsg);
        logger.info("InstagramApproval", `Notificação WhatsApp enviada para ${targetJid} (@${params.igUsername})`);
        return { sent: true };
    } catch (err) {
        logger.error("InstagramApproval", "Erro ao enviar notificação WhatsApp da solicitação Instagram", err);
        return { sent: false, reason: (err as Error).message };
    }
}

/**
 * Processa resposta enviada pelo administrador no WhatsApp ("APROVAR" / "RECUSAR") e responde na conversa.
 */
export async function tryHandleAdminInstagramWhatsappCommand(params: {
    sock: WASocket;
    dbSessionId: string;
    remoteJid: string;
    senderJid: string;
    fromMe: boolean;
    isSelfChat: boolean;
    text: string;
    trackSent?: (sent: { key?: { id?: string | null } } | undefined | null) => void;
}): Promise<boolean> {
    const parsed = parseWhatsappApprovalCommand(params.text);
    if (!parsed) return false;

    const { phone: adminPhone } = await getAdminWhatsappConfig();

    // Autoriza se for o próprio chat de recados da sessão admin OU se o remetente for o telefone admin configurado
    let authorized = false;
    if (params.isSelfChat && params.fromMe) {
        const mePhone = (params.sock.user?.id || "").split("@")[0].split(":")[0];
        if (mePhone && isSameBrazilPhone(mePhone, adminPhone)) {
            authorized = true;
        }
    } else if (!params.fromMe) {
        const resolvedSender = isLidJid(params.senderJid)
            ? await resolveToPhoneJid(params.senderJid, params.dbSessionId)
            : params.senderJid;
        const senderPhone = resolvedSender.split("@")[0].split(":")[0];
        if (senderPhone && isSameBrazilPhone(senderPhone, adminPhone)) {
            authorized = true;
        }
    }

    if (!authorized) return false;

    const target = await prisma.instagramAccessRequest.findFirst({
        where: {
            status: "PENDING",
            ...(parsed.igUsername ? { igUsername: parsed.igUsername } : {}),
        },
        orderBy: { createdAt: "desc" },
    });

    if (!target) {
        const msg = parsed.igUsername
            ? `ℹ️ Nenhuma solicitação pendente encontrada para *@${parsed.igUsername}*.`
            : "ℹ️ Não há nenhuma solicitação de Instagram pendente no momento.";
        const sent = await params.sock.sendMessage(params.remoteJid, { text: msg });
        params.trackSent?.(sent);
        return true;
    }

    const superAdmin = await prisma.user.findFirst({
        where: { role: "SUPERADMIN" },
        select: { id: true },
    });

    const updated = await decideInstagramAccessRequest({
        requestId: target.id,
        status: parsed.decision,
        adminNote: parsed.reason,
        approvedById: superAdmin?.id || null,
    });

    const replyText =
        parsed.decision === "APPROVED"
            ? `✅ Instagram *@${updated?.igUsername || target.igUsername}* aprovado com sucesso! O solicitante já foi avisado no painel.`
            : `❌ Solicitação de *@${updated?.igUsername || target.igUsername}* marcada como recusada.`;

    const sent = await params.sock.sendMessage(params.remoteJid, { text: replyText });
    params.trackSent?.(sent);
    return true;
}
