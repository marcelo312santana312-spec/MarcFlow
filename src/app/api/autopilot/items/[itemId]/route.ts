import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";
import { AUTOPILOT_MEDIA_DIR } from "@/modules/autopilot/scheduler";

export async function PATCH(
    request: NextRequest,
    context: { params: Promise<{ itemId: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.json({ status: false, error: "Unauthorized" }, { status: 401 });
    }

    const { itemId } = await context.params;
    const item = await prisma.contentItem.findUnique({
        where: { id: itemId },
        include: { library: { select: { userId: true } } },
    });
    if (!item) {
        return NextResponse.json({ status: false, error: "Item não encontrado." }, { status: 404 });
    }
    if (item.library.userId !== user.id && !isAdmin(user.role)) {
        return NextResponse.json({ status: false, error: "Sem permissão." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const data: Record<string, any> = {};
    if (typeof body.title === "string" && body.title.trim()) {
        data.title = body.title.trim().slice(0, 200);
    }
    if (body.caption !== undefined) {
        data.caption = typeof body.caption === "string" && body.caption.trim() ? body.caption.trim().slice(0, 2000) : null;
    }
    if (body.productUrl !== undefined) {
        data.productUrl = typeof body.productUrl === "string" && body.productUrl.trim() ? body.productUrl.trim().slice(0, 1000) : null;
    }
    if (body.priceText !== undefined) {
        data.priceText = typeof body.priceText === "string" && body.priceText.trim() ? body.priceText.trim().slice(0, 60) : null;
    }
    if (body.couponCode !== undefined) {
        data.couponCode = typeof body.couponCode === "string" && body.couponCode.trim() ? body.couponCode.trim().toUpperCase().slice(0, 40) : null;
    }

    const updated = await prisma.contentItem.update({
        where: { id: itemId },
        data,
    });

    return NextResponse.json({ status: true, data: updated, message: "Link e legenda salvos com sucesso!" });
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ itemId: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.json({ status: false, error: "Unauthorized" }, { status: 401 });
    }

    const { itemId } = await context.params;
    const item = await prisma.contentItem.findUnique({
        where: { id: itemId },
        include: { library: { select: { userId: true } } },
    });
    if (!item) {
        return NextResponse.json({ status: false, error: "Item não encontrado." }, { status: 404 });
    }
    if (item.library.userId !== user.id && !isAdmin(user.role)) {
        return NextResponse.json({ status: false, error: "Sem permissão." }, { status: 403 });
    }

    await prisma.contentItem.delete({ where: { id: itemId } });
    await fs.unlink(path.join(AUTOPILOT_MEDIA_DIR, path.basename(item.filename))).catch(() => {});

    return NextResponse.json({ status: true, message: "Item removido da biblioteca." });
}
