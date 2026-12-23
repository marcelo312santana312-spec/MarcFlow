import { NextRequest, NextResponse } from "next/server";
import type { WASocket } from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { isLidJid, resolveToPhoneJid } from "@/lib/jid-utils";
import { waManager } from "@/modules/whatsapp/manager";
import { canAccessDealRecord, recordDealAudit } from "../../../../../_audit";
import fs from "fs/promises";
import path from "path";

const ATTACHMENTS_DIR = path.join(process.cwd(), "data", "deal-attachments");

export async function POST(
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
            include: {
                deal: {
                    include: {
                        session: { select: { id: true, sessionId: true, name: true } },
                    },
                },
            },
        });

        if (!attachment) {
            return NextResponse.json({ status: false, message: "Anexo não encontrado" }, { status: 404 });
        }

        const deal = attachment.deal;
        const canAccess = await canAccessSession(user.id, user.role, deal.sessionId);
        if (!canAccess || !canAccessDealRecord(user, deal)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        if (deal.contactJid.endsWith("@manual")) {
            return NextResponse.json(
                { status: false, message: "Este card não possui número de WhatsApp vinculado." },
                { status: 400 }
            );
        }

        const inst = waManager.getInstance(deal.session.sessionId);
        if (!inst?.socket || inst.status !== "CONNECTED") {
            return NextResponse.json(
                { status: false, message: `A sessão "${deal.session.name || deal.session.sessionId}" não está conectada no WhatsApp.` },
                { status: 400 }
            );
        }

        const safeStored = path.basename(attachment.storedName);
        const buffer = await fs.readFile(path.join(ATTACHMENTS_DIR, safeStored)).catch(() => null);
        if (!buffer) {
            return NextResponse.json(
                { status: false, message: "Arquivo não encontrado no servidor" },
                { status: 404 }
            );
        }

        const body = await req.json().catch(() => ({}));
        const caption = typeof body?.caption === "string" ? body.caption.trim() : "";

        const targetJid = isLidJid(deal.contactJid)
            ? await resolveToPhoneJid(deal.contactJid, deal.session.id, null)
            : deal.contactJid;

        const sock = inst.socket as WASocket;
        if (attachment.mimeType.startsWith("image/")) {
            await sock.sendMessage(targetJid, {
                image: buffer,
                mimetype: attachment.mimeType,
                caption: caption || undefined,
            });
        } else {
            await sock.sendMessage(targetJid, {
                document: buffer,
                mimetype: attachment.mimeType || "application/octet-stream",
                fileName: attachment.fileName,
                caption: caption || undefined,
            });
        }

        const actorName = user.name || user.email;
        await prisma.$transaction([
            prisma.deal.update({
                where: { id },
                data: { lastInteractionAt: new Date() },
            }),
            prisma.dealNote.create({
                data: {
                    dealId: id,
                    authorName: actorName,
                    content: `📎 Arquivo enviado no WhatsApp: ${attachment.fileName}${caption ? `\n"${caption}"` : ""}`,
                },
            }),
        ]);

        await recordDealAudit({
            dealId: id,
            userId: user.id,
            actorName,
            action: "ATTACHMENT_SENT_WHATSAPP",
            summary: `Arquivo "${attachment.fileName}" enviado no WhatsApp para ${targetJid} por ${actorName}.`,
        });

        return NextResponse.json({
            status: true,
            message: `Arquivo "${attachment.fileName}" enviado no WhatsApp!`,
        });
    } catch (error) {
        console.error("POST /api/crm/deals/[id]/attachments/[attachmentId]/send error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao enviar arquivo no WhatsApp" },
            { status: 500 }
        );
    }
}
