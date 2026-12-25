"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Flame, MousePointerClick, Search, ShoppingBag, Tag } from "lucide-react";

export interface PublicVitrineOffer {
    id: string;
    code: string;
    trackedUrl: string;
    platform: string;
    title: string;
    category: string | null;
    imageUrl: string | null;
    price: number | null;
    originalPrice: number | null;
    discountPercent: number | null;
    clicks: number;
    createdAt: string;
}

export interface PublicVitrinePortal {
    slug: string;
    title: string;
    subtitle: string | null;
    themeColor: string;
}

function formatBrl(v: number): string {
    return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function PublicVitrineClient({
    portal,
    offers,
}: {
    portal: PublicVitrinePortal;
    offers: PublicVitrineOffer[];
}) {
    const [search, setSearch] = useState("");
    const [platformFilter, setPlatformFilter] = useState<"all" | "shopee" | "mercadolivre">("all");
    const [categoryFilter, setCategoryFilter] = useState<string>("all");

    const categories = useMemo(() => {
        const set = new Set<string>();
        for (const o of offers) {
            if (o.category && o.category.trim()) set.add(o.category.trim());
        }
        return Array.from(set).sort();
    }, [offers]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return offers.filter((o) => {
            if (platformFilter !== "all" && o.platform !== platformFilter) return false;
            if (categoryFilter !== "all" && (o.category || "") !== categoryFilter) return false;
            if (q && !o.title.toLowerCase().includes(q) && !(o.category || "").toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });
    }, [offers, search, platformFilter, categoryFilter]);

    const accent = portal.themeColor || "#10b981";

    return (
        <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
            {/* Header */}
            <header
                className="border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900 sticky top-0 z-20"
            >
                <div className="max-w-5xl mx-auto px-4 py-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div
                                className="h-10 w-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
                                style={{ backgroundColor: accent }}
                            >
                                <Flame className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                                <h1 className="text-base sm:text-lg font-bold truncate">{portal.title}</h1>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                    {portal.subtitle || "Achadinhos e ofertas selecionadas atualizadas automaticamente"}
                                </p>
                            </div>
                        </div>
                        <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                            {filtered.length} oferta{filtered.length === 1 ? "" : "s"}
                        </span>
                    </div>

                    {/* Busca + Filtros */}
                    <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                            <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Buscar oferta (ex.: tênis, airfryer, protetor solar...)"
                                className="w-full h-9 pl-9 pr-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            />
                        </div>
                        <div className="flex items-center gap-1.5 overflow-x-auto">
                            {[
                                { id: "all", label: "Todas lojas" },
                                { id: "shopee", label: "Shopee" },
                                { id: "mercadolivre", label: "Mercado Livre" },
                            ].map((p) => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setPlatformFilter(p.id as any)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                                        platformFilter === p.id
                                            ? "text-white shadow-xs"
                                            : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70"
                                    }`}
                                    style={platformFilter === p.id ? { backgroundColor: accent } : undefined}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {categories.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                            <button
                                type="button"
                                onClick={() => setCategoryFilter("all")}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors ${
                                    categoryFilter === "all"
                                        ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                                }`}
                            >
                                Todas categorias
                            </button>
                            {categories.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => setCategoryFilter(cat)}
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors flex items-center gap-1 ${
                                        categoryFilter === cat
                                            ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                            : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                                    }`}
                                >
                                    <Tag className="h-3 w-3" />
                                    {cat}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </header>

            {/* Grid de Ofertas */}
            <main className="max-w-5xl mx-auto px-4 py-6">
                {filtered.length === 0 ? (
                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center space-y-2">
                        <ShoppingBag className="h-10 w-10 mx-auto text-zinc-300 dark:text-zinc-700" />
                        <p className="text-sm font-medium">Nenhuma oferta encontrada no momento</p>
                        <p className="text-xs text-zinc-500">
                            Novos achados são publicados automaticamente ao longo do dia. Volte em breve!
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                        {filtered.map((offer) => (
                            <a
                                key={offer.id}
                                href={offer.trackedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col hover:shadow-md hover:-translate-y-0.5 transition-all"
                            >
                                <div className="relative aspect-square bg-white flex items-center justify-center p-3 overflow-hidden">
                                    {offer.imageUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={offer.imageUrl}
                                            alt={offer.title}
                                            loading="lazy"
                                            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                                        />
                                    ) : (
                                        <ShoppingBag className="h-12 w-12 text-zinc-300" />
                                    )}
                                    {offer.discountPercent && offer.discountPercent > 0 ? (
                                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold shadow-xs">
                                            -{offer.discountPercent}%
                                        </span>
                                    ) : null}
                                    <span
                                        className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                            offer.platform === "mercadolivre"
                                                ? "bg-yellow-400 text-zinc-900"
                                                : "bg-orange-500 text-white"
                                        }`}
                                    >
                                        {offer.platform === "mercadolivre" ? "ML" : "Shopee"}
                                    </span>
                                </div>

                                <div className="p-3 flex flex-col flex-1 justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800">
                                    <h2 className="text-xs font-medium line-clamp-2 leading-snug text-zinc-800 dark:text-zinc-200">
                                        {offer.title}
                                    </h2>

                                    <div className="space-y-1.5">
                                        {offer.price && offer.price > 0 ? (
                                            <div>
                                                {offer.originalPrice && offer.originalPrice > offer.price * 1.03 && (
                                                    <div className="text-[11px] text-zinc-400 line-through">
                                                        R$ {formatBrl(offer.originalPrice)}
                                                    </div>
                                                )}
                                                <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight">
                                                    R$ {formatBrl(offer.price)}
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                                Ver preço promocional
                                            </div>
                                        )}

                                        <div className="flex items-center justify-between pt-1">
                                            <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                                                <MousePointerClick className="h-3 w-3" />
                                                {offer.clicks} {offer.clicks === 1 ? "acesso" : "acessos"}
                                            </span>
                                            <span
                                                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg text-white"
                                                style={{ backgroundColor: accent }}
                                            >
                                                Pegar <ExternalLink className="h-3 w-3" />
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </a>
                        ))}
                    </div>
                )}

                <footer className="mt-10 pb-6 text-center text-[11px] text-zinc-400">
                    Ofertas sujeitas à alteração de preço e estoque · Vitrine automática por MarcFlow
                </footer>
            </main>
        </div>
    );
}
