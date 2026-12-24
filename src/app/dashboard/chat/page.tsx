import { auth } from "@/lib/auth";
import { ChatInterface } from "@/components/chat/chat-interface";
import { ChatLayoutClient } from "@/components/chat/chat-layout-client";
import { cookies } from "next/headers";
import { canAccessSession } from "@/lib/api-auth";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { chatJidFromPath } from "@/lib/jid-utils";

export default async function ChatPage({
    searchParams,
}: {
    searchParams?: Promise<{ jid?: string; sessionId?: string }>;
}) {
    const session = await auth();
    console.log("ChatPage Session (Role debug):", session?.user?.role);

    if (!session?.user?.id) return <div>Não autorizado</div>;

    const resolvedQuery = searchParams ? await searchParams : {};
    const cookieStore = await cookies();
    const sessionId = resolvedQuery.sessionId?.trim() || cookieStore.get("sessionId")?.value;
    let validSessionId: string | null = null;

    if (sessionId) {
        // Validate access
        const hasAccess = await canAccessSession(session.user.id, session.user.role, sessionId);
        if (hasAccess) {
            validSessionId = sessionId;
        }
    }

    if (!validSessionId) {
        return (
            <SessionGuard>
                <ChatInterface sessionId={null} />
            </SessionGuard>
        );
    }

    const initialJid = resolvedQuery.jid ? chatJidFromPath(resolvedQuery.jid) : undefined;

    return (
        <div className="-m-3 h-[calc(100dvh-4rem)] sm:m-0 sm:h-[calc(100vh-6rem)]">
            <ChatLayoutClient
                key={`${validSessionId}-${initialJid || "list"}`}
                sessionId={validSessionId}
                initialJid={initialJid}
            />
        </div>
    );
}
