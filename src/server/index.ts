import { loadEnvConfig } from "@next/env";
// Load environment variables before any other imports/logic
loadEnvConfig(process.cwd());

import { createServer } from "http";
import { parse } from "url";
import next from "next";
import { Server } from "socket.io";
import { setupSocket } from "./socket";
import { waManager } from "../modules/whatsapp/manager";
import { prisma } from "../lib/prisma";
import { logger } from "../lib/logger";
import pkg from "../../package.json";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "localhost";
const port = parseInt(process.env.PORT || "3030", 10);

if (!process.env.AUTH_SECRET) {
  logger.error("Server", "AUTH_SECRET is not set. Generate one with: openssl rand -base64 32");
  process.exit(1);
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer(async (req, res) => {
    try {
      // Respect reverse-proxy headers from Cloudflare Tunnel / Nginx
      if (req.headers["x-forwarded-host"]) {
        req.headers.host = req.headers["x-forwarded-host"] as string;
      }
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-API-Key, Authorization, X-Webhook-Secret");
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
      if (!req.url) return;
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      logger.error("Server", "Error handling", req.url, err);
      res.statusCode = 500;
      res.end("internal server error");
    }
  });

  const allowedOrigins = Array.from(
    new Set(
      [
        process.env.BASE_URL,
        process.env.NEXTAUTH_URL,
        process.env.NEXT_PUBLIC_APP_URL,
        "http://localhost:3000",
        "http://127.0.0.1:3000",
      ]
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.replace(/\/+$/, ""))
    )
  );

  const io = new Server(server, {
    path: "/api/socket/io",
    addTrailingSlash: false,
    cors: {
      origin: allowedOrigins.length > 0 ? allowedOrigins : false,
      methods: ["GET", "POST"],
      credentials: true,
    }
  });

  setupSocket(io);
  // Optional: Global instance for Baileys to emit events
  (global as any).io = io;

  // Initialize WhatsApp Manager
  waManager.setup(io);
  waManager.loadSessions();

  // Exports left "running" by a previous process: only the real server start may decide that (dev mode also evaluates the manager again inside request handlers)
  import("../modules/archive/import").then(m => m.pauseOrphanedArchives()).catch(e => logger.error("Archive", "could not pause orphaned exports", e));

  // Start Scheduler
  import("../modules/whatsapp/scheduler").then(m => m.startScheduler());
  import("../modules/whatsapp/auto-healer").then(m => m.startSessionAutoHealer()).catch(e => logger.error("AutoHealer", "could not start auto-healer", e));
  import("../modules/instagram/scheduler").then(m => m.startInstagramScheduler()).catch(e => logger.error("Instagram", "could not start instagram scheduler", e));
  import("../modules/autopilot/scheduler").then(m => m.startAutoPilotScheduler()).catch(e => logger.error("AutoPilot", "could not start autopilot scheduler", e));
  import("../modules/celebration/scheduler").then(m => m.startCelebrationScheduler()).catch(e => logger.error("Celebration", "could not start celebration scheduler", e));

  // Cloudflare 520 Fix: increase keep-alive timeout so Node doesn't kill idle connections that Cloudflare expects to reuse
  // See: https://github.com/vercel/next.js/issues/48962
  server.keepAliveTimeout = 120 * 1000; // 120 seconds
  server.headersTimeout = 120 * 1000; // 120 seconds

  server.listen(port, () => {
    logger.banner(pkg.name.toUpperCase(), pkg.version, port);
  });

  // Graceful Shutdown (SIGTERM / SIGINT): fecha sockets WhatsApp e aguarda flush do AuthState antes de encerrar
  let isShuttingDown = false;
  const handleGracefulShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.warn("Server", `Sinal ${signal} recebido. Iniciando Graceful Shutdown seguro...`);

    // Timeout de segurança para nunca travar o docker stop
    const forceTimer = setTimeout(() => {
      logger.warn("Server", "Graceful Shutdown atingiu tempo limite (7s). Encerrando processo.");
      process.exit(0);
    }, 7_000);
    forceTimer.unref();

    try {
      server.close();
      io.close();
      await waManager.shutdownAllForExit();
      // Breve janela para finalizar upserts pendentes de AuthState/Message no MySQL
      await new Promise((r) => setTimeout(r, 600));
      await prisma.$disconnect().catch(() => {});
      logger.success("Server", "Graceful Shutdown concluído com segurança.");
    } catch (err) {
      logger.error("Server", "Erro durante Graceful Shutdown:", err);
    } finally {
      process.exit(0);
    }
  };

  process.once("SIGTERM", () => void handleGracefulShutdown("SIGTERM"));
  process.once("SIGINT", () => void handleGracefulShutdown("SIGINT"));
});
