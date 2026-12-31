import makeWASocket, {
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    WASocket,
    ConnectionState
} from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { usePrismaAuthState } from "./auth/usePrismaAuthState";
import { Server } from "socket.io";
import pino from "pino";
import { bindSessionStore } from "./store";
import { syncGroups } from "./store/groups";
import { bindContactSync } from "./store/contacts";
import { bindChatState } from "./store/chat-state";
import { bindAutoReply } from "./store/autoreply";
import { bindPpGuard } from "./store/ppguard";
import { antispam } from "./antispam";
import { logger } from "@/lib/logger";

const MAX_RECONNECT_ATTEMPTS = 12;
const GROUP_SYNC_COOLDOWN_MS = 6 * 3600_000; // 6 horas entre syncs completos de grupos
const lastGroupSyncBySession = new Map<string, number>();

export class WhatsAppInstance {
    socket: WASocket | null = null;
    qr: string | null = null;
    rq: string | null = null;
    status: string = "DISCONNECTED";
    sessionId: string;
    userId: string;
    io: Server;
    config: any = {};
    startTime: Date | null = null;
    pairingCode: string | null = null;

    isStopped: boolean = false;
    private reconnectCount: number = 0;
    private socketGen: number = 0;
    private reconnectTimer: NodeJS.Timeout | null = null;
    private isInitializing: boolean = false;
    private recentConflictTimestamps: number[] = [];
    /** Called when instance auto-stops or logs out — lets manager remove it from Map */
    onRemovedFromManager: (() => void) | null = null;

    constructor(sessionId: string, userId: string, io: Server) {
        this.sessionId = sessionId;
        this.userId = userId;
        this.io = io;
    }

    private clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    private teardownCurrentSocket() {
        const prev = this.socket;
        this.socket = null;
        if (prev) {
            try {
                prev.ev.removeAllListeners("connection.update");
                prev.ev.removeAllListeners("creds.update");
                prev.ev.removeAllListeners("messages.upsert");
                prev.end(undefined);
            } catch {
                // ignora erro ao encerrar socket antigo
            }
        }
    }

    async init() {
        if (this.isInitializing) {
            logger.warn("Instance", `Session ${this.sessionId} init already in progress, skipping duplicate call.`);
            return;
        }
        this.isInitializing = true;
        this.clearReconnectTimer();
        this.teardownCurrentSocket();
        const myGen = ++this.socketGen;

        try {
        const sessionData = await prisma.session.findUnique({
            where: { sessionId: this.sessionId },
            include: { botConfig: true }
        });
        if (!sessionData) {
            logger.warn("Instance", `Session ${this.sessionId} not found in DB, aborting init`);
            return;
        }
        if (this.isStopped || myGen !== this.socketGen) return;
        this.config = sessionData?.config || {};
        const botConfig = (sessionData as any)?.botConfig;

        const { state, saveCreds } = await usePrismaAuthState(this.sessionId);
        const { version } = await fetchLatestBaileysVersion();
        if (this.isStopped || myGen !== this.socketGen) return;

        const dbSessionId = sessionData.id;

        const sock = makeWASocket({
            version,
            logger: pino({ level: process.env.BAILEYS_LOG_LEVEL || "error" }) as any,
            printQRInTerminal: false,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: process.env.BAILEYS_LOG_LEVEL || "error" }) as any),
            },
            browser: ["Ubuntu", "Chrome", "20.0.04"],
            markOnlineOnConnect: botConfig?.alwaysOnline ?? true,
            syncFullHistory: true,
            shouldIgnoreJid: (jid) =>
                !jid ||
                jid === "status@broadcast" ||
                jid.endsWith("@broadcast") ||
                jid.endsWith("@newsletter"),
            getMessage: async (key) => {
                if (!key?.id) return undefined;
                try {
                    const row = await prisma.message.findUnique({
                        where: { sessionId_keyId: { sessionId: dbSessionId, keyId: key.id } },
                        select: { content: true },
                    });
                    if (row?.content) {
                        return { conversation: row.content };
                    }
                } catch {
                    // non-blocking
                }
                return undefined;
            },
            keepAliveIntervalMs: 20_000,
            defaultQueryTimeoutMs: 60_000,
            retryRequestDelayMs: 500,
        });

        this.socket = sock;

        // Apply Anti-Spam Wrapper to sendMessage (manual human chat sends can pass { _skipAntiSpam: true })
        const originalSendMessage = sock.sendMessage.bind(sock);
        const sessionId = this.sessionId;
        sock.sendMessage = async function (jid: string, content: any, options?: any) {
            const skipAntiSpam = Boolean(options?._skipAntiSpam);
            let cleanOptions = options;
            if (options && "_skipAntiSpam" in options) {
                const { _skipAntiSpam, ...rest } = options;
                cleanOptions = Object.keys(rest).length > 0 ? rest : undefined;
            }
            if (!skipAntiSpam) {
                await antispam.enqueue(sessionId, jid, content);
            }
            return originalSendMessage(jid, content, cleanOptions);
        } as any;

        // Bind Store for DB Sync & Auto-Reply/Affiliate immediately so offline queue on open isn't missed
        bindSessionStore(sock, this.sessionId, this.io);
        void bindAutoReply(sock, this.sessionId);

        // Bind Contact Sync
        bindContactSync(sock, this.sessionId);
        bindChatState(sock, this.sessionId, this.io);

        sock.ev.on("creds.update", saveCreds);

        sock.ev.on("connection.update", async (update) => {
            if (myGen !== this.socketGen || this.socket !== sock) return;
            await this.handleConnectionUpdate(update, myGen);
        });
        } finally {
            this.isInitializing = false;
        }
    }

    async handleConnectionUpdate(update: Partial<ConnectionState>, gen?: number) {
        if (gen !== undefined && gen !== this.socketGen) return;
        const { connection, lastDisconnect, qr } = update;

        try {
            if (qr) {
                if (this.isStopped) return;
                // Reset reconnect count on new QR (user is re-scanning)
                this.reconnectCount = 0;
                this.qr = qr;
                this.status = "SCAN_QR";

                this.io?.to(this.sessionId).emit("connection.update", { status: this.status, qr });

                await prisma.session.update({
                    where: { sessionId: this.sessionId },
                    data: { qr, status: "SCAN_QR" }
                });
            }

            if (connection === "close") {
                const code = (lastDisconnect?.error as any)?.output?.statusCode;
                const isLoggedOut = code === DisconnectReason.loggedOut;

                if (isLoggedOut) {
                    // Logged out: stop permanently, remove from memory
                    this.status = "LOGGED_OUT";
                    this.socket = null;
                    this.config = {};
                    this.io?.to(this.sessionId).emit("connection.update", { status: "LOGGED_OUT", qr: null });

                    logger.info("Instance", `Session ${this.sessionId} logged out. Deleting credentials...`);
                    try {
                        await prisma.$transaction([
                            prisma.session.update({
                                where: { sessionId: this.sessionId },
                                data: { status: "LOGGED_OUT", qr: null }
                            }),
                            prisma.authState.deleteMany({
                                where: { sessionId: this.sessionId }
                            })
                        ]);
                    } catch (e) { /* ignore */ }
                    logger.success("Instance", `Session ${this.sessionId} credentials deleted.`);

                    // Remove from memory manager
                    this.onRemovedFromManager?.();
                    return;
                }

                if (this.isStopped) {
                    // Explicitly stopped: preserve creds for restart
                    this.status = "STOPPED";
                    this.socket = null;
                    this.reconnectCount = 0;
                    this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });

                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "STOPPED", qr: null }
                    }).catch(() => {});
                    logger.warn("Instance", `Session ${this.sessionId} stopped. Credentials preserved.`);

                    // Remove from memory manager
                    const { waManager } = require("./manager");
                    waManager.removeInstance(this.sessionId);
                    return;
                }

                // Unexpected disconnect: retry with limit (and anti-loop protection for code=440 conflict)
                this.clearReconnectTimer();
                if (code === 440) {
                    const now = Date.now();
                    this.recentConflictTimestamps = this.recentConflictTimestamps.filter((ts) => now - ts <= 120_000);
                    this.recentConflictTimestamps.push(now);
                    if (this.recentConflictTimestamps.length >= 4) {
                        this.status = "STOPPED";
                        this.teardownCurrentSocket();
                        this.reconnectCount = 0;
                        this.isStopped = true;
                        this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });
                        await prisma.session.update({
                            where: { sessionId: this.sessionId },
                            data: { status: "STOPPED", qr: null }
                        }).catch(() => {});
                        logger.error(
                            "Instance",
                            `Session ${this.sessionId} pausada por conflito repetido (code=440, 4x em 2 min). Verifique se a mesma sessão está aberta em outro servidor/ambiente.`
                        );
                        this.onRemovedFromManager?.();
                        return;
                    }
                }

                this.reconnectCount++;
                const remaining = MAX_RECONNECT_ATTEMPTS - this.reconnectCount + 1;

                if (remaining > 0) {
                    this.status = "DISCONNECTED";
                    this.io?.to(this.sessionId).emit("connection.update", { status: "DISCONNECTED", qr: null });
                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "DISCONNECTED", qr: null }
                    }).catch(() => {});

                    const backoffStepsMs = [3_000, 5_000, 10_000, 20_000, 30_000, 60_000];
                    const delayMs =
                        code === 440
                            ? 12_000
                            : backoffStepsMs[Math.min(this.reconnectCount - 1, backoffStepsMs.length - 1)];
                    logger.warn("Instance",
                        `Session ${this.sessionId} disconnected (code=${code ?? "unknown"}, reason=${lastDisconnect?.error?.message || "unknown"}). Reconnecting (${this.reconnectCount}/${MAX_RECONNECT_ATTEMPTS}) in ${delayMs / 1000}s...`
                    );
                    this.reconnectTimer = setTimeout(() => {
                        this.reconnectTimer = null;
                        if (!this.isStopped && (gen === undefined || gen === this.socketGen)) {
                            void this.init();
                        }
                    }, delayMs);
                } else {
                    // Max retries exceeded — auto-stop
                    this.status = "STOPPED";
                    this.socket = null;
                    this.reconnectCount = 0;
                    this.isStopped = true; // prevent further retries
                    this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });

                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "STOPPED", qr: null }
                    }).catch(() => {});
                    logger.error("Instance",
                        `Session ${this.sessionId} max reconnects (${MAX_RECONNECT_ATTEMPTS}) reached. Auto-stopped.`
                    );

                    // Remove from memory manager
                    this.onRemovedFromManager?.();
                }
            }

            if (connection === "open") {
                // Connected — reset reconnect count
                this.reconnectCount = 0;
                this.isStopped = false;
                this.status = "CONNECTED";
                this.qr = null;
                this.startTime = new Date();

                this.io?.to(this.sessionId).emit("connection.update", { status: "CONNECTED", qr: null });

                bindAutoReply(this.socket as WASocket, this.sessionId);
                bindPpGuard(this.socket as WASocket, this.sessionId);

                const lastSync = lastGroupSyncBySession.get(this.sessionId) || 0;
                if (Date.now() - lastSync >= GROUP_SYNC_COOLDOWN_MS) {
                    try {
                        await syncGroups(this.socket as WASocket, this.sessionId);
                        lastGroupSyncBySession.set(this.sessionId, Date.now());
                    } catch (e) {
                        logger.error("Instance", "Group sync failed:", e);
                    }
                } else {
                    logger.info("Instance", `Skipping group sync for ${this.sessionId} (cooldown 6h ativo)`);
                }

                await prisma.session.update({
                    where: { sessionId: this.sessionId },
                    data: { status: "CONNECTED", qr: null }
                });

                logger.success("Instance", `Session ${this.sessionId} connected and synced successfully`);
            }
        } catch (error: any) {
            if (error.code === 'P2025') {
                logger.warn("Instance", `Session ${this.sessionId} record not found during update. Stopping.`);
                this.socket?.end(undefined);
                this.socket = null;
            } else {
                logger.error("Instance", "Error in handleConnectionUpdate:", error);
            }
        }
    }

    async requestPairingCode(phoneNumber: string) {
        if (!this.socket) {
            throw new Error("Socket not initialized");
        }

        try {
            const cleanNumber = phoneNumber.replace(/[^0-9]/g, '');
            if (!cleanNumber) throw new Error("Invalid phone number");

            const code = await this.socket.requestPairingCode(cleanNumber);
            this.pairingCode = code;
            this.status = "SCAN_QR";

            this.io?.to(this.sessionId).emit("connection.update", {
                status: this.status,
                qr: this.qr,
                pairingCode: code
            });

            return code;
        } catch (error) {
            logger.error("Instance", "Pairing code error:", error);
            throw error;
        }
    }

    /** Soft reconnect mantendo credenciais (usado pelo Auto-Healer 24/7) */
    async softReconnect(reason: string) {
        if (this.isStopped || this.isInitializing) {
            return false;
        }
        logger.warn("AutoHealer", `[${this.sessionId}] Executando soft-reconnect (${reason})...`);
        this.clearReconnectTimer();
        this.reconnectCount = 0;
        await this.init();
        return true;
    }

    /** Verifica se o WebSocket subjacente está morto apesar do status CONNECTED */
    isSocketDead(): boolean {
        if (!this.socket) return true;
        const ws = (this.socket as any).ws;
        if (!ws) return false;
        if (typeof ws.isClosed === "boolean" && ws.isClosed) return true;
        if (typeof ws.readyState === "number" && ws.readyState >= 2) return true; // CLOSING / CLOSED
        return false;
    }

    /** Clean shutdown without triggering reconnect */
    async shutdown() {
        this.isStopped = true;
        this.clearReconnectTimer();
        this.teardownCurrentSocket();
        this.socket = null;
        this.reconnectCount = 0;
    }
}
