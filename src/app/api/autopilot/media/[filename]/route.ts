import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";
import { AUTOPILOT_MEDIA_DIR } from "@/modules/autopilot/scheduler";

const ALLOWED_MIMES: Record<string, string> = {
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
};

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ filename: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { filename } = await context.params;
    if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
        return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
    }

    const safeName = path.basename(filename);
    const mimeType = ALLOWED_MIMES[path.extname(safeName).toLowerCase()];
    if (!mimeType) {
        return NextResponse.json({ error: "Unsupported file type" }, { status: 403 });
    }

    if (!isAdmin(user.role)) {
        const item = await prisma.contentItem.findFirst({
            where: {
                filename: safeName,
                library: {
                    OR: [{ userId: user.id }, { isShared: true }],
                },
            },
            select: { id: true },
        });
        if (!item) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
    }

    const baseDir = path.resolve(AUTOPILOT_MEDIA_DIR);
    const filePath = path.resolve(baseDir, safeName);
    if (!filePath.startsWith(baseDir + path.sep)) {
        return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    try {
        const stat = await fs.stat(filePath);
        const data = await fs.readFile(filePath);
        return new NextResponse(new Uint8Array(data), {
            status: 200,
            headers: {
                "Content-Type": mimeType,
                "Content-Length": String(stat.size),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, max-age=3600",
            },
        });
    } catch {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
}
