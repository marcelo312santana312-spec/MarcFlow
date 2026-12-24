import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { chatJidFromPath } from "@/lib/jid-utils";
import crypto from "crypto";
import { z } from "zod";

const noteSchema = z.object({
    text: z.string().min(1, "A nota interna não pode estar vazia").max(4000),
});

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { sessionId, jid: rawJid } = await params;
        const jid = chatJidFromPath(rawJid);

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const session = await prisma.session.findFirst({
            where: { OR: [{ sessionId }, { id: sessionId }] },
            select: { id: true, sessionId: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const body = await req.json();
        const parsed = noteSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ status: false, message: "Texto inválido" }, { status: 400 });
        }

        const author = user.name || user.email || "Equipe";
        const keyId = `internal_note_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

        const created = await prisma.message.create({
            data: {
                sessionId: session.id,
                remoteJid: jid,
                fromMe: true,
                keyId,
                pushName: author,
                type: "TEXT",
                content: parsed.data.text.trim(),
                status: "READ",
                timestamp: new Date(),
            },
        });

        // Emite no Socket.IO da sessão (formato message.update esperado pelo Chat) sem enviar nada ao WhatsApp
        const io = (global as any).io;
        if (io) {
            io.to(session.sessionId).emit("message.update", [
                {
                    ...created,
                    timestamp: created.timestamp.toISOString(),
                },
            ]);
        }

        return NextResponse.json(
            {
                status: true,
                message: "Nota interna salva",
                data: created,
            },
            { status: 201 }
        );
    } catch (err) {
        console.error("POST internal-note error:", err);
        return NextResponse.json({ status: false, message: "Erro ao salvar nota interna" }, { status: 500 });
    }
}
