import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { getPublicAppBaseUrl } from "@/modules/affiliate/click-tracker";

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await context.params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
        }
        const allowed = await canAccessSession(user.id, user.role, sessionId);
        if (!allowed) {
            return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
        }

        const days = Math.min(90, Math.max(1, Number(request.nextUrl.searchParams.get("days")) || 30));
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        const links = await prisma.affiliateShortLink.findMany({
            where: {
                sessionId,
                createdAt: { gte: since },
            },
            orderBy: [{ clicks: "desc" }, { createdAt: "desc" }],
            take: 150,
        });

        let totalClicks = 0;
        let shopeeClicks = 0;
        let mlClicks = 0;
        const hourlyTotals: Record<string, number> = {};
        for (let h = 0; h < 24; h++) {
            hourlyTotals[String(h).padStart(2, "0")] = 0;
        }

        for (const item of links) {
            totalClicks += item.clicks;
            if (item.platform === "shopee") shopeeClicks += item.clicks;
            else if (item.platform === "mercadolivre") mlClicks += item.clicks;

            if (item.hourlyClicks && typeof item.hourlyClicks === "object" && !Array.isArray(item.hourlyClicks)) {
                for (const [hourKey, count] of Object.entries(item.hourlyClicks as Record<string, unknown>)) {
                    const normalized = String(hourKey).padStart(2, "0");
                    if (normalized in hourlyTotals) {
                        hourlyTotals[normalized] += Number(count) || 0;
                    }
                }
            }
        }

        let bestHour: { hour: string; clicks: number } | null = null;
        for (const [hour, clicks] of Object.entries(hourlyTotals)) {
            if (clicks > 0 && (!bestHour || clicks > bestHour.clicks)) {
                bestHour = { hour, clicks };
            }
        }

        const baseUrl = getPublicAppBaseUrl();

        return NextResponse.json({
            days,
            totalOffers: links.length,
            totalClicks,
            shopeeClicks,
            mlClicks,
            bestHour,
            hourly: Object.entries(hourlyTotals).map(([hour, clicks]) => ({ hour, clicks })),
            topOffers: links.slice(0, 15).map((l) => ({
                id: l.id,
                code: l.code,
                trackedUrl: `${baseUrl}/go/${l.code}`,
                platform: l.platform,
                title: l.title,
                category: l.category,
                imageUrl: l.imageUrl,
                price: l.price,
                discountPercent: l.discountPercent,
                source: l.source,
                clicks: l.clicks,
                lastClickAt: l.lastClickAt,
                createdAt: l.createdAt,
            })),
        });
    } catch (error: any) {
        console.error("[Affiliate Clicks GET] Error:", error);
        return NextResponse.json({ error: error?.message || "Erro ao carregar cliques" }, { status: 500 });
    }
}
