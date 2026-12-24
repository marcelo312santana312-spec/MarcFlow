"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    History,
    Kanban,
    Loader2,
    RefreshCw,
    RotateCcw,
    ShieldCheck,
    Trash2,
    Workflow,
} from "lucide-react";

interface AuditLogRow {
    id: string;
    actorName: string;
    action: string;
    resourceType: string;
    resourceName: string | null;
    summary: string;
    createdAt: string;
}

interface DeletedFlowRow {
    id: string;
    name: string;
    status: string;
    deletedAt: string | null;
    session: { id: string; sessionId: string; name: string };
}

interface ArchivedDealRow {
    id: string;
    title: string;
    contactName: string | null;
    contactPhone: string | null;
    valueCents: number;
    status: string;
    archivedAt: string | null;
    stage: { name: string; color: string };
    session: { sessionId: string; name: string };
    assignedUser: { name: string | null; email: string } | null;
}

const RESOURCE_BADGE: Record<string, { label: string; cls: string }> = {
    FLOW: { label: "Fluxo", cls: "border-purple-500/40 text-purple-700 dark:text-purple-300" },
    DEAL: { label: "Card CRM", cls: "border-blue-500/40 text-blue-700 dark:text-blue-300" },
    SESSION: { label: "Sessão", cls: "border-amber-500/40 text-amber-700 dark:text-amber-300" },
    TEAM: { label: "Equipe", cls: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" },
    SETTINGS: { label: "Config.", cls: "border-slate-500/40 text-slate-700 dark:text-slate-300" },
};

function formatBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function AuditTrashPage() {
    const [resourceFilter, setResourceFilter] = useState("ALL");
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [logs, setLogs] = useState<AuditLogRow[]>([]);
    const [deletedFlows, setDeletedFlows] = useState<DeletedFlowRow[]>([]);
    const [archivedDeals, setArchivedDeals] = useState<ArchivedDealRow[]>([]);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/audit-trash?resourceType=${encodeURIComponent(resourceFilter)}`);
            const json = await res.json();
            if (!res.ok || !json.status) {
                throw new Error(json.message || "Falha ao carregar dados");
            }
            setLogs(json.data?.logs || []);
            setDeletedFlows(json.data?.deletedFlows || []);
            setArchivedDeals(json.data?.archivedDeals || []);
        } catch (err: any) {
            toast.error(err.message || "Erro ao carregar Auditoria & Lixeira");
        } finally {
            setLoading(false);
        }
    }, [resourceFilter]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleTrashAction = async (type: "FLOW" | "DEAL", id: string, label: string, mode: "restore" | "purge") => {
        if (
            mode === "purge" &&
            !window.confirm(`Tem certeza que deseja excluir permanentemente "${label}"? Essa ação não pode ser desfeita.`)
        ) {
            return;
        }
        setBusyId(`${type}:${id}:${mode}`);
        try {
            const res = await fetch("/api/audit-trash/restore", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type, id, mode }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message || "Falha na operação");
            toast.success(json.message || "Operação concluída!");
            await loadData();
        } catch (err: any) {
            toast.error(err.message || "Erro ao processar ação");
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="mx-auto max-w-6xl space-y-6 pb-10">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                        <ShieldCheck className="h-6 w-6 text-emerald-600" />
                        Auditoria Global & Lixeira
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Rastreie ações sensíveis da equipe e restaure fluxos ou cards do CRM excluídos/arquivados em 1 clique.
                    </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={loadData} disabled={loading} className="gap-1.5">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    Atualizar
                </Button>
            </div>

            <Tabs defaultValue="logs" className="space-y-4">
                <TabsList className="inline-flex h-auto flex-wrap gap-1.5 p-1">
                    <TabsTrigger value="logs" className="gap-1.5">
                        <History className="h-4 w-4" />
                        Log de Auditoria ({logs.length})
                    </TabsTrigger>
                    <TabsTrigger value="flows" className="gap-1.5">
                        <Workflow className="h-4 w-4" />
                        Lixeira de Fluxos ({deletedFlows.length})
                    </TabsTrigger>
                    <TabsTrigger value="deals" className="gap-1.5">
                        <Kanban className="h-4 w-4" />
                        Lixeira de Cards CRM ({archivedDeals.length})
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="logs">
                    <Card>
                        <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base">Histórico de Ações Sensíveis</CardTitle>
                                <CardDescription className="text-xs">
                                    Registros de exclusões, restaurações, arquivamentos e alterações administrativas.
                                </CardDescription>
                            </div>
                            <Select value={resourceFilter} onValueChange={setResourceFilter}>
                                <SelectTrigger className="h-8 w-[180px] text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">Todos os recursos</SelectItem>
                                    <SelectItem value="FLOW">Fluxos</SelectItem>
                                    <SelectItem value="DEAL">Cards do CRM</SelectItem>
                                    <SelectItem value="SESSION">Sessões WhatsApp</SelectItem>
                                    <SelectItem value="TEAM">Equipe & Permissões</SelectItem>
                                </SelectContent>
                            </Select>
                        </CardHeader>
                        <CardContent>
                            {loading ? (
                                <div className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Carregando auditoria...
                                </div>
                            ) : logs.length === 0 ? (
                                <p className="py-10 text-center text-sm text-muted-foreground">
                                    Nenhum evento sensível registrado ainda.
                                </p>
                            ) : (
                                <div className="divide-y rounded-lg border">
                                    {logs.map((log) => {
                                        const badge = RESOURCE_BADGE[log.resourceType] || RESOURCE_BADGE.SETTINGS;
                                        return (
                                            <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs">
                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Badge variant="outline" className={`text-[10px] py-0 ${badge.cls}`}>
                                                            {badge.label}
                                                        </Badge>
                                                        <span className="font-semibold text-foreground">{log.actorName}</span>
                                                        <span className="text-muted-foreground">·</span>
                                                        <span className="font-mono text-[10px] text-muted-foreground">{log.action}</span>
                                                    </div>
                                                    <p className="text-foreground/90">{log.summary}</p>
                                                </div>
                                                <span className="shrink-0 text-[11px] text-muted-foreground">
                                                    {new Date(log.createdAt).toLocaleString("pt-BR")}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="flows">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Fluxos na Lixeira</CardTitle>
                            <CardDescription className="text-xs">
                                Fluxos excluídos ficam pausados aqui com todos os blocos e gatilhos preservados para restauração em 1 clique.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {deletedFlows.length === 0 ? (
                                <p className="py-10 text-center text-sm text-muted-foreground">
                                    A lixeira de fluxos está vazia.
                                </p>
                            ) : (
                                <div className="divide-y rounded-lg border">
                                    {deletedFlows.map((f) => (
                                        <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
                                            <div className="space-y-0.5 min-w-0">
                                                <p className="font-semibold text-sm">{f.name}</p>
                                                <p className="text-muted-foreground">
                                                    Sessão: <strong>{f.session?.name || f.session?.sessionId}</strong> · Excluído em{" "}
                                                    {f.deletedAt ? new Date(f.deletedAt).toLocaleString("pt-BR") : "—"}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8 text-xs gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                                                    disabled={busyId !== null}
                                                    onClick={() => handleTrashAction("FLOW", f.id, f.name, "restore")}
                                                >
                                                    {busyId === `FLOW:${f.id}:restore` ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <RotateCcw className="h-3.5 w-3.5" />
                                                    )}
                                                    Restaurar
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-8 text-xs gap-1 text-red-600 hover:text-red-700"
                                                    disabled={busyId !== null}
                                                    onClick={() => handleTrashAction("FLOW", f.id, f.name, "purge")}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                    Excluir definitivo
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="deals">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Cards do CRM Arquivados / na Lixeira</CardTitle>
                            <CardDescription className="text-xs">
                                Restaure qualquer card arquivado de volta para o funil preservando notas, anexos e histórico completo.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {archivedDeals.length === 0 ? (
                                <p className="py-10 text-center text-sm text-muted-foreground">
                                    Nenhum card arquivado encontrado.
                                </p>
                            ) : (
                                <div className="divide-y rounded-lg border">
                                    {archivedDeals.map((d) => (
                                        <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
                                            <div className="space-y-0.5 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="font-semibold text-sm">{d.title}</p>
                                                    <Badge variant="outline" className="text-[10px]">
                                                        {d.stage?.name}
                                                    </Badge>
                                                    {d.valueCents > 0 && (
                                                        <span className="font-semibold text-emerald-600">{formatBRL(d.valueCents)}</span>
                                                    )}
                                                </div>
                                                <p className="text-muted-foreground">
                                                    {d.contactName || d.contactPhone || "Sem contato"} · Resp.:{" "}
                                                    {d.assignedUser?.name || d.assignedUser?.email || "Sem responsável"} · Arquivado em{" "}
                                                    {d.archivedAt ? new Date(d.archivedAt).toLocaleString("pt-BR") : "—"}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8 text-xs gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                                                    disabled={busyId !== null}
                                                    onClick={() => handleTrashAction("DEAL", d.id, d.title, "restore")}
                                                >
                                                    {busyId === `DEAL:${d.id}:restore` ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <RotateCcw className="h-3.5 w-3.5" />
                                                    )}
                                                    Restaurar no CRM
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-8 text-xs gap-1 text-red-600 hover:text-red-700"
                                                    disabled={busyId !== null}
                                                    onClick={() => handleTrashAction("DEAL", d.id, d.title, "purge")}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                    Excluir definitivo
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
