import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { BRANDING_LOGO_DIR } from "@/lib/branding";

const MIME_BY_EXT: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
};

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ filename: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const { filename } = await params;
        const safeName = path.basename(filename);
        if (!safeName || safeName !== filename || !/^brand_[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(safeName)) {
            return NextResponse.json({ status: false, message: "Arquivo inválido" }, { status: 400 });
        }

        const ext = path.extname(safeName).toLowerCase();
        const contentType = MIME_BY_EXT[ext];
        if (!contentType) {
            return NextResponse.json({ status: false, message: "Tipo inválido" }, { status: 400 });
        }

        const baseDir = path.resolve(BRANDING_LOGO_DIR);
        const filePath = path.resolve(baseDir, safeName);
        if (!filePath.startsWith(baseDir + path.sep)) {
            return NextResponse.json({ status: false, message: "Caminho inválido" }, { status: 400 });
        }

        const data = await fs.readFile(filePath);
        return new NextResponse(new Uint8Array(data), {
            status: 200,
            headers: {
                "Content-Type": contentType,
                "Content-Length": String(data.length),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, max-age=31536000, immutable",
            },
        });
    } catch {
        return NextResponse.json({ status: false, message: "Logo não encontrada" }, { status: 404 });
    }
}
