"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Clock, Copy, ExternalLink, MousePointerClick, RefreshCw, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface TopOfferRow {
    id: string;
    code: string;
    trackedUrl: string;
    platform: string;
    title: string;
    category: string | null;
    imageUrl: string | null;
    price: number | null;
    discountPercent: number | null;
    source: string;
    clicks: number;
    lastClickAt: string | null;
    createdAt: string;
}

interface ClickAnalyticsResponse {
    days: number;
    totalOffers: number;
    totalClicks: number;
    shopeeClicks: number;
    mlClicks: number;
    bestHour: { hour: string; clicks: number } | null;
    hourly: Array<{ hour: string; clicks: number }>;
    topOffers: TopOfferRow[];
}

export function AffiliateClickAnalyticsCard({ sessionId }: { sessionId: string }) {
    const [loading, setLoading] = useState(false);
    const [days, setDays] = useState<number>(30);
    const [data, setData] = useState<ClickAnalyticsResponse | null>(null);

    const load = useCallback(async () => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}/clicks?days=${days}`);
            const json = await res.json();
            if (res.ok) {
                setData(json);
            }
        } catch {
            // silencioso
        } finally {
            setLoading(false);
        }
    }, [sessionId, days]);

    useEffect(() => {
        load();
    }, [load]);

    const maxHourly = Math.max(1, ...(data?.hourly?.map((h) => h.clicks) || [1]));

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                    Cliques reais (ignorando robôs de prévia do WhatsApp) nos links curtos{" "}
                    <code className="px-1 py-0.5 rounded bg-muted text-[11px]">/go/...</code> das ofertas postadas.
                </p>
                <div className="flex items-center gap-1.5">
                    {[7, 30, 90].map((d) => (
                        <button
                            key={d}
                            type="button"
                            onClick={() => setDays(d)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                                days === d
                                    ? "bg-emerald-600 text-white"
                                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                            }`}
                        >
                            {d}d
                        </button>
                    ))}
                    <Button variant="outline" size="sm" onClick={load} disabled={loading} className="h-7 px-2.5 text-xs">
                        <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
                        Atualizar
                    </Button>
                </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-border/70 bg-card/70 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <MousePointerClick className="w-3.5 h-3.5 text-emerald-500" />
                        Cliques ({days}d)
                    </div>
                    <div className="text-xl font-bold mt-1">{data?.totalClicks ?? 0}</div>
                    <div className="text-[11px] text-muted-foreground">{data?.totalOffers ?? 0} ofertas rastreadas</div>
                </div>

                <div className="rounded-xl border border-border/70 bg-card/70 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Clock className="w-3.5 h-3.5 text-blue-500" />
                        Melhor horário
                    </div>
                    <div className="text-xl font-bold mt-1">
                        {data?.bestHour ? `${data.bestHour.hour}h` : "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                        {data?.bestHour ? `${data.bestHour.clicks} clique(s)` : "Aguardando cliques"}
                    </div>
                </div>

                <div className="rounded-xl border border-border/70 bg-card/70 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <TrendingUp className="w-3.5 h-3.5 text-orange-500" />
                        Shopee
                    </div>
                    <div className="text-xl font-bold mt-1 text-orange-600 dark:text-orange-400">
                        {data?.shopeeClicks ?? 0}
                    </div>
                    <div className="text-[11px] text-muted-foreground">cliques acumulados</div>
                </div>

                <div className="rounded-xl border border-border/70 bg-card/70 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <BarChart3 className="w-3.5 h-3.5 text-yellow-500" />
                        Mercado Livre
                    </div>
                    <div className="text-xl font-bold mt-1 text-yellow-600 dark:text-yellow-400">
                        {data?.mlClicks ?? 0}
                    </div>
                    <div className="text-[11px] text-muted-foreground">cliques acumulados</div>
                </div>
            </div>

            {/* Gráfico de cliques por hora (00h–23h) */}
            {data && data.totalClicks > 0 && (
                <div className="rounded-xl border border-border/70 bg-card/50 p-3">
                    <div className="text-xs font-medium mb-2 text-muted-foreground">
                        Distribuição de cliques por horário (Brasília)
                    </div>
                    <div className="grid grid-cols-12 sm:grid-cols-24 gap-1 items-end h-20">
                        {data.hourly.map((h) => {
                            const pct = Math.max(6, Math.round((h.clicks / maxHourly) * 100));
                            const isBest = data.bestHour?.hour === h.hour;
                            return (
                                <div key={h.hour} className="flex flex-col items-center gap-1 h-full justify-end" title={`${h.hour}h: ${h.clicks} clique(s)`}>
                                    <div
                                        className={`w-full rounded-t transition-all ${
                                            h.clicks === 0
                                                ? "bg-muted/50"
                                                : isBest
                                                  ? "bg-emerald-500"
                                                  : "bg-emerald-500/60"
                                        }`}
                                        style={{ height: h.clicks === 0 ? "4px" : `${pct}%` }}
                                    />
                                    <span className="text-[9px] text-muted-foreground leading-none">{h.hour}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Ranking Top Ofertas */}
            <div className="rounded-xl border border-border/70 overflow-hidden">
                <div className="px-3 py-2 bg-muted/40 border-b border-border/60 text-xs font-semibold flex items-center justify-between">
                    <span>🏆 Ranking das Ofertas Mais Clicadas</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Top {data?.topOffers?.length ?? 0}</span>
                </div>
                {!data || data.topOffers.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                        Nenhuma oferta rastreada ainda. Mantenha a opção <strong>Rastrear Cliques (/go/...)</strong> ligada
                        nos Buscadores ou no Captador de Grupos para acompanhar os cliques aqui.
                    </div>
                ) : (
                    <div className="divide-y divide-border/50 max-h-80 overflow-y-auto">
                        {data.topOffers.map((item, idx) => (
                            <div key={item.id} className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-muted/20">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-5 text-center font-bold text-muted-foreground shrink-0">
                                        #{idx + 1}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="font-medium truncate">{item.title}</div>
                                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground">
                                            <span
                                                className={`px-1.5 py-0.2 rounded font-medium ${
                                                    item.platform === "mercadolivre"
                                                        ? "bg-yellow-500/15 text-yellow-700 dark:text-yellow-300"
                                                        : "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                                                }`}
                                            >
                                                {item.platform === "mercadolivre" ? "Mercado Livre" : "Shopee"}
                                            </span>
                                            {item.price ? <span>R$ {item.price.toFixed(2).replace(".", ",")}</span> : null}
                                            {item.discountPercent ? (
                                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                                    {item.discountPercent}% OFF
                                                </span>
                                            ) : null}
                                            {item.category ? <span>· {item.category}</span> : null}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                                        {item.clicks} {item.clicks === 1 ? "clique" : "cliques"}
                                    </span>
                                    <button
                                        type="button"
                                        title="Copiar link rastreável"
                                        onClick={() => {
                                            navigator.clipboard?.writeText(item.trackedUrl);
                                            toast.success("Link rastreável copiado!");
                                        }}
                                        className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                    >
                                        <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <a
                                        href={item.trackedUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="Abrir oferta"
                                        className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                    >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
