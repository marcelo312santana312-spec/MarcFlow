import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto-secrets";
import { logger } from "@/lib/logger";
import {
    exchangeGoogleDriveCode,
    verifyGoogleDriveOAuthState,
} from "@/modules/google-drive/uploader";

export async function GET(request: NextRequest) {
    const baseUrl = (
        process.env.NEXTAUTH_URL ||
        process.env.BASE_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        request.nextUrl.origin
    ).replace(/\/+$/, "");

    const errorParam = request.nextUrl.searchParams.get("error");
    if (errorParam) {
        return NextResponse.redirect(`${baseUrl}/dashboard/ai-studio?drive=cancelled`);
    }

    const code = request.nextUrl.searchParams.get("code") || "";
    const state = request.nextUrl.searchParams.get("state") || "";
    const verified = verifyGoogleDriveOAuthState(state);

    if (!code || !verified) {
        return NextResponse.redirect(`${baseUrl}/dashboard/ai-studio?drive=invalid_state`);
    }

    try {
        const tokens = await exchangeGoogleDriveCode(code);
        const session = await prisma.session.findUnique({
            where: { sessionId: verified.sessionId },
            select: { id: true, config: true },
        });
        if (!session) {
            return NextResponse.redirect(`${baseUrl}/dashboard/ai-studio?drive=session_not_found`);
        }

        const currentConfig =
            session.config && typeof session.config === "object"
                ? { ...(session.config as Record<string, any>) }
                : {};
        const prevDrive = currentConfig.googleDrive || {};

        currentConfig.googleDrive = {
            ...prevDrive,
            connected: true,
            accountEmail: tokens.accountEmail || prevDrive.accountEmail || null,
            accountName: tokens.accountName || prevDrive.accountName || null,
            accessTokenEnc: encryptSecret(tokens.accessToken),
            refreshTokenEnc: tokens.refreshToken
                ? encryptSecret(tokens.refreshToken)
                : prevDrive.refreshTokenEnc || null,
            expiresAt: tokens.expiresAt,
            connectedAt: new Date().toISOString(),
        };

        await prisma.session.update({
            where: { id: session.id },
            data: { config: currentConfig },
        });

        logger.success(
            "GoogleDrive",
            `[${verified.sessionId}] Google Drive conectado (${tokens.accountEmail || "conta Google"})`
        );
        return NextResponse.redirect(`${baseUrl}/dashboard/ai-studio?drive=connected`);
    } catch (err: any) {
        logger.error("GoogleDrive", "Erro no callback OAuth:", err?.message || err);
        return NextResponse.redirect(`${baseUrl}/dashboard/ai-studio?drive=error`);
    }
}
