import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { normalizeBrPhoneDigits, normalizeJid } from "@/lib/jid-utils";
import { getFlowDiagnostics, resetContactForFlowTest } from "@/modules/flows/engine";
import { waManager } from "@/modules/whatsapp/manager";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ sessionId: string }> };

export async function GET(request: NextRequest, { params }: P) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });

        const { sessionId } = await params;
        const allowed = await canAccessSession(user.id, user.role, sessionId);
        if (!allowed) return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });

        const dbSession = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, sessionId: true, name: true, status: true },
        });
        if (!dbSession) return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });

        const inst = waManager.getInstance(sessionId);
        const liveStatus = inst?.status || dbSession.status;
        const activeRunsCount = await prisma.flowRun.count({
            where: {
                sessionId: dbSession.id,
                status: { in: ["RUNNING", "WAITING_INPUT", "WAITING_DELAY"] },
            },
        });

        return NextResponse.json({
            status: true,
            data: {
                sessionName: dbSession.name,
                sessionStatus: liveStatus,
                sessionConnected: liveStatus === "CONNECTED" && Boolean(inst?.socket),
                activeRunsCount,
                diagnostics: getFlowDiagnostics(sessionId),
            },
        });
    } catch (error) {
        console.error("GET /api/flows/[sessionId]/diagnostics error:", error);
        return NextResponse.json({ status: false, message: "Erro ao carregar diagnóstico" }, { status: 500 });
    }
}

export async function POST(request: NextRequest, { params }: P) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });

        const { sessionId } = await params;
        const allowed = await canAccessSession(user.id, user.role, sessionId);
        if (!allowed) return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });

        const dbSession = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true },
        });
        if (!dbSession) return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });

        const body = await request.json().catch(() => ({}));
        const rawPhone = typeof body?.phone === "string" ? body.phone.trim() : "";
        if (!rawPhone) {
            return NextResponse.json({ status: false, message: "Informe o número de telefone para resetar." }, { status: 400 });
        }

        const digits = normalizeBrPhoneDigits(rawPhone);
        const canonicalJid = rawPhone.includes("@") ? normalizeJid(rawPhone) : `${digits}@s.whatsapp.net`;
        const candidates = new Set<string>([canonicalJid]);
        if (digits) {
            candidates.add(`${digits}@s.whatsapp.net`);
            if (digits.startsWith("55") && digits.length >= 12) {
                candidates.add(`${digits.slice(2)}@s.whatsapp.net`);
            }
        }

        // Also include any linked @lid stored in Contact table
        const matchedContacts = await prisma.contact.findMany({
            where: {
                sessionId: dbSession.id,
                OR: [
                    { jid: { in: Array.from(candidates) } },
                    { remoteJidAlt: { in: Array.from(candidates) } },
                ],
            },
            select: { jid: true, lid: true, remoteJidAlt: true },
        });
        for (const c of matchedContacts) {
            if (c.jid) candidates.add(c.jid);
            if (c.lid) candidates.add(c.lid);
            if (c.remoteJidAlt) candidates.add(c.remoteJidAlt);
        }

        const res = await resetContactForFlowTest(dbSession.id, Array.from(candidates));

        return NextResponse.json({
            status: true,
            message: `Contato liberado para teste! (${res.cancelledRuns} execução(ões) encerrada(s), ${res.clearedPauses} pausa(s) removida(s))`,
            data: res,
        });
    } catch (error) {
        console.error("POST /api/flows/[sessionId]/diagnostics error:", error);
        return NextResponse.json({ status: false, message: "Erro ao resetar contato" }, { status: 500 });
    }
}
