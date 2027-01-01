import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getPublicAppBaseUrl } from "@/modules/affiliate/click-tracker";
import { PublicVitrineClient } from "@/components/affiliate/public-vitrine-client";

export const dynamic = "force-dynamic";

export default async function PublicVitrinePage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;
    const cleanSlug = String(slug || "").trim().toLowerCase();
    if (!cleanSlug) notFound();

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
        notFound();
    }

    const offers = await prisma.affiliateShortLink.findMany({
        where: { sessionId: portal.sessionId },
        orderBy: { createdAt: "desc" },
        take: 48,
    });

    const baseUrl = getPublicAppBaseUrl();

    return (
        <PublicVitrineClient
            portal={{
                slug: portal.slug,
                title: portal.title,
                subtitle: portal.subtitle,
                themeColor: portal.themeColor || "#10b981",
                groupInviteUrl: portal.groupInviteUrl || null,
                groupButtonLabel: portal.groupButtonLabel || null,
            }}
            offers={offers.map((o) => ({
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
                createdAt: o.createdAt.toISOString(),
            }))}
        />
    );
}
