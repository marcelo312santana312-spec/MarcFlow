"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Loader2,
    RefreshCw,
    RotateCcw,
    XCircle,
    Zap,
} from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface DiagnosticEvent {
    id: string;
    ts: string;
    jid: string;
    text: string;
    outcome: "TRIGGERED" | "BLOCKED";
    reason: string;
    flowName?: string;
}

interface DiagnosticsPayload {
    sessionName: string;
    sessionStatus: string;
    sessionConnected: boolean;
    activeRunsCount: number;
    diagnostics: DiagnosticEvent[];
}

interface FlowDiagnosticsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sessionId: string;
    flowStatus: "DRAFT" | "ACTIVE" | "PAUSED";
    isPublished: boolean;
    hasUnpublishedChanges: boolean;
    triggersCount: number;
    graphErrorsCount: number;
    onOpenTriggers: () => void;
    onPublish: () => void;
}

export function FlowDiagnosticsDialog({
    open,
    onOpenChange,
    sessionId,
    flowStatus,
    isPublished,
    hasUnpublishedChanges,
    triggersCount,
    graphErrorsCount,
    onOpenTriggers,
    onPublish,
}: FlowDiagnosticsDialogProps) {
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<DiagnosticsPayload | null>(null);
    const [resetPhone, setResetPhone] = useState("");
    const [resetting, setResetting] = useState(false);

    const loadDiagnostics = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/flows/${encodeURIComponent(sessionId)}/diagnostics`);
            const json = await res.json().catch(() => ({}));
            if (res.ok && json.data) {
                setData(json.data);
            }
        } catch {
            toast.error("Não foi possível carregar o diagnóstico");
        } finally {
            setLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        if (open) loadDiagnostics();
    }, [open, loadDiagnostics]);

    const handleResetContact = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!resetPhone.trim()) return;
        setResetting(true);
        try {
            const res = await fetch(`/api/flows/${encodeURIComponent(sessionId)}/diagnostics`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ phone: resetPhone.trim() }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.message || "Falha ao resetar contato");
            toast.success(json.message || "Contato liberado para teste!");
            setResetPhone("");
            loadDiagnostics();
        } catch (err: any) {
            toast.error(err.message || "Erro ao resetar contato");
        } finally {
            setResetting(false);
        }
    };

    const checks = [
        {
            ok: isPublished && !hasUnpublishedChanges,
            label: !isPublished
                ? "Fluxo ainda não foi publicado (está só como rascunho)"
                : hasUnpublishedChanges
                ? "Existem alterações no rascunho que ainda não foram publicadas"
                : "Fluxo publicado e atualizado",
            actionLabel: !isPublished || hasUnpublishedChanges ? "Publicar agora" : undefined,
            onAction: !isPublished || hasUnpublishedChanges ? () => { onOpenChange(false); onPublish(); } : undefined,
        },
        {
            ok: flowStatus === "ACTIVE",
            label:
                flowStatus === "ACTIVE"
                    ? "Fluxo está Ativo"
                    : `Fluxo está ${flowStatus === "PAUSED" ? "Pausado" : "em Rascunho"} — novos contatos não entram`,
        },
        {
            ok: triggersCount > 0,
            label:
                triggersCount > 0
                    ? `${triggersCount} gatilho(s) configurado(s)`
                    : "Nenhum gatilho configurado (adicione Palavra-chave, Primeira Mensagem ou Qualquer Mensagem)",
            actionLabel: triggersCount === 0 ? "Configurar gatilhos" : undefined,
            onAction: triggersCount === 0 ? () => { onOpenChange(false); onOpenTriggers(); } : undefined,
        },
        {
            ok: graphErrorsCount === 0,
            label:
                graphErrorsCount === 0
                    ? "Nenhum erro estrutural nos blocos do fluxo"
                    : `${graphErrorsCount} erro(s) estrutural(is) nos blocos — corrija antes de publicar`,
        },
        {
            ok: data ? data.sessionConnected : true,
            label: !data
                ? "Verificando conexão WhatsApp..."
                : data.sessionConnected
                ? `Sessão WhatsApp "${data.sessionName}" conectada`
                : `Sessão WhatsApp "${data.sessionName}" está ${data.sessionStatus} (precisa estar CONNECTED)`,
        },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Activity className="h-5 w-5 text-primary" />
                        Diagnóstico &amp; Saúde do Fluxo
                    </DialogTitle>
                    <DialogDescription>
                        Veja se há algum bloqueio impedindo este fluxo de disparar e acompanhe em tempo real o motivo de cada mensagem recebida.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-5">
                    {/* Checklist de Saúde */}
                    <div className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Checklist de Ativação
                        </h4>
                        <div className="space-y-1.5">
                            {checks.map((c, idx) => (
                                <div
                                    key={idx}
                                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                                        c.ok
                                            ? "border-emerald-500/20 bg-emerald-500/5"
                                            : "border-amber-500/40 bg-amber-500/10"
                                    }`}
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        {c.ok ? (
                                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                        ) : (
                                            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                                        )}
                                        <span className="leading-snug">{c.label}</span>
                                    </div>
                                    {c.actionLabel && c.onAction && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-7 text-[11px] shrink-0"
                                            onClick={c.onAction}
                                        >
                                            {c.actionLabel}
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Resetar contato para teste */}
                    <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <h4 className="text-xs font-semibold">Resetar contato para teste</h4>
                                <p className="text-[11px] text-muted-foreground">
                                    Encerra qualquer execução presa e remove a pausa de atendimento humano (30 min) para você retestar na hora.
                                </p>
                            </div>
                        </div>
                        <form onSubmit={handleResetContact} className="flex gap-2">
                            <Input
                                value={resetPhone}
                                onChange={(e) => setResetPhone(e.target.value)}
                                placeholder="Ex.: 11999998888 (seu número de teste)"
                                className="h-8 text-xs"
                            />
                            <Button type="submit" size="sm" className="h-8 text-xs gap-1.5 shrink-0" disabled={resetting || !resetPhone.trim()}>
                                {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                                Liberar para retestar
                            </Button>
                        </form>
                    </div>

                    {/* Log em tempo real */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                Últimas mensagens recebidas na sessão ({data?.diagnostics?.length || 0})
                            </h4>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs gap-1"
                                onClick={loadDiagnostics}
                                disabled={loading}
                            >
                                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                                Atualizar
                            </Button>
                        </div>

                        {!data || data.diagnostics.length === 0 ? (
                            <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground space-y-1">
                                <p>Nenhuma mensagem recebida registrada ainda desde o último reinício do servidor.</p>
                                <p>Envie uma mensagem de teste de outro celular para este WhatsApp e clique em <strong>Atualizar</strong>.</p>
                            </div>
                        ) : (
                            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                {data.diagnostics.map((ev) => (
                                    <div
                                        key={ev.id}
                                        className="rounded-lg border bg-card p-2.5 text-xs space-y-1"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                {ev.outcome === "TRIGGERED" ? (
                                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                                                        <Zap className="h-2.5 w-2.5" />
                                                        Disparou
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                                                        <XCircle className="h-2.5 w-2.5" />
                                                        Não disparou
                                                    </Badge>
                                                )}
                                                <span className="font-mono text-[11px] truncate">
                                                    {ev.jid.split("@")[0]}
                                                </span>
                                            </div>
                                            <span className="text-[10px] text-muted-foreground shrink-0">
                                                {new Date(ev.ts).toLocaleTimeString("pt-BR")}
                                            </span>
                                        </div>
                                        <p className="text-muted-foreground truncate">
                                            Mensagem: <span className="text-foreground">&ldquo;{ev.text}&rdquo;</span>
                                        </p>
                                        <p className="text-[11px] leading-snug">{ev.reason}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
