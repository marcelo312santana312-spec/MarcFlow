import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

const MIME_BY_EXT: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
};

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ filename: string }> }
) {
    try {
        const { filename } = await params;
        const safeName = path.basename(filename);
        if (!safeName || safeName !== filename || !/^prod_[a-zA-Z0-9._-]+$/.test(safeName)) {
            return NextResponse.json({ status: false, message: "Arquivo inválido" }, { status: 400 });
        }

        const filePath = path.join(process.cwd(), "data", "product-media", safeName);
        const data = await fs.readFile(filePath);
        const ext = path.extname(safeName).toLowerCase();
        const contentType = MIME_BY_EXT[ext];
        if (!contentType) {
            return NextResponse.json({ status: false, message: "Tipo de arquivo inválido" }, { status: 400 });
        }

        return new NextResponse(new Uint8Array(data), {
            status: 200,
            headers: {
                "Content-Type": contentType,
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "public, max-age=31536000, immutable",
            },
        });
    } catch {
        return NextResponse.json({ status: false, message: "Imagem não encontrada" }, { status: 404 });
    }
}
