import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { encryptSecret } from "@/lib/crypto-secrets";
import {
    dispatchHuntedMlOfferToGroups,
    formatMlOfferMessage,
    huntMlOffer,
    resolveMlHunterSettings,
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

        const storedAff = ((session.config as any)?.affiliate as StoredAffiliateSettings) || {};
        // Permite testar com Client ID / Client Secret digitados na tela mesmo antes de salvar
        const effectiveAff: StoredAffiliateSettings = {
            ...storedAff,
            mercadolivre: {
                ...(storedAff.mercadolivre || {}),
                ...(typeof body?.clientId === "string" && body.clientId.trim()
                    ? { clientId: body.clientId.trim() }
                    : {}),
                ...(typeof body?.clientSecret === "string" && body.clientSecret.trim()
                    ? { clientSecret: encryptSecret(body.clientSecret.trim()) || body.clientSecret.trim() }
                    : {}),
            },
        };

        const effectiveHunter = body?.hunterOverride
            ? resolveMlHunterSettings({ mlHunter: body.hunterOverride })
            : resolveMlHunterSettings(effectiveAff);

        const found = await huntMlOffer({
            affiliateSettings: effectiveAff,
            hunter: effectiveHunter,
        });

        if (!found.offer) {
            return NextResponse.json(
                {
                    status: false,
                    message: found.error || "Nenhuma oferta encontrada no Mercado Livre com esses filtros.",
                    data: { scannedCount: found.scannedCount },
                },
                { status: 404 }
            );
        }

        const previewText = formatMlOfferMessage(found.offer, effectiveHunter.footerText);
        let sentCount = 0;

        if (sendToTarget) {
            const dispatched = await dispatchHuntedMlOfferToGroups({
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
        console.error("POST ml-hunter-run error:", err);
        return NextResponse.json(
            { status: false, message: err?.message || "Erro ao buscar oferta no Mercado Livre" },
            { status: 500 }
        );
    }
}
