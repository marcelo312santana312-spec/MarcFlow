import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/api-auth";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export async function POST(req: NextRequest) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado" },
                { status: 401 }
            );
        }

        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        if (!file) {
            return NextResponse.json(
                { status: false, message: "Nenhum arquivo enviado" },
                { status: 400 }
            );
        }

        if (file.size > MAX_FILE_BYTES) {
            return NextResponse.json(
                { status: false, message: "Imagem muito grande (máximo 8 MB)" },
                { status: 400 }
            );
        }

        const ALLOWED_MIMES: Record<string, string> = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
        };
        const rawExt = path.extname(file.name).toLowerCase();
        const mimeExt = ALLOWED_MIMES[(file.type || "").toLowerCase()];
        const ext = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : mimeExt;
        if (!ext || (file.type && !mimeExt)) {
            return NextResponse.json(
                { status: false, message: "Formato inválido. Envie apenas JPG, PNG ou WEBP." },
                { status: 400 }
            );
        }

        const dir = path.join(process.cwd(), "data", "product-media");
        await fs.mkdir(dir, { recursive: true });

        const filename = `prod_${Date.now()}_${crypto.randomBytes(6).toString("hex")}${ext}`;
        const buffer = Buffer.from(await file.arrayBuffer());
        await fs.writeFile(path.join(dir, filename), buffer);

        return NextResponse.json({
            status: true,
            message: "Foto do produto enviada",
            data: {
                filename,
                imageUrl: `/api/crm/products/media/${filename}`,
            },
        });
    } catch (error) {
        console.error("POST /api/crm/products/upload error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao fazer upload da imagem" },
            { status: 500 }
        );
    }
}
