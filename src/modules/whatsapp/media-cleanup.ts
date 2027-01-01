import path from "path";
import fs from "fs/promises";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

const gCleanup = globalThis as unknown as {
    __mediaCleanupRunning?: boolean;
    __mediaCleanupLastRunMs?: number;
};

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const MEDIA_DIR = path.join(process.cwd(), "data", "media");

function getRetentionDays(): { privateDays: number; groupDays: number } {
    const privateDays = Math.max(
        1,
        Number(process.env.MEDIA_RETENTION_DAYS_PRIVATE) || 30
    );
    const groupDays = Math.max(
        1,
        Number(process.env.MEDIA_RETENTION_DAYS_GROUPS) || 7
    );
    return { privateDays, groupDays };
}

async function safeUnlinkMediaUrl(mediaUrl: string): Promise<number> {
    if (!mediaUrl || !mediaUrl.startsWith("/api/media/")) return 0;
    const filename = path.basename(mediaUrl.slice("/api/media/".length));
    if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
        return 0;
    }
    const targetPath = path.resolve(MEDIA_DIR, filename);
    if (!targetPath.startsWith(path.resolve(MEDIA_DIR) + path.sep)) {
        return 0;
    }
    try {
        const st = await fs.stat(targetPath);
        await fs.unlink(targetPath);
        return st.size || 0;
    } catch {
        return 0;
    }
}

/**
 * Executa a limpeza automática de mídias antigas em /app/data/media:
 * - Grupos (@g.us): remove arquivos com mais de `MEDIA_RETENTION_DAYS_GROUPS` dias (padrão 7 dias);
 * - Conversas privadas: remove arquivos com mais de `MEDIA_RETENTION_DAYS_PRIVATE` dias (padrão 30 dias);
 * - Preserva 100% das mensagens de texto/legendas/CRM no banco (apenas limpa o arquivo físico e zera mediaUrl).
 */
export async function runMediaRetentionCleanup(force = false): Promise<{
    ran: boolean;
    deletedFiles: number;
    freedMb: number;
}> {
    const now = Date.now();
    if (!force && gCleanup.__mediaCleanupLastRunMs && now - gCleanup.__mediaCleanupLastRunMs < SIX_HOURS_MS) {
        return { ran: false, deletedFiles: 0, freedMb: 0 };
    }
    if (gCleanup.__mediaCleanupRunning) {
        return { ran: false, deletedFiles: 0, freedMb: 0 };
    }

    gCleanup.__mediaCleanupRunning = true;
    gCleanup.__mediaCleanupLastRunMs = now;

    let deletedFiles = 0;
    let freedBytes = 0;

    try {
        const { privateDays, groupDays } = getRetentionDays();
        const groupCutoff = new Date(now - groupDays * 24 * 60 * 60 * 1000);
        const privateCutoff = new Date(now - privateDays * 24 * 60 * 60 * 1000);

        // 1. Limpa mídias antigas de GRUPOS (em lotes de 300 para não travar o banco)
        for (let batch = 0; batch < 10; batch++) {
            const oldGroupMsgs = await prisma.message.findMany({
                where: {
                    remoteJid: { endsWith: "@g.us" },
                    mediaUrl: { startsWith: "/api/media/" },
                    timestamp: { lt: groupCutoff },
                },
                select: { id: true, mediaUrl: true },
                take: 300,
            });
            if (oldGroupMsgs.length === 0) break;

            for (const m of oldGroupMsgs) {
                if (m.mediaUrl) {
                    const size = await safeUnlinkMediaUrl(m.mediaUrl);
                    if (size > 0) {
                        deletedFiles += 1;
                        freedBytes += size;
                    }
                }
            }

            await prisma.message.updateMany({
                where: { id: { in: oldGroupMsgs.map((m) => m.id) } },
                data: { mediaUrl: null },
            });
            if (oldGroupMsgs.length < 300) break;
        }

        // 2. Limpa mídias antigas de CONVERSAS PRIVADAS
        for (let batch = 0; batch < 10; batch++) {
            const oldPrivateMsgs = await prisma.message.findMany({
                where: {
                    NOT: { remoteJid: { endsWith: "@g.us" } },
                    mediaUrl: { startsWith: "/api/media/" },
                    timestamp: { lt: privateCutoff },
                },
                select: { id: true, mediaUrl: true },
                take: 300,
            });
            if (oldPrivateMsgs.length === 0) break;

            for (const m of oldPrivateMsgs) {
                if (m.mediaUrl) {
                    const size = await safeUnlinkMediaUrl(m.mediaUrl);
                    if (size > 0) {
                        deletedFiles += 1;
                        freedBytes += size;
                    }
                }
            }

            await prisma.message.updateMany({
                where: { id: { in: oldPrivateMsgs.map((m) => m.id) } },
                data: { mediaUrl: null },
            });
            if (oldPrivateMsgs.length < 300) break;
        }

        // 3. Varredura de arquivos órfãos em data/media mais antigos que o maior período de retenção
        const orphanCutoffMs = now - Math.max(privateDays, 30) * 24 * 60 * 60 * 1000;
        try {
            const entries = await fs.readdir(MEDIA_DIR);
            for (const name of entries) {
                const fullPath = path.join(MEDIA_DIR, name);
                try {
                    const st = await fs.stat(fullPath);
                    if (st.isFile() && st.mtimeMs < orphanCutoffMs) {
                        await fs.unlink(fullPath);
                        deletedFiles += 1;
                        freedBytes += st.size || 0;
                    }
                } catch {
                    // ignora erro individual
                }
            }
        } catch {
            // diretório pode não existir ainda
        }

        // 4. Limpeza automática de vídeos/mídias temporárias do Estúdio IA (> 24h sem Google Drive)
        const AI_STUDIO_DIR = path.join(process.cwd(), "data", "ai-studio");
        const aiStudioRetentionHours = Math.max(6, Number(process.env.AI_STUDIO_RETENTION_HOURS) || 24);
        const aiStudioCutoffMs = now - aiStudioRetentionHours * 60 * 60 * 1000;
        try {
            const sessionDirs = await fs.readdir(AI_STUDIO_DIR);
            for (const sDir of sessionDirs) {
                const fullSessionDir = path.join(AI_STUDIO_DIR, sDir);
                const files = await fs.readdir(fullSessionDir).catch(() => []);
                for (const fname of files) {
                    if (fname === "index.json") continue;
                    const fpath = path.join(fullSessionDir, fname);
                    try {
                        const st = await fs.stat(fpath);
                        if (st.isFile() && st.mtimeMs < aiStudioCutoffMs) {
                            await fs.unlink(fpath);
                            deletedFiles += 1;
                            freedBytes += st.size || 0;
                        }
                    } catch {
                        // ignora
                    }
                }
            }
        } catch {
            // diretório pode não existir ainda
        }

        const freedMb = Math.round((freedBytes / (1024 * 1024)) * 10) / 10;
        if (deletedFiles > 0) {
            logger.info(
                "MediaCleanup",
                `Limpeza automática concluída: ${deletedFiles} arquivo(s) removido(s), ${freedMb} MB liberados (grupos > ${groupDays}d, privado > ${privateDays}d)`
            );
        }
        return { ran: true, deletedFiles, freedMb };
    } catch (err: any) {
        logger.error("MediaCleanup", "Erro na limpeza automática de mídias:", err?.message || err);
        return { ran: true, deletedFiles, freedMb: 0 };
    } finally {
        gCleanup.__mediaCleanupRunning = false;
    }
}
