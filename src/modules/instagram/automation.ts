import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { decryptToken } from "./crypto";
import {
    listInstagramAccountMedia,
    listInstagramMediaComments,
    replyToInstagramComment,
    sendInstagramDirectMessage,
    sendInstagramPrivateReply,
} from "./client";

export interface RuleMatchCandidate {
    id: string;
    triggerType: string;
    keyword: string;
    matchMode: string;
    mediaId?: string | null;
    isActive: boolean;
}

function normalizeText(value: string): string {
    return String(value || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}

export function matchesInstagramRule(
    rule: RuleMatchCandidate,
    incomingText: string,
    eventType: "COMMENT" | "DM",
    mediaId?: string | null
): boolean {
    if (!rule.isActive) return false;

    const trig = (rule.triggerType || "COMMENT").toUpperCase();
    if (trig !== "BOTH" && trig !== eventType) return false;

    if (rule.mediaId?.trim() && mediaId && rule.mediaId.trim() !== mediaId.trim()) {
        return false;
    }

    const mode = (rule.matchMode || "CONTAINS").toUpperCase();
    const rawKeywords = rule.keyword.trim();
    if (mode === "ANY" || rawKeywords === "*") {
        return true;
    }

    const normInput = normalizeText(incomingText);
    if (!normInput) return false;

    const tokens = rawKeywords
        .split(",")
        .map((k) => normalizeText(k))
        .filter(Boolean);

    if (tokens.length === 0) return false;

    if (mode === "EXACT") {
        return tokens.some((kw) => normInput === kw);
    }

    return tokens.some((kw) => normInput.includes(kw));
}

export function renderIgReplyTemplate(
    template: string,
    vars: { username?: string | null; comentario?: string | null }
): string {
    const userDisplay = vars.username ? `@${vars.username.replace(/^@/, "")}` : "amigo(a)";
    return template
        .replace(/\{\{\s*usuario\s*\}\}/gi, userDisplay)
        .replace(/\{\{\s*username\s*\}\}/gi, userDisplay)
        .replace(/\{\{\s*comentario\s*\}\}/gi, vars.comentario || "");
}

export async function processInstagramIncomingEvent(opts: {
    igUserId?: string;
    accountId?: string;
    eventType: "COMMENT" | "DM";
    externalEventId: string;
    senderId?: string | null;
    senderUsername?: string | null;
    text: string;
    mediaId?: string | null;
    dryRun?: boolean;
}): Promise<{ matched: boolean; status: string; ruleId?: string; message?: string }> {
    const account = opts.accountId
        ? await prisma.instagramAccount.findUnique({ where: { id: opts.accountId } })
        : opts.igUserId
          ? await prisma.instagramAccount.findFirst({ where: { igUserId: opts.igUserId } })
          : null;

    if (!account) {
        return { matched: false, status: "ACCOUNT_NOT_FOUND" };
    }

    // Ignore events sent by our own account
    if (opts.senderId && opts.senderId === account.igUserId) {
        return { matched: false, status: "SELF_EVENT" };
    }
    if (
        opts.senderUsername &&
        opts.senderUsername.replace(/^@/, "").toLowerCase() === account.username.toLowerCase()
    ) {
        return { matched: false, status: "SELF_EVENT" };
    }

    if (!opts.dryRun) {
        const already = await prisma.instagramAutomationLog.findUnique({
            where: { externalEventId: opts.externalEventId },
            select: { id: true },
        });
        if (already) {
            return { matched: false, status: "DUPLICATE" };
        }
    }

    const rules = await prisma.instagramKeywordRule.findMany({
        where: { accountId: account.id, isActive: true },
        orderBy: [{ createdAt: "asc" }],
    });

    // Prioritize specific keyword rules before ANY/* rules
    const sortedRules = [...rules].sort((a, b) => {
        const aWild = a.matchMode === "ANY" || a.keyword.trim() === "*" ? 1 : 0;
        const bWild = b.matchMode === "ANY" || b.keyword.trim() === "*" ? 1 : 0;
        return aWild - bWild;
    });

    const matchedRule = sortedRules.find((r) =>
        matchesInstagramRule(r, opts.text, opts.eventType, opts.mediaId)
    );

    if (!matchedRule) {
        return { matched: false, status: "NO_RULE_MATCHED" };
    }

    const dmMessage = renderIgReplyTemplate(matchedRule.dmMessageText, {
        username: opts.senderUsername,
        comentario: opts.text,
    });
    const publicReply = matchedRule.publicReplyText
        ? renderIgReplyTemplate(matchedRule.publicReplyText, {
              username: opts.senderUsername,
              comentario: opts.text,
          })
        : null;

    if (opts.dryRun) {
        await prisma.instagramAutomationLog.create({
            data: {
                accountId: account.id,
                ruleId: matchedRule.id,
                externalEventId: opts.externalEventId,
                eventType: opts.eventType,
                senderId: opts.senderId || null,
                senderUsername: opts.senderUsername || null,
                incomingText: opts.text,
                publicReplySent: Boolean(publicReply && opts.eventType === "COMMENT"),
                dmSent: true,
                status: "SIMULATED",
            },
        });
        return {
            matched: true,
            status: "SIMULATED",
            ruleId: matchedRule.id,
            message: `Regra "${matchedRule.name}" casou! Direct simulado: "${dmMessage}"`,
        };
    }

    let publicReplySent = false;
    let dmSent = false;
    let errorMessage: string | null = null;

    try {
        const accessToken = decryptToken(account.accessToken);

        if (opts.eventType === "COMMENT" && publicReply) {
            await replyToInstagramComment({
                accessToken,
                commentId: opts.externalEventId,
                message: publicReply,
            }).catch((err) => {
                logger.warn("InstagramAuto", `Falha ao responder comentário ${opts.externalEventId}: ${err?.message}`);
            });
            publicReplySent = true;
        }

        if (opts.eventType === "COMMENT") {
            await sendInstagramPrivateReply({
                accessToken,
                igUserId: account.igUserId,
                commentId: opts.externalEventId,
                message: dmMessage,
            });
            dmSent = true;
        } else if (opts.eventType === "DM" && opts.senderId) {
            await sendInstagramDirectMessage({
                accessToken,
                igUserId: account.igUserId,
                recipientId: opts.senderId,
                message: dmMessage,
            });
            dmSent = true;
        }
    } catch (err: any) {
        errorMessage = err?.message || "Erro ao enviar resposta no Instagram.";
        logger.error("InstagramAuto", `Falha ao executar automação na conta @${account.username}: ${errorMessage}`);
    }

    const finalStatus = errorMessage ? "FAILED" : "SENT";
    await prisma.instagramAutomationLog.create({
        data: {
            accountId: account.id,
            ruleId: matchedRule.id,
            externalEventId: opts.externalEventId,
            eventType: opts.eventType,
            senderId: opts.senderId || null,
            senderUsername: opts.senderUsername || null,
            incomingText: opts.text,
            publicReplySent,
            dmSent,
            status: finalStatus,
            errorMessage,
        },
    });

    return {
        matched: true,
        status: finalStatus,
        ruleId: matchedRule.id,
        message: errorMessage || `Resposta automática enviada (${matchedRule.name}).`,
    };
}

/**
 * Polling complementar (fallback) a cada 2 minutos para contas conectadas com regras de comentário ativas.
 */
export async function pollInstagramCommentsTick(): Promise<void> {
    const accountsWithRules = await prisma.instagramAccount.findMany({
        where: {
            status: "CONNECTED",
            keywordRules: {
                some: {
                    isActive: true,
                    triggerType: { in: ["COMMENT", "BOTH"] },
                },
            },
        },
        include: {
            keywordRules: {
                where: { isActive: true },
                orderBy: { createdAt: "asc" },
            },
        },
    });

    for (const acc of accountsWithRules) {
        try {
            const accessToken = decryptToken(acc.accessToken);
            const earliestRuleTs = acc.keywordRules.reduce(
                (min, r) => Math.min(min, r.createdAt.getTime()),
                Date.now()
            );

            const mediaList = await listInstagramAccountMedia({
                accessToken,
                igUserId: acc.igUserId,
                limit: 5,
            });

            for (const media of mediaList) {
                const comments = await listInstagramMediaComments({
                    accessToken,
                    mediaId: media.id,
                    limit: 15,
                });

                for (const c of comments) {
                    if (!c.id || !c.text) continue;
                    // Só processa comentários recentes (após criação da regra - 1h de margem)
                    if (c.timestamp) {
                        const cTs = new Date(c.timestamp).getTime();
                        if (Number.isFinite(cTs) && cTs < earliestRuleTs - 3600_000) {
                            continue;
                        }
                    }

                    await processInstagramIncomingEvent({
                        accountId: acc.id,
                        igUserId: acc.igUserId,
                        eventType: "COMMENT",
                        externalEventId: c.id,
                        senderId: c.from?.id || null,
                        senderUsername: c.username || c.from?.username || null,
                        text: c.text,
                        mediaId: media.id,
                    });
                }
            }
        } catch (err: any) {
            logger.debug("InstagramAuto", `Polling comentários @${acc.username}: ${err?.message || err}`);
        }
    }
}
