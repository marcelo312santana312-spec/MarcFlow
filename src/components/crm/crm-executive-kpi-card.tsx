"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
    AlertTriangle,
    Calendar,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Copy,
    Download,
    FileSpreadsheet,
    FileText,
    Loader2,
    RefreshCw,
    Send,
    Users,
    Briefcase,
} from "lucide-react";

interface StageBreakdown {
    id: string;
    name: string;
    color: string;
    order: number;
    isWon: boolean;
    isLost: boolean;
    total: number;
    active: number;
    archived: number;
    open: number;
    won: number;
    lost: number;
    valueCents: number;
}

interface KpiReportData {
    pipeline: { id: string; name: string };
    filters: { from: string | null; to: string | null; includeArchived: boolean };
    period: { firstDealAt: string | null; lastDealAt: string | null };
    totals: {
        leads: number;
        activeLeads: number;
        archivedLeads: number;
        workedLeads: number;
        workedPct: number;
        proposalsSent: number;
        proposalsWon: number;
        primaryWonStageName: string | null;
        primaryWonCount: number;
        proposalsInProgress: number;
        attendanceInProgress: number;
        lost: number;
        wonOverLeadsPct: number;
        wonOverProposalsPct: number;
        wonValueCents: number;
        openProposalValueCents: number;
    };
    multipleWonStages: string[];
    stagesBreakdown: StageBreakdown[];
}

interface CrmExecutiveKpiCardProps {
    pipelineId?: string;
    sessionFilter: string;
    agentFilter: string;
}

function formatDateBR(isoOrYmd: string | null): string {
    if (!isoOrYmd) return "—";
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) {
        const [y, m, d] = isoOrYmd.split("-");
        return `${d}/${m}/${y}`;
    }
    const dt = new Date(isoOrYmd);
    if (Number.isNaN(dt.getTime())) return "—";
    return dt.toLocaleDateString("pt-BR");
}

function formatBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

function todayYmd(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function firstDayOfMonthYmd(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`;
}

export function CrmExecutiveKpiCard({
    pipelineId,
    sessionFilter,
    agentFilter,
}: CrmExecutiveKpiCardProps) {
    const [fromDate, setFromDate] = useState<string>("");
    const [toDate, setToDate] = useState<string>("");
    const [includeArchived, setIncludeArchived] = useState<boolean>(true);
    const [loading, setLoading] = useState<boolean>(false);
    const [data, setData] = useState<KpiReportData | null>(null);
    const [copied, setCopied] = useState<boolean>(false);
    const [showBreakdown, setShowBreakdown] = useState<boolean>(false);

    const fetchKpis = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (pipelineId) params.set("pipelineId", pipelineId);
            if (sessionFilter && sessionFilter !== "ALL") params.set("sessionId", sessionFilter);
            if (agentFilter && agentFilter !== "ALL") params.set("agentId", agentFilter);
            if (fromDate) params.set("from", fromDate);
            if (toDate) params.set("to", toDate);
            params.set("includeArchived", includeArchived ? "true" : "false");

            const res = await fetch(`/api/crm/kpis?${params.toString()}`);
            const json = await res.json();
            if (res.ok && json.status) {
                setData(json.data);
            } else {
                toast.error(json.message || "Erro ao carregar KPIs executivos");
            }
        } catch {
            toast.error("Erro ao consultar relatório executivo de KPIs");
        } finally {
            setLoading(false);
        }
    }, [pipelineId, sessionFilter, agentFilter, fromDate, toDate, includeArchived]);

    useEffect(() => {
        fetchKpis();
    }, [fetchKpis]);

    const periodLabel = (() => {
        if (!data) return "—";
        const start = fromDate ? formatDateBR(fromDate) : formatDateBR(data.period.firstDealAt);
        const end = toDate ? formatDateBR(toDate) : formatDateBR(todayYmd());
        if (start === "—") return "Sem registros no período";
        return `${start} a ${end}`;
    })();

    const handleCopyWhatsApp = async () => {
        if (!data) return;
        const t = data.totals;
        const lines = [
            `📊 *Relatório Executivo do CRM — ${data.pipeline.name}*`,
            `• *Período:* ${periodLabel}`,
            `• *Leads:* ${t.leads}${includeArchived ? ` (${t.activeLeads} ativos + ${t.archivedLeads} arquivados)` : " (somente ativos)"}`,
            `• *Leads trabalhados:* ${t.workedLeads} (${t.workedPct}%)`,
            `• *Propostas enviadas:* ${t.proposalsSent}`,
            `• *Propostas fechadas:* ${t.proposalsWon}${t.wonValueCents > 0 ? ` (${formatBRL(t.wonValueCents)})` : ""}`,
            `• *Propostas em trabalho:* ${t.proposalsInProgress}${t.attendanceInProgress > 0 ? ` (+ ${t.attendanceInProgress} em atendimento)` : ""}`,
            `• *Perdidos:* ${t.lost}`,
            "",
            "📌 *Distribuição por etapa:*",
            ...data.stagesBreakdown
                .filter((s) => s.total > 0)
                .map(
                    (s) =>
                        `  - ${s.name}: ${s.total}${includeArchived && s.archived > 0 ? ` (${s.active} ativos, ${s.archived} arq.)` : ""}`
                ),
        ];

        try {
            await navigator.clipboard.writeText(lines.join("\n"));
            setCopied(true);
            toast.success("Relatório copiado! Pronto para colar no WhatsApp.");
            setTimeout(() => setCopied(false), 2500);
        } catch {
            toast.error("Não foi possível copiar automaticamente");
        }
    };

    const handleExportCsv = () => {
        if (!data) return;
        const t = data.totals;
        const sep = ";";
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

        const rows: string[] = [
            ["Indicador (KPI)", "Valor", "Detalhes"].map(esc).join(sep),
            ["Funil", data.pipeline.name, ""].map(esc).join(sep),
            ["Período", periodLabel, includeArchived ? "Incluindo arquivados" : "Somente ativos"].map(esc).join(sep),
            ["Leads", t.leads, `${t.activeLeads} ativos / ${t.archivedLeads} arquivados`].map(esc).join(sep),
            ["Leads trabalhados", t.workedLeads, `${t.workedPct}% do total de leads`].map(esc).join(sep),
            ["Propostas enviadas", t.proposalsSent, "Acumulado no período"].map(esc).join(sep),
            ["Propostas fechadas", t.proposalsWon, t.wonValueCents > 0 ? formatBRL(t.wonValueCents) : ""].map(esc).join(sep),
            [
                "Propostas em trabalho",
                t.proposalsInProgress,
                t.attendanceInProgress > 0 ? `+ ${t.attendanceInProgress} em atendimento` : "",
            ]
                .map(esc)
                .join(sep),
            ["Perdidos", t.lost, ""].map(esc).join(sep),
            "",
            ["Etapa", "Total", "Ativos", "Arquivados", "Abertos", "Ganhos", "Perdidos", "Valor (R$)"].map(esc).join(sep),
            ...data.stagesBreakdown.map((s) =>
                [
                    s.name,
                    s.total,
                    s.active,
                    s.archived,
                    s.open,
                    s.won,
                    s.lost,
                    (s.valueCents / 100).toFixed(2).replace(".", ","),
                ]
                    .map(esc)
                    .join(sep)
            ),
        ];

        const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const slug = data.pipeline.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-");
        a.href = url;
        a.download = `relatorio-kpis-crm-${slug}-${todayYmd()}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success("Arquivo CSV exportado!");
    };

    const t = data?.totals;

    return (
        <Card className="border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.03]">
            <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <FileSpreadsheet className="h-4 w-4 text-primary" />
                            Relatório Executivo de KPIs
                            {data?.pipeline?.name && (
                                <Badge variant="secondary" className="text-[11px] font-normal">
                                    {data.pipeline.name}
                                </Badge>
                            )}
                        </CardTitle>
                        <CardDescription className="text-xs mt-0.5">
                            Consolidado completo desde o início do uso ou por intervalo livre — pronto para copiar no WhatsApp ou exportar em planilha.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={fetchKpis}
                            disabled={loading}
                            className="h-8 text-xs gap-1.5"
                        >
                            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                            Atualizar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleCopyWhatsApp}
                            disabled={!data || loading}
                            className="h-8 text-xs gap-1.5"
                        >
                            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                            {copied ? "Copiado!" : "Copiar p/ WhatsApp"}
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleExportCsv}
                            disabled={!data || loading}
                            className="h-8 text-xs gap-1.5"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Exportar CSV
                        </Button>
                    </div>
                </div>

                {/* Filtros do relatório */}
                <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                    <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Data inicial</Label>
                        <Input
                            type="date"
                            value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)}
                            className="h-8 w-[145px] text-xs bg-background"
                        />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Data final</Label>
                        <Input
                            type="date"
                            value={toDate}
                            onChange={(e) => setToDate(e.target.value)}
                            className="h-8 w-[145px] text-xs bg-background"
                        />
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant={!fromDate && !toDate ? "secondary" : "ghost"}
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => {
                                setFromDate("");
                                setToDate("");
                            }}
                        >
                            Desde o início
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => {
                                setFromDate(firstDayOfMonthYmd());
                                setToDate(todayYmd());
                            }}
                        >
                            Este mês
                        </Button>
                    </div>
                    <div className="ml-auto flex items-center gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1.5">
                        <Switch
                            id="kpi-include-archived"
                            checked={includeArchived}
                            onCheckedChange={setIncludeArchived}
                        />
                        <Label htmlFor="kpi-include-archived" className="text-xs cursor-pointer">
                            Incluir arquivados
                        </Label>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-3">
                {loading && !data ? (
                    <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Consolidando indicadores do CRM...
                    </div>
                ) : !data || !t ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                        Nenhum dado encontrado para os filtros selecionados.
                    </div>
                ) : (
                    <>
                        {/* 6 KPIs executivos */}
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                            <div className="rounded-lg border bg-background/80 p-3">
                                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                                    <span>Período</span>
                                    <Calendar className="h-3.5 w-3.5 text-primary" />
                                </div>
                                <div className="mt-1.5 text-sm font-bold leading-snug">{periodLabel}</div>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                    {includeArchived ? "Ativos + arquivados" : "Somente ativos"}
                                </p>
                            </div>

                            <div className="rounded-lg border bg-background/80 p-3">
                                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                                    <span>Leads</span>
                                    <Users className="h-3.5 w-3.5 text-blue-600" />
                                </div>
                                <div className="mt-1.5 text-2xl font-bold">{t.leads}</div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {t.activeLeads} ativos · {t.archivedLeads} arq.
                                </p>
                            </div>

                            <div className="rounded-lg border bg-background/80 p-3">
                                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                                    <span>Leads trabalhados</span>
                                    <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
                                </div>
                                <div className="mt-1.5 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                                    {t.workedLeads}
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {t.workedPct}% do total de leads
                                </p>
                            </div>

                            <div className="rounded-lg border bg-background/80 p-3">
                                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                                    <span>Propostas enviadas</span>
                                    <Send className="h-3.5 w-3.5 text-amber-600" />
                                </div>
                                <div className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
                                    {t.proposalsSent}
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    Acumulado no período
                                </p>
                            </div>

                            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                                    <span>Propostas fechadas</span>
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                </div>
                                <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                                    {t.proposalsWon}
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {t.wonValueCents > 0
                                        ? formatBRL(t.wonValueCents)
                                        : `${t.wonOverProposalsPct}% das propostas`}
                                </p>
                            </div>

                            <div className="rounded-lg border bg-background/80 p-3">
                                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                                    <span>Propostas em trabalho</span>
                                    <FileText className="h-3.5 w-3.5 text-sky-600" />
                                </div>
                                <div className="mt-1.5 text-2xl font-bold text-sky-600 dark:text-sky-400">
                                    {t.proposalsInProgress}
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {t.attendanceInProgress > 0
                                        ? `+ ${t.attendanceInProgress} em atendimento`
                                        : "Abertas em proposta"}
                                </p>
                            </div>
                        </div>

                        {/* Alerta de configuração caso existam 2+ etapas marcadas como isWon */}
                        {data.multipleWonStages.length > 1 && (
                            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                <span>
                                    <strong>Atenção na configuração do funil:</strong> há {data.multipleWonStages.length} etapas marcadas como{" "}
                                    <em>Ganho</em> ({data.multipleWonStages.join(", ")}). Em{" "}
                                    <strong>{t.primaryWonStageName}</strong> são <strong>{t.primaryWonCount}</strong> fechadas. Se alguma delas não for venda fechada, desmarque em <em>Editar Funil</em>.
                                </span>
                            </div>
                        )}

                        {/* Detalhamento expansível por etapa */}
                        <div className="pt-1">
                            <button
                                type="button"
                                onClick={() => setShowBreakdown((v) => !v)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                            >
                                {showBreakdown ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                {showBreakdown ? "Ocultar detalhamento por etapa" : "Ver detalhamento por etapa"}
                            </button>

                            {showBreakdown && (
                                <div className="mt-2 overflow-x-auto rounded-lg border">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b bg-muted/40 text-muted-foreground">
                                                <th className="px-3 py-2 text-left font-medium">Etapa</th>
                                                <th className="px-3 py-2 text-center font-medium">Total</th>
                                                <th className="px-3 py-2 text-center font-medium">Ativos</th>
                                                <th className="px-3 py-2 text-center font-medium">Arquivados</th>
                                                <th className="px-3 py-2 text-right font-medium">Valor</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {data.stagesBreakdown.map((s) => (
                                                <tr key={s.id} className="hover:bg-muted/20">
                                                    <td className="px-3 py-1.5 font-medium flex items-center gap-2">
                                                        <span
                                                            className="h-2.5 w-2.5 rounded-full shrink-0"
                                                            style={{ backgroundColor: s.color || "#64748b" }}
                                                        />
                                                        <span>{s.name}</span>
                                                        {s.isWon && (
                                                            <Badge variant="outline" className="text-[10px] py-0 border-emerald-500/40 text-emerald-600">
                                                                Ganho
                                                            </Badge>
                                                        )}
                                                        {s.isLost && (
                                                            <Badge variant="outline" className="text-[10px] py-0 border-rose-500/40 text-rose-600">
                                                                Perdido
                                                            </Badge>
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-1.5 text-center font-semibold">{s.total}</td>
                                                    <td className="px-3 py-1.5 text-center text-muted-foreground">{s.active}</td>
                                                    <td className="px-3 py-1.5 text-center text-muted-foreground">{s.archived}</td>
                                                    <td className="px-3 py-1.5 text-right text-muted-foreground">
                                                        {s.valueCents > 0 ? formatBRL(s.valueCents) : "—"}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
