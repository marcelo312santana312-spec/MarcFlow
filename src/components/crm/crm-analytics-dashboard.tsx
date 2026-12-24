"use client";

import { useMemo, useState } from "react";
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    BarChart,
    Bar,
    PieChart,
    Pie,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CrmExecutiveKpiCard } from "./crm-executive-kpi-card";
import { CrmSalesGoalsCard } from "./crm-sales-goals-card";
import { CrmPortfolioReport } from "./crm-portfolio-report";
import {
    AlertTriangle,
    CheckCircle2,
    DollarSign,
    TrendingUp,
    UserX,
    Receipt,
    Trophy,
    Smartphone,
    XCircle,
} from "lucide-react";

export interface CrmAnalyticsStage {
    id: string;
    name: string;
    color: string;
    order: number;
    isWon: boolean;
    isLost: boolean;
}

export interface CrmAnalyticsPipeline {
    id: string;
    name: string;
    stages: CrmAnalyticsStage[];
}

export interface CrmAnalyticsDeal {
    id: string;
    pipelineId: string;
    stageId: string;
    sessionId: string;
    title: string;
    valueCents: number;
    status: "OPEN" | "WON" | "LOST";
    priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
    assignedUserId?: string | null;
    assignedUser?: { id: string; name: string | null; email: string } | null;
    lostReason?: string | null;
    followUpAt: string | null;
    lastInteractionAt: string;
    archivedAt?: string | null;
    createdAt: string;
    stage: { id: string; name: string; color: string };
    session: { id: string; sessionId: string; name: string };
}

export interface CrmAnalyticsAgent {
    id: string;
    name: string | null;
    email: string;
}

interface CrmAnalyticsDashboardProps {
    deals: CrmAnalyticsDeal[];
    currentPipeline?: CrmAnalyticsPipeline;
    agents: CrmAnalyticsAgent[];
    sessionFilter: string;
    stalledHours: number;
    isStaff: boolean;
}

type PeriodKey = "TODAY" | "7D" | "30D" | "90D" | "ALL";

const PERIOD_LABELS: Record<PeriodKey, string> = {
    TODAY: "Hoje",
    "7D": "Últimos 7 dias",
    "30D": "Últimos 30 dias",
    "90D": "Últimos 90 dias",
    ALL: "Todo o período",
};

const PIE_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#64748b"];

function formatBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

function formatShortBRL(reais: number): string {
    if (reais >= 1_000_000) return `R$ ${(reais / 1_000_000).toFixed(1)}M`;
    if (reais >= 1_000) return `R$ ${(reais / 1_000).toFixed(1)}k`;
    return `R$ ${reais.toFixed(0)}`;
}

export function CrmAnalyticsDashboard({
    deals,
    currentPipeline,
    agents,
    sessionFilter,
    stalledHours,
    isStaff,
}: CrmAnalyticsDashboardProps) {
    const [period, setPeriod] = useState<PeriodKey>("30D");
    const [agentFilter, setAgentFilter] = useState<string>("ALL");

    const scopedDeals = useMemo(() => {
        const now = new Date();
        let startCutoff: number | null = null;
        if (period === "TODAY") {
            const start = new Date(now);
            start.setHours(0, 0, 0, 0);
            startCutoff = start.getTime();
        } else if (period === "7D") {
            startCutoff = now.getTime() - 7 * 24 * 3600_000;
        } else if (period === "30D") {
            startCutoff = now.getTime() - 30 * 24 * 3600_000;
        } else if (period === "90D") {
            startCutoff = now.getTime() - 90 * 24 * 3600_000;
        }

        return deals.filter((d) => {
            if (d.archivedAt) return false;
            if (currentPipeline && d.pipelineId !== currentPipeline.id) return false;
            if (
                sessionFilter !== "ALL" &&
                d.session?.sessionId !== sessionFilter &&
                d.sessionId !== sessionFilter
            ) {
                return false;
            }
            if (agentFilter === "UNASSIGNED" && d.assignedUserId) return false;
            if (agentFilter !== "ALL" && agentFilter !== "UNASSIGNED" && d.assignedUserId !== agentFilter) {
                return false;
            }
            if (startCutoff !== null) {
                const createdMs = new Date(d.createdAt).getTime();
                if (createdMs < startCutoff) return false;
            }
            return true;
        });
    }, [deals, currentPipeline, sessionFilter, agentFilter, period]);

    const metrics = useMemo(() => {
        const nowMs = Date.now();
        const stalledCutoffMs = stalledHours * 3600_000;

        const open = scopedDeals.filter((d) => d.status === "OPEN");
        const won = scopedDeals.filter((d) => d.status === "WON");
        const lost = scopedDeals.filter((d) => d.status === "LOST");

        const openCents = open.reduce((acc, d) => acc + d.valueCents, 0);
        const wonCents = won.reduce((acc, d) => acc + d.valueCents, 0);
        const avgTicketCents = won.length > 0 ? Math.round(wonCents / won.length) : 0;
        const closedCount = won.length + lost.length;
        const conversionRate = closedCount > 0 ? Math.round((won.length / closedCount) * 100) : 0;

        const stalled = open.filter((d) => nowMs - new Date(d.lastInteractionAt || d.createdAt).getTime() >= stalledCutoffMs);
        const stalledCents = stalled.reduce((acc, d) => acc + d.valueCents, 0);
        const unassignedCount = open.filter((d) => !d.assignedUserId).length;

        return {
            totalCount: scopedDeals.length,
            openCount: open.length,
            openCents,
            wonCount: won.length,
            wonCents,
            lostCount: lost.length,
            avgTicketCents,
            conversionRate,
            stalledCount: stalled.length,
            stalledCents,
            unassignedCount,
        };
    }, [scopedDeals, stalledHours]);

    // 1. Evolução temporal (Leads criados vs Ganhos)
    const timelineData = useMemo(() => {
        const buckets = new Map<string, { sortKey: string; label: string; leads: number; ganhos: number; receita: number }>();
        const useMonthBucket = period === "ALL" && scopedDeals.length > 0;

        for (const d of scopedDeals) {
            const dt = new Date(d.createdAt);
            const y = dt.getFullYear();
            const m = String(dt.getMonth() + 1).padStart(2, "0");
            const day = String(dt.getDate()).padStart(2, "0");
            const sortKey = useMonthBucket ? `${y}-${m}` : `${y}-${m}-${day}`;
            const label = useMonthBucket ? `${m}/${String(y).slice(2)}` : `${day}/${m}`;

            const cur = buckets.get(sortKey) || { sortKey, label, leads: 0, ganhos: 0, receita: 0 };
            cur.leads += 1;
            if (d.status === "WON") {
                cur.ganhos += 1;
                cur.receita += Math.round(d.valueCents / 100);
            }
            buckets.set(sortKey, cur);
        }

        return [...buckets.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey)).slice(-31);
    }, [scopedDeals, period]);

    // 2. Funil por Etapa
    const stageData = useMemo(() => {
        const orderedStages = currentPipeline?.stages
            ? [...currentPipeline.stages].sort((a, b) => a.order - b.order)
            : [];

        return orderedStages.map((stage) => {
            const list = scopedDeals.filter((d) => d.stageId === stage.id);
            const totalReais = Math.round(list.reduce((acc, d) => acc + d.valueCents, 0) / 100);
            return {
                name: stage.name.length > 22 ? `${stage.name.slice(0, 20)}…` : stage.name,
                fullName: stage.name,
                color: stage.color || "#3b82f6",
                quantidade: list.length,
                valor: totalReais,
            };
        });
    }, [scopedDeals, currentPipeline]);

    // 3. Desempenho por Sessão WhatsApp
    const sessionData = useMemo(() => {
        const map = new Map<string, { name: string; total: number; wonCount: number; wonCents: number }>();
        for (const d of scopedDeals) {
            const key = d.session?.sessionId || d.sessionId || "sem-sessao";
            const label = d.session?.name || d.session?.sessionId || "Sem sessão";
            const cur = map.get(key) || { name: label, total: 0, wonCount: 0, wonCents: 0 };
            cur.total += 1;
            if (d.status === "WON") {
                cur.wonCount += 1;
                cur.wonCents += d.valueCents;
            }
            map.set(key, cur);
        }
        return [...map.values()].sort((a, b) => b.total - a.total);
    }, [scopedDeals]);

    // 4. Ranking por Consultor
    const agentRanking = useMemo(() => {
        const map = new Map<
            string,
            { id: string; name: string; open: number; won: number; lost: number; wonCents: number; openCents: number }
        >();

        for (const d of scopedDeals) {
            const key = d.assignedUserId || "__unassigned__";
            const label = d.assignedUser?.name || d.assignedUser?.email || (d.assignedUserId ? "Consultor" : "Sem responsável");
            const cur = map.get(key) || { id: key, name: label, open: 0, won: 0, lost: 0, wonCents: 0, openCents: 0 };
            if (d.status === "OPEN") {
                cur.open += 1;
                cur.openCents += d.valueCents;
            } else if (d.status === "WON") {
                cur.won += 1;
                cur.wonCents += d.valueCents;
            } else if (d.status === "LOST") {
                cur.lost += 1;
            }
            map.set(key, cur);
        }

        return [...map.values()]
            .map((a) => {
                const closed = a.won + a.lost;
                return {
                    ...a,
                    total: a.open + a.won + a.lost,
                    conversion: closed > 0 ? Math.round((a.won / closed) * 100) : 0,
                };
            })
            .sort((a, b) => b.wonCents - a.wonCents || b.won - a.won || b.total - a.total);
    }, [scopedDeals]);

    // 5. Principais Motivos de Perda
    const lostReasons = useMemo(() => {
        const map = new Map<string, number>();
        for (const d of scopedDeals) {
            if (d.status !== "LOST") continue;
            const reason = (d.lostReason || "").trim() || "Sem motivo informado";
            map.set(reason, (map.get(reason) || 0) + 1);
        }
        const totalLost = scopedDeals.filter((d) => d.status === "LOST").length || 1;
        return [...map.entries()]
            .map(([reason, count]) => ({
                reason,
                count,
                pct: Math.round((count / totalLost) * 100),
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);
    }, [scopedDeals]);

    return (
        <div className="space-y-4">
            {/* Relatório Executivo de KPIs (consolidado com datas livres, arquivados e exportação) */}
            <CrmExecutiveKpiCard
                pipelineId={currentPipeline?.id}
                sessionFilter={sessionFilter}
                agentFilter={agentFilter}
            />

            {/* Metas Mensais por Consultor & Termômetro */}
            <CrmSalesGoalsCard
                pipelineId={currentPipeline?.id}
                sessionFilter={sessionFilter}
            />

            {/* Relatório Completo de Carteira & Jornada dos Leads (Lead a Lead + Excel 3 abas) */}
            <CrmPortfolioReport
                pipelineId={currentPipeline?.id}
                sessionFilter={sessionFilter}
                agentFilter={agentFilter}
            />

            {/* Barra de filtros do Dashboard */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">
                        Visão Gerencial — {currentPipeline?.name || "Funil de Vendas"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                        Analisando <span className="font-semibold text-foreground">{metrics.totalCount}</span> negócio(s) em{" "}
                        <span className="font-medium">{PERIOD_LABELS[period]}</span>
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Select value={period} onValueChange={(v) => setPeriod(v as PeriodKey)}>
                        <SelectTrigger className="h-8 w-[165px] text-xs">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="TODAY">Hoje</SelectItem>
                            <SelectItem value="7D">Últimos 7 dias</SelectItem>
                            <SelectItem value="30D">Últimos 30 dias</SelectItem>
                            <SelectItem value="90D">Últimos 90 dias</SelectItem>
                            <SelectItem value="ALL">Todo o período</SelectItem>
                        </SelectContent>
                    </Select>
                    {!isStaff && (
                        <Select value={agentFilter} onValueChange={setAgentFilter}>
                            <SelectTrigger className="h-8 w-[190px] text-xs">
                                <SelectValue placeholder="Todos os consultores" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Todos os consultores</SelectItem>
                                <SelectItem value="UNASSIGNED">Sem responsável</SelectItem>
                                {agents.map((a) => (
                                    <SelectItem key={a.id} value={a.id}>
                                        {a.name || a.email}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                </div>
            </div>

            {/* 6 KPIs Executivos */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Em Aberto</CardTitle>
                        <DollarSign className="h-4 w-4 text-blue-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold">{formatBRL(metrics.openCents)}</div>
                        <p className="text-[11px] text-muted-foreground">{metrics.openCount} negócio(s)</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Vendas Fechadas</CardTitle>
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold text-emerald-600">{formatBRL(metrics.wonCents)}</div>
                        <p className="text-[11px] text-muted-foreground">{metrics.wonCount} ganho(s)</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Ticket Médio</CardTitle>
                        <Receipt className="h-4 w-4 text-indigo-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold">{formatBRL(metrics.avgTicketCents)}</div>
                        <p className="text-[11px] text-muted-foreground">Por venda ganha</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Conversão</CardTitle>
                        <TrendingUp className="h-4 w-4 text-emerald-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold">{metrics.conversionRate}%</div>
                        <p className="text-[11px] text-muted-foreground">
                            {metrics.wonCount}G / {metrics.lostCount}P
                        </p>
                    </CardContent>
                </Card>

                <Card className={metrics.stalledCount > 0 ? "border-amber-500/40 bg-amber-500/5" : ""}>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Parados (+{stalledHours}h)</CardTitle>
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold text-amber-600 dark:text-amber-400">
                            {formatBRL(metrics.stalledCents)}
                        </div>
                        <p className="text-[11px] text-muted-foreground">{metrics.stalledCount} card(s) esfriando</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Sem Responsável</CardTitle>
                        <UserX className="h-4 w-4 text-rose-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold">{metrics.unassignedCount}</div>
                        <p className="text-[11px] text-muted-foreground">Aguardando atribuição</p>
                    </CardContent>
                </Card>
            </div>

            {/* Linha 1 de Gráficos: Evolução Temporal + Funil por Etapa */}
            <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold">Evolução de Leads vs. Vendas Fechadas</CardTitle>
                        <CardDescription className="text-xs">
                            Volume de novos negócios criados e ganhos no período selecionado
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {timelineData.length === 0 ? (
                            <div className="flex h-[260px] items-center justify-center text-xs text-muted-foreground">
                                Nenhum negócio encontrado neste período.
                            </div>
                        ) : (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={timelineData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="crmLeadsGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                            </linearGradient>
                                            <linearGradient id="crmWonGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                                                <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                                        <Tooltip
                                            contentStyle={{
                                                borderRadius: 10,
                                                fontSize: 12,
                                            }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Area
                                            type="monotone"
                                            dataKey="leads"
                                            name="Novos Leads"
                                            stroke="#3b82f6"
                                            strokeWidth={2}
                                            fill="url(#crmLeadsGrad)"
                                        />
                                        <Area
                                            type="monotone"
                                            dataKey="ganhos"
                                            name="Vendas Fechadas"
                                            stroke="#10b981"
                                            strokeWidth={2}
                                            fill="url(#crmWonGrad)"
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold">Funil por Etapa (Gargalos)</CardTitle>
                        <CardDescription className="text-xs">
                            Quantidade de negócios e valor acumulado em cada coluna do Kanban
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {stageData.length === 0 ? (
                            <div className="flex h-[260px] items-center justify-center text-xs text-muted-foreground">
                                Nenhuma etapa cadastrada neste funil.
                            </div>
                        ) : (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart
                                        data={stageData}
                                        layout="vertical"
                                        margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                                    >
                                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" horizontal={false} />
                                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                                        <YAxis type="category" dataKey="name" width={125} tick={{ fontSize: 11 }} />
                                        <Tooltip
                                            formatter={(value: any, name: any) =>
                                                name === "valor" ? [formatShortBRL(Number(value)), "Valor"] : [value, "Negócios"]
                                            }
                                            contentStyle={{ borderRadius: 10, fontSize: 12 }}
                                        />
                                        <Bar dataKey="quantidade" name="Negócios" radius={[0, 6, 6, 0]}>
                                            {stageData.map((entry, idx) => (
                                                <Cell key={idx} fill={entry.color || PIE_COLORS[idx % PIE_COLORS.length]} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Linha 2: Ranking de Consultores + Origem por Sessão WhatsApp + Motivos de Perda */}
            <div className="grid gap-4 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                    <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                            <Trophy className="h-4 w-4 text-amber-500" />
                            Ranking de Consultores / Vendedores
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Negócios em aberto, ganhos, perdidos, taxa de conversão e receita fechada
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {agentRanking.length === 0 ? (
                            <p className="py-10 text-center text-xs text-muted-foreground">
                                Nenhum negócio encontrado neste período.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="border-b text-left text-[11px] text-muted-foreground">
                                            <th className="py-2 pr-2 font-medium">Consultor</th>
                                            <th className="py-2 px-2 text-center font-medium">Abertos</th>
                                            <th className="py-2 px-2 text-center font-medium">Ganhos</th>
                                            <th className="py-2 px-2 text-center font-medium">Perdidos</th>
                                            <th className="py-2 px-2 text-center font-medium">Conv.</th>
                                            <th className="py-2 pl-2 text-right font-medium">Receita Fechada</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/50">
                                        {agentRanking.map((a, idx) => (
                                            <tr key={a.id} className="hover:bg-muted/30">
                                                <td className="py-2.5 pr-2 font-medium text-foreground">
                                                    <span className="mr-1.5 text-[11px] text-muted-foreground">#{idx + 1}</span>
                                                    {a.name}
                                                </td>
                                                <td className="py-2.5 px-2 text-center">{a.open}</td>
                                                <td className="py-2.5 px-2 text-center font-semibold text-emerald-600">
                                                    {a.won}
                                                </td>
                                                <td className="py-2.5 px-2 text-center text-rose-500">{a.lost}</td>
                                                <td className="py-2.5 px-2 text-center">
                                                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                                                        {a.conversion}%
                                                    </Badge>
                                                </td>
                                                <td className="py-2.5 pl-2 text-right font-semibold text-emerald-600">
                                                    {formatBRL(a.wonCents)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <div className="space-y-4">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                                <Smartphone className="h-4 w-4 text-emerald-500" />
                                Por Número de WhatsApp
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            {sessionData.length === 0 ? (
                                <p className="py-8 text-center text-xs text-muted-foreground">Sem dados no período.</p>
                            ) : (
                                <>
                                    <div className="h-[160px] w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <PieChart>
                                                <Pie
                                                    data={sessionData}
                                                    dataKey="total"
                                                    nameKey="name"
                                                    cx="50%"
                                                    cy="50%"
                                                    innerRadius={40}
                                                    outerRadius={66}
                                                    paddingAngle={3}
                                                >
                                                    {sessionData.map((_, idx) => (
                                                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                                                    ))}
                                                </Pie>
                                                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                                            </PieChart>
                                        </ResponsiveContainer>
                                    </div>
                                    <div className="mt-2 space-y-1.5">
                                        {sessionData.map((s, idx) => (
                                            <div key={s.name} className="flex items-center justify-between text-xs">
                                                <div className="flex min-w-0 items-center gap-2">
                                                    <span
                                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                                                    />
                                                    <span className="truncate font-medium">{s.name}</span>
                                                </div>
                                                <span className="shrink-0 text-[11px] text-muted-foreground">
                                                    {s.total} lead(s) • {s.wonCount}G
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                                <XCircle className="h-4 w-4 text-rose-500" />
                                Principais Motivos de Perda
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            {lostReasons.length === 0 ? (
                                <p className="py-4 text-center text-xs text-muted-foreground">
                                    Nenhum negócio perdido neste período.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {lostReasons.map((r) => (
                                        <div key={r.reason} className="space-y-1">
                                            <div className="flex items-center justify-between gap-2 text-xs">
                                                <span className="truncate font-medium">{r.reason}</span>
                                                <span className="shrink-0 text-[11px] text-muted-foreground">
                                                    {r.count} ({r.pct}%)
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className="h-full rounded-full bg-rose-500/80"
                                                    style={{ width: `${Math.max(6, r.pct)}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
