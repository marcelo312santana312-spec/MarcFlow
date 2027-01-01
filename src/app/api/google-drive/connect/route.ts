import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import {
    buildGoogleDriveAuthUrl,
    createGoogleDriveOAuthState,
    isGoogleDriveOAuthConfigured,
} from "@/modules/google-drive/uploader";

export async function GET(request: NextRequest) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.redirect(new URL("/auth/login", request.url));
    }

    const sessionId = (request.nextUrl.searchParams.get("sessionId") || "").trim();
    if (!sessionId) {
        return NextResponse.json({ error: "sessionId obrigatório." }, { status: 400 });
    }

    const allowed = await canAccessSession(user.id, user.role, sessionId);
    if (!allowed) {
        return NextResponse.json({ error: "Sem permissão para esta sessão." }, { status: 403 });
    }

    if (!isGoogleDriveOAuthConfigured()) {
        return NextResponse.redirect(new URL("/dashboard/ai-studio?drive=not_configured", request.url));
    }

    const state = createGoogleDriveOAuthState({ sessionId, userId: user.id });
    const authUrl = buildGoogleDriveAuthUrl(state);
    return NextResponse.redirect(authUrl);
}
