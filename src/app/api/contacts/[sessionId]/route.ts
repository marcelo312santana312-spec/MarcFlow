
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { batchResolveToPhoneJid, normalizeJid } from "@/lib/jid-utils";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;
        const { searchParams } = new URL(req.url);
        const page = parseInt(searchParams.get("page") || "1");
        const limitParam = searchParams.get("limit") || "10";
        const isAll = limitParam === "all";
        const limit = isAll ? 0 : parseInt(limitParam) || 10;
        const search = searchParams.get("search") || "";

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        // Resolve sessionId string to database ID (CUID)
        const sessionData = await prisma.session.findUnique({
            where: { sessionId: sessionId },
            select: { id: true }
        });

        if (!sessionData) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        const where: any = {
            sessionId: sessionData.id,
        };

        if (search) {
            where.OR = [
                { name: { contains: search } },
                { notify: { contains: search } },
                { verifiedName: { contains: search } },
                { jid: { contains: search } },
                { remoteJidAlt: { contains: search } }
            ];
        }

        const [contacts, total] = await Promise.all([
            prisma.contact.findMany({
                where,
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit }),
                orderBy: { name: 'asc' },
                include: {
                    _count: {
                        select: { messages: true }
                    }
                }
            }),
            prisma.contact.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Contacts retrieved successfully",
            data: contacts,
            meta: {
                total,
                page: isAll ? 1 : page,
                limit: isAll ? total : limit,
                totalPages: isAll ? 1 : Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error("Error fetching contacts:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error", error: "Internal Server Error" }, { status: 500 });
    }
}

export async function PATCH(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Sem permissão para esta sessão" }, { status: 403 });
        }

        const sessionData = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true },
        });
        if (!sessionData) {
            return NextResponse.json({ status: false, message: "Sessão não encontrada" }, { status: 404 });
        }

        const body = await req.json().catch(() => ({}));
        const rawJid = typeof body?.jid === "string" ? body.jid.trim() : "";
        const cleanName = typeof body?.name === "string" ? body.name.trim() : "";

        if (!rawJid || !cleanName) {
            return NextResponse.json(
                { status: false, message: "Informe o JID e o nome do contato." },
                { status: 400 }
            );
        }

        const canonicalJid = normalizeJid(rawJid) || rawJid;
        const jidCandidates = Array.from(new Set([rawJid, canonicalJid]));

        // Update existing contact matching jid / lid / remoteJidAlt, or upsert canonicalJid
        const existingContacts = await prisma.contact.findMany({
            where: {
                sessionId: sessionData.id,
                OR: [
                    { jid: { in: jidCandidates } },
                    { lid: { in: jidCandidates } },
                    { remoteJidAlt: { in: jidCandidates } },
                ],
            },
            select: { id: true },
        });

        if (existingContacts.length > 0) {
            await prisma.contact.updateMany({
                where: { id: { in: existingContacts.map((c) => c.id) } },
                data: { name: cleanName },
            });
        } else {
            await prisma.contact.upsert({
                where: { sessionId_jid: { sessionId: sessionData.id, jid: canonicalJid } },
                create: {
                    sessionId: sessionData.id,
                    jid: canonicalJid,
                    name: cleanName,
                },
                update: { name: cleanName },
            });
        }

        // Keep CRM Deals and ConversationTickets in sync with the saved contact name
        await Promise.all([
            prisma.deal.updateMany({
                where: {
                    sessionId: sessionData.id,
                    contactJid: { in: jidCandidates },
                },
                data: { contactName: cleanName },
            }),
            prisma.conversationTicket.updateMany({
                where: {
                    sessionId: sessionData.id,
                    contactJid: { in: jidCandidates },
                },
                data: { contactName: cleanName },
            }),
        ]);

        return NextResponse.json({
            status: true,
            message: "Contato salvo com sucesso!",
            data: { jid: canonicalJid, name: cleanName },
        });
    } catch (error) {
        console.error("Error updating contact name:", error);
        return NextResponse.json({ status: false, message: "Erro ao salvar contato" }, { status: 500 });
    }
}
