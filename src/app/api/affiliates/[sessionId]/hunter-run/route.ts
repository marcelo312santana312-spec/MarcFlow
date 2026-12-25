import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import {
    dispatchHuntedOfferToGroups,
    formatShopeeOfferMessage,
    huntShopeeOffer,
    resolveShopeeHunterSettings,
    type StoredAffiliateSettings,
} from "@/modules/affiliate";

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const body = await request.json().catch(() => ({}));
        const sendToTarget = Boolean(body?.sendToTarget);

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const affSettings = ((session.config as any)?.affiliate as StoredAffiliateSettings) || null;
        // Permite testar com os filtros que o usuário acabou de marcar na tela mesmo antes de clicar em Salvar
        const effectiveHunter = body?.hunterOverride
            ? resolveShopeeHunterSettings({ shopeeHunter: body.hunterOverride })
            : resolveShopeeHunterSettings(affSettings);

        const found = await huntShopeeOffer({
            affiliateSettings: affSettings,
            hunter: effectiveHunter,
        });

        if (!found.offer) {
            return NextResponse.json(
                {
                    status: false,
                    message: found.error || "Nenhuma oferta encontrada com esses filtros.",
                    data: { scannedCount: found.scannedCount },
                },
                { status: 404 }
            );
        }

        const previewText = formatShopeeOfferMessage(found.offer, effectiveHunter.footerText);
        let sentCount = 0;

        if (sendToTarget) {
            const dispatched = await dispatchHuntedOfferToGroups({
                sessionId,
                offer: found.offer,
                hunter: effectiveHunter,
            });
            if (dispatched.error) {
                return NextResponse.json({ status: false, message: dispatched.error }, { status: 400 });
            }
            sentCount = dispatched.sentCount;
        }

        return NextResponse.json({
            status: true,
            data: {
                offer: found.offer,
                previewText,
                scannedCount: found.scannedCount,
                sentCount,
            },
        });
    } catch (err: any) {
        console.error("POST hunter-run error:", err);
        return NextResponse.json(
            { status: false, message: err?.message || "Erro ao buscar oferta na Shopee" },
            { status: 500 }
        );
    }
}
