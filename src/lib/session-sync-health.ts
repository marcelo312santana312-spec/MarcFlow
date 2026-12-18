import { prisma } from "@/lib/prisma";

export type SessionSyncHealthState = "HEALTHY" | "STALE_INBOUND" | "DISCONNECTED";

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
const stubEventsBySession = new Map<string, number[]>();

export function recordSessionStubEvent(sessionId: string): void {
    const now = Date.now();
    const list = stubEventsBySession.get(sessionId) || [];
    const recent = list.filter((ts) => now - ts <= STUB_WINDOW_MS);
    recent.push(now);
    stubEventsBySession.set(sessionId, recent.slice(-50));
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
}

export async function computeSessionsSyncHealth(
    sessions: Array<{ id: string; sessionId: string; status: string }>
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

    // Busca leve em paralelo: última msg privada recebida e última msg enviada por sessão
    const [inboundAgg, outboundAgg] = await Promise.all([
        prisma.message.groupBy({
            by: ["sessionId"],
            where: {
                sessionId: { in: connectedIds },
                fromMe: false,
                NOT: { remoteJid: { endsWith: "@g.us" } },
            },
            _max: { timestamp: true },
        }),
        prisma.message.groupBy({
            by: ["sessionId"],
            where: {
                sessionId: { in: connectedIds },
                fromMe: true,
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

            // Conta quantos envios ocorreram APÓS a última mensagem recebida (nas últimas 48h)
            let outboundSinceLastInbound = 0;
            if (lastOutbound && (!lastInbound || lastOutbound.getTime() > lastInbound.getTime())) {
                const afterDate =
                    lastInbound && lastInbound.getTime() > last48h.getTime() ? lastInbound : last48h;
                outboundSinceLastInbound = await prisma.message.count({
                    where: {
                        sessionId: s.id,
                        fromMe: true,
                        timestamp: { gt: afterDate },
                    },
                });
            }

            const hoursWithoutInbound = lastInbound
                ? Math.round(((nowMs - lastInbound.getTime()) / 3600_000) * 10) / 10
                : null;

            // Critério de "Recebimento travado" (chave Signal/Multi-Device desalinhada):
            // 1) Enviou >= 3 msgs após a última recebida E ficou >= 2h sem receber nenhuma msg privada
            // 2) OU acumulou >= 3 eventos stub=1 (sem payload) nas últimas 2h sem receber msg válida recente (últimos 30 min)
            const noRecentValidInbound = !lastInbound || nowMs - lastInbound.getTime() >= 30 * 60_000;
            const stalledByOutbound =
                outboundSinceLastInbound >= 3 &&
                (hoursWithoutInbound === null || hoursWithoutInbound >= 2);
            const stalledByStubs = recentStubCount >= 3 && noRecentValidInbound;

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
                    "Clique em 'Desconectar (trocar QR Code)' e escaneie um novo QR (seus cards do CRM ficam intactos)."
                );

                result.set(s.id, {
                    state: "STALE_INBOUND",
                    label: "Recebimento travado — Trocar QR Code",
                    reason: reasonParts.join(" "),
                    needsQrReset: true,
                    lastInboundAt: lastInbound ? lastInbound.toISOString() : null,
                    lastOutboundAt: lastOutbound ? lastOutbound.toISOString() : null,
                    outboundSinceLastInbound,
                    recentStubCount,
                    hoursWithoutInbound,
                });
            } else {
                result.set(s.id, {
                    state: "HEALTHY",
                    label: "Sincronismo OK",
                    reason: null,
                    needsQrReset: false,
                    lastInboundAt: lastInbound ? lastInbound.toISOString() : null,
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
