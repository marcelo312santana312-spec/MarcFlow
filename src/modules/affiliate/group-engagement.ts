import moment from "moment-timezone";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { waManager } from "@/modules/whatsapp/manager";
import {
    resolveGroupEngagementSettings,
    resolveGroupMirrorSettings,
    resolveMlHunterSettings,
    resolveShopeeHunterSettings,
    type AffiliateGroupEngagementSettings,
    type StoredAffiliateSettings,
} from "./config";
import { getPublicAppBaseUrl } from "./click-tracker";

const TZ = "America/Sao_Paulo";

const gEngagement = globalThis as unknown as {
    __affiliateEngagementTickRunning?: boolean;
    __affiliateEngagementSlots?: Set<string>;
};
const executedSlots = (gEngagement.__affiliateEngagementSlots ??= new Set<string>());

function resolveFallbackTargetGroups(aff: StoredAffiliateSettings | null): string[] {
    const mirror = resolveGroupMirrorSettings(aff);
    const shopee = resolveShopeeHunterSettings(aff);
    const ml = resolveMlHunterSettings(aff);
    return Array.from(
        new Set([
            ...mirror.targetGroupJids,
            ...shopee.targetGroupJids,
            ...ml.targetGroupJids,
        ])
    );
}

/**
 * Envia uma enquete nativa do WhatsApp para os grupos de ofertas da sessão.
 */
export async function sendWeeklyOfferPoll(params: {
    sessionId: string;
    engagement: AffiliateGroupEngagementSettings;
    affiliateSettings?: StoredAffiliateSettings | null;
}): Promise<{ sentCount: number; error?: string }> {
    const { sessionId, engagement, affiliateSettings } = params;
    const sock = waManager.getInstance(sessionId)?.socket;
    if (!sock) {
        return { sentCount: 0, error: "Sessão do WhatsApp não está conectada." };
    }

    const targets =
        engagement.pollTargetGroupJids.length > 0
            ? engagement.pollTargetGroupJids
            : resolveFallbackTargetGroups(affiliateSettings || null);

    if (targets.length === 0) {
        return {
            sentCount: 0,
            error: "Nenhum grupo de destino configurado para a enquete. Selecione ao menos 1 grupo.",
        };
    }

    const values = engagement.pollOptions.filter(Boolean).slice(0, 12);
    if (values.length < 2) {
        return { sentCount: 0, error: "A enquete precisa de pelo menos 2 opções." };
    }

    let sentCount = 0;
    for (let i = 0; i < targets.length; i++) {
        const jid = targets[i];
        if (i > 0) {
            await new Promise((r) => setTimeout(r, 2500 + Math.floor(Math.random() * 2500)));
        }
        try {
            await sock.sendMessage(jid, {
                poll: {
                    name: engagement.pollQuestion,
                    values,
                    selectableCount: 1,
                },
            });
            sentCount += 1;
        } catch (err: any) {
            logger.error("AffiliateEngagement", `[${sessionId}] Erro ao enviar enquete para ${jid}:`, err?.message || err);
        }
    }

    return { sentCount };
}

/**
 * Seleciona a "Oferta Campeã do Dia" (maior desconto / mais clicada das últimas 24h)
 * e agenda disparo imediato no Status do WhatsApp (status@broadcast) via scheduler nativo.
 */
export async function postChampionOfferToStatus(params: {
    sessionId: string;
    engagement: AffiliateGroupEngagementSettings;
}): Promise<{ queued: boolean; offerTitle?: string; error?: string }> {
    const { sessionId, engagement } = params;

    const sessionRow = await prisma.session.findUnique({
        where: { sessionId },
        select: { id: true, status: true },
    });
    if (!sessionRow) {
        return { queued: false, error: "Sessão não encontrada." };
    }
    if (sessionRow.status !== "CONNECTED") {
        return { queued: false, error: "Sessão do WhatsApp não está conectada." };
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    let champion = await prisma.affiliateShortLink.findFirst({
        where: { sessionId, createdAt: { gte: since24h } },
        orderBy: [{ discountPercent: "desc" }, { clicks: "desc" }, { createdAt: "desc" }],
    });

    // Fallback: se não houve oferta nas últimas 24h, pega a mais recente dos últimos 7 dias
    if (!champion) {
        const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        champion = await prisma.affiliateShortLink.findFirst({
            where: { sessionId, createdAt: { gte: since7d } },
            orderBy: [{ discountPercent: "desc" }, { clicks: "desc" }, { createdAt: "desc" }],
        });
    }

    if (!champion) {
        return {
            queued: false,
            error: "Nenhuma oferta rastreada encontrada ainda. Poste ao menos 1 oferta com 'Rastrear cliques' ativado.",
        };
    }

    const baseUrl = getPublicAppBaseUrl();
    const trackedUrl = `${baseUrl}/go/${champion.code}`;
    const lines: string[] = [engagement.statusCaptionPrefix];
    lines.push("");
    lines.push(`*${champion.title}*`);
    if (champion.price && champion.price > 0) {
        const priceStr = champion.price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        lines.push(`💲 Por apenas: *R$ ${priceStr}*${champion.discountPercent ? ` (${champion.discountPercent}% OFF)` : ""}`);
    } else if (champion.discountPercent) {
        lines.push(`📉 *${champion.discountPercent}% OFF*`);
    }
    lines.push("");
    lines.push(`🔗 Link da oferta: ${trackedUrl}`);

    await prisma.scheduledMessage.create({
        data: {
            sessionId: sessionRow.id,
            jid: "status@broadcast",
            content: lines.join("\n"),
            mediaUrl: champion.imageUrl || null,
            mediaType: champion.imageUrl ? "image" : null,
            sendAt: new Date(),
            status: "PENDING",
        },
    });

    logger.info(
        "AffiliateEngagement",
        `[${sessionId}] Oferta Campeã "${champion.title.slice(0, 50)}" enfileirada para o Status do WhatsApp`
    );

    return { queued: true, offerTitle: champion.title };
}

/**
 * Tick automático chamado pelo scheduler a cada ~30s:
 * - Dispara enquete semanal no dia e horário configurados;
 * - Publica Oferta Campeã do Dia no Status no horário configurado.
 */
export async function runAffiliateEngagementTick(): Promise<void> {
    if (gEngagement.__affiliateEngagementTickRunning) return;
    gEngagement.__affiliateEngagementTickRunning = true;

    try {
        if (executedSlots.size > 500) executedSlots.clear();

        const nowBr = moment().tz(TZ);
        const currentHHMM = nowBr.format("HH:mm");
        const todayKey = nowBr.format("YYYY-MM-DD");
        const dayOfWeek = nowBr.day();

        const sessions = await prisma.session.findMany({
            where: { status: "CONNECTED" },
            select: { sessionId: true, config: true },
        });

        for (const s of sessions) {
            const aff = ((s.config as any)?.affiliate as StoredAffiliateSettings) || null;
            const eng = resolveGroupEngagementSettings(aff);

            // 1. Enquete semanal
            if (eng.pollEnabled && eng.pollDayOfWeek === dayOfWeek && eng.pollHour === currentHHMM) {
                const slotKey = `poll:${s.sessionId}:${todayKey}:${currentHHMM}`;
                if (!executedSlots.has(slotKey)) {
                    executedSlots.add(slotKey);
                    const res = await sendWeeklyOfferPoll({
                        sessionId: s.sessionId,
                        engagement: eng,
                        affiliateSettings: aff,
                    });
                    logger.info(
                        "AffiliateEngagement",
                        `[${s.sessionId}] Enquete semanal disparada para ${res.sentCount} grupo(s)${res.error ? ` (${res.error})` : ""}`
                    );
                }
            }

            // 2. Oferta Campeã do Dia no Status
            if (eng.statusEnabled && eng.statusHour === currentHHMM) {
                const slotKey = `status:${s.sessionId}:${todayKey}:${currentHHMM}`;
                if (!executedSlots.has(slotKey)) {
                    executedSlots.add(slotKey);
                    const res = await postChampionOfferToStatus({
                        sessionId: s.sessionId,
                        engagement: eng,
                    });
                    logger.info(
                        "AffiliateEngagement",
                        `[${s.sessionId}] Status Oferta Campeã: ${res.queued ? `enfileirada (${res.offerTitle})` : res.error}`
                    );
                }
            }
        }
    } catch (err: any) {
        logger.error("AffiliateEngagement", "Erro no tick de engajamento:", err?.message || err);
    } finally {
        gEngagement.__affiliateEngagementTickRunning = false;
    }
}
