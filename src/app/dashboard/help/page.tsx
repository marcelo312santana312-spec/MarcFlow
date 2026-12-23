"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
    ArrowRight,
    BookOpen,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Clock,
    Lightbulb,
    MessageCircle,
    Search,
    Sparkles,
    Target,
} from "lucide-react";
import { KB_ARTICLES, KB_CATEGORIES, type KbCategory } from "@/data/knowledge-base";
import { SUPPORT_WHATSAPP_DISPLAY, getSupportWhatsAppUrl } from "@/lib/support-config";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HelpKnowledgeBasePage() {
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState<"all" | KbCategory>("all");
    const [expandedIds, setExpandedIds] = useState<string[]>([KB_ARTICLES[0]?.id || ""]);

    const toggleExpand = (id: string) => {
        setExpandedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
    };

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return KB_ARTICLES.filter((a) => {
            if (category !== "all" && a.category !== category) return false;
            if (!q) return true;
            return (
                a.title.toLowerCase().includes(q) ||
                a.summary.toLowerCase().includes(q) ||
                a.keywords.some((k) => k.toLowerCase().includes(q)) ||
                a.steps.some((s) => s.toLowerCase().includes(q)) ||
                a.practicalExample.title.toLowerCase().includes(q) ||
                a.practicalExample.scenario.toLowerCase().includes(q)
            );
        });
    }, [search, category]);

    const categoryCounts = useMemo(() => {
        const map: Record<string, number> = { all: KB_ARTICLES.length };
        for (const a of KB_ARTICLES) {
            map[a.category] = (map[a.category] || 0) + 1;
        }
        return map;
    }, []);

    return (
        <div className="mx-auto max-w-5xl space-y-6 pb-10">
            {/* Hero / Busca */}
            <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/10 via-background to-background p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            <BookOpen className="h-3.5 w-3.5" />
                            Base de Conhecimento
                        </div>
                        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                            Central de Ajuda & Guias Práticos
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Aprenda a extrair o máximo do sistema com tutoriais passo a passo, exemplos reais por segmento e soluções rápidas.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild size="sm" className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700">
                            <a
                                href={getSupportWhatsAppUrl("Olá! Estou na Central de Ajuda do MarcFlow e preciso de suporte.")}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <MessageCircle className="h-4 w-4" />
                                Suporte WhatsApp {SUPPORT_WHATSAPP_DISPLAY}
                            </a>
                        </Button>
                        <Button asChild variant="outline" size="sm" className="gap-1.5">
                            <Link href="/dashboard/changelog">
                                <Sparkles className="h-4 w-4 text-emerald-600" />
                                Ver Novidades do Sistema
                            </Link>
                        </Button>
                    </div>
                </div>

                <div className="relative mt-5 max-w-2xl">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Busque sua dúvida (ex.: gatilho, férias, QR Code, PDF, fluxo não dispara, radar)..."
                        className="h-11 bg-background pl-10 text-sm shadow-sm"
                    />
                </div>

                {/* Filtros de categoria */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                    {KB_CATEGORIES.map((cat) => {
                        const active = category === cat.id;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => setCategory(cat.id)}
                                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                                    active
                                        ? "bg-emerald-600 text-white"
                                        : "border border-border/70 bg-background text-muted-foreground hover:border-emerald-500/40 hover:text-foreground"
                                }`}
                            >
                                {cat.label} ({categoryCounts[cat.id] || 0})
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Lista de Artigos */}
            {filtered.length === 0 ? (
                <Card>
                    <CardContent className="py-12 text-center">
                        <p className="text-sm font-medium text-foreground">Nenhum guia encontrado para &quot;{search}&quot;</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Tente outra palavra-chave ou clique em &quot;Todos os guias&quot;. Você também pode enviar sua dúvida no botão de suporte no canto inferior direito!
                        </p>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="mt-4"
                            onClick={() => {
                                setSearch("");
                                setCategory("all");
                            }}
                        >
                            Limpar busca
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-3">
                    {filtered.map((article) => {
                        const isOpen = expandedIds.includes(article.id) || search.trim().length > 0;
                        const catLabel = KB_CATEGORIES.find((c) => c.id === article.category)?.label || article.category;

                        return (
                            <Card key={article.id} className="overflow-hidden transition-colors hover:border-emerald-500/40">
                                <CardHeader
                                    className="cursor-pointer select-none pb-3"
                                    onClick={() => toggleExpand(article.id)}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Badge variant="outline" className="text-[10px] font-medium">
                                                    {catLabel}
                                                </Badge>
                                                {article.badge && (
                                                    <Badge className="bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300">
                                                        {article.badge}
                                                    </Badge>
                                                )}
                                                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                                    <Clock className="h-3 w-3" />
                                                    {article.readMinutes} min de leitura
                                                </span>
                                            </div>
                                            <CardTitle className="text-base font-bold leading-snug text-foreground">
                                                {article.title}
                                            </CardTitle>
                                            <CardDescription className="text-xs sm:text-sm">
                                                {article.summary}
                                            </CardDescription>
                                        </div>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-8 w-8 shrink-0 text-muted-foreground"
                                        >
                                            {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                        </Button>
                                    </div>
                                </CardHeader>

                                {isOpen && (
                                    <CardContent className="space-y-4 border-t bg-muted/15 pt-4">
                                        {/* Passo a passo */}
                                        <div className="space-y-2">
                                            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                                                Passo a passo
                                            </p>
                                            <ol className="space-y-2">
                                                {article.steps.map((step, idx) => (
                                                    <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
                                                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
                                                            {idx + 1}
                                                        </span>
                                                        <span>{step}</span>
                                                    </li>
                                                ))}
                                            </ol>
                                        </div>

                                        {/* Exemplo Prático */}
                                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                                            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                                                <Target className="h-4 w-4" />
                                                {article.practicalExample.title}
                                            </p>
                                            <p className="mt-1.5 text-sm leading-relaxed text-foreground/90">
                                                {article.practicalExample.scenario}
                                            </p>
                                            <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                <span>
                                                    <b>Resultado:</b> {article.practicalExample.result}
                                                </span>
                                            </p>
                                        </div>

                                        {/* Dica */}
                                        {article.tip && (
                                            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:text-amber-200">
                                                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                                                <span>
                                                    <b>Dica prática:</b> {article.tip}
                                                </span>
                                            </div>
                                        )}

                                        {/* Atalho direto */}
                                        {article.actionHref && article.actionLabel && (
                                            <div className="flex justify-end pt-1">
                                                <Button asChild size="sm" className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700">
                                                    <Link href={article.actionHref}>
                                                        {article.actionLabel}
                                                        <ArrowRight className="h-3.5 w-3.5" />
                                                    </Link>
                                                </Button>
                                            </div>
                                        )}
                                    </CardContent>
                                )}
                            </Card>
                        );
                    })}
                </div>
            )}

            {/* Rodapé: Suporte Oficial no WhatsApp */}
            <Card className="border-emerald-500/30 bg-emerald-500/5">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                    <div className="space-y-1">
                        <h3 className="text-base font-semibold flex items-center gap-2">
                            <MessageCircle className="h-5 w-5 text-emerald-600" />
                            Ainda precisa de ajuda? Fale com nosso Suporte Oficial
                        </h3>
                        <p className="text-sm text-muted-foreground">
                            Atendimento direto pelo WhatsApp <strong>{SUPPORT_WHATSAPP_DISPLAY}</strong> para dúvidas, configurações ou solicitações.
                        </p>
                    </div>
                    <Button asChild className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700">
                        <a
                            href={getSupportWhatsAppUrl("Olá! Preciso de suporte no MarcFlow.")}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <MessageCircle className="h-4 w-4" />
                            Chamar no WhatsApp
                        </a>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}
