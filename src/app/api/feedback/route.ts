import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set(["QUESTION", "SUGGESTION", "BUG"]);
const ALLOWED_STATUSES = new Set(["OPEN", "IN_REVIEW", "ANSWERED", "RESOLVED"]);

export async function GET(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado", error: "Unauthorized" },
                { status: 401 }
            );
        }

        const { searchParams } = new URL(request.url);
        const scope = searchParams.get("scope");
        const statusFilter = (searchParams.get("status") || "").toUpperCase();
        const typeFilter = (searchParams.get("type") || "").toUpperCase();
        const query = (searchParams.get("q") || "").trim();

        const adminUser = isAdmin(user.role);
        const isAdminScope = scope === "admin";

        if (isAdminScope && !adminUser) {
            return NextResponse.json(
                { status: false, message: "Acesso restrito ao administrador.", error: "Forbidden" },
                { status: 403 }
            );
        }

        const where: any = isAdminScope ? {} : { userId: user.id };
        if (statusFilter && ALLOWED_STATUSES.has(statusFilter)) {
            where.status = statusFilter;
        }
        if (typeFilter && ALLOWED_TYPES.has(typeFilter)) {
            where.type = typeFilter;
        }
        if (query) {
            where.OR = [
                { subject: { contains: query } },
                { pageUrl: { contains: query } },
                { messages: { some: { content: { contains: query } } } },
                ...(isAdminScope
                    ? [
                          { user: { name: { contains: query } } },
                          { user: { email: { contains: query } } },
                      ]
                    : []),
            ];
        }

        const items = await prisma.userFeedback.findMany({
            where,
            orderBy: { updatedAt: "desc" },
            take: isAdminScope ? 200 : 50,
            include: {
                user: {
                    select: { id: true, name: true, email: true, role: true },
                },
                messages: {
                    orderBy: { createdAt: "desc" },
                    take: 1,
                    select: {
                        id: true,
                        content: true,
                        isAdminReply: true,
                        createdAt: true,
                    },
                },
                _count: {
                    select: { messages: true },
                },
            },
        });

        const formatted = items.map((item) => ({
            id: item.id,
            userId: item.userId,
            user: item.user,
            type: item.type,
            subject: item.subject,
            pageUrl: item.pageUrl,
            status: item.status,
            unreadByAdmin: item.unreadByAdmin,
            unreadByUser: item.unreadByUser,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            messageCount: item._count.messages,
            lastMessage: item.messages[0] || null,
        }));

        if (isAdminScope) {
            const [total, open, inReview, answered, resolved, unreadByAdmin] = await Promise.all([
                prisma.userFeedback.count(),
                prisma.userFeedback.count({ where: { status: "OPEN" } }),
                prisma.userFeedback.count({ where: { status: "IN_REVIEW" } }),
                prisma.userFeedback.count({ where: { status: "ANSWERED" } }),
                prisma.userFeedback.count({ where: { status: "RESOLVED" } }),
                prisma.userFeedback.count({ where: { unreadByAdmin: true } }),
            ]);

            return NextResponse.json({
                status: true,
                data: {
                    items: formatted,
                    stats: { total, open, inReview, answered, resolved, unreadByAdmin },
                    unreadCount: unreadByAdmin,
                },
            });
        }

        const [unreadByUser, adminUnreadCount] = await Promise.all([
            prisma.userFeedback.count({ where: { userId: user.id, unreadByUser: true } }),
            adminUser ? prisma.userFeedback.count({ where: { unreadByAdmin: true } }) : Promise.resolve(0),
        ]);

        return NextResponse.json({
            status: true,
            data: {
                items: formatted,
                unreadCount: unreadByUser,
                adminUnreadCount,
            },
        });
    } catch (error) {
        console.error("GET /api/feedback error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao carregar interações.", error: "Failed to load feedback" },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json(
                { status: false, message: "Não autorizado", error: "Unauthorized" },
                { status: 401 }
            );
        }

        const body = await request.json().catch(() => ({}));
        const rawType = String(body.type || "SUGGESTION").toUpperCase();
        const type = ALLOWED_TYPES.has(rawType) ? rawType : "SUGGESTION";
        const subject = String(body.subject || "").trim().slice(0, 200);
        const content = String(body.message || body.content || "").trim().slice(0, 4000);
        const pageUrl = body.pageUrl ? String(body.pageUrl).trim().slice(0, 500) : null;

        if (subject.length < 3) {
            return NextResponse.json(
                { status: false, message: "Informe um assunto com pelo menos 3 caracteres." },
                { status: 400 }
            );
        }

        if (content.length < 3) {
            return NextResponse.json(
                { status: false, message: "Escreva sua dúvida ou sugestão com pelo menos 3 caracteres." },
                { status: 400 }
            );
        }

        const created = await prisma.userFeedback.create({
            data: {
                userId: user.id,
                type,
                subject,
                pageUrl,
                status: "OPEN",
                unreadByAdmin: true,
                unreadByUser: false,
                messages: {
                    create: {
                        senderId: user.id,
                        isAdminReply: false,
                        content,
                    },
                },
            },
            include: {
                user: { select: { id: true, name: true, email: true, role: true } },
                messages: {
                    include: {
                        sender: { select: { id: true, name: true, email: true, role: true } },
                    },
                },
            },
        });

        return NextResponse.json(
            {
                status: true,
                message: "Mensagem enviada com sucesso!",
                data: created,
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/feedback error:", error);
        return NextResponse.json(
            { status: false, message: "Erro ao enviar mensagem.", error: "Failed to create feedback" },
            { status: 500 }
        );
    }
}
