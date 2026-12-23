import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessSession, getAuthenticatedUser } from "@/lib/api-auth";
import { SAFE_DOCUMENT_EXTENSIONS, resolveDocumentMimeType } from "@/lib/document-mime";
import { canAccessDealRecord, recordDealAudit } from "../../../_audit";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const VALID_CATEGORIES = new Set(["PROPOSTA", "CONTRATO", "DOCUMENTO", "OUTRO"]);

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const { id } = await params;
        const deal = await prisma.deal.findUnique({ where: { id } });
        if (!deal) {
            return NextResponse.json(
                { status: false, message: "Negócio não encontrado" },
                { status: 404 }
            );
        }

        const canAccess = await canAccessSession(user.id, user.role, deal.sessionId);
        if (!canAccess || !canAccessDealRecord(user, deal)) {
            return NextResponse.json(
                { status: false, message: "Sem permissão" },
                { status: 403 }
            );
        }

        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        const rawCategory = String(formData.get("category") || "PROPOSTA").toUpperCase();
        const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "PROPOSTA";

        if (!file) {
            return NextResponse.json(
                { status: false, message: "Nenhum arquivo enviado" },
                { status: 400 }
            );
        }

        if (file.size <= 0) {
            return NextResponse.json(
                { status: false, message: "Arquivo vazio" },
                { status: 400 }
            );
        }

        if (file.size > MAX_FILE_BYTES) {
            return NextResponse.json(
                { status: false, message: "Arquivo muito grande (máximo 25 MB)" },
                { status: 400 }
            );
        }

        const originalName = path.basename(file.name || "proposta.pdf").replace(/[\r\n]/g, "").slice(0, 180);
        const ext = path.extname(originalName).toLowerCase();
        if (!ext || (!SAFE_DOCUMENT_EXTENSIONS.has(ext) && !IMAGE_EXTS.has(ext))) {
            return NextResponse.json(
                {
                    status: false,
                    message: "Formato não permitido. Envie PDF, Word, Excel, PowerPoint, Imagem (JPG/PNG/WEBP), TXT, XML ou ZIP.",
                },
                { status: 400 }
            );
        }

        const mimeType = IMAGE_EXTS.has(ext)
            ? file.type || (ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg")
            : resolveDocumentMimeType(originalName, file.type);

        const dir = path.join(process.cwd(), "data", "deal-attachments");
        await fs.mkdir(dir, { recursive: true });

        const storedName = `deal_${id}_${Date.now()}_${crypto.randomBytes(6).toString("hex")}${ext}`;
        const buffer = Buffer.from(await file.arrayBuffer());
        await fs.writeFile(path.join(dir, storedName), buffer);

        const actorName = user.name || user.email;
        const [attachment] = await prisma.$transaction([
            prisma.dealAttachment.create({
                data: {
                    dealId: id,
                    fileName: originalName,
                    storedName,
                    mimeType,
                    sizeBytes: file.size,
                    category,
                    uploadedByName: actorName,
                },
            }),
            prisma.deal.update({
                where: { id },
                data: { lastInteractionAt: new Date() },
            }),
        ]);

        await recordDealAudit({
            dealId: id,
            userId: user.id,
            actorName,
            action: "ATTACHMENT_ADDED",
            summary: `Arquivo anexado (${category}): ${originalName}.`,
        });

        return NextResponse.json(
            {
                status: true,
                message: "Arquivo anexado com sucesso",
                data: attachment,
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/crm/deals/[id]/attachments error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao anexar arquivo" },
            { status: 500 }
        );
    }
}
