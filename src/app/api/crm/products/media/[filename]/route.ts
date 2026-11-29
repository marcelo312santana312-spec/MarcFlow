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

        return new NextResponse(data, {
            status: 200,
            headers: {
                "Content-Type": MIME_BY_EXT[ext] || "image/jpeg",
                "Cache-Control": "public, max-age=31536000, immutable",
            },
        });
    } catch {
        return NextResponse.json({ status: false, message: "Imagem não encontrada" }, { status: 404 });
    }
}
