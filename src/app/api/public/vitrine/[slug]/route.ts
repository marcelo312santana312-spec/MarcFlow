import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPublicAppBaseUrl } from "@/modules/affiliate/click-tracker";

export async function GET(
    _request: NextRequest,
    context: { params: Promise<{ slug: string }> }
) {
    try {
        const { slug } = await context.params;
        const cleanSlug = String(slug || "").trim().toLowerCase();
        if (!cleanSlug) {
            return NextResponse.json({ error: "Vitrine não encontrada" }, { status: 404 });
        }

        const portal = await prisma.affiliatePortal.findUnique({
            where: { slug: cleanSlug },
            select: {
                sessionId: true,
                slug: true,
                title: true,
                subtitle: true,
                themeColor: true,
                groupInviteUrl: true,
                groupButtonLabel: true,
                isActive: true,
            },
        });

        if (!portal || !portal.isActive) {
            return NextResponse.json({ error: "Vitrine não encontrada ou inativa" }, { status: 404 });
        }

        const offers = await prisma.affiliateShortLink.findMany({
            where: { sessionId: portal.sessionId },
            orderBy: { createdAt: "desc" },
            take: 48,
        });

        const baseUrl = getPublicAppBaseUrl();

        return NextResponse.json({
            portal: {
                slug: portal.slug,
                title: portal.title,
                subtitle: portal.subtitle,
                themeColor: portal.themeColor || "#10b981",
                groupInviteUrl: portal.groupInviteUrl || null,
                groupButtonLabel: portal.groupButtonLabel || null,
            },
            offers: offers.map((o) => ({
                id: o.id,
                code: o.code,
                trackedUrl: `${baseUrl}/go/${o.code}`,
                platform: o.platform,
                title: o.title,
                category: o.category,
                imageUrl: o.imageUrl,
                price: o.price,
                originalPrice: o.originalPrice,
                discountPercent: o.discountPercent,
                clicks: o.clicks,
                createdAt: o.createdAt,
            })),
        });
    } catch (error: any) {
        console.error("[Public Vitrine GET] Error:", error);
        return NextResponse.json({ error: "Erro ao carregar vitrine de ofertas" }, { status: 500 });
    }
}
