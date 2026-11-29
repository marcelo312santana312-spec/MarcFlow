"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Copy, Loader2, MessageSquareText, Play, Plus, Sparkles, Trash2 } from "lucide-react";

interface IgAccountSummary {
    id: string;
    username: string;
    status: string;
}

interface IgKeywordRuleItem {
    id: string;
    accountId: string;
    name: string;
    triggerType: string;
    keyword: string;
    matchMode: string;
    publicReplyText: string | null;
    dmMessageText: string;
    isActive: boolean;
    account: { id: string; username: string };
}

interface IgAutomationLogItem {
    id: string;
    eventType: string;
    senderUsername: string | null;
    incomingText: string | null;
    publicReplySent: boolean;
    dmSent: boolean;
    status: string;
    errorMessage: string | null;
    createdAt: string;
    rule: { id: string; name: string } | null;
    account: { id: string; username: string };
}

export function InstagramAutomationsPanel({ accounts }: { accounts: IgAccountSummary[] }) {
    const [loading, setLoading] = useState(true);
    const [rules, setRules] = useState<IgKeywordRuleItem[]>([]);
    const [logs, setLogs] = useState<IgAutomationLogItem[]>([]);
    const [webhookUrl, setWebhookUrl] = useState("");
    const [verifyToken, setVerifyToken] = useState("");

    const [modalOpen, setModalOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [simText, setSimText] = useState("EU QUERO");
    const [simulating, setSimulating] = useState(false);

    const [draft, setDraft] = useState({
        accountId: accounts[0]?.id || "",
        name: "Comenta EU QUERO → Link no Direct",
        triggerType: "COMMENT" as "COMMENT" | "DM" | "BOTH",
        matchMode: "CONTAINS" as "CONTAINS" | "EXACT" | "ANY",
        keyword: "EU QUERO, PREÇO, LINK",
        publicReplyText: "Oi {{usuario}}! Te enviei os detalhes e o link agora mesmo no Direct! 🎁",
        dmMessageText:
            "Olá {{usuario}}! Vi seu comentário e separei o link especial para você conferir: https://marcflow.marctech.me",
    });

    useEffect(() => {
        if (!draft.accountId && accounts.length > 0) {
            setDraft((prev) => ({ ...prev, accountId: accounts[0].id }));
        }
    }, [accounts, draft.accountId]);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/instagram/automations");
            const json = await res.json();
            if (res.ok && json.status) {
                setRules(json.data.rules || []);
                setLogs(json.data.logs || []);
                setWebhookUrl(json.data.webhookUrl || "");
                setVerifyToken(json.data.verifyToken || "");
            }
        } catch {
            // Ignora silenciosamente na carga inicial
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!draft.accountId) {
            toast.error("Conecte uma conta do Instagram primeiro.");
            return;
        }
        setSaving(true);
        try {
            const res = await fetch("/api/instagram/automations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(draft),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            toast.success("Regra de Instagram criada!");
            setModalOpen(false);
            await loadData();
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar regra");
        } finally {
            setSaving(false);
        }
    };

    const handleToggle = async (rule: IgKeywordRuleItem) => {
        try {
            const res = await fetch(`/api/instagram/automations/${rule.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive: !rule.isActive }),
            });
            if (res.ok) await loadData();
        } catch {
            toast.error("Erro ao atualizar regra");
        }
    };

    const handleDelete = async (id: string) => {
        try {
            const res = await fetch(`/api/instagram/automations/${id}`, { method: "DELETE" });
            if (res.ok) {
                toast.success("Regra removida");
                await loadData();
            }
        } catch {
            toast.error("Erro ao excluir");
        }
    };

    const handleSimulate = async () => {
        if (!accounts[0]?.id) {
            toast.error("Nenhuma conta do Instagram conectada.");
            return;
        }
        setSimulating(true);
        try {
            const res = await fetch("/api/instagram/automations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "simulate",
                    accountId: draft.accountId || accounts[0].id,
                    eventType: "COMMENT",
                    text: simText,
                }),
            });
            const json = await res.json();
            if (json.status) {
                toast.success(json.message);
            } else {
                toast.warning(json.message);
            }
            await loadData();
        } catch {
            toast.error("Falha na simulação");
        } finally {
            setSimulating(false);
        }
    };

    return (
        <Card className="border-purple-500/20">
            <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-lg flex items-center gap-2">
                            <MessageSquareText className="h-5 w-5 text-purple-600" />
                            Automação de Comentários & Direct (Estilo ManyChat)
                        </CardTitle>
                        <CardDescription>
                            Responda comentários de posts/Reels automaticamente e envie o link, catálogo ou formulário direto no Direct do cliente.
                        </CardDescription>
                    </div>
                    <Button
                        size="sm"
                        onClick={() => setModalOpen(true)}
                        disabled={accounts.length === 0}
                    >
                        <Plus className="h-4 w-4 mr-1" />
                        Nova Regra Palavra-Chave
                    </Button>
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                {/* Webhook & Simulador rápido */}
                <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
                        <div className="font-semibold flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-purple-500" />
                            Webhook Meta + Polling Automático (2 min)
                        </div>
                        <p className="text-muted-foreground">
                            Mesmo sem Webhook configurado na Meta, o sistema verifica novos comentários a cada 2 minutos para contas conectadas. Para resposta instantânea em tempo real (incluindo Directs), cadastre na Meta:
                        </p>
                        <div className="flex items-center gap-1.5">
                            <Input readOnly value={webhookUrl} className="h-7 font-mono text-[11px]" />
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2"
                                onClick={() => {
                                    navigator.clipboard.writeText(webhookUrl);
                                    toast.success("URL do Webhook copiada!");
                                }}
                            >
                                <Copy className="h-3 w-3" />
                            </Button>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                            Verify Token: <code className="px-1 rounded bg-muted">{verifyToken}</code>
                        </div>
                    </div>

                    <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
                        <div className="font-semibold">Simular Comentário de Cliente</div>
                        <p className="text-muted-foreground">
                            Teste agora se suas palavras-chave estão ativando a resposta correta antes de publicar um Reels.
                        </p>
                        <div className="flex items-center gap-2">
                            <Input
                                value={simText}
                                onChange={(e) => setSimText(e.target.value)}
                                placeholder="Ex: EU QUERO, qual o preço?"
                                className="h-8 text-xs"
                            />
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                className="h-8 shrink-0"
                                disabled={simulating || rules.length === 0}
                                onClick={handleSimulate}
                            >
                                {simulating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1" />}
                                Testar
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Lista de Regras */}
                {loading ? (
                    <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carregando regras...
                    </div>
                ) : rules.length === 0 ? (
                    <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                        Nenhuma regra de comentário/Direct cadastrada ainda.
                    </div>
                ) : (
                    <div className="space-y-2">
                        {rules.map((r) => (
                            <div
                                key={r.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                            >
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-sm">{r.name}</span>
                                        <Badge variant="outline">@{r.account.username}</Badge>
                                        <Badge variant="secondary">{r.triggerType}</Badge>
                                        <Badge variant="outline" className="font-mono">
                                            {r.matchMode === "ANY" ? "Qualquer texto" : r.keyword}
                                        </Badge>
                                    </div>
                                    {r.publicReplyText && (
                                        <p className="text-muted-foreground">
                                            <strong>Resposta no comentário:</strong> {r.publicReplyText}
                                        </p>
                                    )}
                                    <p className="text-muted-foreground">
                                        <strong>Mensagem no Direct:</strong> {r.dmMessageText}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <Switch checked={r.isActive} onCheckedChange={() => handleToggle(r)} />
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="text-destructive h-8 w-8"
                                        onClick={() => handleDelete(r.id)}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Últimos disparos */}
                {logs.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t">
                        <div className="text-xs font-semibold text-muted-foreground">Últimas execuções</div>
                        <div className="space-y-1 max-h-40 overflow-y-auto">
                            {logs.slice(0, 8).map((log) => (
                                <div
                                    key={log.id}
                                    className="flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5 text-[11px]"
                                >
                                    <span className="truncate">
                                        <strong>@{log.senderUsername || "usuario"}</strong> ({log.eventType}): &quot;{log.incomingText}&quot;
                                    </span>
                                    <Badge variant={log.status === "FAILED" ? "destructive" : "outline"} className="text-[10px]">
                                        {log.status}
                                    </Badge>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </CardContent>

            {/* Modal Criar Regra */}
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Nova Automação Comentário → Direct</DialogTitle>
                        <DialogDescription>
                            Quando alguém comentar ou enviar mensagem com a palavra-chave, o MarcFlow responde automaticamente. Use <code className="px-1 rounded bg-muted">{"{{usuario}}"}</code> para mencionar o @.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreate} className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <Label>Conta Instagram *</Label>
                                <Select
                                    value={draft.accountId}
                                    onValueChange={(v) => setDraft({ ...draft, accountId: v })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {accounts.map((a) => (
                                            <SelectItem key={a.id} value={a.id}>
                                                @{a.username}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1">
                                <Label>Gatilho</Label>
                                <Select
                                    value={draft.triggerType}
                                    onValueChange={(v) => setDraft({ ...draft, triggerType: v as "COMMENT" | "DM" | "BOTH" })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="COMMENT">Comentário no Post/Reel</SelectItem>
                                        <SelectItem value="DM">Mensagem no Direct</SelectItem>
                                        <SelectItem value="BOTH">Comentário + Direct</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="space-y-1">
                            <Label>Nome da Regra *</Label>
                            <Input
                                required
                                value={draft.name}
                                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                            <div className="space-y-1">
                                <Label>Modo</Label>
                                <Select
                                    value={draft.matchMode}
                                    onValueChange={(v) => setDraft({ ...draft, matchMode: v as "CONTAINS" | "EXACT" | "ANY" })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="CONTAINS">Contém</SelectItem>
                                        <SelectItem value="EXACT">Exata</SelectItem>
                                        <SelectItem value="ANY">Qualquer msg</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1 col-span-2">
                                <Label>Palavras-chave (separadas por vírgula)</Label>
                                <Input
                                    required
                                    disabled={draft.matchMode === "ANY"}
                                    value={draft.matchMode === "ANY" ? "*" : draft.keyword}
                                    onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
                                />
                            </div>
                        </div>
                        {draft.triggerType !== "DM" && (
                            <div className="space-y-1">
                                <Label>Resposta pública no comentário (opcional)</Label>
                                <Input
                                    value={draft.publicReplyText}
                                    onChange={(e) => setDraft({ ...draft, publicReplyText: e.target.value })}
                                />
                            </div>
                        )}
                        <div className="space-y-1">
                            <Label>Mensagem enviada no Direct (DM) *</Label>
                            <Textarea
                                rows={3}
                                required
                                value={draft.dmMessageText}
                                onChange={(e) => setDraft({ ...draft, dmMessageText: e.target.value })}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={saving}>
                                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Salvar Regra
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
