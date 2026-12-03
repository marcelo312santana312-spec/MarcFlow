"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import {
    BarChart3,
    CheckCircle2,
    Clock,
    Download,
    Filter,
    ListOrdered,
    Loader2,
    PieChart as PieChartIcon,
    Plus,
    RefreshCw,
    Search,
    X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface ResponseColumn {
    id: string;
    nodeId: string;
    kind: "menu" | "input";
    label: string;
    question: string;
    fieldKey?: string;
    options?: string[];
}

export interface QuestionSummary extends ResponseColumn {
    totalAnswers: number;
    breakdown: { label: string; count: number; percentage: number }[];
}

export interface ResponseRow {
    runId: string;
    contactJid: string;
    phone: string;
    contactName: string;
    status: string;
    isTest: boolean;
    startedAt: string;
    updatedAt: string;
    answers: Record<string, string>;
    answerValues?: Record<string, string[]>;
}

interface ResponsesPayload {
    metrics: {
        totalRuns: number;
        respondedRuns: number;
        completedRuns: number;
        waitingRuns: number;
        expiredRuns: number;
        responseRate: number;
    };
    columns: ResponseColumn[];
    questions: QuestionSummary[];
    rows: ResponseRow[];
}

interface AnswerFilter {
    columnId: string;
    columnLabel: string;
    value: string;
}

const CHART_COLORS = [
    "#10b981",
    "#3b82f6",
    "#8b5cf6",
    "#f59e0b",
    "#ec4899",
    "#06b6d4",
    "#6366f1",
    "#84cc16",
    "#ef4444",
    "#14b8a6",
    "#f97316",
    "#a855f7",
];

const STATUS_META: Record<string, { label: string; className: string; color: string }> = {
    RUNNING: { label: "Executando", className: "bg-blue-500/15 text-blue-600", color: "#3b82f6" },
    WAITING_INPUT: { label: "Aguardando", className: "bg-violet-500/15 text-violet-600", color: "#8b5cf6" },
    WAITING_DELAY: { label: "Em espera", className: "bg-orange-500/15 text-orange-600", color: "#f59e0b" },
    COMPLETED: { label: "Concluído", className: "bg-emerald-500/15 text-emerald-600", color: "#10b981" },
    FAILED: { label: "Falhou", className: "bg-destructive/15 text-destructive", color: "#ef4444" },
    CANCELLED: { label: "Cancelado", className: "bg-muted text-muted-foreground", color: "#94a3b8" },
    EXPIRED: { label: "Sem resposta", className: "bg-muted text-muted-foreground", color: "#64748b" },
};

function shortLabel(text: string, max = 26): string {
    return text.length > max ? `${text.slice(0, max - 1).trim()}…` : text;
}

function rowValuesForCol(row: ResponseRow, colId: string): string[] {
    if (row.answerValues && Array.isArray(row.answerValues[colId])) {
        return row.answerValues[colId];
    }
    const raw = row.answers[colId];
    return raw ? [raw] : [];
}

function ChartTooltip({
    active,
    payload,
}: {
    active?: boolean;
    payload?: { payload?: { fullLabel?: string; count?: number; percentage?: number; label?: string } }[];
}) {
    if (!active || !payload?.length) return null;
    const item = payload[0]?.payload;
    if (!item) return null;
    return (
        <div className="max-w-xs rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
            <p className="font-semibold">{item.fullLabel || item.label}</p>
            <p className="mt-0.5 text-muted-foreground">
                <b>{item.count ?? 0}</b> resposta(s) · <b>{item.percentage ?? 0}%</b>
            </p>
        </div>
    );
}

function csvEscape(value: string): string {
    const clean = value.replace(/\r?\n/g, " ");
    return `"${clean.replace(/"/g, '""')}"`;
}

export function ResponsesSheet({
    open,
    onOpenChange,
    sessionId,
    flowId,
}: {
    open: boolean;
    onOpenChange: (o: boolean) => void;
    sessionId: string;
    flowId: string;
}) {
    const [loading, setLoading] = useState(true);
    const [includeTests, setIncludeTests] = useState(false);
    const [data, setData] = useState<ResponsesPayload | null>(null);

    // Filtros globais (afetam KPIs, gráficos e tabela ao mesmo tempo)
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | "responded" | "COMPLETED" | "WAITING_INPUT" | "EXPIRED">("all");
    const [answerFilters, setAnswerFilters] = useState<AnswerFilter[]>([]);
    const [draftColId, setDraftColId] = useState<string>("");
    const [draftValue, setDraftValue] = useState<string>("");
    const [chartMode, setChartMode] = useState<"bar" | "pie" | "list">("bar");

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/flows/${sessionId}/${flowId}/responses?includeTests=${includeTests}`);
            const json = await res.json().catch(() => ({}));
            if (res.ok && json.data) {
                setData(json.data);
            } else {
                toast.error(json.message || "Falha ao carregar respostas");
            }
        } catch {
            toast.error("Falha ao carregar respostas");
        } finally {
            setLoading(false);
        }
    }, [sessionId, flowId, includeTests]);

    useEffect(() => {
        if (open) load();
    }, [open, load]);

    // Opções disponíveis por coluna no filtro
    const availableValuesByCol = useMemo(() => {
        const map = new Map<string, string[]>();
        if (!data) return map;
        for (const col of data.columns) {
            const set = new Set<string>(col.options || []);
            for (const row of data.rows) {
                for (const v of rowValuesForCol(row, col.id)) {
                    if (v.trim()) set.add(v.trim());
                }
            }
            map.set(col.id, Array.from(set));
        }
        return map;
    }, [data]);

    // Inicializa seletor de pergunta quando dados carregam
    useEffect(() => {
        if (data?.columns.length && !draftColId) {
            setDraftColId(data.columns[0].id);
        }
    }, [data, draftColId]);

    // Linhas filtradas por busca + status + filtros de resposta (cruzamento!)
    const filteredRows = useMemo(() => {
        if (!data) return [];
        const q = search.trim().toLowerCase();
        return data.rows.filter((row) => {
            if (statusFilter === "responded" && Object.keys(row.answers).length === 0) return false;
            if (statusFilter === "COMPLETED" && row.status !== "COMPLETED") return false;
            if (statusFilter === "EXPIRED" && row.status !== "EXPIRED") return false;
            if (statusFilter === "WAITING_INPUT" && !["RUNNING", "WAITING_INPUT", "WAITING_DELAY"].includes(row.status)) {
                return false;
            }

            // Cada filtro de resposta ativo precisa bater (AND entre perguntas diferentes, OR dentro da mesma pergunta)
            if (answerFilters.length > 0) {
                const byCol = new Map<string, Set<string>>();
                for (const f of answerFilters) {
                    const s = byCol.get(f.columnId) || new Set<string>();
                    s.add(f.value.toLowerCase());
                    byCol.set(f.columnId, s);
                }
                for (const [colId, expectedSet] of byCol.entries()) {
                    const values = rowValuesForCol(row, colId).map((v) => v.trim().toLowerCase());
                    if (!values.some((v) => expectedSet.has(v))) return false;
                }
            }

            if (!q) return true;
            const answerMatch = Object.values(row.answers).some((v) => v.toLowerCase().includes(q));
            return row.contactName.toLowerCase().includes(q) || row.phone.toLowerCase().includes(q) || answerMatch;
        });
    }, [data, search, statusFilter, answerFilters]);

    // Recalcula métricas e gráficos dinamicamente para o subconjunto filtrado
    const computedMetrics = useMemo(() => {
        const total = filteredRows.length;
        const responded = filteredRows.filter((r) => Object.keys(r.answers).length > 0).length;
        const completed = filteredRows.filter((r) => r.status === "COMPLETED").length;
        const waiting = filteredRows.filter((r) => ["RUNNING", "WAITING_INPUT", "WAITING_DELAY"].includes(r.status)).length;
        return {
            totalRuns: total,
            respondedRuns: responded,
            completedRuns: completed,
            waitingRuns: waiting,
            responseRate: total > 0 ? Math.round((responded / total) * 100) : 0,
        };
    }, [filteredRows]);

    const statusChartData = useMemo(() => {
        const counts = new Map<string, number>();
        for (const r of filteredRows) {
            counts.set(r.status, (counts.get(r.status) || 0) + 1);
        }
        const total = filteredRows.length || 1;
        return Array.from(counts.entries()).map(([status, count]) => ({
            status,
            label: STATUS_META[status]?.label || status,
            fullLabel: STATUS_META[status]?.label || status,
            count,
            percentage: Math.round((count / total) * 100),
            color: STATUS_META[status]?.color || "#94a3b8",
        }));
    }, [filteredRows]);

    const computedQuestions = useMemo(() => {
        if (!data) return [];
        return data.columns.map((col) => {
            const counts = new Map<string, { label: string; count: number }>();
            if (col.options) {
                for (const opt of col.options) {
                    counts.set(opt.toLowerCase(), { label: opt, count: 0 });
                }
            }
            let totalRespondents = 0;
            for (const row of filteredRows) {
                const values = rowValuesForCol(row, col.id).map((v) => v.trim()).filter(Boolean);
                if (!values.length) continue;
                totalRespondents++;
                for (const raw of values) {
                    const norm = raw.toLowerCase();
                    const existing = counts.get(norm);
                    if (existing) existing.count += 1;
                    else counts.set(norm, { label: raw, count: 1 });
                }
            }
            const breakdown = Array.from(counts.values())
                .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"))
                .map((entry, idx) => ({
                    label: shortLabel(entry.label, 24),
                    fullLabel: entry.label,
                    count: entry.count,
                    percentage: totalRespondents > 0 ? Math.round((entry.count / totalRespondents) * 100) : 0,
                    color: CHART_COLORS[idx % CHART_COLORS.length],
                }));

            return {
                ...col,
                totalAnswers: totalRespondents,
                breakdown,
            };
        });
    }, [data, filteredRows]);

    const toggleAnswerFilter = (columnId: string, columnLabel: string, value: string) => {
        setAnswerFilters((prev) => {
            const exists = prev.some(
                (f) => f.columnId === columnId && f.value.toLowerCase() === value.toLowerCase()
            );
            if (exists) {
                return prev.filter(
                    (f) => !(f.columnId === columnId && f.value.toLowerCase() === value.toLowerCase())
                );
            }
            return [...prev, { columnId, columnLabel, value }];
        });
    };

    const addDraftFilter = () => {
        if (!draftColId || !draftValue || !data) return;
        const col = data.columns.find((c) => c.id === draftColId);
        if (!col) return;
        toggleAnswerFilter(col.id, col.label, draftValue);
        setDraftValue("");
    };

    const hasActiveFilters = search.trim() !== "" || statusFilter !== "all" || answerFilters.length > 0;

    const clearAllFilters = () => {
        setSearch("");
        setStatusFilter("all");
        setAnswerFilters([]);
    };

    const exportCsv = () => {
        if (!data) return;
        if (!hasActiveFilters) {
            window.open(`/api/flows/${sessionId}/${flowId}/responses?includeTests=${includeTests}&format=csv`, "_blank");
            return;
        }
        const header = ["Contato", "Telefone", "Status", "Teste", "Iniciado em", ...data.columns.map((c) => c.label)];
        const csvLines = [
            header.map(csvEscape).join(";"),
            ...filteredRows.map((row) =>
                [
                    row.contactName,
                    row.phone,
                    row.status,
                    row.isTest ? "Sim" : "Não",
                    new Date(row.startedAt).toLocaleString("pt-BR"),
                    ...data.columns.map((c) => row.answers[c.id] || ""),
                ]
                    .map((v) => csvEscape(String(v)))
                    .join(";")
            ),
        ];
        const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `respostas-filtradas-${flowId}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const draftOptions = availableValuesByCol.get(draftColId) || [];

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-5xl">
                <SheetHeader className="border-b pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                        <div>
                            <SheetTitle className="flex items-center gap-2">
                                <BarChart3 className="h-5 w-5 text-primary" />
                                Respostas & Gráficos do Fluxo
                            </SheetTitle>
                            <SheetDescription>
                                Visualize gráficos interativos e filtre por respostas específicas para cruzar preferências dos clientes.
                            </SheetDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Switch checked={includeTests} onCheckedChange={setIncludeTests} />
                                Incluir testes
                            </label>
                            <Button size="sm" variant="outline" onClick={load} disabled={loading}>
                                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                                Atualizar
                            </Button>
                            <Button size="sm" onClick={exportCsv} disabled={!data || filteredRows.length === 0}>
                                <Download className="h-3.5 w-3.5" />
                                {hasActiveFilters ? `Exportar filtrados (${filteredRows.length})` : "Exportar CSV"}
                            </Button>
                        </div>
                    </div>
                </SheetHeader>

                {loading && !data ? (
                    <div className="flex flex-1 items-center justify-center py-16">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : !data ? null : (
                    <div className="flex flex-1 flex-col gap-4 px-1 pb-6">
                        {/* Barra Global de Filtros por Resposta */}
                        <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative min-w-[200px] flex-1">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Buscar por cliente, telefone ou texto..."
                                        className="h-9 bg-background pl-8"
                                    />
                                </div>

                                <Select
                                    value={statusFilter}
                                    onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
                                >
                                    <SelectTrigger className="h-9 w-[170px] bg-background text-xs">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Todos os status</SelectItem>
                                        <SelectItem value="responded">Com respostas</SelectItem>
                                        <SelectItem value="COMPLETED">Concluídos</SelectItem>
                                        <SelectItem value="WAITING_INPUT">Aguardando</SelectItem>
                                        <SelectItem value="EXPIRED">Sem resposta</SelectItem>
                                    </SelectContent>
                                </Select>

                                {data.columns.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Select
                                            value={draftColId}
                                            onValueChange={(v) => {
                                                setDraftColId(v);
                                                setDraftValue("");
                                            }}
                                        >
                                            <SelectTrigger className="h-9 w-[190px] bg-background text-xs">
                                                <Filter className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
                                                <SelectValue placeholder="Pergunta..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {data.columns.map((c) => (
                                                    <SelectItem key={c.id} value={c.id}>
                                                        {shortLabel(c.label, 34)}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>

                                        <Select
                                            value={draftValue}
                                            onValueChange={setDraftValue}
                                            disabled={draftOptions.length === 0}
                                        >
                                            <SelectTrigger className="h-9 w-[190px] bg-background text-xs">
                                                <SelectValue
                                                    placeholder={
                                                        draftOptions.length ? "Escolher resposta..." : "Sem respostas ainda"
                                                    }
                                                />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {draftOptions.map((opt) => (
                                                    <SelectItem key={opt} value={opt}>
                                                        {shortLabel(opt, 42)}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>

                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            className="h-9"
                                            disabled={!draftValue}
                                            onClick={addDraftFilter}
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Filtrar
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {/* Chips dos filtros ativos */}
                            {(hasActiveFilters || data.rows.length > 0) && (
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-muted-foreground">
                                            Exibindo <b>{filteredRows.length}</b> de <b>{data.rows.length}</b> contato(s)
                                        </span>
                                        {answerFilters.map((f) => (
                                            <Badge
                                                key={`${f.columnId}:${f.value}`}
                                                variant="secondary"
                                                className="gap-1 bg-primary/15 text-primary"
                                            >
                                                <span>
                                                    <b>{shortLabel(f.columnLabel, 18)}:</b> {shortLabel(f.value, 24)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => toggleAnswerFilter(f.columnId, f.columnLabel, f.value)}
                                                    className="rounded-full p-0.5 hover:bg-primary/20"
                                                >
                                                    <X className="h-3 w-3" />
                                                </button>
                                            </Badge>
                                        ))}
                                    </div>
                                    {hasActiveFilters && (
                                        <button
                                            type="button"
                                            onClick={clearAllFilters}
                                            className="font-medium text-destructive hover:underline"
                                        >
                                            Limpar filtros
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Métricas dinâmicas (refletem o filtro ativo) */}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div className="rounded-lg border bg-card p-3">
                                <p className="text-[11px] text-muted-foreground">Contatos no filtro</p>
                                <p className="mt-1 text-2xl font-bold">{computedMetrics.totalRuns}</p>
                            </div>
                            <div className="rounded-lg border bg-card p-3">
                                <p className="text-[11px] text-muted-foreground">Responderam ({computedMetrics.responseRate}%)</p>
                                <p className="mt-1 text-2xl font-bold text-primary">{computedMetrics.respondedRuns}</p>
                            </div>
                            <div className="rounded-lg border bg-card p-3">
                                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />Concluíram tudo
                                </p>
                                <p className="mt-1 text-2xl font-bold text-emerald-600">{computedMetrics.completedRuns}</p>
                            </div>
                            <div className="rounded-lg border bg-card p-3">
                                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                    <Clock className="h-3.5 w-3.5 text-violet-500" />Aguardando resposta
                                </p>
                                <p className="mt-1 text-2xl font-bold text-violet-600">{computedMetrics.waitingRuns}</p>
                            </div>
                        </div>

                        <Tabs defaultValue="charts" className="flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <TabsList>
                                    <TabsTrigger value="charts">Gráficos & Ranking ({computedQuestions.length})</TabsTrigger>
                                    <TabsTrigger value="table">Tabela por Contato ({filteredRows.length})</TabsTrigger>
                                </TabsList>

                                <div className="flex items-center gap-1 rounded-lg border bg-background p-1">
                                    <Button
                                        size="sm"
                                        variant={chartMode === "bar" ? "secondary" : "ghost"}
                                        className="h-7 px-2.5 text-xs"
                                        onClick={() => setChartMode("bar")}
                                    >
                                        <BarChart3 className="h-3.5 w-3.5" /> Barras
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant={chartMode === "pie" ? "secondary" : "ghost"}
                                        className="h-7 px-2.5 text-xs"
                                        onClick={() => setChartMode("pie")}
                                    >
                                        <PieChartIcon className="h-3.5 w-3.5" /> Pizza
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant={chartMode === "list" ? "secondary" : "ghost"}
                                        className="h-7 px-2.5 text-xs"
                                        onClick={() => setChartMode("list")}
                                    >
                                        <ListOrdered className="h-3.5 w-3.5" /> Lista
                                    </Button>
                                </div>
                            </div>

                            <TabsContent value="charts" className="mt-3 space-y-4">
                                {/* Card geral de Status */}
                                {statusChartData.length > 0 && (
                                    <div className="rounded-xl border bg-card p-4">
                                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <h4 className="text-sm font-semibold">Funil de Participação</h4>
                                                <p className="text-xs text-muted-foreground">
                                                    Distribuição do andamento dos contatos selecionados
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {statusChartData.map((s) => (
                                                    <span
                                                        key={s.status}
                                                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px]"
                                                    >
                                                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                                                        {s.label}: <b>{s.count}</b> ({s.percentage}%)
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                                            {statusChartData.map((s) => (
                                                <div
                                                    key={s.status}
                                                    title={`${s.label}: ${s.count} (${s.percentage}%)`}
                                                    style={{ width: `${s.percentage}%`, backgroundColor: s.color }}
                                                    className="h-full transition-all"
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {computedQuestions.length === 0 ? (
                                    <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                                        Este fluxo ainda não possui blocos de <b>Menu / Enquete</b> ou perguntas <b>Input</b> configuradas.
                                    </div>
                                ) : (
                                    <div className="grid gap-4 lg:grid-cols-2">
                                        {computedQuestions.map((q, idx) => {
                                            const chartItems = q.breakdown.slice(0, 10);
                                            const hasVotes = chartItems.some((b) => b.count > 0);
                                            return (
                                                <div key={q.id} className="flex flex-col space-y-3 rounded-xl border bg-card p-4">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div>
                                                            <span className="text-[11px] font-medium uppercase text-muted-foreground">
                                                                Pergunta {idx + 1} · {q.kind === "menu" ? "Opções / Enquete" : "Resposta aberta"}
                                                            </span>
                                                            <h4 className="text-sm font-semibold">{q.label}</h4>
                                                            {q.question && q.question !== q.label && (
                                                                <p className="mt-0.5 text-xs text-muted-foreground">{q.question}</p>
                                                            )}
                                                        </div>
                                                        <Badge variant="secondary" className="shrink-0">
                                                            {q.totalAnswers} respondente(s)
                                                        </Badge>
                                                    </div>

                                                    {!hasVotes ? (
                                                        <p className="py-8 text-center text-xs text-muted-foreground">
                                                            Nenhuma resposta para os filtros atuais.
                                                        </p>
                                                    ) : chartMode === "bar" ? (
                                                        <div className="space-y-2">
                                                            <div style={{ height: Math.max(180, chartItems.length * 34) }} className="w-full">
                                                                <ResponsiveContainer width="100%" height="100%">
                                                                    <BarChart
                                                                        data={chartItems}
                                                                        layout="vertical"
                                                                        margin={{ top: 4, right: 24, left: 4, bottom: 4 }}
                                                                    >
                                                                        <CartesianGrid strokeDasharray="3 3" horizontal={false} opacity={0.25} />
                                                                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                                                                        <YAxis
                                                                            type="category"
                                                                            dataKey="label"
                                                                            width={145}
                                                                            tick={{ fontSize: 11 }}
                                                                        />
                                                                        <Tooltip content={<ChartTooltip />} />
                                                                        <Bar
                                                                            dataKey="count"
                                                                            radius={[0, 6, 6, 0]}
                                                                            className="cursor-pointer"
                                                                            onClick={(entry) => {
                                                                                const val = (entry as unknown as { fullLabel?: string })?.fullLabel;
                                                                                if (val) toggleAnswerFilter(q.id, q.label, val);
                                                                            }}
                                                                        >
                                                                            {chartItems.map((entry) => {
                                                                                const selected = answerFilters.some(
                                                                                    (f) =>
                                                                                        f.columnId === q.id &&
                                                                                        f.value.toLowerCase() === entry.fullLabel.toLowerCase()
                                                                                );
                                                                                return (
                                                                                    <Cell
                                                                                        key={entry.fullLabel}
                                                                                        fill={entry.color}
                                                                                        opacity={
                                                                                            answerFilters.some((f) => f.columnId === q.id) && !selected
                                                                                                ? 0.35
                                                                                                : 1
                                                                                        }
                                                                                    />
                                                                                );
                                                                            })}
                                                                        </Bar>
                                                                    </BarChart>
                                                                </ResponsiveContainer>
                                                            </div>
                                                            <p className="text-[10px] text-muted-foreground">
                                                                Dica: clique em qualquer barra para filtrar os outros gráficos e contatos por essa resposta.
                                                            </p>
                                                        </div>
                                                    ) : chartMode === "pie" ? (
                                                        <div className="grid items-center gap-3 sm:grid-cols-[180px_1fr]">
                                                            <div className="h-[190px] w-full">
                                                                <ResponsiveContainer width="100%" height="100%">
                                                                    <PieChart>
                                                                        <Pie
                                                                            data={chartItems.filter((i) => i.count > 0)}
                                                                            dataKey="count"
                                                                            nameKey="label"
                                                                            innerRadius={42}
                                                                            outerRadius={76}
                                                                            paddingAngle={2}
                                                                            className="cursor-pointer"
                                                                            onClick={(entry) => {
                                                                                const val = (entry as unknown as { fullLabel?: string })?.fullLabel;
                                                                                if (val) toggleAnswerFilter(q.id, q.label, val);
                                                                            }}
                                                                        >
                                                                            {chartItems
                                                                                .filter((i) => i.count > 0)
                                                                                .map((entry) => (
                                                                                    <Cell key={entry.fullLabel} fill={entry.color} />
                                                                                ))}
                                                                        </Pie>
                                                                        <Tooltip content={<ChartTooltip />} />
                                                                    </PieChart>
                                                                </ResponsiveContainer>
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                {chartItems.map((item) => {
                                                                    const selected = answerFilters.some(
                                                                        (f) =>
                                                                            f.columnId === q.id &&
                                                                            f.value.toLowerCase() === item.fullLabel.toLowerCase()
                                                                    );
                                                                    return (
                                                                        <button
                                                                            key={item.fullLabel}
                                                                            type="button"
                                                                            onClick={() => toggleAnswerFilter(q.id, q.label, item.fullLabel)}
                                                                            className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs transition ${
                                                                                selected ? "bg-primary/15 font-semibold" : "hover:bg-muted/60"
                                                                            }`}
                                                                        >
                                                                            <span className="flex min-w-0 items-center gap-1.5">
                                                                                <span
                                                                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                                                    style={{ backgroundColor: item.color }}
                                                                                />
                                                                                <span className="truncate">{item.fullLabel}</span>
                                                                            </span>
                                                                            <span className="shrink-0 text-muted-foreground">
                                                                                {item.count} ({item.percentage}%)
                                                                            </span>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2">
                                                            {chartItems.map((item) => {
                                                                const selected = answerFilters.some(
                                                                    (f) =>
                                                                        f.columnId === q.id &&
                                                                        f.value.toLowerCase() === item.fullLabel.toLowerCase()
                                                                );
                                                                return (
                                                                    <button
                                                                        key={item.fullLabel}
                                                                        type="button"
                                                                        onClick={() => toggleAnswerFilter(q.id, q.label, item.fullLabel)}
                                                                        className={`w-full space-y-1 rounded-md p-1.5 text-left transition ${
                                                                            selected ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted/50"
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center justify-between gap-2 text-xs">
                                                                            <span className="truncate font-medium">{item.fullLabel}</span>
                                                                            <span className="shrink-0 text-muted-foreground">
                                                                                {item.count} ({item.percentage}%)
                                                                            </span>
                                                                        </div>
                                                                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                                                            <div
                                                                                className="h-full rounded-full transition-all"
                                                                                style={{ width: `${item.percentage}%`, backgroundColor: item.color }}
                                                                            />
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </TabsContent>

                            <TabsContent value="table" className="mt-3">
                                <div className="overflow-x-auto rounded-lg border">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Contato</TableHead>
                                                <TableHead>Status</TableHead>
                                                {data.columns.map((c) => (
                                                    <TableHead key={c.id} className="min-w-[160px]">
                                                        {c.label}
                                                    </TableHead>
                                                ))}
                                                <TableHead>Início</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {filteredRows.length === 0 ? (
                                                <TableRow>
                                                    <TableCell
                                                        colSpan={3 + data.columns.length}
                                                        className="py-8 text-center text-xs text-muted-foreground"
                                                    >
                                                        Nenhuma resposta encontrada para os filtros selecionados.
                                                    </TableCell>
                                                </TableRow>
                                            ) : (
                                                filteredRows.map((row) => (
                                                    <TableRow key={row.runId}>
                                                        <TableCell>
                                                            <div className="font-medium">
                                                                {row.contactName}
                                                                {row.isTest && (
                                                                    <Badge variant="outline" className="ml-1.5 text-[10px]">
                                                                        teste
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            <div className="text-[11px] text-muted-foreground">{row.phone}</div>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Badge
                                                                variant="secondary"
                                                                className={STATUS_META[row.status]?.className}
                                                            >
                                                                {STATUS_META[row.status]?.label || row.status}
                                                            </Badge>
                                                        </TableCell>
                                                        {data.columns.map((c) => {
                                                            const vals = rowValuesForCol(row, c.id);
                                                            return (
                                                                <TableCell key={c.id} className="max-w-[260px] whitespace-normal text-xs">
                                                                    {vals.length === 0 ? (
                                                                        <span className="text-muted-foreground/60">—</span>
                                                                    ) : vals.length === 1 ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => toggleAnswerFilter(c.id, c.label, vals[0])}
                                                                            title="Clique para filtrar por esta resposta"
                                                                            className="text-left hover:text-primary hover:underline"
                                                                        >
                                                                            {vals[0]}
                                                                        </button>
                                                                    ) : (
                                                                        <div className="flex flex-wrap gap-1">
                                                                            {vals.map((v, vi) => (
                                                                                <button
                                                                                    key={vi}
                                                                                    type="button"
                                                                                    onClick={() => toggleAnswerFilter(c.id, c.label, v)}
                                                                                    title="Clique para filtrar por esta resposta"
                                                                                    className="rounded bg-muted px-1.5 py-0.5 text-[11px] hover:bg-primary/15 hover:text-primary"
                                                                                >
                                                                                    {v}
                                                                                </button>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                </TableCell>
                                                            );
                                                        })}
                                                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                                            {new Date(row.startedAt).toLocaleString("pt-BR")}
                                                        </TableCell>
                                                    </TableRow>
                                                ))
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </TabsContent>
                        </Tabs>
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}
