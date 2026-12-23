import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { canAccessDealRecord, recordDealAudit } from "../../../../_audit";
import fs from "fs/promises";
import path from "path";

const ATTACHMENTS_DIR = path.join(process.cwd(), "data", "deal-attachments");

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { id, attachmentId } = await params;
        const attachment = await prisma.dealAttachment.findFirst({
            where: { id: attachmentId, dealId: id },
            include: { deal: { select: { sessionId: true, assignedUserId: true } } },
        });

        if (!attachment) {
            return NextResponse.json({ status: false, message: "Anexo não encontrado" }, { status: 404 });
        }

        const canAccess = await canAccessSession(user.id, user.role, attachment.deal.sessionId);
        if (!canAccess || !canAccessDealRecord(user, attachment.deal)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const safeStored = path.basename(attachment.storedName);
        const filePath = path.join(ATTACHMENTS_DIR, safeStored);
        const buffer = await fs.readFile(filePath).catch(() => null);
        if (!buffer) {
            return NextResponse.json({ status: false, message: "Arquivo não encontrado no servidor" }, { status: 404 });
        }

        const forceDownload = new URL(req.url).searchParams.get("download") === "1";
        const isInlineSafe =
            attachment.mimeType === "application/pdf" ||
            attachment.mimeType.startsWith("image/");
        const disposition = !forceDownload && isInlineSafe ? "inline" : "attachment";
        const encodedName = encodeURIComponent(attachment.fileName);

        return new NextResponse(new Uint8Array(buffer), {
            status: 200,
            headers: {
                "Content-Type": attachment.mimeType || "application/octet-stream",
                "Content-Disposition": `${disposition}; filename*=UTF-8''${encodedName}`,
                "Content-Length": String(buffer.length),
                "Cache-Control": "private, max-age=3600",
            },
        });
    } catch (error) {
        console.error("GET /api/crm/deals/[id]/attachments/[attachmentId] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao baixar anexo" }, { status: 500 });
    }
}

export async function DELETE(
    req: NextRequest,
    { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { id, attachmentId } = await params;
        const attachment = await prisma.dealAttachment.findFirst({
            where: { id: attachmentId, dealId: id },
            include: { deal: { select: { sessionId: true, assignedUserId: true } } },
        });

        if (!attachment) {
            return NextResponse.json({ status: false, message: "Anexo não encontrado" }, { status: 404 });
        }

        const canAccess = await canAccessSession(user.id, user.role, attachment.deal.sessionId);
        if (!canAccess || !canAccessDealRecord(user, attachment.deal)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const safeStored = path.basename(attachment.storedName);
        await fs.unlink(path.join(ATTACHMENTS_DIR, safeStored)).catch(() => undefined);
        await prisma.dealAttachment.delete({ where: { id: attachmentId } });

        const actorName = user.name || user.email;
        await recordDealAudit({
            dealId: id,
            userId: user.id,
            actorName,
            action: "ATTACHMENT_REMOVED",
            summary: `Anexo removido: ${attachment.fileName}.`,
        });

        return NextResponse.json({ status: true, message: "Anexo removido" });
    } catch (error) {
        console.error("DELETE /api/crm/deals/[id]/attachments/[attachmentId] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao remover anexo" }, { status: 500 });
    }
}
