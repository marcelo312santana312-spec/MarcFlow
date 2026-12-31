import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { computeSessionsSyncHealth } from "@/lib/session-sync-health";
import { waManager } from "./manager";

const CHECK_INTERVAL_MS = 5 * 60_000; // Verifica a cada 5 minutos
const SOFT_HEAL_COOLDOWN_MS = 45 * 60_000; // Cooldown de 45 min por sessão para stale inbound
const DEAD_WS_COOLDOWN_MS = 5 * 60_000; // Cooldown de 5 min para socket morto
const MAX_HEALS_PER_6H = 3;
const SIX_HOURS_MS = 6 * 3600_000;

const gAutoHealer = globalThis as unknown as {
    __waAutoHealerStarted?: boolean;
    __waAutoHealerRunning?: boolean;
    __waAutoHealerHistory?: Map<string, number[]>;
    __waAutoHealerDeadWsAt?: Map<string, number>;
};

const healHistoryBySession = (gAutoHealer.__waAutoHealerHistory ??= new Map<string, number[]>());
const deadWsHealAtBySession = (gAutoHealer.__waAutoHealerDeadWsAt ??= new Map<string, number>());

function canSoftHeal(sessionId: string, now: number): { allowed: boolean; countIn6h: number } {
    const list = (healHistoryBySession.get(sessionId) || []).filter((ts) => now - ts <= SIX_HOURS_MS);
    healHistoryBySession.set(sessionId, list);
    const last = list.length > 0 ? list[list.length - 1] : 0;
    if (now - last < SOFT_HEAL_COOLDOWN_MS) {
        return { allowed: false, countIn6h: list.length };
    }
    if (list.length >= MAX_HEALS_PER_6H) {
        return { allowed: false, countIn6h: list.length };
    }
    return { allowed: true, countIn6h: list.length };
}

function recordSoftHeal(sessionId: string, now: number) {
    const list = (healHistoryBySession.get(sessionId) || []).filter((ts) => now - ts <= SIX_HOURS_MS);
    list.push(now);
    healHistoryBySession.set(sessionId, list);
}

export async function runSessionAutoHealerTick(): Promise<void> {
    if (gAutoHealer.__waAutoHealerRunning) return;
    gAutoHealer.__waAutoHealerRunning = true;

    try {
        const now = Date.now();
        const dbSessions = await prisma.session.findMany({
            where: {
                status: { in: ["CONNECTED", "DISCONNECTED"] },
            },
            select: {
                id: true,
                sessionId: true,
                name: true,
                status: true,
                updatedAt: true,
            },
        });

        if (dbSessions.length === 0) return;

        // 1. Verifica sessões marcadas CONNECTED/DISCONNECTED no DB que sumiram da memória
        //    ou estão com WebSocket morto/fechado apesar de CONNECTED
        for (const s of dbSessions) {
            const inst = waManager.getInstance(s.sessionId);

            if (!inst) {
                // Só tenta reabrir se tiver credenciais salvas no banco
                const authCount = await prisma.authState.count({
                    where: { sessionId: s.sessionId },
                });
                if (authCount > 0) {
                    const lastTry = deadWsHealAtBySession.get(s.sessionId) || 0;
                    if (now - lastTry >= DEAD_WS_COOLDOWN_MS) {
                        deadWsHealAtBySession.set(s.sessionId, now);
                        logger.warn(
                            "AutoHealer",
                            `[${s.sessionId}] Sessão estava ${s.status} no banco mas ausente na memória. Reiniciando automaticamente...`
                        );
                        await waManager.startSession(s.sessionId).catch((err) => {
                            logger.error("AutoHealer", `[${s.sessionId}] Falha ao reiniciar sessão ausente:`, err);
                        });
                    }
                }
                continue;
            }

            if (inst.status === "CONNECTED" && inst.isSocketDead()) {
                const lastTry = deadWsHealAtBySession.get(s.sessionId) || 0;
                if (now - lastTry >= DEAD_WS_COOLDOWN_MS) {
                    deadWsHealAtBySession.set(s.sessionId, now);
                    await inst.softReconnect("WebSocket fechado/morto em sessão CONNECTED").catch((err) => {
                        logger.error("AutoHealer", `[${s.sessionId}] Falha no soft-reconnect (dead ws):`, err);
                    });
                }
            }
        }

        // 2. Verifica saúde de recebimento (STALE_INBOUND) das sessões CONNECTED
        const connectedSessions = dbSessions.filter((s) => s.status === "CONNECTED");
        if (connectedSessions.length === 0) return;

        const healthMap = await computeSessionsSyncHealth(connectedSessions);

        for (const s of connectedSessions) {
            const health = healthMap.get(s.id);
            if (!health || health.state !== "STALE_INBOUND") continue;

            const inst = waManager.getInstance(s.sessionId);
            if (!inst || inst.status !== "CONNECTED" || inst.isStopped) continue;

            const { allowed, countIn6h } = canSoftHeal(s.sessionId, now);
            if (!allowed) continue;

            recordSoftHeal(s.sessionId, now);
            logger.warn(
                "AutoHealer",
                `[${s.sessionId}] Recebimento travado detectado (${health.reason || "STALE_INBOUND"}). Tentativa automática ${countIn6h + 1}/${MAX_HEALS_PER_6H} de soft-reconnect...`
            );
            await inst
                .softReconnect(`STALE_INBOUND (${health.reason || "sem recebimento"})`)
                .catch((err) => {
                    logger.error("AutoHealer", `[${s.sessionId}] Falha no soft-reconnect:`, err);
                });
        }
    } catch (err) {
        logger.error("AutoHealer", "Erro no ciclo do Auto-Healer 24/7:", err);
    } finally {
        gAutoHealer.__waAutoHealerRunning = false;
    }
}

export function startSessionAutoHealer(): void {
    if (gAutoHealer.__waAutoHealerStarted) return;
    gAutoHealer.__waAutoHealerStarted = true;
    logger.info("AutoHealer", "Starting WhatsApp 24/7 Auto-Healer Watchdog (5m interval)...");
    // Primeira verificação após 3 minutos do boot (dá tempo das sessões conectarem)
    setTimeout(() => {
        void runSessionAutoHealerTick();
        setInterval(() => {
            void runSessionAutoHealerTick();
        }, CHECK_INTERVAL_MS);
    }, 3 * 60_000);
}
