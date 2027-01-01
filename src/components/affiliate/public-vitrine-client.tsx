"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Check,
    Copy,
    ExternalLink,
    Flame,
    Link2,
    Loader2,
    MousePointerClick,
    Search,
    ShoppingBag,
    Sparkles,
    Tag,
    Users,
    X,
} from "lucide-react";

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
    groupInviteUrl?: string | null;
    groupButtonLabel?: string | null;
}

function formatBrl(v: number): string {
    return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function looksLikeAffiliateLink(val: string): boolean {
    const t = val.trim().toLowerCase();
    return (
        /^https?:\/\//.test(t) ||
        t.includes("shopee.com") ||
        t.includes("shp.ee") ||
        t.includes("mercadolivre.com") ||
        t.includes("mercadolibre.com") ||
        t.includes("meli.la")
    );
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
    const [copiedCardId, setCopiedCardId] = useState<string | null>(null);

    // Conversor integrado na barra inteligente da Vitrine
    const [challengeToken, setChallengeToken] = useState<string>("");
    const [requiresPin, setRequiresPin] = useState(false);
    const [accessPin, setAccessPin] = useState("");
    const [converting, setConverting] = useState(false);
    const [convertError, setConvertError] = useState<string | null>(null);
    const [convertedResult, setConvertedResult] = useState<{
        platform: string;
        affiliateUrl: string;
    } | null>(null);
    const [copiedConverted, setCopiedConverted] = useState(false);

    const loadChallenge = useCallback(async () => {
        try {
            const res = await fetch(`/api/affiliates/public/${encodeURIComponent(portal.slug)}`, {
                cache: "no-store",
            });
            const json = await res.json().catch(() => null);
            if (res.ok && json?.status && json?.data) {
                setChallengeToken(String(json.data.challengeToken || ""));
                setRequiresPin(Boolean(json.data.requiresPin));
            }
        } catch {
            // silencioso
        }
    }, [portal.slug]);

    useEffect(() => {
        loadChallenge();
    }, [loadChallenge]);

    const isUrlInput = looksLikeAffiliateLink(search);

    const handleConvertLink = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const raw = search.trim();
        if (!raw || !looksLikeAffiliateLink(raw)) return;
        const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

        setConverting(true);
        setConvertError(null);
        setConvertedResult(null);

        try {
            let token = challengeToken;
            if (!token) {
                const metaRes = await fetch(`/api/affiliates/public/${encodeURIComponent(portal.slug)}`, {
                    cache: "no-store",
                });
                const metaJson = await metaRes.json().catch(() => null);
                token = String(metaJson?.data?.challengeToken || "");
                setChallengeToken(token);
            }

            const res = await fetch(`/api/affiliates/public/${encodeURIComponent(portal.slug)}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    url: normalizedUrl,
                    accessPin: requiresPin ? accessPin.trim() : undefined,
                    challengeToken: token,
                    _hp: "",
                }),
            });
            const json = await res.json().catch(() => null);

            if (json?.data?.challengeToken) {
                setChallengeToken(String(json.data.challengeToken));
            }

            if (json?.code === "TOKEN_EXPIRED") {
                await loadChallenge();
                setConvertError("Sessão renovada por segurança. Clique novamente em Converter Link.");
                return;
            }

            if (!res.ok || !json?.status || !json?.data?.affiliateUrl) {
                setConvertError(json?.message || "Não foi possível converter este link. Verifique se é um produto válido da Shopee ou Mercado Livre.");
                return;
            }

            setConvertedResult({
                platform: json.data.platform === "mercadolivre" ? "Mercado Livre" : "Shopee",
                affiliateUrl: String(json.data.affiliateUrl),
            });
        } catch {
            setConvertError("Erro de rede ao converter o link. Tente novamente.");
        } finally {
            setConverting(false);
        }
    };

    const categories = useMemo(() => {
        const set = new Set<string>();
        for (const o of offers) {
            if (o.category && o.category.trim()) set.add(o.category.trim());
        }
        return Array.from(set).sort();
    }, [offers]);

    const filtered = useMemo(() => {
        // Se o usuário colou um link para converter, mantém a vitrine visível abaixo!
        const q = isUrlInput ? "" : search.trim().toLowerCase();
        return offers.filter((o) => {
            if (platformFilter !== "all" && o.platform !== platformFilter) return false;
            if (categoryFilter !== "all" && (o.category || "") !== categoryFilter) return false;
            if (q && !o.title.toLowerCase().includes(q) && !(o.category || "").toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });
    }, [offers, search, isUrlInput, platformFilter, categoryFilter]);

    const accent = portal.themeColor || "#10b981";

    return (
        <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
            {/* Header */}
            <header className="border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900 sticky top-0 z-20">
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
                                    Busque achadinhos abaixo ou cole um link da Shopee / Mercado Livre para converter na hora
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {portal.groupInviteUrl && (
                                <a
                                    href={portal.groupInviteUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
                                >
                                    <Users className="h-3.5 w-3.5 shrink-0" />
                                    <span>{portal.groupButtonLabel || "Entrar no Grupo VIP"}</span>
                                </a>
                            )}
                            <a
                                href={`/a/${portal.slug}`}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            >
                                <Link2 className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Conversor</span>
                            </a>
                        </div>
                    </div>

                    {/* Barra Inteligente: Busca OU Conversão Instantânea de Link */}
                    <form onSubmit={handleConvertLink} className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1 flex items-center gap-2">
                            <div className="relative flex-1">
                                {isUrlInput ? (
                                    <Link2 className="h-4 w-4 text-emerald-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                ) : (
                                    <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                )}
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => {
                                        setSearch(e.target.value);
                                        setConvertError(null);
                                        if (!looksLikeAffiliateLink(e.target.value)) {
                                            setConvertedResult(null);
                                        }
                                    }}
                                    placeholder="Buscar oferta ou colar link Shopee / Mercado Livre para converter..."
                                    className="w-full h-10 pl-9 pr-8 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearch("");
                                            setConvertedResult(null);
                                            setConvertError(null);
                                        }}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>

                            {isUrlInput && (
                                <>
                                    {requiresPin && (
                                        <input
                                            type="password"
                                            value={accessPin}
                                            onChange={(e) => setAccessPin(e.target.value)}
                                            placeholder="PIN"
                                            className="w-20 h-10 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs"
                                        />
                                    )}
                                    <button
                                        type="submit"
                                        disabled={converting}
                                        className="h-10 px-4 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 shadow-xs hover:opacity-95 transition-opacity disabled:opacity-60 cursor-pointer"
                                        style={{ backgroundColor: accent }}
                                    >
                                        {converting ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <Sparkles className="h-3.5 w-3.5" />
                                        )}
                                        Converter Link
                                    </button>
                                </>
                            )}
                        </div>

                        {!isUrlInput && (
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
                                        className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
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
                        )}
                    </form>

                    {/* Feedback da conversão instantânea */}
                    {convertError && (
                        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                            {convertError}
                        </div>
                    )}

                    {convertedResult && (
                        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="min-w-0">
                                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    ✅ Link comissionado gerado ({convertedResult.platform})
                                </div>
                                <div className="text-xs font-mono truncate text-zinc-800 dark:text-zinc-200 mt-0.5">
                                    {convertedResult.affiliateUrl}
                                </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        navigator.clipboard?.writeText(convertedResult.affiliateUrl);
                                        setCopiedConverted(true);
                                        setTimeout(() => setCopiedConverted(false), 2000);
                                    }}
                                    className="h-8 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-500/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                    {copiedConverted ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                                    {copiedConverted ? "Copiado!" : "Copiar Link"}
                                </button>
                                <a
                                    href={convertedResult.affiliateUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="h-8 px-3 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5"
                                    style={{ backgroundColor: accent }}
                                >
                                    Abrir <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                            </div>
                        </div>
                    )}

                    {categories.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                            <button
                                type="button"
                                onClick={() => setCategoryFilter("all")}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors cursor-pointer ${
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
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors flex items-center gap-1 cursor-pointer ${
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
            <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
                {portal.groupInviteUrl && (
                    <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                            <div className="h-11 w-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                                <Users className="h-6 w-6 text-white" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm sm:text-base font-extrabold leading-tight">
                                    Receba cupons e ofertas relâmpago antes de acabar!
                                </p>
                                <p className="text-xs text-emerald-50/90 mt-0.5">
                                    Entre grátis no nosso grupo exclusivo e receba os melhores achadinhos todos os dias no seu celular.
                                </p>
                            </div>
                        </div>
                        <a
                            href={portal.groupInviteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 font-extrabold text-xs sm:text-sm px-4 py-2.5 shadow-sm transition-transform hover:scale-[1.02]"
                        >
                            <Users className="h-4 w-4" />
                            <span>{portal.groupButtonLabel || "Entrar no Grupo VIP"}</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                    </div>
                )}

                {filtered.length === 0 ? (
                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center space-y-2">
                        <ShoppingBag className="h-10 w-10 mx-auto text-zinc-300 dark:text-zinc-700" />
                        <p className="text-sm font-medium">Nenhuma oferta publicada na vitrine ainda</p>
                        <p className="text-xs text-zinc-500">
                            Você já pode colar qualquer link da Shopee ou Mercado Livre na barra acima para converter agora, e assim que novas ofertas forem postadas nos seus grupos elas aparecerão automaticamente aqui!
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                        {filtered.map((offer) => (
                            <div
                                key={offer.id}
                                className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col hover:shadow-md hover:-translate-y-0.5 transition-all"
                            >
                                <a
                                    href={offer.trackedUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="relative aspect-square bg-white flex items-center justify-center p-3 overflow-hidden"
                                >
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
                                </a>

                                <div className="p-3 flex flex-col flex-1 justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800">
                                    <a
                                        href={offer.trackedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-xs font-medium line-clamp-2 leading-snug text-zinc-800 dark:text-zinc-200 hover:underline"
                                    >
                                        {offer.title}
                                    </a>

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

                                        <div className="flex items-center justify-between gap-1 pt-1">
                                            <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                                                <MousePointerClick className="h-3 w-3" />
                                                {offer.clicks}
                                            </span>
                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    title="Copiar link da oferta"
                                                    onClick={() => {
                                                        navigator.clipboard?.writeText(offer.trackedUrl);
                                                        setCopiedCardId(offer.id);
                                                        setTimeout(() => setCopiedCardId(null), 1800);
                                                    }}
                                                    className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                                                >
                                                    {copiedCardId === offer.id ? (
                                                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="h-3.5 w-3.5" />
                                                    )}
                                                </button>
                                                <a
                                                    href={offer.trackedUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 h-7 rounded-lg text-white"
                                                    style={{ backgroundColor: accent }}
                                                >
                                                    Pegar <ExternalLink className="h-3 w-3" />
                                                </a>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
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
