import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/api-auth";
import {
    getWorkspaceBranding,
    isValidHexColor,
    normalizeHexColor,
    resolveBrandingOwnerId,
} from "@/lib/branding";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        const systemConfig = await prisma.systemConfig.findUnique({ where: { id: "default" } });
        const branding = await getWorkspaceBranding(user.id, systemConfig?.appName || "MarcFlow");

        return NextResponse.json({
            status: true,
            data: branding,
        });
    } catch (error) {
        console.error("GET /api/branding error:", error);
        return NextResponse.json({ status: false, message: "Erro ao carregar identidade visual." }, { status: 500 });
    }
}

export async function PATCH(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }

        if (user.role === "STAFF") {
            return NextResponse.json(
                { status: false, message: "Apenas o proprietário da conta pode personalizar a marca e cores." },
                { status: 403 }
            );
        }

        const body = await request.json().catch(() => ({}));
        const ownerId = await resolveBrandingOwnerId(user.id);

        const updateData: {
            brandName?: string | null;
            brandPrimaryColor?: string | null;
            brandSidebarColor?: string | null;
            brandLogoUrl?: string | null;
        } = {};

        if (body.brandName !== undefined) {
            const trimmed = typeof body.brandName === "string" ? body.brandName.trim().slice(0, 80) : "";
            updateData.brandName = trimmed || null;
        }

        if (body.brandPrimaryColor !== undefined) {
            if (body.brandPrimaryColor === null || body.brandPrimaryColor === "") {
                updateData.brandPrimaryColor = null;
            } else if (!isValidHexColor(body.brandPrimaryColor)) {
                return NextResponse.json(
                    { status: false, message: "Cor principal inválida. Use formato HEX (ex.: #10B981)." },
                    { status: 400 }
                );
            } else {
                updateData.brandPrimaryColor = normalizeHexColor(body.brandPrimaryColor);
            }
        }

        if (body.brandSidebarColor !== undefined) {
            if (body.brandSidebarColor === null || body.brandSidebarColor === "") {
                updateData.brandSidebarColor = null;
            } else if (!isValidHexColor(body.brandSidebarColor)) {
                return NextResponse.json(
                    { status: false, message: "Cor do menu lateral inválida. Use formato HEX (ex.: #0C1110)." },
                    { status: 400 }
                );
            } else {
                updateData.brandSidebarColor = normalizeHexColor(body.brandSidebarColor);
            }
        }

        if (body.reset === true) {
            updateData.brandName = null;
            updateData.brandPrimaryColor = null;
            updateData.brandSidebarColor = null;
            updateData.brandLogoUrl = null;
        }

        await prisma.user.update({
            where: { id: ownerId },
            data: updateData,
        });

        const systemConfig = await prisma.systemConfig.findUnique({ where: { id: "default" } });
        const branding = await getWorkspaceBranding(user.id, systemConfig?.appName || "MarcFlow");

        return NextResponse.json({
            status: true,
            message: body.reset ? "Identidade visual restaurada para o padrão." : "Identidade visual salva com sucesso!",
            data: branding,
        });
    } catch (error) {
        console.error("PATCH /api/branding error:", error);
        return NextResponse.json({ status: false, message: "Erro ao salvar identidade visual." }, { status: 500 });
    }
}
