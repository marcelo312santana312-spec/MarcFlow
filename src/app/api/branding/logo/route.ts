import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { BRANDING_LOGO_DIR, resolveBrandingOwnerId } from "@/lib/branding";

export const dynamic = "force-dynamic";

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIMES: Record<string, string> = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
};
const ALLOWED_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

async function removeOldLogoFile(logoUrl: string | null | undefined) {
    if (!logoUrl || !logoUrl.startsWith("/api/branding/logo/")) return;
    const oldName = path.basename(logoUrl);
    if (!/^brand_[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(oldName)) return;
    const target = path.resolve(BRANDING_LOGO_DIR, oldName);
    if (!target.startsWith(path.resolve(BRANDING_LOGO_DIR) + path.sep)) return;
    await fs.unlink(target).catch(() => {});
}

export async function POST(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas o proprietário da conta pode alterar a logo." },
                { status: 403 }
            );
        }

        const formData = await request.formData();
        const file = formData.get("file");
        if (!(file instanceof File)) {
            return NextResponse.json({ status: false, message: "Selecione um arquivo de imagem." }, { status: 400 });
        }

        if (file.size > MAX_LOGO_BYTES) {
            return NextResponse.json(
                { status: false, message: "A logo deve ter no máximo 2 MB." },
                { status: 413 }
            );
        }

        const mime = (file.type || "").toLowerCase();
        const mimeExt = ALLOWED_MIMES[mime];
        const rawExt = path.extname(file.name).toLowerCase();
        const ext = ALLOWED_EXTS.has(rawExt) ? (rawExt === ".jpeg" ? ".jpg" : rawExt) : mimeExt;

        if (!ext || (mime && !mimeExt)) {
            return NextResponse.json(
                { status: false, message: "Formato inválido. Envie apenas PNG, JPG ou WEBP." },
                { status: 400 }
            );
        }

        const ownerId = await resolveBrandingOwnerId(user.id);
        const existing = await prisma.user.findUnique({
            where: { id: ownerId },
            select: { brandLogoUrl: true },
        });

        await fs.mkdir(BRANDING_LOGO_DIR, { recursive: true });
        const safeOwner = ownerId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 16);
        const filename = `brand_${safeOwner}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
        const filePath = path.join(BRANDING_LOGO_DIR, filename);

        const buffer = Buffer.from(await file.arrayBuffer());
        await fs.writeFile(filePath, buffer);

        const brandLogoUrl = `/api/branding/logo/${filename}`;
        await prisma.user.update({
            where: { id: ownerId },
            data: { brandLogoUrl },
        });

        await removeOldLogoFile(existing?.brandLogoUrl);

        return NextResponse.json({
            status: true,
            message: "Logo atualizada com sucesso!",
            data: { brandLogoUrl },
        });
    } catch (error) {
        console.error("POST /api/branding/logo error:", error);
        return NextResponse.json({ status: false, message: "Erro ao enviar logo." }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas o proprietário da conta pode remover a logo." },
                { status: 403 }
            );
        }

        const ownerId = await resolveBrandingOwnerId(user.id);
        const existing = await prisma.user.findUnique({
            where: { id: ownerId },
            select: { brandLogoUrl: true },
        });

        await prisma.user.update({
            where: { id: ownerId },
            data: { brandLogoUrl: null },
        });

        await removeOldLogoFile(existing?.brandLogoUrl);

        return NextResponse.json({
            status: true,
            message: "Logo removida.",
            data: { brandLogoUrl: null },
        });
    } catch (error) {
        console.error("DELETE /api/branding/logo error:", error);
        return NextResponse.json({ status: false, message: "Erro ao remover logo." }, { status: 500 });
    }
}
