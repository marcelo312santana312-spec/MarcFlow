import { Server, Socket } from "socket.io";
import { decode } from "next-auth/jwt";
import { prisma } from "../lib/prisma";
import { logger } from "../lib/logger";

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

async function authenticateSocket(socket: Socket): Promise<{ userId: string; role: string } | null> {
  try {
    const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
    if (!secret) return null;

    const cookies = parseCookies(socket.handshake.headers.cookie);
    const candidates = [
      "__Secure-authjs.session-token",
      "authjs.session-token",
      "__Secure-next-auth.session-token",
      "next-auth.session-token",
    ];

    for (const cookieName of candidates) {
      const tokenStr = cookies[cookieName];
      if (!tokenStr) continue;
      try {
        const decoded = await decode({
          token: tokenStr,
          secret,
          salt: cookieName,
        });
        const userId = (decoded?.id as string) || (decoded?.sub as string);
        if (userId) {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, role: true },
          });
          if (user) {
            return { userId: user.id, role: user.role };
          }
        }
      } catch {
        // try next cookie name
      }
    }
    return null;
  } catch (err) {
    logger.warn("Socket", "Socket auth failed:", err);
    return null;
  }
}

async function canSocketAccessSession(userId: string, role: string, sessionKey: string): Promise<boolean> {
  if (!sessionKey || typeof sessionKey !== "string") return false;
  if (role === "SUPERADMIN") return true;

  const session = await prisma.session.findFirst({
    where: { OR: [{ sessionId: sessionKey }, { id: sessionKey }] },
    select: { id: true, userId: true },
  });
  if (!session) return false;
  if (session.userId === userId) return true;

  const access = await prisma.sessionAccess.findFirst({
    where: { userId, sessionId: session.id },
    select: { id: true },
  });
  return Boolean(access);
}

export function setupSocket(io: Server) {
  io.use(async (socket, next) => {
    const authUser = await authenticateSocket(socket);
    if (!authUser) {
      return next(new Error("Unauthorized"));
    }
    socket.data.userId = authUser.userId;
    socket.data.role = authUser.role;
    return next();
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    const role = socket.data.role as string;
    logger.info("Socket", `Client connected: ${socket.id} (user=${userId})`);

    socket.on("disconnect", () => {
      logger.info("Socket", "Client disconnected:", socket.id);
    });

    // Handle joining room for specific WA session (authorized only)
    socket.on("join-session", async (sessionId: string) => {
      try {
        const allowed = await canSocketAccessSession(userId, role, sessionId);
        if (!allowed) {
          logger.warn("Socket", `Denied join-session ${sessionId} for user ${userId}`);
          return;
        }
        socket.join(sessionId);
        logger.debug("Socket", `Socket ${socket.id} joined session room: ${sessionId}`);
      } catch (err) {
        logger.warn("Socket", "Error in join-session:", err);
      }
    });

    // Handle joining user-specific room for notifications (own room or SUPERADMIN only)
    socket.on("join-user-room", (requestedUserId: string) => {
      if (role !== "SUPERADMIN" && requestedUserId !== userId) {
        logger.warn("Socket", `Denied join-user-room ${requestedUserId} for user ${userId}`);
        return;
      }
      socket.join(`user:${requestedUserId}`);
      logger.debug("Socket", `Socket ${socket.id} joined user room: user:${requestedUserId}`);
    });
  });
}
