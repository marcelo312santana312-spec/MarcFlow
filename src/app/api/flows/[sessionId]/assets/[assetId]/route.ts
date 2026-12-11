import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { prisma } from "@/lib/prisma";
import { fail, resolveSession } from "@/lib/flow-api";

type P = { params: Promise<{ sessionId: string; assetId: string }> };

const SAFE_INLINE_MIMES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "video/mp4",
    "audio/mpeg",
    "audio/ogg",
    "audio/mp4",
    "audio/wav",
    "application/pdf",
]);

/** Authenticated preview of an uploaded flow asset (hardened against Stored XSS). */
export async function GET(request: NextRequest, { params }: P) {
    const { sessionId, assetId } = await params;
    const r = await resolveSession(request, sessionId);
    if (r instanceof NextResponse) return r;
    const asset = await prisma.flowAsset.findFirst({ where: { id: assetId, sessionId: r.session.id } });
    if (!asset) return fail("Arquivo não encontrado", 404);
    const data = await fs.readFile(asset.path).catch(() => null);
    if (!data) return fail("Arquivo não encontrado no disco", 404);

    const normalizedMime = (asset.mime || "").split(";")[0].trim().toLowerCase();
    const isSafeInline = SAFE_INLINE_MIMES.has(normalizedMime);
    const contentType = isSafeInline ? normalizedMime : "application/octet-stream";
    const disposition = isSafeInline ? "inline" : "attachment";

    return new NextResponse(new Uint8Array(data), {
        headers: {
            "Content-Type": contentType,
            "Content-Disposition": `${disposition}; filename="${encodeURIComponent(asset.originalName)}"`,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, max-age=3600",
        },
    });
}
