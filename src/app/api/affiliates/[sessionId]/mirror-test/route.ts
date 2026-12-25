import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { waManager } from "@/modules/whatsapp/manager";
import {
    convertOfferTextLinks,
    fetchProductImageBuffer,
    resolveGroupMirrorSettings,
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
        const mirror = resolveGroupMirrorSettings(affSettings);

        if (mirror.sourceGroupJids.length === 0) {
            return NextResponse.json(
                { status: false, message: "Salve pelo menos 1 grupo de origem antes de testar." },
                { status: 400 }
            );
        }

        // Busca as últimas 15 mensagens com links nos grupos de origem
        const candidates = await prisma.message.findMany({
            where: {
                sessionId: session.id,
                remoteJid: { in: mirror.sourceGroupJids },
                content: { contains: "http" },
            },
            orderBy: { timestamp: "desc" },
            take: 15,
            select: { id: true, remoteJid: true, content: true, timestamp: true },
        });

        if (candidates.length === 0) {
            return NextResponse.json(
                { status: false, message: "Nenhuma mensagem com link encontrada recentemente nos grupos de origem." },
                { status: 404 }
            );
        }

        // Tenta da mais recente até achar uma com conversão válida (ou devolve o diagnóstico da mais recente)
        let chosenMsg = candidates[0];
        let bestConv = await convertOfferTextLinks({
            text: chosenMsg.content || "",
            affiliateSettings: affSettings,
        });

        if (bestConv.converted.length === 0 && candidates.length > 1) {
            for (const c of candidates.slice(1, 6)) {
                const attempt = await convertOfferTextLinks({
                    text: c.content || "",
                    affiliateSettings: affSettings,
                });
                if (attempt.converted.length > 0) {
                    chosenMsg = c;
                    bestConv = attempt;
                    break;
                }
            }
        }

        let finalText = bestConv.updatedText;
        if (bestConv.converted.length > 0 && mirror.footerText.trim()) {
            finalText = `${finalText.trim()}\n\n${mirror.footerText.trim()}`;
        }

        const productImageUrl = bestConv.converted.find((c) => c.imageUrl)?.imageUrl || null;

        let sentCount = 0;
        if (sendToTarget && bestConv.converted.length > 0) {
            if (mirror.targetGroupJids.length === 0) {
                return NextResponse.json(
                    { status: false, message: "Selecione e salve pelo menos 1 grupo de destino." },
                    { status: 400 }
                );
            }
            const sock = waManager.getInstance(sessionId)?.socket;
            if (!sock) {
                return NextResponse.json(
                    { status: false, message: "Sessão do WhatsApp não está conectada no momento." },
                    { status: 400 }
                );
            }
            const imgBuffer = productImageUrl ? await fetchProductImageBuffer(productImageUrl) : null;
            for (const targetJid of mirror.targetGroupJids) {
                if (imgBuffer) {
                    await sock.sendMessage(targetJid, { image: imgBuffer, caption: finalText });
                } else {
                    await sock.sendMessage(targetJid, { text: finalText });
                }
                sentCount += 1;
            }
        }

        return NextResponse.json({
            status: true,
            data: {
                sourceGroupJid: chosenMsg.remoteJid,
                originalTimestamp: chosenMsg.timestamp,
                originalText: chosenMsg.content || "",
                convertedText: finalText,
                convertedLinks: bestConv.converted,
                productImageUrl,
                diagnostics: bestConv.diagnostics,
                sentCount,
            },
        });
    } catch (err: any) {
        console.error("POST mirror-test error:", err);
        return NextResponse.json(
            { status: false, message: err?.message || "Erro ao testar Captador de Ofertas" },
            { status: 500 }
        );
    }
}
