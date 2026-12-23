"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    ChevronLeft,
    ChevronRight,
    Download,
    FileSpreadsheet,
    Loader2,
    MessageSquare,
    Paperclip,
    RefreshCw,
    Search,
    Table2,
} from "lucide-react";

interface PortfolioRow {
    id: string;
    createdAt: string;
    lastInteractionAt: string;
    daysSinceContact: number;
    title: string;
    contactName: string;
    contactPhone: string;
    contactJid: string;
    sessionSlug: string;
    sessionName: string;
    agentName: string;
    stageId: string;
    stageName: string;
    stageColor: string;
    journeySteps: Array<{ stage: string; date: string; at: string }>;
    journeyText: string;
    status: "OPEN" | "WON" | "LOST";
    archived: boolean;
    conclusion: string;
    lostReason: string;
    priority: string;
    valueCents: number;
    followUpAt: string | null;
    notesCount: number;
    attachmentsCount: number;
    lastNote: string;
    productName: string;
}

interface PortfolioReportData {
    pipeline: { id: string; name: string };
    stages: Array<{ id: string; name: string; color: string }>;
    totals: {
        total: number;
        open: number;
        won: number;
        lost: number;
        archived: number;
        totalValueCents: number;
        wonValueCents: number;
    };
    rows: PortfolioRow[];
    summaryByStage: Array<{
        name: string;
        total: number;
        open: number;
        won: number;
        lost: number;
        archived: number;
        valueCents: number;
    }>;
    summaryByAgent: Array<{
        name: string;
        total: number;
        open: number;
        won: number;
        lost: number;
        archived: number;
        valueCents: number;
        wonValueCents: number;
    }>;
}

interface CrmPortfolioReportProps {
    pipelineId?: string;
    sessionFilter: string;
    agentFilter: string;
}

const PAGE_SIZE = 30;

function formatDateTimeBR(iso: string | null): string {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function formatDateBR(iso: string | null): string {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("pt-BR");
}

function formatBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

function todayYmd(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function firstDayOfMonthYmd(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function priorityLabel(p: string): string {
    if (p === "URGENT") return "Urgente";
    if (p === "HIGH") return "Alta";
    if (p === "LOW") return "Baixa";
    return "Normal";
}

export function CrmPortfolioReport({
    pipelineId,
    sessionFilter,
    agentFilter,
}: CrmPortfolioReportProps) {
    const router = useRouter();
    const [fromDate, setFromDate] = useState<string>("");
    const [toDate, setToDate] = useState<string>("");
    const [conclusion, setConclusion] = useState<string>("ALL");
    const [stageFilter, setStageFilter] = useState<string>("ALL");
    const [includeArchived, setIncludeArchived] = useState<boolean>(true);
    const [searchText, setSearchText] = useState<string>("");
    const [loading, setLoading] = useState<boolean>(false);
    const [data, setData] = useState<PortfolioReportData | null>(null);
    const [page, setPage] = useState<number>(1);

    const fetchReport = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (pipelineId) params.set("pipelineId", pipelineId);
            if (sessionFilter && sessionFilter !== "ALL") params.set("sessionId", sessionFilter);
            if (agentFilter && agentFilter !== "ALL") params.set("agentId", agentFilter);
            if (stageFilter && stageFilter !== "ALL") params.set("stageId", stageFilter);
            if (conclusion && conclusion !== "ALL") params.set("conclusion", conclusion);
            if (fromDate) params.set("from", fromDate);
            if (toDate) params.set("to", toDate);
            params.set("includeArchived", includeArchived ? "true" : "false");

            const res = await fetch(`/api/crm/portfolio-report?${params.toString()}`);
            const json = await res.json();
            if (res.ok && json.status) {
                setData(json.data);
                setPage(1);
            } else {
                toast.error(json.message || "Erro ao carregar relatório da carteira");
            }
        } catch {
            toast.error("Erro ao consultar relatório da carteira");
        } finally {
            setLoading(false);
        }
    }, [pipelineId, sessionFilter, agentFilter, stageFilter, conclusion, fromDate, toDate, includeArchived]);

    useEffect(() => {
        fetchReport();
    }, [fetchReport]);

    const filteredRows = useMemo(() => {
        const rows = data?.rows || [];
        const q = searchText.trim().toLowerCase();
        if (!q) return rows;
        return rows.filter((r) =>
            [
                r.title,
                r.contactName,
                r.contactPhone,
                r.agentName,
                r.stageName,
                r.journeyText,
                r.lostReason,
                r.lastNote,
            ]
                .join(" ")
                .toLowerCase()
                .includes(q)
        );
    }, [data, searchText]);

    const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pageRows = filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    const handleExportExcel = () => {
        if (!data || filteredRows.length === 0) {
            toast.error("Não há registros para exportar.");
            return;
        }
        try {
            const wb = XLSX.utils.book_new();

            // Aba 1: Carteira Completa (Jornada)
            const sheet1Data = filteredRows.map((r) => ({
                "Data de Entrada": formatDateTimeBR(r.createdAt),
                "Cliente / Lead": r.contactName || r.title,
                "Título do Card": r.title,
                "Telefone / WhatsApp": r.contactPhone,
                "Sessão WhatsApp": r.sessionName,
                "Consultor Responsável": r.agentName,
                "Etapa Atual": r.stageName,
                "Jornada de Etapas (Histórico)": r.journeyText,
                "Última Interação": formatDateTimeBR(r.lastInteractionAt),
                "Dias sem Contato": r.daysSinceContact,
                "Conclusão": r.conclusion,
                "Motivo da Perda": r.lostReason || "",
                "Valor (R$)": Number((r.valueCents / 100).toFixed(2)),
                "Prioridade": priorityLabel(r.priority),
                "Próximo Follow-up": r.followUpAt ? formatDateBR(r.followUpAt) : "",
                "Qtd. Notas": r.notesCount,
                "Qtd. Propostas/Anexos": r.attachmentsCount,
                "Última Nota Registrada": r.lastNote,
            }));
            const ws1 = XLSX.utils.json_to_sheet(sheet1Data);
            ws1["!cols"] = [
                { wch: 18 },
                { wch: 24 },
                { wch: 28 },
                { wch: 18 },
                { wch: 20 },
                { wch: 22 },
                { wch: 22 },
                { wch: 46 },
                { wch: 18 },
                { wch: 16 },
                { wch: 18 },
                { wch: 24 },
                { wch: 14 },
                { wch: 12 },
                { wch: 16 },
                { wch: 11 },
                { wch: 18 },
                { wch: 40 },
            ];
            XLSX.utils.book_append_sheet(wb, ws1, "Carteira Completa");

            // Aba 2: Resumo por Etapa
            const sheet2Data = data.summaryByStage.map((s) => ({
                Etapa: s.name,
                Total: s.total,
                "Em Aberto": s.open,
                "Fechados (Ganhos)": s.won,
                Perdidos: s.lost,
                Arquivados: s.archived,
                "Valor Total (R$)": Number((s.valueCents / 100).toFixed(2)),
            }));
            const ws2 = XLSX.utils.json_to_sheet(sheet2Data);
            ws2["!cols"] = [
                { wch: 26 },
                { wch: 10 },
                { wch: 12 },
                { wch: 18 },
                { wch: 12 },
                { wch: 12 },
                { wch: 18 },
            ];
            XLSX.utils.book_append_sheet(wb, ws2, "Resumo por Etapa");

            // Aba 3: Resumo por Consultor
            const sheet3Data = data.summaryByAgent.map((a) => {
                const closed = a.won + a.lost;
                const conv = closed > 0 ? `${Math.round((a.won / closed) * 100)}%` : "0%";
                return {
                    Consultor: a.name,
                    "Total de Leads": a.total,
                    "Em Aberto": a.open,
                    "Fechados (Ganhos)": a.won,
                    Perdidos: a.lost,
                    Arquivados: a.archived,
                    "Conversão (Ganhos/Encerrados)": conv,
                    "Valor Ganho (R$)": Number((a.wonValueCents / 100).toFixed(2)),
                    "Valor Total na Carteira (R$)": Number((a.valueCents / 100).toFixed(2)),
                };
            });
            const ws3 = XLSX.utils.json_to_sheet(sheet3Data);
            ws3["!cols"] = [
                { wch: 26 },
                { wch: 15 },
                { wch: 12 },
                { wch: 18 },
                { wch: 12 },
                { wch: 12 },
                { wch: 26 },
                { wch: 18 },
                { wch: 24 },
            ];
            XLSX.utils.book_append_sheet(wb, ws3, "Resumo por Consultor");

            const slug = data.pipeline.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-");
            XLSX.writeFile(wb, `relatorio-carteira-jornada-${slug}-${todayYmd()}.xlsx`);
            toast.success(`Excel exportado com ${filteredRows.length} leads em 3 abas!`);
        } catch (err) {
            console.error(err);
            toast.error("Erro ao gerar arquivo Excel");
        }
    };

    const handleExportCsv = () => {
        if (!data || filteredRows.length === 0) {
            toast.error("Não há registros para exportar.");
            return;
        }
        const sep = ";";
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
        const headers = [
            "Data de Entrada",
            "Cliente / Lead",
            "Título do Card",
            "Telefone",
            "Sessão",
            "Consultor",
            "Etapa Atual",
            "Jornada de Etapas",
            "Última Interação",
            "Dias sem Contato",
            "Conclusão",
            "Motivo da Perda",
            "Valor (R$)",
            "Prioridade",
            "Próximo Follow-up",
            "Notas",
            "Anexos",
            "Última Nota",
        ];
        const lines = [
            headers.map(esc).join(sep),
            ...filteredRows.map((r) =>
                [
                    formatDateTimeBR(r.createdAt),
                    r.contactName || r.title,
                    r.title,
                    r.contactPhone,
                    r.sessionName,
                    r.agentName,
                    r.stageName,
                    r.journeyText,
                    formatDateTimeBR(r.lastInteractionAt),
                    r.daysSinceContact,
                    r.conclusion,
                    r.lostReason,
                    (r.valueCents / 100).toFixed(2).replace(".", ","),
                    priorityLabel(r.priority),
                    r.followUpAt ? formatDateBR(r.followUpAt) : "",
                    r.notesCount,
                    r.attachmentsCount,
                    r.lastNote,
                ]
                    .map(esc)
                    .join(sep)
            ),
        ];

        const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const slug = data.pipeline.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-");
        a.href = url;
        a.download = `relatorio-carteira-jornada-${slug}-${todayYmd()}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success("CSV exportado!");
    };

    return (
        <Card className="border-border/80">
            <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Table2 className="h-4 w-4 text-primary" />
                            Relatório Completo de Carteira & Jornada dos Leads
                            {data && (
                                <Badge variant="secondary" className="text-[11px] font-normal">
                                    {filteredRows.length} {filteredRows.length === 1 ? "lead" : "leads"}
                                </Badge>
                            )}
                        </CardTitle>
                        <CardDescription className="text-xs mt-0.5">
                            Visão analítica lead a lead com data de entrada, trilha completa de etapas, dias sem contato e conclusão — pronto para trabalhar a carteira ou exportar em Excel (3 abas).
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={fetchReport}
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
                            onClick={handleExportCsv}
                            disabled={loading || filteredRows.length === 0}
                            className="h-8 text-xs gap-1.5"
                        >
                            <Download className="h-3.5 w-3.5" />
                            CSV
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleExportExcel}
                            disabled={loading || filteredRows.length === 0}
                            className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                            Exportar Excel (.xlsx)
                        </Button>
                    </div>
                </div>

                {/* Filtros da Carteira */}
                <div className="mt-3 flex flex-wrap items-end gap-2.5 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                    <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Data inicial</Label>
                        <Input
                            type="date"
                            value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)}
                            className="h-8 w-[140px] text-xs bg-background"
                        />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Data final</Label>
                        <Input
                            type="date"
                            value={toDate}
                            onChange={(e) => setToDate(e.target.value)}
                            className="h-8 w-[140px] text-xs bg-background"
                        />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Conclusão</Label>
                        <Select value={conclusion} onValueChange={setConclusion}>
                            <SelectTrigger className="h-8 w-[150px] text-xs bg-background">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Todas conclusões</SelectItem>
                                <SelectItem value="OPEN">Em Aberto</SelectItem>
                                <SelectItem value="WON">Fechados (Ganhos)</SelectItem>
                                <SelectItem value="LOST">Perdidos</SelectItem>
                                <SelectItem value="ARCHIVED">Somente Arquivados</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Etapa atual</Label>
                        <Select value={stageFilter} onValueChange={setStageFilter}>
                            <SelectTrigger className="h-8 w-[170px] text-xs bg-background">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Todas as etapas</SelectItem>
                                {(data?.stages || []).map((s) => (
                                    <SelectItem key={s.id} value={s.id}>
                                        {s.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1 flex-1 min-w-[180px]">
                        <Label className="text-[11px] text-muted-foreground">Buscar cliente / telefone / nota</Label>
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2" />
                            <Input
                                placeholder="Filtrar..."
                                value={searchText}
                                onChange={(e) => {
                                    setSearchText(e.target.value);
                                    setPage(1);
                                }}
                                className="h-8 pl-8 text-xs bg-background"
                            />
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            size="sm"
                            variant={!fromDate && !toDate ? "secondary" : "ghost"}
                            className="h-8 text-xs px-2"
                            onClick={() => {
                                setFromDate("");
                                setToDate("");
                            }}
                        >
                            Desde o início
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs px-2"
                            onClick={() => {
                                setFromDate(firstDayOfMonthYmd());
                                setToDate(todayYmd());
                            }}
                        >
                            Este mês
                        </Button>
                    </div>
                    {conclusion !== "ARCHIVED" && (
                        <div className="flex items-center gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1.5">
                            <Switch
                                id="portfolio-include-archived"
                                checked={includeArchived}
                                onCheckedChange={setIncludeArchived}
                            />
                            <Label htmlFor="portfolio-include-archived" className="text-xs cursor-pointer">
                                Arquivados
                            </Label>
                        </div>
                    )}
                </div>

                {/* Mini-resumo do recorte */}
                {data && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline">Em Aberto: {data.totals.open}</Badge>
                        <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                            Fechados: {data.totals.won}
                        </Badge>
                        <Badge variant="outline" className="border-rose-500/40 text-rose-700 dark:text-rose-300">
                            Perdidos: {data.totals.lost}
                        </Badge>
                        <Badge variant="outline" className="text-muted-foreground">
                            Arquivados: {data.totals.archived}
                        </Badge>
                        {data.totals.totalValueCents > 0 && (
                            <Badge variant="secondary">
                                Valor no recorte: {formatBRL(data.totals.totalValueCents)}
                            </Badge>
                        )}
                    </div>
                )}
            </CardHeader>

            <CardContent className="space-y-3">
                {loading && !data ? (
                    <div className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Montando jornada dos leads...
                    </div>
                ) : filteredRows.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground">
                        Nenhum lead encontrado com os filtros selecionados.
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto rounded-lg border">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b bg-muted/40 text-muted-foreground">
                                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Entrada</th>
                                        <th className="px-3 py-2 text-left font-medium">Cliente / Telefone</th>
                                        <th className="px-3 py-2 text-left font-medium">Consultor</th>
                                        <th className="px-3 py-2 text-left font-medium">Etapa Atual</th>
                                        <th className="px-3 py-2 text-left font-medium min-w-[240px]">Jornada de Etapas</th>
                                        <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Sem Contato</th>
                                        <th className="px-3 py-2 text-left font-medium">Conclusão</th>
                                        <th className="px-3 py-2 text-right font-medium">Valor</th>
                                        <th className="px-3 py-2 text-center font-medium">Ação</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {pageRows.map((r) => (
                                        <tr key={r.id} className="hover:bg-muted/20 align-top">
                                            <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                                                {formatDateBR(r.createdAt)}
                                            </td>
                                            <td className="px-3 py-2 max-w-[220px]">
                                                <div className="font-semibold text-foreground truncate" title={r.title}>
                                                    {r.contactName || r.title}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground font-mono">
                                                    {r.contactPhone}
                                                </div>
                                                <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                                    <span className="truncate">{r.sessionName}</span>
                                                    {r.attachmentsCount > 0 && (
                                                        <span className="inline-flex items-center gap-0.5 text-blue-600">
                                                            <Paperclip className="h-2.5 w-2.5" />
                                                            {r.attachmentsCount}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                                <span className={r.agentName === "Sem responsável" ? "text-muted-foreground italic" : ""}>
                                                    {r.agentName}
                                                </span>
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1.5 font-medium">
                                                    <span
                                                        className="h-2 w-2 rounded-full shrink-0"
                                                        style={{ backgroundColor: r.stageColor || "#64748b" }}
                                                    />
                                                    {r.stageName}
                                                </span>
                                            </td>
                                            <td className="px-3 py-2 max-w-[320px]">
                                                <div className="flex flex-wrap items-center gap-1">
                                                    {r.journeySteps.map((st, idx) => (
                                                        <span key={idx} className="inline-flex items-center gap-1 text-[11px]">
                                                            <span className="rounded bg-muted px-1.5 py-0.5 font-medium">
                                                                {st.stage}{" "}
                                                                <span className="text-muted-foreground font-normal">({st.date})</span>
                                                            </span>
                                                            {idx < r.journeySteps.length - 1 && (
                                                                <span className="text-muted-foreground">→</span>
                                                            )}
                                                        </span>
                                                    ))}
                                                </div>
                                                {r.lastNote && (
                                                    <p
                                                        className="mt-1 text-[11px] text-muted-foreground line-clamp-1"
                                                        title={r.lastNote}
                                                    >
                                                        📝 {r.lastNote}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-center whitespace-nowrap">
                                                <Badge
                                                    variant="outline"
                                                    className={`text-[10px] ${
                                                        r.status === "OPEN" && !r.archived && r.daysSinceContact >= 7
                                                            ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                                            : r.status === "OPEN" && !r.archived && r.daysSinceContact >= 3
                                                              ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                                              : "text-muted-foreground"
                                                    }`}
                                                >
                                                    {r.daysSinceContact === 0 ? "Hoje" : `${r.daysSinceContact}d`}
                                                </Badge>
                                            </td>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                                <Badge
                                                    variant="outline"
                                                    className={`text-[10px] ${
                                                        r.archived
                                                            ? "text-muted-foreground"
                                                            : r.status === "WON"
                                                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                                              : r.status === "LOST"
                                                                ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                                                : "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                                    }`}
                                                >
                                                    {r.conclusion}
                                                </Badge>
                                                {r.lostReason && (
                                                    <p className="mt-0.5 text-[10px] text-rose-600 max-w-[140px] truncate" title={r.lostReason}>
                                                        {r.lostReason}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-right whitespace-nowrap font-medium">
                                                {r.valueCents > 0 ? formatBRL(r.valueCents) : "—"}
                                            </td>
                                            <td className="px-3 py-2 text-center whitespace-nowrap">
                                                {!r.contactJid.endsWith("@manual") && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-7 px-2 text-[11px] gap-1 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-500/10 dark:text-emerald-300"
                                                        onClick={() =>
                                                            router.push(
                                                                `/dashboard/chat?sessionId=${encodeURIComponent(r.sessionSlug)}&jid=${encodeURIComponent(r.contactJid)}`
                                                            )
                                                        }
                                                    >
                                                        <MessageSquare className="h-3 w-3" />
                                                        Chat
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Paginação */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                                <span>
                                    Mostrando {(currentPage - 1) * PAGE_SIZE + 1}–
                                    {Math.min(currentPage * PAGE_SIZE, filteredRows.length)} de {filteredRows.length} leads
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-xs"
                                        disabled={currentPage <= 1}
                                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    >
                                        <ChevronLeft className="h-3.5 w-3.5" />
                                        Anterior
                                    </Button>
                                    <span className="px-2">
                                        {currentPage} / {totalPages}
                                    </span>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-xs"
                                        disabled={currentPage >= totalPages}
                                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                    >
                                        Próxima
                                        <ChevronRight className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
