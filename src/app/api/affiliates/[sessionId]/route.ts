import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { encryptSecret, maskSecretValue } from "@/lib/crypto-secrets";
import { waManager } from "@/modules/whatsapp/manager";
import { ensureAffiliateSocketBound } from "@/modules/whatsapp/store/autoreply";
import {
    getGroupMirrorRuntimeStats,
    getMlHunterRuntimeStats,
    getPlatformIntegrationStatus,
    getShopeeHunterRuntimeStats,
    IdempotencyStore,
    processIncomingAffiliateMessage,
    resolveAffiliateEnv,
    resolveAffiliateTemplates,
    resolveGroupEngagementSettings,
    resolveGroupMirrorSettings,
    resolveMlHunterSettings,
    resolveShopeeHunterSettings,
    sanitizePortalSlug,
    StoredAffiliateSettings,
} from "@/modules/affiliate";

function maskSecret(secret?: string | null): string {
    return maskSecretValue(secret);
}

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, config: true },
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const stored = ((session.config as any)?.affiliate as StoredAffiliateSettings) || {};
        const effectiveEnv = resolveAffiliateEnv(stored, process.env);
        const templates = resolveAffiliateTemplates(stored);

        const shopeeStatus = getPlatformIntegrationStatus("shopee", effectiveEnv);
        const mlStatus = getPlatformIntegrationStatus("mercadolivre", effectiveEnv);

        const shopeeSecretVal = effectiveEnv.SHOPEE_AFFILIATE_SECRET || "";
        const mlTokenVal = effectiveEnv.MERCADOLIVRE_AFFILIATE_TOKEN || "";

        const autoReplyEnabled =
            stored.enabled !== undefined
                ? stored.enabled
                : effectiveEnv.AFFILIATE_AUTO_REPLY_ENABLED !== "false";

        // Parâmetros de filtro para busca e paginação de links gerados
        const searchParams = request.nextUrl.searchParams;
        const startDate = searchParams.get("startDate");
        const endDate = searchParams.get("endDate");
        const platform = searchParams.get("platform");
        const status = searchParams.get("status");
        const search = searchParams.get("search");
        const limitParam = searchParams.get("limit");
        const limit = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 50, 1), 500) : 100;

        const whereConversions: any = { sessionId };
        if (platform && platform !== "all") {
            whereConversions.platform = platform;
        }
        if (status && status !== "all") {
            whereConversions.status = status;
        }
        if (startDate || endDate) {
            whereConversions.createdAt = {};
            if (startDate) {
                const s = new Date(startDate.includes("T") ? startDate : `${startDate}T00:00:00`);
                if (!isNaN(s.getTime())) {
                    whereConversions.createdAt.gte = s;
                }
            }
            if (endDate) {
                const e = new Date(endDate.includes("T") ? endDate : `${endDate}T23:59:59.999`);
                if (!isNaN(e.getTime())) {
                    whereConversions.createdAt.lte = e;
                }
            }
        }
        if (search && search.trim()) {
            const q = search.trim();
            whereConversions.OR = [
                { originalUrl: { contains: q } },
                { affiliateUrl: { contains: q } },
                { productId: { contains: q } },
                { senderJid: { contains: q } },
            ];
        }

        const [totalConversions, shopeeCount, mlCount, recentList, filteredCount, portal] = await Promise.all([
            prisma.affiliateConversion.count({ where: { sessionId } }),
            prisma.affiliateConversion.count({ where: { sessionId, platform: "shopee", status: "success" } }),
            prisma.affiliateConversion.count({ where: { sessionId, platform: "mercadolivre", status: "success" } }),
            prisma.affiliateConversion.findMany({
                where: whereConversions,
                orderBy: { createdAt: "desc" },
                take: limit,
            }),
            prisma.affiliateConversion.count({ where: whereConversions }),
            prisma.affiliatePortal.findUnique({ where: { sessionId } }),
        ]);

        return NextResponse.json({
            status: true,
            data: {
                stats: {
                    total: totalConversions,
                    shopee: shopeeCount,
                    mercadolivre: mlCount,
                    recent: recentList,
                    filteredTotal: filteredCount,
                },
                enabled: autoReplyEnabled,
                portal: portal
                    ? {
                          id: portal.id,
                          slug: portal.slug,
                          title: portal.title,
                          subtitle: portal.subtitle || "",
                          themeColor: portal.themeColor,
                          accessPin: portal.accessPin || "",
                          rateLimitPerMin: portal.rateLimitPerMin,
                          isActive: portal.isActive,
                      }
                    : null,
                shopee: {
                    enabled: stored.shopee?.enabled ?? effectiveEnv.SHOPEE_AFFILIATE_ENABLED !== "false",
                    appId: effectiveEnv.SHOPEE_AFFILIATE_APP_ID || "",
                    hasSecret: Boolean(shopeeSecretVal.trim()),
                    secretPreview: maskSecret(shopeeSecretVal),
                    apiUrl:
                        effectiveEnv.SHOPEE_AFFILIATE_API_URL ||
                        "https://open-api.affiliate.shopee.com.br/graphql",
                    configured: shopeeStatus.configured,
                },
                mercadolivre: {
                    enabled:
                        stored.mercadolivre?.enabled ??
                        effectiveEnv.MERCADOLIVRE_AFFILIATE_ENABLED !== "false",
                    apiUrl:
                        effectiveEnv.MERCADOLIVRE_AFFILIATE_API_URL ||
                        "http://localhost:5678/webhook/meli-affiliate",
                    tag: effectiveEnv.MERCADOLIVRE_AFFILIATE_TAG || "venddor17",
                    hasToken: Boolean(mlTokenVal.trim()),
                    tokenPreview: maskSecret(mlTokenVal),
                    configured: mlStatus.configured,
                    clientId: stored.mercadolivre?.clientId || "",
                    hasClientSecret: Boolean(stored.mercadolivre?.clientSecret),
                    clientSecretPreview: maskSecret(stored.mercadolivre?.clientSecret),
                },
                templates,
                groupMirror: resolveGroupMirrorSettings(stored),
                groupMirrorStats: getGroupMirrorRuntimeStats(sessionId),
                shopeeHunter: resolveShopeeHunterSettings(stored),
                shopeeHunterStats: getShopeeHunterRuntimeStats(sessionId),
                mlHunter: resolveMlHunterSettings(stored),
                mlHunterStats: getMlHunterRuntimeStats(sessionId),
                groupEngagement: resolveGroupEngagementSettings(stored),
            },
        });
    } catch (err: any) {
        console.error("GET affiliate error:", err);
        return NextResponse.json(
            { status: false, message: "Erro ao carregar configurações de afiliados" },
            { status: 500 }
        );
    }
}

export async function PUT(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, config: true },
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const body = await request.json();
        const currentConfig = ((session.config as any) || {}) as Record<string, any>;
        const prevAffiliate = (currentConfig.affiliate || {}) as StoredAffiliateSettings;

        const newShopeeSecret =
            typeof body.shopee?.secret === "string" && body.shopee.secret.trim() !== ""
                ? encryptSecret(body.shopee.secret.trim()) || undefined
                : prevAffiliate.shopee?.secret
                  ? encryptSecret(prevAffiliate.shopee.secret) || undefined
                  : undefined;

        const newMlToken =
            typeof body.mercadolivre?.token === "string" && body.mercadolivre.token.trim() !== ""
                ? encryptSecret(body.mercadolivre.token.trim()) || undefined
                : prevAffiliate.mercadolivre?.token
                  ? encryptSecret(prevAffiliate.mercadolivre.token) || undefined
                  : undefined;

        const newMlClientSecret =
            typeof body.mercadolivre?.clientSecret === "string" && body.mercadolivre.clientSecret.trim() !== ""
                ? encryptSecret(body.mercadolivre.clientSecret.trim()) || undefined
                : prevAffiliate.mercadolivre?.clientSecret
                  ? encryptSecret(prevAffiliate.mercadolivre.clientSecret) || undefined
                  : undefined;

        const updatedAffiliate: StoredAffiliateSettings = {
            enabled: body.enabled !== undefined ? Boolean(body.enabled) : prevAffiliate.enabled ?? true,
            shopee: {
                enabled:
                    body.shopee?.enabled !== undefined
                        ? Boolean(body.shopee.enabled)
                        : prevAffiliate.shopee?.enabled ?? true,
                appId:
                    typeof body.shopee?.appId === "string"
                        ? body.shopee.appId.trim()
                        : prevAffiliate.shopee?.appId,
                secret: newShopeeSecret,
                apiUrl:
                    typeof body.shopee?.apiUrl === "string" && body.shopee.apiUrl.trim()
                        ? body.shopee.apiUrl.trim()
                        : prevAffiliate.shopee?.apiUrl ||
                          "https://open-api.affiliate.shopee.com.br/graphql",
            },
            mercadolivre: {
                enabled:
                    body.mercadolivre?.enabled !== undefined
                        ? Boolean(body.mercadolivre.enabled)
                        : prevAffiliate.mercadolivre?.enabled ?? true,
                apiUrl:
                    typeof body.mercadolivre?.apiUrl === "string"
                        ? body.mercadolivre.apiUrl.trim()
                        : prevAffiliate.mercadolivre?.apiUrl,
                tag:
                    typeof body.mercadolivre?.tag === "string" && body.mercadolivre.tag.trim()
                        ? body.mercadolivre.tag.trim()
                        : prevAffiliate.mercadolivre?.tag || "venddor17",
                token: newMlToken,
                clientId:
                    typeof body.mercadolivre?.clientId === "string"
                        ? body.mercadolivre.clientId.trim()
                        : prevAffiliate.mercadolivre?.clientId,
                clientSecret: newMlClientSecret,
            },
            templates: {
                ...resolveAffiliateTemplates(prevAffiliate),
                ...(body.templates || {}),
            },
            groupMirror:
                body.groupMirror && typeof body.groupMirror === "object"
                    ? resolveGroupMirrorSettings({ groupMirror: body.groupMirror })
                    : prevAffiliate.groupMirror,
            shopeeHunter:
                body.shopeeHunter && typeof body.shopeeHunter === "object"
                    ? resolveShopeeHunterSettings({ shopeeHunter: body.shopeeHunter })
                    : prevAffiliate.shopeeHunter,
            mlHunter:
                body.mlHunter && typeof body.mlHunter === "object"
                    ? resolveMlHunterSettings({ mlHunter: body.mlHunter })
                    : prevAffiliate.mlHunter,
            groupEngagement:
                body.groupEngagement && typeof body.groupEngagement === "object"
                    ? resolveGroupEngagementSettings({ groupEngagement: body.groupEngagement })
                    : prevAffiliate.groupEngagement,
        };

        const updatedConfig = {
            ...currentConfig,
            affiliate: updatedAffiliate,
        };

        await prisma.session.update({
            where: { sessionId },
            data: { config: updatedConfig as any },
        });

        // Atualiza configurações do Site Público de Conversão se enviado no payload
        if (body.portal && typeof body.portal === "object") {
            const desiredSlug = sanitizePortalSlug(body.portal.slug || `ofertas-${sessionId}`);
            if (!desiredSlug || desiredSlug.length < 3) {
                return NextResponse.json(
                    { status: false, message: "O endereço (slug) do site público deve ter pelo menos 3 caracteres." },
                    { status: 400 }
                );
            }
            const conflict = await prisma.affiliatePortal.findFirst({
                where: {
                    slug: desiredSlug,
                    sessionId: { not: sessionId },
                },
                select: { id: true },
            });
            if (conflict) {
                return NextResponse.json(
                    { status: false, message: `O endereço "/a/${desiredSlug}" já está em uso por outra conta.` },
                    { status: 409 }
                );
            }

            const sessionOwner = await prisma.session.findUnique({
                where: { sessionId },
                select: { userId: true },
            });

            await prisma.affiliatePortal.upsert({
                where: { sessionId },
                create: {
                    sessionId,
                    userId: sessionOwner?.userId || user.id,
                    slug: desiredSlug,
                    title: String(body.portal.title || "Conversor Seguro de Ofertas").trim().slice(0, 80),
                    subtitle: body.portal.subtitle ? String(body.portal.subtitle).trim().slice(0, 300) : null,
                    themeColor: String(body.portal.themeColor || "#10b981"),
                    accessPin: body.portal.accessPin ? String(body.portal.accessPin).trim().slice(0, 24) : null,
                    rateLimitPerMin: Math.min(60, Math.max(3, Number(body.portal.rateLimitPerMin || 12))),
                    isActive: body.portal.isActive !== false,
                },
                update: {
                    slug: desiredSlug,
                    title: String(body.portal.title || "Conversor Seguro de Ofertas").trim().slice(0, 80),
                    subtitle: body.portal.subtitle ? String(body.portal.subtitle).trim().slice(0, 300) : null,
                    themeColor: String(body.portal.themeColor || "#10b981"),
                    accessPin: body.portal.accessPin ? String(body.portal.accessPin).trim().slice(0, 24) : null,
                    rateLimitPerMin: Math.min(60, Math.max(3, Number(body.portal.rateLimitPerMin || 12))),
                    isActive: body.portal.isActive !== false,
                },
            });
        }

        // Garante que o listener de tempo real está vinculado se a sessão estiver ativa
        const instance = waManager.getInstance(sessionId);
        if (instance) {
            instance.config = updatedConfig;
            if (instance.socket) {
                ensureAffiliateSocketBound(instance.socket, sessionId);
            }
        }

        return NextResponse.json({
            status: true,
            message: "Configurações de afiliados salvas com sucesso!",
        });
    } catch {
        return NextResponse.json(
            { status: false, message: "Erro ao salvar configurações de afiliados" },
            { status: 500 }
        );
    }
}

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, config: true },
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const body = await request.json();
        const testText = String(body.testText || "").trim();
        if (!testText) {
            return NextResponse.json(
                { status: false, message: "Informe uma mensagem ou link para testar." },
                { status: 400 }
            );
        }

        const stored = ((session.config as any)?.affiliate as StoredAffiliateSettings) || null;
        const result = await processIncomingAffiliateMessage(
            {
                sessionId,
                messageId: `sim-${Date.now()}`,
                remoteJid: "5511999999999@s.whatsapp.net",
                fromMe: false,
                isGroup: false,
                text: testText,
            },
            {
                settings: stored,
                idempotencyStore: new IdempotencyStore(),
            }
        );

        return NextResponse.json({
            status: true,
            data: result,
        });
    } catch {
        return NextResponse.json(
            { status: false, message: "Erro ao executar teste de conversão" },
            { status: 500 }
        );
    }
}
