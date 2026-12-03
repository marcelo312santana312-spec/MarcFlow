"use client";

import { use, useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Check,
    ClipboardPaste,
    Copy,
    ExternalLink,
    History,
    KeyRound,
    Link2,
    Loader2,
    Lock,
    Send,
    ShieldCheck,
    ShoppingBag,
    Sparkles,
    Trash2,
} from "lucide-react";

interface PublicPortalMeta {
    slug: string;
    title: string;
    subtitle: string | null;
    themeColor: string;
    requiresPin: boolean;
    rateLimitPerMin: number;
    platforms: {
        mercadolivre: boolean;
        shopee: boolean;
    };
    challengeToken: string;
}

interface ConversionOutput {
    platform: "mercadolivre" | "shopee";
    productId: string;
    originalUrl: string;
    canonicalProductUrl: string;
    affiliateUrl: string;
    createdAt: string;
}

export default function PublicAffiliateConverterPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { slug } = use(params);
    const [loading, setLoading] = useState(true);
    const [meta, setMeta] = useState<PublicPortalMeta | null>(null);
    const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);

    const [urlInput, setUrlInput] = useState("");
    const [accessPin, setAccessPin] = useState("");
    const [honeypot, setHoneypot] = useState("");
    const [converting, setConverting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [result, setResult] = useState<ConversionOutput | null>(null);
    const [copied, setCopied] = useState(false);
    const [history, setHistory] = useState<ConversionOutput[]>([]);

    const storageKey = `marcflow_aff_hist_${slug}`;

    const fetchPortalMeta = useCallback(async () => {
        try {
            const res = await fetch(`/api/affiliates/public/${encodeURIComponent(slug)}`, {
                cache: "no-store",
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                setNotFoundMsg(json?.message || "Site não encontrado.");
                setMeta(null);
            } else {
                setMeta(json.data);
                setNotFoundMsg(null);
            }
        } catch {
            setNotFoundMsg("Não foi possível carregar este conversor no momento.");
        } finally {
            setLoading(false);
        }
    }, [slug]);

    useEffect(() => {
        fetchPortalMeta();
        try {
            const saved = localStorage.getItem(storageKey);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) setHistory(parsed.slice(0, 5));
            }
        } catch {}
    }, [fetchPortalMeta, storageKey]);

    const saveHistoryItem = (item: ConversionOutput) => {
        setHistory((prev) => {
            const next = [item, ...prev.filter((p) => p.affiliateUrl !== item.affiliateUrl)].slice(0, 5);
            try {
                localStorage.setItem(storageKey, JSON.stringify(next));
            } catch {}
            return next;
        });
    };

    const handlePasteFromClipboard = async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text) {
                setUrlInput(text.trim());
                setErrorMsg(null);
            }
        } catch {
            setErrorMsg("Permita acesso à área de transferência ou cole manualmente (Ctrl+V).");
        }
    };

    const handleCopy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {}
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!meta) return;
        setErrorMsg(null);
        setResult(null);

        const cleanUrl = urlInput.trim();
        if (!cleanUrl) {
            setErrorMsg("Cole o link do produto do Mercado Livre ou da Shopee.");
            return;
        }

        setConverting(true);
        try {
            const res = await fetch(`/api/affiliates/public/${encodeURIComponent(slug)}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    url: cleanUrl,
                    accessPin: meta.requiresPin ? accessPin.trim() : undefined,
                    challengeToken: meta.challengeToken,
                    _hp: honeypot,
                }),
            });
            const json = await res.json();

            if (json?.data?.challengeToken) {
                setMeta((prev) => (prev ? { ...prev, challengeToken: json.data.challengeToken } : prev));
            }

            if (json?.code === "TOKEN_EXPIRED") {
                await fetchPortalMeta();
                throw new Error("Sessão renovada por segurança. Clique novamente em Gerar Link.");
            }

            if (!res.ok || !json.status) {
                throw new Error(json?.message || "Não foi possível gerar o link.");
            }

            const item: ConversionOutput = {
                platform: json.data.platform,
                productId: json.data.productId,
                originalUrl: json.data.originalUrl,
                canonicalProductUrl: json.data.canonicalProductUrl,
                affiliateUrl: json.data.affiliateUrl,
                createdAt: new Date().toISOString(),
            };
            setResult(item);
            saveHistoryItem(item);
        } catch (err: any) {
            setErrorMsg(err.message || "Falha ao converter link.");
        } finally {
            setConverting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-4 text-white">
                <div className="flex items-center gap-2 text-slate-300">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Verificando segurança e carregando conversor...
                </div>
            </div>
        );
    }

    if (notFoundMsg || !meta) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-4">
                <Card className="w-full max-w-md text-center bg-slate-900/90 border-slate-800 text-slate-100">
                    <CardHeader>
                        <CardTitle>Conversor Indisponível</CardTitle>
                        <CardDescription className="text-slate-400">
                            {notFoundMsg || "Este endereço não existe ou foi desativado."}
                        </CardDescription>
                    </CardHeader>
                </Card>
            </div>
        );
    }

    const accent = meta.themeColor || "#10b981";
    const shareWhatsappHref = result
        ? `https://wa.me/?text=${encodeURIComponent(
              `Olha essa oferta (${result.platform === "mercadolivre" ? "Mercado Livre" : "Shopee"}):\n${result.affiliateUrl}`
          )}`
        : "#";

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950/80 py-8 sm:py-12 px-4 text-slate-100">
            <div className="mx-auto max-w-2xl space-y-6">
                {/* Main Security Converter Card */}
                <Card
                    className="border-slate-800 bg-slate-900/95 shadow-2xl border-t-4"
                    style={{ borderTopColor: accent }}
                >
                    <CardHeader className="space-y-3 pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge
                                variant="outline"
                                className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300 gap-1.5"
                            >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Ambiente Protegido Anti-Phishing
                            </Badge>

                            <div className="flex items-center gap-1.5">
                                {meta.platforms.mercadolivre && (
                                    <Badge className="bg-yellow-500/15 text-yellow-300 border border-yellow-500/30 hover:bg-yellow-500/20">
                                        Mercado Livre
                                    </Badge>
                                )}
                                {meta.platforms.shopee && (
                                    <Badge className="bg-orange-500/15 text-orange-300 border border-orange-500/30 hover:bg-orange-500/20">
                                        Shopee
                                    </Badge>
                                )}
                            </div>
                        </div>

                        <div>
                            <CardTitle className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2.5">
                                <ShoppingBag className="h-7 w-7 shrink-0" style={{ color: accent }} />
                                {meta.title}
                            </CardTitle>
                            <CardDescription className="text-slate-300 text-sm mt-1.5 leading-relaxed">
                                {meta.subtitle ||
                                    "Cole abaixo o link de qualquer produto oficial do Mercado Livre ou da Shopee para gerar na hora seu link seguro de afiliado."}
                            </CardDescription>
                        </div>
                    </CardHeader>

                    <CardContent className="space-y-5">
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {/* Honeypot anti-bot invisível */}
                            <input
                                type="text"
                                name="_hp"
                                value={honeypot}
                                onChange={(e) => setHoneypot(e.target.value)}
                                tabIndex={-1}
                                autoComplete="off"
                                aria-hidden="true"
                                className="hidden"
                            />

                            <div className="space-y-2">
                                <Label htmlFor="prod-url" className="text-slate-200 text-sm font-medium">
                                    Link do Produto (Mercado Livre ou Shopee)
                                </Label>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <div className="relative flex-1">
                                        <Link2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                        <Input
                                            id="prod-url"
                                            type="url"
                                            required
                                            placeholder="https://www.mercadolivre.com.br/... ou https://shopee.com.br/..."
                                            value={urlInput}
                                            onChange={(e) => {
                                                setUrlInput(e.target.value);
                                                setErrorMsg(null);
                                            }}
                                            className="pl-9 h-11 bg-slate-950 border-slate-700 text-white placeholder:text-slate-500"
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={handlePasteFromClipboard}
                                        className="h-11 border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 shrink-0"
                                    >
                                        <ClipboardPaste className="h-4 w-4 mr-1.5" />
                                        Colar Link
                                    </Button>
                                </div>
                            </div>

                            {meta.requiresPin && (
                                <div className="space-y-1.5">
                                    <Label htmlFor="pin-input" className="text-slate-200 text-xs flex items-center gap-1.5">
                                        <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                                        PIN de Acesso VIP *
                                    </Label>
                                    <Input
                                        id="pin-input"
                                        type="password"
                                        required
                                        placeholder="Digite o PIN fornecido pelo administrador"
                                        value={accessPin}
                                        onChange={(e) => setAccessPin(e.target.value)}
                                        className="bg-slate-950 border-slate-700 text-white max-w-xs"
                                    />
                                </div>
                            )}

                            {errorMsg && (
                                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
                                    {errorMsg}
                                </div>
                            )}

                            <Button
                                type="submit"
                                disabled={converting || (!meta.platforms.mercadolivre && !meta.platforms.shopee)}
                                className="w-full h-12 text-base font-semibold text-white shadow-lg"
                                style={{ backgroundColor: accent }}
                            >
                                {converting ? (
                                    <>
                                        <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                                        Validando e gerando link seguro...
                                    </>
                                ) : (
                                    <>
                                        <Sparkles className="h-5 w-5 mr-2" />
                                        Gerar Link de Afiliado
                                    </>
                                )}
                            </Button>
                        </form>

                        {/* Result Card */}
                        {result && (
                            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 space-y-3 animate-in fade-in duration-300">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                            {result.platform === "mercadolivre" ? "Mercado Livre" : "Shopee"}
                                        </Badge>
                                        <span className="text-xs font-mono text-slate-400">
                                            ID: {result.productId}
                                        </span>
                                    </div>
                                    <span className="text-xs text-emerald-300 flex items-center gap-1">
                                        <ShieldCheck className="h-3.5 w-3.5" />
                                        Domínio oficial verificado
                                    </span>
                                </div>

                                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-2">
                                    <span className="text-sm font-mono text-emerald-300 break-all">
                                        {result.affiliateUrl}
                                    </span>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    <Button
                                        type="button"
                                        onClick={() => handleCopy(result.affiliateUrl)}
                                        className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white"
                                    >
                                        {copied ? (
                                            <>
                                                <Check className="h-4 w-4 mr-1.5" />
                                                Copiado!
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-4 w-4 mr-1.5" />
                                                Copiar Link de Afiliado
                                            </>
                                        )}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
                                        asChild
                                    >
                                        <a href={result.affiliateUrl} target="_blank" rel="noopener noreferrer">
                                            <ExternalLink className="h-4 w-4 mr-1.5" />
                                            Abrir
                                        </a>
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
                                        asChild
                                    >
                                        <a href={shareWhatsappHref} target="_blank" rel="noopener noreferrer">
                                            <Send className="h-4 w-4 mr-1.5" />
                                            WhatsApp
                                        </a>
                                    </Button>
                                </div>
                            </div>
                        )}

                        {/* Trust & Security Footer */}
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5">
                                <Lock className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                Proteção anti-SSRF, bloqueio de links falsos e limite de {meta.rateLimitPerMin}/min por dispositivo.
                            </span>
                            <span className="text-slate-500 shrink-0">MarcFlow Afiliados</span>
                        </div>
                    </CardContent>
                </Card>

                {/* Local Device Recent History (Zero server PII) */}
                {history.length > 0 && (
                    <Card className="border-slate-800 bg-slate-900/80 text-slate-100">
                        <CardHeader className="pb-2 flex flex-row items-center justify-between">
                            <CardTitle className="text-sm flex items-center gap-2 text-slate-300">
                                <History className="h-4 w-4" />
                                Seus Links Recentes (salvo só neste navegador)
                            </CardTitle>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs text-slate-400 hover:text-rose-400"
                                onClick={() => {
                                    setHistory([]);
                                    try {
                                        localStorage.removeItem(storageKey);
                                    } catch {}
                                }}
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1" />
                                Limpar
                            </Button>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {history.map((item, idx) => (
                                <div
                                    key={`${item.affiliateUrl}-${idx}`}
                                    className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                            <Badge variant="outline" className="text-[10px] border-slate-700 text-slate-300">
                                                {item.platform === "mercadolivre" ? "ML" : "Shopee"}
                                            </Badge>
                                            <span className="font-mono text-emerald-300 truncate">
                                                {item.affiliateUrl}
                                            </span>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 px-2 text-slate-300 hover:text-white"
                                        onClick={() => handleCopy(item.affiliateUrl)}
                                    >
                                        <Copy className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                )}
            </div>
        </div>
    );
}
