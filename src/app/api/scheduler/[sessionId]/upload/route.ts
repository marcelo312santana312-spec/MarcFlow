import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { SAFE_DOCUMENT_EXTENSIONS } from "@/lib/document-mime";
import fs from "fs/promises";
import path from "path";

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const formData = await request.formData();
        const file = formData.get("file");

        if (!(file instanceof File)) {
            return NextResponse.json({ status: false, message: "Nenhum arquivo enviado", error: "Nenhum arquivo enviado" }, { status: 400 });
        }

        const MAX_SIZE_BYTES = 25 * 1024 * 1024;
        if (file.size > MAX_SIZE_BYTES) {
            return NextResponse.json({ status: false, message: "Arquivo excede o limite máximo de 25 MB.", error: "File too large" }, { status: 413 });
        }

        const ALLOWED_EXTS = new Set([
            ".jpg", ".jpeg", ".png", ".webp", ".gif",
            ".mp4", ".mov", ".webm",
            ".mp3", ".wav", ".ogg", ".opus", ".m4a",
            ...SAFE_DOCUMENT_EXTENSIONS,
        ]);
        const ext = path.extname(file.name).toLowerCase();
        if (!ALLOWED_EXTS.has(ext)) {
            return NextResponse.json({ status: false, message: "Tipo de arquivo não permitido.", error: "Unsupported file type" }, { status: 400 });
        }

        const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
        const dir = path.join(process.cwd(), "data", "scheduler-media", safeSession);
        await fs.mkdir(dir, { recursive: true });

        const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        const filePath = path.join(dir, safeName);

        const buffer = Buffer.from(await file.arrayBuffer());
        await fs.writeFile(filePath, buffer);

        // Determine media type
        let mediaType = "image";
        if ([".mp4", ".mov", ".avi", ".webm"].includes(ext)) mediaType = "video";
        else if ([".mp3", ".wav", ".ogg", ".opus", ".m4a"].includes(ext)) mediaType = "audio";
        else if (![".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)) mediaType = "document";

        const relativePath = `data/scheduler-media/${sessionId}/${safeName}`;

        return NextResponse.json({
            status: true,
            message: "Arquivo enviado com sucesso",
            data: {
                mediaUrl: relativePath,
                mediaType,
                fileName: file.name,
                size: file.size,
            },
        });
    } catch (error: any) {
        console.error("Upload error:", error);
        return NextResponse.json({ status: false, message: "Falha ao enviar arquivo", error: error?.message }, { status: 500 });
    }
}
