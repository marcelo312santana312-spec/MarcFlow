"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarOff, Clock, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface AgendaSettingsState {
    workingDays: number[];
    openTime: string;
    closeTime: string;
    breakStart: string;
    breakEnd: string;
    slotDurationMin: number;
    maxConcurrent: number;
    minLeadMinutes: number;
    maxAdvanceDays: number;
}

interface AgendaBlockRow {
    id: string;
    title: string;
    startAt: string;
    endAt: string;
    allDay: boolean;
}

const WEEKDAYS = [
    { day: 1, short: "Seg" },
    { day: 2, short: "Ter" },
    { day: 3, short: "Qua" },
    { day: 4, short: "Qui" },
    { day: 5, short: "Sex" },
    { day: 6, short: "Sáb" },
    { day: 0, short: "Dom" },
];

export function AgendaAvailabilityDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (o: boolean) => void;
}) {
    const [loading, setLoading] = useState(false);
    const [savingSettings, setSavingSettings] = useState(false);
    const [creatingBlock, setCreatingBlock] = useState(false);

    const [settings, setSettings] = useState<AgendaSettingsState>({
        workingDays: [1, 2, 3, 4, 5, 6],
        openTime: "09:00",
        closeTime: "19:00",
        breakStart: "",
        breakEnd: "",
        slotDurationMin: 60,
        maxConcurrent: 1,
        minLeadMinutes: 30,
        maxAdvanceDays: 30,
    });

    const [blocks, setBlocks] = useState<AgendaBlockRow[]>([]);
    const [blockForm, setBlockForm] = useState({
        title: "Recesso de Fim de Ano",
        startDate: "",
        endDate: "",
        allDay: true,
        startTime: "09:00",
        endTime: "18:00",
    });

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [resS, resB] = await Promise.all([
                fetch("/api/agenda/settings"),
                fetch("/api/agenda/blocks"),
            ]);
            const [jsonS, jsonB] = await Promise.all([resS.json(), resB.json()]);
            if (resS.ok && jsonS.data) {
                setSettings({
                    workingDays: jsonS.data.workingDays || [1, 2, 3, 4, 5, 6],
                    openTime: jsonS.data.openTime || "09:00",
                    closeTime: jsonS.data.closeTime || "19:00",
                    breakStart: jsonS.data.breakStart || "",
                    breakEnd: jsonS.data.breakEnd || "",
                    slotDurationMin: jsonS.data.slotDurationMin || 60,
                    maxConcurrent: jsonS.data.maxConcurrent || 1,
                    minLeadMinutes: jsonS.data.minLeadMinutes ?? 30,
                    maxAdvanceDays: jsonS.data.maxAdvanceDays || 30,
                });
            }
            if (resB.ok && Array.isArray(jsonB.data)) {
                setBlocks(jsonB.data);
            }
        } catch {
            toast.error("Erro ao carregar configurações da agenda");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (open) loadAll();
    }, [open, loadAll]);

    const toggleDay = (d: number) => {
        setSettings((prev) => {
            const exists = prev.workingDays.includes(d);
            const next = exists ? prev.workingDays.filter((x) => x !== d) : [...prev.workingDays, d];
            return { ...prev, workingDays: next.length ? next : prev.workingDays };
        });
    };

    const handleSaveSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingSettings(true);
        try {
            const res = await fetch("/api/agenda/settings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...settings,
                    breakStart: settings.breakStart.trim() || null,
                    breakEnd: settings.breakEnd.trim() || null,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao salvar");
            toast.success("Expediente salvo! O agendamento automático no WhatsApp já usa essas regras.");
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar expediente");
        } finally {
            setSavingSettings(false);
        }
    };

    const handleAddBlock = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!blockForm.title.trim() || !blockForm.startDate) {
            toast.error("Informe o motivo e a data inicial do bloqueio.");
            return;
        }
        const endDateStr = blockForm.endDate || blockForm.startDate;
        const startAt = blockForm.allDay
            ? new Date(`${blockForm.startDate}T00:00:00`).toISOString()
            : new Date(`${blockForm.startDate}T${blockForm.startTime || "00:00"}:00`).toISOString();
        const endAt = blockForm.allDay
            ? new Date(`${endDateStr}T23:59:59`).toISOString()
            : new Date(`${endDateStr}T${blockForm.endTime || "23:59"}:00`).toISOString();

        setCreatingBlock(true);
        try {
            const res = await fetch("/api/agenda/blocks", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: blockForm.title.trim(),
                    startAt,
                    endAt,
                    allDay: blockForm.allDay,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Erro ao criar bloqueio");
            toast.success("Período bloqueado na agenda!");
            setBlockForm((prev) => ({ ...prev, title: "", startDate: "", endDate: "" }));
            loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro ao bloquear agenda");
        } finally {
            setCreatingBlock(false);
        }
    };

    const handleDeleteBlock = async (id: string) => {
        try {
            const res = await fetch(`/api/agenda/blocks/${id}`, { method: "DELETE" });
            if (!res.ok) throw new Error();
            setBlocks((prev) => prev.filter((b) => b.id !== id));
            toast.success("Bloqueio removido");
        } catch {
            toast.error("Erro ao remover bloqueio");
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Clock className="h-5 w-5 text-emerald-600" />
                        Expediente, Capacidade & Bloqueios (Férias / Recesso)
                    </DialogTitle>
                    <DialogDescription>
                        Define os horários que o agendamento automático do WhatsApp pode oferecer e trava datas de férias, feriados ou folgas.
                    </DialogDescription>
                </DialogHeader>

                {loading ? (
                    <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carregando...
                    </div>
                ) : (
                    <Tabs defaultValue="hours" className="space-y-4">
                        <TabsList className="grid w-full grid-cols-2">
                            <TabsTrigger value="hours" className="gap-1.5">
                                <Clock className="h-4 w-4" />
                                Horário de Funcionamento
                            </TabsTrigger>
                            <TabsTrigger value="blocks" className="gap-1.5">
                                <CalendarOff className="h-4 w-4" />
                                Férias & Bloqueios ({blocks.length})
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="hours">
                            <form onSubmit={handleSaveSettings} className="space-y-4">
                                <div className="space-y-1.5">
                                    <Label>Dias de atendimento</Label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {WEEKDAYS.map((w) => {
                                            const active = settings.workingDays.includes(w.day);
                                            return (
                                                <button
                                                    key={w.day}
                                                    type="button"
                                                    onClick={() => toggleDay(w.day)}
                                                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                                        active
                                                            ? "border-emerald-600 bg-emerald-600 text-white"
                                                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                                                    }`}
                                                >
                                                    {w.short}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Abertura</Label>
                                        <Input
                                            type="time"
                                            value={settings.openTime}
                                            onChange={(e) => setSettings({ ...settings, openTime: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Fechamento</Label>
                                        <Input
                                            type="time"
                                            value={settings.closeTime}
                                            onChange={(e) => setSettings({ ...settings, closeTime: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Pausa / Almoço início (opcional)</Label>
                                        <Input
                                            type="time"
                                            value={settings.breakStart}
                                            onChange={(e) => setSettings({ ...settings, breakStart: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Pausa / Almoço fim (opcional)</Label>
                                        <Input
                                            type="time"
                                            value={settings.breakEnd}
                                            onChange={(e) => setSettings({ ...settings, breakEnd: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5">
                                        <Label>Duração de cada horário</Label>
                                        <Select
                                            value={String(settings.slotDurationMin)}
                                            onValueChange={(v) => setSettings({ ...settings, slotDurationMin: Number(v) })}
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="30">30 minutos</SelectItem>
                                                <SelectItem value="45">45 minutos</SelectItem>
                                                <SelectItem value="60">1 hora (60 min)</SelectItem>
                                                <SelectItem value="90">1h30 (90 min)</SelectItem>
                                                <SelectItem value="120">2 horas (120 min)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Atendimentos simultâneos</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={50}
                                            value={settings.maxConcurrent}
                                            onChange={(e) =>
                                                setSettings({ ...settings, maxConcurrent: Math.max(1, Number(e.target.value) || 1) })
                                            }
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Máx. dias à frente</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={180}
                                            value={settings.maxAdvanceDays}
                                            onChange={(e) =>
                                                setSettings({ ...settings, maxAdvanceDays: Math.max(1, Number(e.target.value) || 30) })
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="flex justify-end">
                                    <Button type="submit" disabled={savingSettings} className="bg-emerald-600 text-white hover:bg-emerald-700">
                                        {savingSettings && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        Salvar Expediente
                                    </Button>
                                </div>
                            </form>
                        </TabsContent>

                        <TabsContent value="blocks" className="space-y-4">
                            <form onSubmit={handleAddBlock} className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
                                <p className="text-xs font-semibold">Bloquear período (férias, feriado, recesso ou folga)</p>
                                <div className="space-y-1.5">
                                    <Label>Motivo (exibido ao cliente se pedir essa data)</Label>
                                    <Input
                                        required
                                        placeholder="Ex.: Recesso de Fim de Ano, Férias, Feriado..."
                                        value={blockForm.title}
                                        onChange={(e) => setBlockForm({ ...blockForm, title: e.target.value })}
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Data inicial *</Label>
                                        <Input
                                            type="date"
                                            required
                                            value={blockForm.startDate}
                                            onChange={(e) => setBlockForm({ ...blockForm, startDate: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Data final (vazio = mesmo dia)</Label>
                                        <Input
                                            type="date"
                                            value={blockForm.endDate}
                                            onChange={(e) => setBlockForm({ ...blockForm, endDate: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2">
                                    <span className="text-xs font-medium">Bloquear o dia inteiro</span>
                                    <Switch
                                        checked={blockForm.allDay}
                                        onCheckedChange={(checked) => setBlockForm({ ...blockForm, allDay: checked })}
                                    />
                                </div>

                                {!blockForm.allDay && (
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label>Hora início</Label>
                                            <Input
                                                type="time"
                                                value={blockForm.startTime}
                                                onChange={(e) => setBlockForm({ ...blockForm, startTime: e.target.value })}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Hora fim</Label>
                                            <Input
                                                type="time"
                                                value={blockForm.endTime}
                                                onChange={(e) => setBlockForm({ ...blockForm, endTime: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                )}

                                <Button type="submit" size="sm" disabled={creatingBlock} className="w-full gap-1.5 bg-amber-600 text-white hover:bg-amber-700">
                                    {creatingBlock ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                                    Travar Período na Agenda
                                </Button>
                            </form>

                            <div className="space-y-2">
                                <p className="text-xs font-semibold text-muted-foreground">Bloqueios ativos</p>
                                {blocks.length === 0 ? (
                                    <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                                        Nenhum período bloqueado. Sua agenda está aberta conforme o expediente.
                                    </p>
                                ) : (
                                    blocks.map((b) => {
                                        const s = new Date(b.startAt);
                                        const e = new Date(b.endAt);
                                        const label = b.allDay
                                            ? `${s.toLocaleDateString("pt-BR")} até ${e.toLocaleDateString("pt-BR")} (Dia inteiro)`
                                            : `${s.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} até ${e.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`;
                                        return (
                                            <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                                                <div className="min-w-0">
                                                    <p className="truncate text-xs font-semibold">{b.title}</p>
                                                    <p className="text-[11px] text-muted-foreground">{label}</p>
                                                </div>
                                                <Button
                                                    type="button"
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7 text-rose-500 hover:text-rose-600"
                                                    onClick={() => handleDeleteBlock(b.id)}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </TabsContent>
                    </Tabs>
                )}
            </DialogContent>
        </Dialog>
    );
}
