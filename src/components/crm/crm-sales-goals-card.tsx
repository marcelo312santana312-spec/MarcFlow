"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
    Edit,
    Loader2,
    Save,
    Target,
    TrendingUp,
    Trophy,
    X,
} from "lucide-react";

interface MemberGoal {
    userId: string;
    name: string;
    email: string;
    role: string;
    targetValueCents: number;
    targetDealsCount: number;
    achievedValueCents: number;
    achievedDealsCount: number;
    valuePct: number;
    dealsPct: number;
    projectedValueCents: number;
    projectedDealsCount: number;
    hasGoal: boolean;
    goalMet: boolean;
}

interface GoalsResponse {
    monthKey: string;
    daysInMonth: number;
    elapsedDays: number;
    canEdit: boolean;
    team: {
        targetValueCents: number;
        achievedValueCents: number;
        valuePct: number;
        projectedValueCents: number;
        targetDealsCount: number;
        achievedDealsCount: number;
        dealsPct: number;
        projectedDealsCount: number;
    };
    members: MemberGoal[];
}

interface CrmSalesGoalsCardProps {
    pipelineId?: string;
    sessionFilter: string;
}

function defaultMonthKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

function barColor(pct: number): string {
    if (pct >= 100) return "bg-emerald-500";
    if (pct >= 70) return "bg-blue-500";
    if (pct >= 40) return "bg-amber-500";
    return "bg-rose-500";
}

export function CrmSalesGoalsCard({ pipelineId, sessionFilter }: CrmSalesGoalsCardProps) {
    const [monthKey, setMonthKey] = useState<string>(defaultMonthKey());
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<GoalsResponse | null>(null);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [draft, setDraft] = useState<Record<string, { valueReais: string; dealsCount: string }>>({});

    const fetchGoals = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ month: monthKey });
            if (pipelineId) params.set("pipelineId", pipelineId);
            if (sessionFilter && sessionFilter !== "ALL") params.set("sessionId", sessionFilter);

            const res = await fetch(`/api/crm/goals?${params.toString()}`);
            const json = await res.json();
            if (res.ok && json.status && json.data) {
                setData(json.data);
                const nextDraft: Record<string, { valueReais: string; dealsCount: string }> = {};
                for (const m of json.data.members as MemberGoal[]) {
                    nextDraft[m.userId] = {
                        valueReais: m.targetValueCents > 0 ? String((m.targetValueCents / 100).toFixed(0)) : "",
                        dealsCount: m.targetDealsCount > 0 ? String(m.targetDealsCount) : "",
                    };
                }
                setDraft(nextDraft);
            }
        } catch {
            // silencioso
        } finally {
            setLoading(false);
        }
    }, [monthKey, pipelineId, sessionFilter]);

    useEffect(() => {
        fetchGoals();
    }, [fetchGoals]);

    const handleSave = async () => {
        if (!data) return;
        setSaving(true);
        try {
            const goals = data.members.map((m) => {
                const d = draft[m.userId] || { valueReais: "", dealsCount: "" };
                const rawVal = Number(String(d.valueReais).replace(",", ".")) || 0;
                const rawCnt = parseInt(d.dealsCount, 10) || 0;
                return {
                    userId: m.userId,
                    targetValueCents: Math.max(0, Math.round(rawVal * 100)),
                    targetDealsCount: Math.max(0, rawCnt),
                };
            });

            const res = await fetch("/api/crm/goals", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ monthKey, goals }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao salvar metas");
            toast.success("Metas mensais atualizadas!");
            setEditing(false);
            fetchGoals();
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar metas");
        } finally {
            setSaving(false);
        }
    };

    const team = data?.team;
    const hasAnyTeamGoal = Boolean(team && (team.targetValueCents > 0 || team.targetDealsCount > 0));

    return (
        <Card className="border-indigo-500/25 bg-gradient-to-br from-card via-card to-indigo-500/[0.03]">
            <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Target className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                            Metas Mensais por Consultor & Termômetro
                        </CardTitle>
                        <CardDescription className="text-xs mt-0.5">
                            Acompanhe o percentual da meta batida em R$ e em fechamentos, com projeção automática do ritmo até o fim do mês.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Input
                            type="month"
                            value={monthKey}
                            onChange={(e) => setMonthKey(e.target.value || defaultMonthKey())}
                            className="h-8 w-[155px] text-xs bg-background"
                        />
                        {data?.canEdit && !editing && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1.5"
                                onClick={() => setEditing(true)}
                            >
                                <Edit className="h-3.5 w-3.5" />
                                Definir Metas
                            </Button>
                        )}
                        {editing && (
                            <>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 text-xs gap-1"
                                    onClick={() => setEditing(false)}
                                >
                                    <X className="h-3.5 w-3.5" />
                                    Cancelar
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={saving}
                                    className="h-8 text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                                    onClick={handleSave}
                                >
                                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                    Salvar Metas
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                {loading && !data ? (
                    <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carregando metas...
                    </div>
                ) : !data || data.members.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                        Nenhum consultor encontrado.
                    </p>
                ) : (
                    <>
                        {/* Termômetro consolidado da equipe */}
                        {team && hasAnyTeamGoal && (
                            <div className="grid gap-3 md:grid-cols-2">
                                {team.targetValueCents > 0 && (
                                    <div className="rounded-lg border bg-background/80 p-3 space-y-2">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold">Meta da Equipe (Valor)</span>
                                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                                                {team.valuePct}%
                                            </span>
                                        </div>
                                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                                            <div
                                                className={`h-full transition-all ${barColor(team.valuePct)}`}
                                                style={{ width: `${Math.min(100, team.valuePct)}%` }}
                                            />
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                            <span>
                                                Realizado: <strong className="text-foreground">{formatBRL(team.achievedValueCents)}</strong> / {formatBRL(team.targetValueCents)}
                                            </span>
                                            <span className="inline-flex items-center gap-1">
                                                <TrendingUp className="h-3 w-3 text-emerald-600" />
                                                Projeção: <strong className="text-foreground">{formatBRL(team.projectedValueCents)}</strong>
                                            </span>
                                        </div>
                                    </div>
                                )}
                                {team.targetDealsCount > 0 && (
                                    <div className="rounded-lg border bg-background/80 p-3 space-y-2">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold">Meta da Equipe (Fechamentos)</span>
                                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                                                {team.dealsPct}%
                                            </span>
                                        </div>
                                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                                            <div
                                                className={`h-full transition-all ${barColor(team.dealsPct)}`}
                                                style={{ width: `${Math.min(100, team.dealsPct)}%` }}
                                            />
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                            <span>
                                                Realizado: <strong className="text-foreground">{team.achievedDealsCount}</strong> / {team.targetDealsCount} vendas
                                            </span>
                                            <span className="inline-flex items-center gap-1">
                                                <TrendingUp className="h-3 w-3 text-emerald-600" />
                                                Projeção: <strong className="text-foreground">{team.projectedDealsCount} vendas</strong> (dia {data.elapsedDays}/{data.daysInMonth})
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Modo de edição ou visualização por consultor */}
                        {editing ? (
                            <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                                <p className="text-xs text-muted-foreground">
                                    Defina a meta mensal em <strong>Valor (R$)</strong> e/ou <strong>Qtd. de fechamentos</strong> para cada consultor (deixe 0 para não cobrar aquele indicador):
                                </p>
                                <div className="grid gap-2.5 md:grid-cols-2">
                                    {data.members.map((m) => (
                                        <div key={m.userId} className="rounded-lg border bg-background p-2.5 space-y-2">
                                            <div className="text-xs font-semibold truncate">{m.name}</div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div className="space-y-1">
                                                    <Label className="text-[11px] text-muted-foreground">Meta em R$</Label>
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        step="100"
                                                        placeholder="Ex.: 15000"
                                                        className="h-8 text-xs"
                                                        value={draft[m.userId]?.valueReais ?? ""}
                                                        onChange={(e) =>
                                                            setDraft((prev) => ({
                                                                ...prev,
                                                                [m.userId]: {
                                                                    ...(prev[m.userId] || { valueReais: "", dealsCount: "" }),
                                                                    valueReais: e.target.value,
                                                                },
                                                            }))
                                                        }
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <Label className="text-[11px] text-muted-foreground">Meta de Vendas (Qtd)</Label>
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        placeholder="Ex.: 15"
                                                        className="h-8 text-xs"
                                                        value={draft[m.userId]?.dealsCount ?? ""}
                                                        onChange={(e) =>
                                                            setDraft((prev) => ({
                                                                ...prev,
                                                                [m.userId]: {
                                                                    ...(prev[m.userId] || { valueReais: "", dealsCount: "" }),
                                                                    dealsCount: e.target.value,
                                                                },
                                                            }))
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                                {data.members.map((m) => (
                                    <div
                                        key={m.userId}
                                        className={`rounded-lg border p-3 space-y-2.5 ${
                                            m.goalMet
                                                ? "border-emerald-500/40 bg-emerald-500/5"
                                                : "bg-background/80"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-semibold truncate">{m.name}</span>
                                            {m.goalMet ? (
                                                <Badge className="gap-1 bg-emerald-600 text-white text-[10px]">
                                                    <Trophy className="h-3 w-3" />
                                                    Meta batida!
                                                </Badge>
                                            ) : !m.hasGoal ? (
                                                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                                    Sem meta definida
                                                </Badge>
                                            ) : null}
                                        </div>

                                        {m.targetValueCents > 0 && (
                                            <div className="space-y-1">
                                                <div className="flex items-center justify-between text-[11px]">
                                                    <span className="text-muted-foreground">
                                                        Valor: <strong className="text-foreground">{formatBRL(m.achievedValueCents)}</strong> / {formatBRL(m.targetValueCents)}
                                                    </span>
                                                    <span className="font-bold">{m.valuePct}%</span>
                                                </div>
                                                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                                    <div
                                                        className={`h-full transition-all ${barColor(m.valuePct)}`}
                                                        style={{ width: `${Math.min(100, m.valuePct)}%` }}
                                                    />
                                                </div>
                                                <p className="text-[10px] text-muted-foreground">
                                                    Projeção do mês: <strong>{formatBRL(m.projectedValueCents)}</strong>
                                                </p>
                                            </div>
                                        )}

                                        {m.targetDealsCount > 0 && (
                                            <div className="space-y-1">
                                                <div className="flex items-center justify-between text-[11px]">
                                                    <span className="text-muted-foreground">
                                                        Fechamentos: <strong className="text-foreground">{m.achievedDealsCount}</strong> / {m.targetDealsCount}
                                                    </span>
                                                    <span className="font-bold">{m.dealsPct}%</span>
                                                </div>
                                                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                                    <div
                                                        className={`h-full transition-all ${barColor(m.dealsPct)}`}
                                                        style={{ width: `${Math.min(100, m.dealsPct)}%` }}
                                                    />
                                                </div>
                                                <p className="text-[10px] text-muted-foreground">
                                                    Projeção do mês: <strong>{m.projectedDealsCount} vendas</strong>
                                                </p>
                                            </div>
                                        )}

                                        {!m.hasGoal && (
                                            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                                                <span>Fechamentos no mês: <strong className="text-foreground">{m.achievedDealsCount}</strong></span>
                                                <span>{formatBRL(m.achievedValueCents)}</span>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
