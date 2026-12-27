import { prisma } from "@/lib/prisma";

export type SessionSyncHealthState = "HEALTHY" | "QUIET" | "STALE_INBOUND" | "DISCONNECTED";

function formatTimeAgoShort(msAgo: number): string {
    const mins = Math.max(0, Math.floor(msAgo / 60_000));
    if (mins < 2) return "agora";
    if (mins < 60) return `há ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `há ${hours}h`;
    const days = Math.floor(hours / 24);
    return `há ${days}d`;
}

export interface SessionSyncHealth {
    state: SessionSyncHealthState;
    label: string;
    reason: string | null;
    needsQrReset: boolean;
    lastInboundAt: string | null;
    lastOutboundAt: string | null;
    outboundSinceLastInbound: number;
    recentStubCount: number;
    hoursWithoutInbound: number | null;
}

const STUB_WINDOW_MS = 2 * 3600_000; // 2 horas
const BAD_MAC_WINDOW_MS = 30 * 60_000; // 30 minutos
const BAD_MAC_ALERT_COOLDOWN_MS = 6 * 3600_000; // 6 horas

const gSyncHealth = globalThis as unknown as {
    __sessionStubEvents?: Map<string, number[]>;
    __sessionBadMacEvents?: Map<string, number[]>;
    __sessionBadMacAlertAt?: Map<string, number>;
};

const stubEventsBySession = (gSyncHealth.__sessionStubEvents ??= new Map<string, number[]>());
const badMacEventsBySession = (gSyncHealth.__sessionBadMacEvents ??= new Map<string, number[]>());
const badMacAlertAtBySession = (gSyncHealth.__sessionBadMacAlertAt ??= new Map<string, number>());

export function recordSessionStubEvent(sessionId: string): void {
    const now = Date.now();
    const list = stubEventsBySession.get(sessionId) || [];
    const recent = list.filter((ts) => now - ts <= STUB_WINDOW_MS);
    recent.push(now);
    stubEventsBySession.set(sessionId, recent.slice(-50));
}

/**
 * Registra erro específico de descriptografia Signal (stub=2 / Bad MAC).
 * Retorna true na primeira vez que atinge 3+ erros em 30 minutos (com cooldown de 6h).
 */
export function recordSessionBadMacEvent(sessionId: string): { count: number; shouldAlert: boolean } {
    const now = Date.now();
    const list = badMacEventsBySession.get(sessionId) || [];
    const recent = list.filter((ts) => now - ts <= BAD_MAC_WINDOW_MS);
    recent.push(now);
    badMacEventsBySession.set(sessionId, recent.slice(-50));

    if (recent.length >= 3) {
        const lastAlertAt = badMacAlertAtBySession.get(sessionId) || 0;
        if (now - lastAlertAt >= BAD_MAC_ALERT_COOLDOWN_MS) {
            badMacAlertAtBySession.set(sessionId, now);
            return { count: recent.length, shouldAlert: true };
        }
    }
    return { count: recent.length, shouldAlert: false };
}

export function getRecentStubCount(sessionId: string): number {
    const now = Date.now();
    const list = stubEventsBySession.get(sessionId);
    if (!list || list.length === 0) return 0;
    const recent = list.filter((ts) => now - ts <= STUB_WINDOW_MS);
    if (recent.length === 0) {
        stubEventsBySession.delete(sessionId);
        return 0;
    }
    stubEventsBySession.set(sessionId, recent);
    return recent.length;
}

export function clearSessionStubEvents(sessionId: string): void {
    stubEventsBySession.delete(sessionId);
    badMacEventsBySession.delete(sessionId);
}

export async function computeSessionsSyncHealth(
    sessions: Array<{ id: string; sessionId: string; status: string; updatedAt?: Date | string | null }>
): Promise<Map<string, SessionSyncHealth>> {
    const result = new Map<string, SessionSyncHealth>();
    const connected = sessions.filter((s) => s.status === "CONNECTED");

    for (const s of sessions) {
        if (s.status !== "CONNECTED") {
            result.set(s.id, {
                state: "DISCONNECTED",
                label: s.status === "QR_READY" ? "Aguardando QR Code" : "Desconectada",
                reason: "Sessão desconectada do WhatsApp. Acesse Sessões para reconectar.",
                needsQrReset: false,
                lastInboundAt: null,
                lastOutboundAt: null,
                outboundSinceLastInbound: 0,
                recentStubCount: 0,
                hoursWithoutInbound: null,
            });
        }
    }

    if (connected.length === 0) return result;

    const nowMs = Date.now();
    const last48h = new Date(nowMs - 48 * 3600_000);
    const connectedIds = connected.map((s) => s.id);

    // Busca leve em paralelo: última msg recebida (privado ou grupo) e última msg enviada por sessão
    const [inboundAgg, outboundAgg] = await Promise.all([
        prisma.message.groupBy({
            by: ["sessionId"],
            where: {
                sessionId: { in: connectedIds },
                fromMe: false,
            },
            _max: { timestamp: true },
        }),
        prisma.message.groupBy({
            by: ["sessionId"],
            where: {
                sessionId: { in: connectedIds },
                fromMe: true,
                NOT: { remoteJid: { endsWith: "@g.us" } },
                timestamp: { gte: last48h },
            },
            _max: { timestamp: true },
        }),
    ]);

    const inboundMap = new Map(inboundAgg.map((r) => [r.sessionId, r._max.timestamp || null]));
    const outboundMap = new Map(outboundAgg.map((r) => [r.sessionId, r._max.timestamp || null]));

    await Promise.all(
        connected.map(async (s) => {
            const lastInbound = inboundMap.get(s.id) || null;
            const lastOutbound = outboundMap.get(s.id) || null;
            const recentStubCount = getRecentStubCount(s.sessionId);

            // Considera apenas o período APÓS a última conexão/troca de QR Code da sessão
            const connectedSinceMs = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
            const hoursConnected = connectedSinceMs > 0 ? (nowMs - connectedSinceMs) / 3600_000 : 999;

            // Conta apenas envios ocorridos APÓS a última reconexão E após a última mensagem recebida
            let outboundSinceLastInbound = 0;
            const baselineMs = Math.max(
                last48h.getTime(),
                connectedSinceMs,
                lastInbound ? lastInbound.getTime() : 0
            );
            if (lastOutbound && lastOutbound.getTime() > baselineMs) {
                outboundSinceLastInbound = await prisma.message.count({
                    where: {
                        sessionId: s.id,
                        fromMe: true,
                        NOT: { remoteJid: { endsWith: "@g.us" } },
                        timestamp: { gt: new Date(baselineMs) },
                    },
                });
            }

            const hoursWithoutInbound = lastInbound
                ? Math.round(((nowMs - lastInbound.getTime()) / 3600_000) * 10) / 10
                : null;

            // Critério mais sensível e realista para "Recebimento travado":
            // 1) Enviou >= 3 msgs após a última recebida/reconexão e está há >= 2h sem receber retorno
            // 2) OU acumulou >= 2 eventos stub=1 (sem payload / chave desalinhada) nas últimas 2h sem receber msg válida nos últimos 20 min
            const noRecentValidInbound = !lastInbound || nowMs - lastInbound.getTime() >= 20 * 60_000;
            const stalledByOutbound =
                outboundSinceLastInbound >= 3 &&
                (hoursWithoutInbound === null || hoursWithoutInbound >= 2);
            const stalledByStubs = recentStubCount >= 2 && noRecentValidInbound;

            if (stalledByOutbound || stalledByStubs) {
                const reasonParts: string[] = [];
                if (stalledByOutbound) {
                    reasonParts.push(
                        `Enviou ${outboundSinceLastInbound} msg(s) sem receber retorno${
                            hoursWithoutInbound !== null ? ` há ${hoursWithoutInbound}h` : ""
                        }.`
                    );
                }
                if (stalledByStubs) {
                    reasonParts.push(`${recentStubCount} mensagem(ns) sem payload (chave desalinhada) nas últimas 2h.`);
                }
                reasonParts.push(
                    "Tente clicar em 'Reconectar' ou, se persistir, 'Trocar QR Code' (seus cards do CRM ficam intactos)."
                );

                result.set(s.id, {
                    state: "STALE_INBOUND",
                    label: "Recebimento travado",
                    reason: reasonParts.join(" "),
                    needsQrReset: true,
                    lastInboundAt: lastInbound ? lastInbound.toISOString() : null,
                    lastOutboundAt: lastOutbound ? lastOutbound.toISOString() : null,
                    outboundSinceLastInbound,
                    recentStubCount,
                    hoursWithoutInbound,
                });
            } else if (!lastInbound || (hoursWithoutInbound !== null && hoursWithoutInbound >= 3)) {
                // Evita falso positivo de "Sincronismo OK" quando faz horas que nenhuma mensagem entra
                const agoLabel = lastInbound
                    ? `Sem receber msgs ${formatTimeAgoShort(nowMs - lastInbound.getTime())}`
                    : "Nenhuma msg recebida ainda";
                result.set(s.id, {
                    state: "QUIET",
                    label: agoLabel,
                    reason: "Se existem mensagens novas no celular que não aparecem no MarcFlow, clique em 'Reconectar' para destravar o recebimento.",
                    needsQrReset: false,
                    lastInboundAt: lastInbound ? lastInbound.toISOString() : null,
                    lastOutboundAt: lastOutbound ? lastOutbound.toISOString() : null,
                    outboundSinceLastInbound,
                    recentStubCount,
                    hoursWithoutInbound,
                });
            } else {
                const agoLabel = formatTimeAgoShort(nowMs - lastInbound.getTime());
                result.set(s.id, {
                    state: "HEALTHY",
                    label: `Recebendo · última msg ${agoLabel}`,
                    reason: null,
                    needsQrReset: false,
                    lastInboundAt: lastInbound.toISOString(),
                    lastOutboundAt: lastOutbound ? lastOutbound.toISOString() : null,
                    outboundSinceLastInbound,
                    recentStubCount,
                    hoursWithoutInbound,
                });
            }
        })
    );

    return result;
}
