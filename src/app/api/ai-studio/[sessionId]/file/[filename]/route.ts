import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

const ALLOWED_MIMES: Record<string, string> = {
    ".mp4": "video/mp4",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
};

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; filename: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { sessionId, filename } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Acesso negado" }, { status: 403 });
        }

        const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
        const safeFile = path.basename(filename);
        const ext = path.extname(safeFile).toLowerCase();
        const mimeType = ALLOWED_MIMES[ext];
        if (!mimeType) {
            return NextResponse.json({ status: false, message: "Tipo de arquivo não permitido" }, { status: 403 });
        }

        const primaryDir = path.resolve(process.cwd(), "data", "ai-studio", safeSession);
        const legacyDir = path.resolve(process.cwd(), "public", "ai-studio", safeSession);
        const primaryPath = path.resolve(primaryDir, safeFile);
        const legacyPath = path.resolve(legacyDir, safeFile);
        if (!primaryPath.startsWith(primaryDir + path.sep) || !legacyPath.startsWith(legacyDir + path.sep)) {
            return NextResponse.json({ status: false, message: "Caminho inválido" }, { status: 400 });
        }

        const buffer = await fs.readFile(primaryPath).catch(() => fs.readFile(legacyPath));

        return new NextResponse(new Uint8Array(buffer), {
            status: 200,
            headers: {
                "Content-Type": mimeType,
                "Content-Length": String(buffer.length),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, max-age=3600",
            },
        });
    } catch {
        return NextResponse.json({ status: false, message: "Arquivo não encontrado" }, { status: 404 });
    }
}
