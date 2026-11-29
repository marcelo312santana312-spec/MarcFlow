import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { processInstagramIncomingEvent } from "@/modules/instagram/automation";

function getVerifyToken(): string {
    return (
        process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN ||
        process.env.WEBHOOK_VERIFY_TOKEN ||
        "marcflow_ig_verify"
    ).trim();
}

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
    const appSecret = (process.env.INSTAGRAM_APP_SECRET || "").trim();
    if (!appSecret) return true; // If secret is not configured in dev, allow test; in prod INSTAGRAM_APP_SECRET is set
    if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;

    const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
    const provided = signatureHeader.slice(7).trim();
    if (expected.length !== provided.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("hub.mode");
    const token = searchParams.get("hub.verify_token");
    const challenge = searchParams.get("hub.challenge");

    if (mode === "subscribe" && token && token === getVerifyToken()) {
        return new NextResponse(challenge || "", { status: 200 });
    }
    return NextResponse.json({ status: false, message: "Verify token inválido" }, { status: 403 });
}

export async function POST(req: NextRequest) {
    try {
        const rawBody = await req.text();
        const sig = req.headers.get("x-hub-signature-256");
        if (!verifyMetaSignature(rawBody, sig)) {
            return NextResponse.json({ status: false, message: "Assinatura inválida" }, { status: 401 });
        }

        const payload = JSON.parse(rawBody);
        const entries = Array.isArray(payload?.entry) ? payload.entry : [];

        for (const entry of entries) {
            const igUserId = String(entry?.id || "").trim();
            if (!igUserId) continue;

            // 1. Comentários (entry.changes)
            const changes = Array.isArray(entry?.changes) ? entry.changes : [];
            for (const change of changes) {
                if (change?.field === "comments" && change?.value?.id) {
                    const val = change.value;
                    await processInstagramIncomingEvent({
                        igUserId,
                        eventType: "COMMENT",
                        externalEventId: String(val.id),
                        senderId: val.from?.id ? String(val.from.id) : null,
                        senderUsername: val.from?.username ? String(val.from.username) : null,
                        text: String(val.text || ""),
                        mediaId: val.media?.id ? String(val.media.id) : null,
                    });
                }
            }

            // 2. Mensagens no Direct (entry.messaging)
            const messaging = Array.isArray(entry?.messaging) ? entry.messaging : [];
            for (const evt of messaging) {
                if (evt?.message?.is_echo) continue;
                const msgText = evt?.message?.text;
                const msgId = evt?.message?.mid;
                const senderId = evt?.sender?.id;
                if (msgText && msgId && senderId) {
                    await processInstagramIncomingEvent({
                        igUserId,
                        eventType: "DM",
                        externalEventId: String(msgId),
                        senderId: String(senderId),
                        text: String(msgText),
                    });
                }
            }
        }

        return NextResponse.json({ status: true });
    } catch (error) {
        console.error("POST /api/instagram/webhook error:", error);
        return NextResponse.json({ status: false }, { status: 500 });
    }
}
