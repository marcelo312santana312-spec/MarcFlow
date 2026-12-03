"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
    Loader2,
    Search,
    Send,
    Tag,
    Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

interface DispatchContact {
    jid: string;
    phone: string;
    name: string;
    labelIds: string[];
    hasActiveRun: boolean;
    alreadyCompleted: boolean;
    alreadyStarted: boolean;
    optedOut: boolean;
}

interface DispatchLabel {
    id: string;
    name: string;
    colorHex: string | null;
}

export function DispatchFlowDialog({
    open,
    onOpenChange,
    sessionId,
    flowId,
    isDraftOrUnpublished,
    beforeDispatch,
}: {
    open: boolean;
    onOpenChange: (o: boolean) => void;
    sessionId: string;
    flowId: string;
    isDraftOrUnpublished: boolean;
    beforeDispatch: (publishFirst: boolean) => Promise<boolean>;
}) {
    const [loading, setLoading] = useState(true);
    const [contacts, setContacts] = useState<DispatchContact[]>([]);
    const [labels, setLabels] = useState<DispatchLabel[]>([]);
    const [search, setSearch] = useState("");
    const [filterLabelId, setFilterLabelId] = useState<string>("all");
    const [selectedJids, setSelectedJids] = useState<Set<string>>(new Set());
    const [manualPhones, setManualPhones] = useState("");
    const [delaySeconds, setDelaySeconds] = useState(4);
    const [skipActive, setSkipActive] = useState(true);
    const [skipCompleted, setSkipCompleted] = useState(true);
    const [publishBefore, setPublishBefore] = useState(true);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!open) return;
        let alive = true;
        setLoading(true);
        fetch(`/api/flows/${sessionId}/${flowId}/dispatch`)
            .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
            .then(({ ok, j }) => {
                if (!alive) return;
                setLoading(false);
                if (ok && j.data) {
                    setContacts(j.data.contacts || []);
                    setLabels(j.data.labels || []);
                } else {
                    toast.error(j.message || "Falha ao carregar contatos");
                }
            })
            .catch(() => {
                if (alive) {
                    setLoading(false);
                    toast.error("Falha ao carregar contatos");
                }
            });
        return () => {
            alive = false;
        };
    }, [open, sessionId, flowId]);

    const filteredContacts = useMemo(() => {
        const q = search.trim().toLowerCase();
        return contacts.filter((c) => {
            if (filterLabelId !== "all" && !c.labelIds.includes(filterLabelId)) return false;
            if (!q) return true;
            return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
        });
    }, [contacts, search, filterLabelId]);

    const eligibleFiltered = useMemo(
        () =>
            filteredContacts.filter(
                (c) => !c.optedOut && (!skipActive || !c.hasActiveRun) && (!skipCompleted || !c.alreadyCompleted)
            ),
        [filteredContacts, skipActive, skipCompleted]
    );

    const parsedManualPhones = useMemo(
        () =>
            manualPhones
                .split(/[\n,;]+/)
                .map((s) => s.replace(/\D/g, ""))
                .filter((d) => d.length >= 10 && d.length <= 15),
        [manualPhones]
    );

    const toggleContact = (jid: string) => {
        setSelectedJids((prev) => {
            const next = new Set(prev);
            if (next.has(jid)) next.delete(jid);
            else next.add(jid);
            return next;
        });
    };

    const selectAllFiltered = () => {
        setSelectedJids((prev) => {
            const next = new Set(prev);
            for (const c of eligibleFiltered) next.add(c.jid);
            return next;
        });
    };

    const clearAllSelected = () => setSelectedJids(new Set());

    const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);

    const totalSelectedCount = selectedJids.size + parsedManualPhones.length;

    const handleSend = async () => {
        if (totalSelectedCount === 0) {
            return toast.error("Selecione ao menos um contato ou informe um nÃºmero.");
        }
        setBusy(true);
        const ready = await beforeDispatch(isDraftOrUnpublished && publishBefore);
        if (!ready) {
            setBusy(false);
            return;
        }

        try {
            const res = await fetch(`/api/flows/${sessionId}/${flowId}/dispatch`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contactJids: Array.from(selectedJids),
                    phones: parsedManualPhones,
                    delaySeconds: Number(delaySeconds) || 4,
                    skipActive,
                    skipCompleted,
                    useDraft: isDraftOrUnpublished && !publishBefore,
                }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                toast.error(json.message || "Falha ao disparar fluxo");
                setBusy(false);
                return;
            }
            const data = json.data || {};
            toast.success(
                `Fluxo iniciado para ${data.queued ?? totalSelectedCount} contato(s)!` +
                    (data.skippedCompleted ? ` (${data.skippedCompleted} jÃ¡ concluÃ­dos ignorados)` : "")
            );
            setBusy(false);
            onOpenChange(false);
        } catch {
            toast.error("Erro ao iniciar disparo do fluxo");
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Users className="h-5 w-5 text-primary" />
                        Disparar fluxo para contatos escolhidos
                    </DialogTitle>
                    <DialogDescription>
                        Escolha exatamente quais clientes da sua agenda devem receber a primeira mensagem deste fluxo no WhatsApp.
                    </DialogDescription>
                </DialogHeader>

                {isDraftOrUnpublished && (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                        <span>Este fluxo tem alteraÃ§Ãµes em rascunho ainda nÃ£o publicadas.</span>
                        <label className="flex shrink-0 items-center gap-2 font-medium">
                            <Switch checked={publishBefore} onCheckedChange={setPublishBefore} />
                            Publicar antes de enviar
                        </label>
                    </div>
                )}

                <div className="grid min-h-0 flex-1 gap-4 overflow-hidden md:grid-cols-[1.4fr_1fr]">
                    {/* Lista de contatos */}
                    <div className="flex min-h-0 flex-col gap-2.5 overflow-hidden rounded-lg border p-3">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Buscar contato por nome ou nÃºmero..."
                                className="h-9 pl-8"
                            />
                        </div>

                        {labels.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setFilterLabelId("all")}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                                        filterLabelId === "all"
                                            ? "border-primary bg-primary text-primary-foreground"
                                            : "hover:bg-muted"
                                    }`}
                                >
                                    Todos ({contacts.length})
                                </button>
                                {labels.map((l) => (
                                    <button
                                        key={l.id}
                                        type="button"
                                        onClick={() => setFilterLabelId(filterLabelId === l.id ? "all" : l.id)}
                                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                                            filterLabelId === l.id
                                                ? "border-primary bg-primary text-primary-foreground"
                                                : "hover:bg-muted"
                                        }`}
                                    >
                                        <span
                                            className="h-2 w-2 rounded-full"
                                            style={{ backgroundColor: l.colorHex || "#64748b" }}
                                        />
                                        {l.name}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>
                                {filteredContacts.length} contato(s) Â· <b>{selectedJids.size}</b> selecionado(s)
                            </span>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={selectAllFiltered}
                                    className="font-medium text-primary hover:underline"
                                >
                                    Selecionar elegÃ­veis ({eligibleFiltered.length})
                                </button>
                                {selectedJids.size > 0 && (
                                    <button
                                        type="button"
                                        onClick={clearAllSelected}
                                        className="text-muted-foreground hover:text-foreground hover:underline"
                                    >
                                        Limpar
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="min-h-[220px] flex-1 space-y-1 overflow-y-auto pr-1">
                            {loading ? (
                                <div className="flex h-40 items-center justify-center">
                                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                                </div>
                            ) : filteredContacts.length === 0 ? (
                                <p className="py-10 text-center text-xs text-muted-foreground">
                                    Nenhum contato encontrado.
                                </p>
                            ) : (
                                filteredContacts.map((c) => {
                                    const checked = selectedJids.has(c.jid);
                                    const blockedByRule =
                                        c.optedOut ||
                                        (skipActive && c.hasActiveRun) ||
                                        (skipCompleted && c.alreadyCompleted);
                                    return (
                                        <label
                                            key={c.jid}
                                            className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-2.5 py-2 text-xs transition ${
                                                checked ? "border-primary/50 bg-primary/5" : "hover:bg-muted/50"
                                            } ${blockedByRule ? "opacity-60" : ""}`}
                                        >
                                            <Checkbox
                                                checked={checked}
                                                onCheckedChange={() => toggleContact(c.jid)}
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="truncate font-medium">{c.name}</span>
                                                    {c.labelIds.slice(0, 2).map((lid) => {
                                                        const lbl = labelMap.get(lid);
                                                        if (!lbl) return null;
                                                        return (
                                                            <span
                                                                key={lid}
                                                                className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px]"
                                                            >
                                                                <Tag className="h-2.5 w-2.5" style={{ color: lbl.colorHex || undefined }} />
                                                                {lbl.name}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                                <p className="text-[11px] text-muted-foreground">{c.phone}</p>
                                            </div>
                                            {c.optedOut ? (
                                                <Badge variant="outline" className="text-[10px] text-destructive">Opt-out</Badge>
                                            ) : c.hasActiveRun ? (
                                                <Badge variant="secondary" className="text-[10px]">Em andamento</Badge>
                                            ) : c.alreadyCompleted ? (
                                                <Badge variant="secondary" className="bg-emerald-500/15 text-[10px] text-emerald-700 dark:text-emerald-400">
                                                    JÃ¡ respondeu
                                                </Badge>
                                            ) : null}
                                        </label>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* ConfiguraÃ§Ãµes + nÃºmeros manuais */}
                    <div className="flex flex-col gap-3 rounded-lg border p-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium">NÃºmeros adicionais (opcional)</Label>
                            <Textarea
                                rows={4}
                                value={manualPhones}
                                onChange={(e) => setManualPhones(e.target.value)}
                                placeholder={"5511999999999\n5521988887777"}
                                className="font-mono text-xs"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Separe por linha ou vÃ­rgula (com DDI + DDD). {parsedManualPhones.length > 0 && `Detectado(s): ${parsedManualPhones.length}.`}
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium">Intervalo entre envios (segundos)</Label>
                            <Input
                                type="number"
                                min={2}
                                max={30}
                                value={delaySeconds}
                                onChange={(e) => setDelaySeconds(Number(e.target.value) || 4)}
                                className="h-9"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Pausa de seguranÃ§a entre um contato e outro para reduzir risco de bloqueio no WhatsApp.
                            </p>
                        </div>

                        <div className="space-y-2.5 border-t pt-2.5 text-xs">
                            <label className="flex cursor-pointer items-center justify-between gap-2">
                                <span>Pular quem jÃ¡ concluiu este fluxo</span>
                                <Switch checked={skipCompleted} onCheckedChange={setSkipCompleted} />
                            </label>
                            <label className="flex cursor-pointer items-center justify-between gap-2">
                                <span>Pular quem tem fluxo em andamento</span>
                                <Switch checked={skipActive} onCheckedChange={setSkipActive} />
                            </label>
                        </div>

                        <div className="mt-auto rounded-md bg-muted/50 p-2.5 text-[11px] text-muted-foreground">
                            Todas as respostas coletadas ficarÃ£o disponÃ­veis em tempo real no botÃ£o <b>Respostas</b> do editor.
                        </div>
                    </div>
                </div>

                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                        Cancelar
                    </Button>
                    <Button onClick={handleSend} disabled={busy || totalSelectedCount === 0}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        Disparar para {totalSelectedCount} contato(s)
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

