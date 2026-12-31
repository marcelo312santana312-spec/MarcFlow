import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";
import { generateOfferAiCopy } from "@/modules/affiliate/ai-copywriter";

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ itemId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, error: "Não autorizado" }, { status: 401 });
        }

        const { itemId } = await context.params;
        const item = await prisma.contentItem.findUnique({
            where: { id: itemId },
            include: { library: { select: { userId: true } } },
        });
        if (!item) {
            return NextResponse.json({ status: false, error: "Mídia não encontrada." }, { status: 404 });
        }
        if (item.library.userId !== user.id && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, error: "Sem permissão." }, { status: 403 });
        }

        const body = await request.json().catch(() => ({}));
        const title = String(body?.title || item.title || "").trim();
        const productUrl = String(body?.productUrl || item.productUrl || "").trim();
        const priceText = String(body?.priceText || item.priceText || "").trim();
        const requestedSessionId = String(body?.sessionId || "").trim();

        let sessionId = requestedSessionId;
        if (!sessionId) {
            const userSession = await prisma.session.findFirst({
                where: { userId: user.id },
                orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
                select: { sessionId: true },
            });
            sessionId = userSession?.sessionId || "";
        }

        const isShopee = /shopee|shp\.ee/i.test(productUrl);
        const platform: "shopee" | "mercadolivre" = isShopee ? "shopee" : "mercadolivre";
        const numericPrice = Number(
            priceText.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")
        );

        const aiText = sessionId
            ? await generateOfferAiCopy({
                  sessionId,
                  platform,
                  title: title || "Oferta Imperdível",
                  price: Number.isFinite(numericPrice) && numericPrice > 0 ? numericPrice : undefined,
              })
            : null;

        const fallbackText =
            `🔥 *${title || "Achado Imperdível!"}*\n` +
            `${priceText ? `💲 Por apenas *${priceText}* — ` : ""}Aproveite essa oferta enquanto ainda tem estoque!`;

        return NextResponse.json({
            status: true,
            data: {
                caption: aiText || fallbackText,
                usedAi: Boolean(aiText),
            },
        });
    } catch (error: any) {
        return NextResponse.json(
            { status: false, error: error?.message || "Erro ao gerar descrição com IA." },
            { status: 500 }
        );
    }
}
