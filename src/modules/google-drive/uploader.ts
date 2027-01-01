import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { decryptNullableSecret, encryptSecret } from "@/lib/crypto-secrets";
import { logger } from "@/lib/logger";

export interface StoredGoogleDriveConfig {
    connected: boolean;
    accountEmail?: string | null;
    accountName?: string | null;
    folderUrl?: string | null;
    folderId?: string | null;
    accessTokenEnc?: string | null;
    refreshTokenEnc?: string | null;
    expiresAt?: number | null;
    connectedAt?: string | null;
}

export interface PublicGoogleDriveStatus {
    connected: boolean;
    accountEmail: string | null;
    accountName: string | null;
    folderUrl: string | null;
    folderId: string | null;
    googleOAuthReady: boolean;
    redirectUri: string;
}

export function getGoogleDriveRedirectUri(): string {
    const base = (
        process.env.NEXTAUTH_URL ||
        process.env.BASE_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        "https://marcflow.marctech.me"
    ).replace(/\/+$/, "");
    return `${base}/api/google-drive/callback`;
}

export function isGoogleDriveOAuthConfigured(): boolean {
    return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

/**
 * Extrai o ID da pasta de qualquer link do Google Drive ou aceita o ID direto.
 */
export function parseGoogleDriveFolderId(raw: string | null | undefined): string | null {
    const text = String(raw || "").trim();
    if (!text) return null;

    const folderMatch = text.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    if (folderMatch?.[1]) return folderMatch[1];

    const idParamMatch = text.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (idParamMatch?.[1]) return idParamMatch[1];

    if (/^[a-zA-Z0-9_-]{15,80}$/.test(text)) return text;
    return null;
}

function signStatePayload(payload: string): string {
    const secret = process.env.AUTH_SECRET || "marcflow-drive-state";
    return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createGoogleDriveOAuthState(data: { sessionId: string; userId: string }): string {
    const payload = Buffer.from(
        JSON.stringify({ sessionId: data.sessionId, userId: data.userId, ts: Date.now() }),
        "utf8"
    ).toString("base64url");
    const sig = signStatePayload(payload);
    return `${payload}.${sig}`;
}

export function verifyGoogleDriveOAuthState(
    state: string
): { sessionId: string; userId: string } | null {
    const [payload, sig] = String(state || "").split(".");
    if (!payload || !sig) return null;
    const expected = signStatePayload(payload);
    try {
        if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
        const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        if (!parsed?.sessionId || !parsed?.userId) return null;
        if (Date.now() - Number(parsed.ts || 0) > 20 * 60_000) return null; // expira em 20 min
        return { sessionId: String(parsed.sessionId), userId: String(parsed.userId) };
    } catch {
        return null;
    }
}

export function buildGoogleDriveAuthUrl(state: string): string {
    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const redirectUri = getGoogleDriveRedirectUri();
    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "https://www.googleapis.com/auth/drive.file",
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
        state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleDriveCode(code: string): Promise<{
    accessToken: string;
    refreshToken: string | null;
    expiresAt: number;
    accountEmail: string | null;
    accountName: string | null;
}> {
    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
    const redirectUri = getGoogleDriveRedirectUri();

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
        }),
        signal: AbortSignal.timeout(15_000),
    });

    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.access_token) {
        throw new Error(tokenJson?.error_description || tokenJson?.error || "Falha ao trocar código OAuth no Google.");
    }

    const accessToken = String(tokenJson.access_token);
    const refreshToken = tokenJson.refresh_token ? String(tokenJson.refresh_token) : null;
    const expiresInSec = Number(tokenJson.expires_in || 3500);
    const expiresAt = Date.now() + Math.max(60, expiresInSec - 120) * 1000;

    // Busca email/nome do usuário no Drive (drive.file permite /drive/v3/about?fields=user)
    let accountEmail: string | null = null;
    let accountName: string | null = null;
    try {
        const aboutRes = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)", {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(10_000),
        });
        if (aboutRes.ok) {
            const about: any = await aboutRes.json();
            accountEmail = about?.user?.emailAddress || null;
            accountName = about?.user?.displayName || null;
        }
    } catch {
        // não bloqueia
    }

    return { accessToken, refreshToken, expiresAt, accountEmail, accountName };
}

async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number }> {
    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
    const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken,
            grant_type: "refresh_token",
        }),
        signal: AbortSignal.timeout(15_000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json?.access_token) {
        throw new Error(json?.error_description || json?.error || "Falha ao renovar token do Google Drive.");
    }
    const expiresInSec = Number(json.expires_in || 3500);
    return {
        accessToken: String(json.access_token),
        expiresAt: Date.now() + Math.max(60, expiresInSec - 120) * 1000,
    };
}

export function extractPublicDriveStatus(sessionConfig: any): PublicGoogleDriveStatus {
    const cfg = (sessionConfig?.googleDrive || {}) as StoredGoogleDriveConfig;
    const connected = Boolean(cfg.connected && (cfg.refreshTokenEnc || cfg.accessTokenEnc));
    return {
        connected,
        accountEmail: cfg.accountEmail || null,
        accountName: cfg.accountName || null,
        folderUrl: cfg.folderUrl || null,
        folderId: cfg.folderId || null,
        googleOAuthReady: isGoogleDriveOAuthConfigured(),
        redirectUri: getGoogleDriveRedirectUri(),
    };
}

async function getValidAccessTokenForSession(sessionId: string): Promise<{
    accessToken: string;
    folderId: string | null;
    dbId: string;
} | null> {
    const session = await prisma.session.findUnique({
        where: { sessionId },
        select: { id: true, config: true },
    });
    if (!session) return null;

    const fullConfig =
        session.config && typeof session.config === "object"
            ? { ...(session.config as Record<string, any>) }
            : {};
    const cfg = (fullConfig.googleDrive || {}) as StoredGoogleDriveConfig;
    if (!cfg.connected) return null;

    let accessToken = decryptNullableSecret(cfg.accessTokenEnc) || null;
    const refreshToken = decryptNullableSecret(cfg.refreshTokenEnc) || null;
    const expiresAt = Number(cfg.expiresAt || 0);

    if (!accessToken || Date.now() >= expiresAt) {
        if (!refreshToken) return null;
        const refreshed = await refreshAccessToken(refreshToken);
        accessToken = refreshed.accessToken;
        fullConfig.googleDrive = {
            ...cfg,
            accessTokenEnc: encryptSecret(accessToken),
            expiresAt: refreshed.expiresAt,
        };
        await prisma.session
            .update({ where: { id: session.id }, data: { config: fullConfig } })
            .catch(() => {});
    }

    return {
        accessToken,
        folderId: cfg.folderId || parseGoogleDriveFolderId(cfg.folderUrl) || null,
        dbId: session.id,
    };
}

async function multipartUploadToDrive(opts: {
    accessToken: string;
    filename: string;
    mimeType: string;
    buffer: Buffer;
    folderId?: string | null;
}): Promise<{ id: string; name: string; webViewLink: string; webContentLink: string | null }> {
    const boundary = `mf_drive_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const metadata: Record<string, any> = {
        name: opts.filename,
        mimeType: opts.mimeType,
    };
    if (opts.folderId) {
        metadata.parents = [opts.folderId];
    }

    const head = Buffer.from(
        `--${boundary}\r\n` +
            `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
            `${JSON.stringify(metadata)}\r\n` +
            `--${boundary}\r\n` +
            `Content-Type: ${opts.mimeType}\r\n\r\n`,
        "utf8"
    );
    const tail = Buffer.from(`\r\n--${boundary}--`, "utf8");
    const body = Buffer.concat([head, opts.buffer, tail]);

    const res = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink",
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${opts.accessToken}`,
                "Content-Type": `multipart/related; boundary=${boundary}`,
                "Content-Length": String(body.length),
            },
            body: new Uint8Array(body),
            signal: AbortSignal.timeout(90_000),
        }
    );

    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json?.id) {
        const msg = json?.error?.message || `HTTP ${res.status}`;
        throw new Error(`Upload no Google Drive falhou: ${msg}`);
    }

    return {
        id: String(json.id),
        name: String(json.name || opts.filename),
        webViewLink: String(json.webViewLink || `https://drive.google.com/file/d/${json.id}/view`),
        webContentLink: json.webContentLink ? String(json.webContentLink) : null,
    };
}

/**
 * Faz upload do vídeo MP4 (e opcionalmente um arquivo .txt com legenda/link/preço para a Máquina de Vendas)
 * para a pasta do Google Drive conectada na sessão.
 */
export async function uploadViralVideoToSessionDrive(opts: {
    sessionId: string;
    mp4Buffer: Buffer;
    title: string;
    caption?: string | null;
    productUrl?: string | null;
    priceText?: string | null;
}): Promise<{
    uploaded: boolean;
    fileId?: string;
    webViewLink?: string;
    webContentLink?: string | null;
    error?: string;
}> {
    try {
        const auth = await getValidAccessTokenForSession(opts.sessionId);
        if (!auth) return { uploaded: false };

        const safeSlug =
            (opts.title || "video-viral")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-zA-Z0-9 _-]+/g, "")
                .trim()
                .slice(0, 60) || `video-${Date.now()}`;

        const mp4Name = `${safeSlug}.mp4`;
        let result;
        try {
            result = await multipartUploadToDrive({
                accessToken: auth.accessToken,
                filename: mp4Name,
                mimeType: "video/mp4",
                buffer: opts.mp4Buffer,
                folderId: auth.folderId,
            });
        } catch (folderErr: any) {
            // Se a pasta informada não pertencer ao escopo drive.file ou não existir, sobe na raiz do Drive
            if (auth.folderId) {
                logger.warn(
                    "GoogleDrive",
                    `Pasta ${auth.folderId} recusou upload (${folderErr?.message?.slice(0, 80)}), salvando na raiz do Drive...`
                );
                result = await multipartUploadToDrive({
                    accessToken: auth.accessToken,
                    filename: mp4Name,
                    mimeType: "video/mp4",
                    buffer: opts.mp4Buffer,
                    folderId: null,
                });
            } else {
                throw folderErr;
            }
        }

        // Se tiver link/legenda/preço, salva também o .txt sidecar para sincronizar direto com a Máquina de Vendas!
        const txtLines: string[] = [];
        if (opts.caption) txtLines.push(opts.caption.trim());
        if (opts.priceText) txtLines.push(`PRECO: ${opts.priceText.trim()}`);
        if (opts.productUrl) txtLines.push(`LINK: ${opts.productUrl.trim()}`);
        if (txtLines.length > 0) {
            await multipartUploadToDrive({
                accessToken: auth.accessToken,
                filename: `${safeSlug}.txt`,
                mimeType: "text/plain",
                buffer: Buffer.from(txtLines.join("\n"), "utf8"),
                folderId: auth.folderId,
            }).catch(() => {});
        }

        logger.success("GoogleDrive", `[${opts.sessionId}] Vídeo "${mp4Name}" enviado ao Google Drive (${result.id})`);
        return {
            uploaded: true,
            fileId: result.id,
            webViewLink: result.webViewLink,
            webContentLink: result.webContentLink,
        };
    } catch (err: any) {
        const msg = err?.message || String(err);
        logger.warn("GoogleDrive", `[${opts.sessionId}] Falha ao enviar vídeo ao Drive: ${msg}`);
        return { uploaded: false, error: msg };
    }
}
