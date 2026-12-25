"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, QrCode, RefreshCw, X } from "lucide-react";
import { useSession } from "@/components/dashboard/session-provider";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function SessionSyncBanner() {
    const { sessions, sessionId } = useSession();
    const [dismissedIds, setDismissedIds] = useState<string[]>([]);
    const [reconnecting, setReconnecting] = useState(false);

    // Prioriza a sessão ativa se estiver com recebimento travado; caso contrário, qualquer sessão conectada com alerta
    const staleSessions = sessions.filter(
        (s) => s.status === "CONNECTED" && s.syncHealth?.state === "STALE_INBOUND" && !dismissedIds.includes(s.sessionId)
    );

    const activeStale = staleSessions.find((s) => s.sessionId === sessionId) || staleSessions[0];
    if (!activeStale || !activeStale.syncHealth) return null;

    const handleReconnect = async () => {
        setReconnecting(true);
        try {
            const res = await fetch(`/api/sessions/${encodeURIComponent(activeStale.sessionId)}/restart`, {
                method: "POST",
            });
            if (!res.ok) throw new Error();
            toast.success(`Sessão "${activeStale.name || activeStale.sessionId}" reconectando...`);
        } catch {
            toast.error("Não foi possível reconectar agora. Tente trocar o QR Code.");
        } finally {
            setReconnecting(false);
        }
    };

    return (
        <div className="border-b border-amber-500/40 bg-amber-500/12 px-4 py-2.5 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="mx-auto flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-start gap-2.5 text-xs sm:text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div className="min-w-0 leading-snug">
                        <span className="font-semibold">
                            Atenção no sincronismo ({activeStale.name || activeStale.sessionId}):
                        </span>{" "}
                        <span>{activeStale.syncHealth.reason}</span>
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={reconnecting}
                        onClick={() => void handleReconnect()}
                        className="h-7 gap-1.5 border-amber-600/40 bg-background/80 px-2.5 text-xs"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? "animate-spin" : ""}`} />
                        Reconectar
                    </Button>
                    <Button
                        asChild
                        size="sm"
                        className="h-7 gap-1.5 bg-amber-600 px-3 text-xs text-white hover:bg-amber-700"
                    >
                        <Link href={`/dashboard/sessions/${activeStale.sessionId}`}>
                            <QrCode className="h-3.5 w-3.5" />
                            Trocar QR Code
                        </Link>
                    </Button>
                    <button
                        type="button"
                        title="Ocultar aviso temporariamente"
                        onClick={() => setDismissedIds((prev) => [...prev, activeStale.sessionId])}
                        className="rounded-md p-1 text-amber-800/70 hover:bg-amber-500/20 hover:text-amber-950 dark:text-amber-200"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}
