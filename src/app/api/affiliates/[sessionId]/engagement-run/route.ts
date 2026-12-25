import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import {
    postChampionOfferToStatus,
    resolveGroupEngagementSettings,
    sendWeeklyOfferPoll,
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
        const action = String(body?.action || "");

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { config: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const aff = ((session.config as any)?.affiliate as StoredAffiliateSettings) || null;
        const mergedAff: StoredAffiliateSettings = body?.engagementOverride
            ? { ...(aff || {}), groupEngagement: body.engagementOverride }
            : aff || {};
        const engagement = resolveGroupEngagementSettings(mergedAff);

        if (action === "poll") {
            const res = await sendWeeklyOfferPoll({
                sessionId,
                engagement,
                affiliateSettings: mergedAff,
            });
            if (res.error) {
                return NextResponse.json({ status: false, message: res.error }, { status: 400 });
            }
            return NextResponse.json({
                status: true,
                message: `Enquete enviada com sucesso para ${res.sentCount} grupo(s)!`,
                sentCount: res.sentCount,
            });
        }

        if (action === "status") {
            const res = await postChampionOfferToStatus({
                sessionId,
                engagement,
            });
            if (!res.queued) {
                return NextResponse.json({ status: false, message: res.error || "Não foi possível postar no Status." }, { status: 400 });
            }
            return NextResponse.json({
                status: true,
                message: `Oferta Campeã "${res.offerTitle}" enviada para o seu Status do WhatsApp!`,
                offerTitle: res.offerTitle,
            });
        }

        return NextResponse.json({ status: false, message: "Ação inválida (use 'poll' ou 'status')" }, { status: 400 });
    } catch (error: any) {
        console.error("[Affiliate Engagement Run] Error:", error);
        return NextResponse.json(
            { status: false, message: error?.message || "Erro ao executar ação de engajamento" },
            { status: 500 }
        );
    }
}
