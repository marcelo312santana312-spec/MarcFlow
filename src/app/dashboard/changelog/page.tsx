"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Sparkles,
    Wrench,
    Bug,
    ShieldCheck,
    Search,
    Calendar,
    Rocket,
    CheckCircle2,
} from "lucide-react";
import { CHANGELOG_RELEASES, ChangelogCategory } from "@/data/changelog";

const CATEGORY_META: Record<
    ChangelogCategory,
    { label: string; icon: React.ElementType; badgeClass: string }
> = {
    feature: {
        label: "Novidade",
        icon: Sparkles,
        badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    },
    improvement: {
        label: "Melhoria",
        icon: Wrench,
        badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30",
    },
    fix: {
        label: "Correção",
        icon: Bug,
        badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
    },
    security: {
        label: "Segurança",
        icon: ShieldCheck,
        badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30",
    },
};

function formatReleaseDate(isoDate: string): string {
    const [year, month, day] = isoDate.split("-");
    if (!year || !month || !day) return isoDate;
    return `${day}/${month}/${year}`;
}

export default function ChangelogPage() {
    const [search, setSearch] = useState("");
    const [categoryFilter, setCategoryFilter] = useState<"all" | ChangelogCategory>("all");

    const stats = useMemo(() => {
        const allItems = CHANGELOG_RELEASES.flatMap((r) => r.items);
        return {
            releases: CHANGELOG_RELEASES.length,
            features: allItems.filter((i) => i.category === "feature").length,
            improvements: allItems.filter((i) => i.category === "improvement").length,
            fixes: allItems.filter((i) => i.category === "fix" || i.category === "security").length,
        };
    }, []);

    const filteredReleases = useMemo(() => {
        const q = search.trim().toLowerCase();
        return CHANGELOG_RELEASES.map((release) => {
            const matchingItems = release.items.filter((item) => {
                if (categoryFilter !== "all" && item.category !== categoryFilter) {
                    return false;
                }
                if (!q) return true;
                return (
                    item.title.toLowerCase().includes(q) ||
                    item.description.toLowerCase().includes(q) ||
                    release.title.toLowerCase().includes(q) ||
                    release.version.toLowerCase().includes(q)
                );
            });
            return { ...release, items: matchingItems };
        }).filter((r) => r.items.length > 0);
    }, [search, categoryFilter]);

    return (
        <div className="space-y-6 p-4 md:p-6 max-w-5xl mx-auto">
            {/* Header */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                        <Rocket className="h-6 w-6 text-primary" />
                        Novidades & Notas de Atualização
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Acompanhe todas as novas funcionalidades, melhorias e correções aplicadas no sistema.
                    </p>
                </div>
                <Badge variant="outline" className="w-fit gap-1.5 px-3 py-1 text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    Versão atual: {CHANGELOG_RELEASES[0]?.version}
                </Badge>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card>
                    <CardHeader className="pb-1.5 pt-3 px-4">
                        <CardDescription className="text-xs">Versões Publicadas</CardDescription>
                        <CardTitle className="text-2xl">{stats.releases}</CardTitle>
                    </CardHeader>
                </Card>
                <Card>
                    <CardHeader className="pb-1.5 pt-3 px-4">
                        <CardDescription className="text-xs">Novidades</CardDescription>
                        <CardTitle className="text-2xl text-emerald-600 dark:text-emerald-400">
                            {stats.features}
                        </CardTitle>
                    </CardHeader>
                </Card>
                <Card>
                    <CardHeader className="pb-1.5 pt-3 px-4">
                        <CardDescription className="text-xs">Melhorias</CardDescription>
                        <CardTitle className="text-2xl text-blue-600 dark:text-blue-400">
                            {stats.improvements}
                        </CardTitle>
                    </CardHeader>
                </Card>
                <Card>
                    <CardHeader className="pb-1.5 pt-3 px-4">
                        <CardDescription className="text-xs">Correções & Segurança</CardDescription>
                        <CardTitle className="text-2xl text-amber-600 dark:text-amber-400">
                            {stats.fixes}
                        </CardTitle>
                    </CardHeader>
                </Card>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                        placeholder="Buscar por funcionalidade, correção ou versão..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="pl-9 h-9 text-sm"
                    />
                </div>
                <div className="flex flex-wrap gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        variant={categoryFilter === "all" ? "default" : "outline"}
                        className="h-8 text-xs"
                        onClick={() => setCategoryFilter("all")}
                    >
                        Todas
                    </Button>
                    {(Object.keys(CATEGORY_META) as ChangelogCategory[]).map((cat) => {
                        const meta = CATEGORY_META[cat];
                        const Icon = meta.icon;
                        return (
                            <Button
                                key={cat}
                                type="button"
                                size="sm"
                                variant={categoryFilter === cat ? "default" : "outline"}
                                className="h-8 text-xs gap-1.5"
                                onClick={() => setCategoryFilter(cat)}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                {meta.label}
                            </Button>
                        );
                    })}
                </div>
            </div>

            {/* Timeline */}
            {filteredReleases.length === 0 ? (
                <Card>
                    <CardContent className="py-12 text-center text-sm text-muted-foreground">
                        Nenhuma nota de atualização encontrada para esse filtro.
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-5">
                    {filteredReleases.map((release, idx) => (
                        <Card key={release.version} className={idx === 0 ? "border-primary/40 shadow-sm" : ""}>
                            <CardHeader className="pb-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Badge variant={idx === 0 ? "default" : "secondary"} className="font-mono text-xs">
                                            {release.version}
                                        </Badge>
                                        {idx === 0 && (
                                            <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
                                                Mais recente
                                            </Badge>
                                        )}
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <Calendar className="h-3.5 w-3.5" />
                                        {formatReleaseDate(release.date)}
                                    </span>
                                </div>
                                <CardTitle className="text-lg pt-1">{release.title}</CardTitle>
                                <CardDescription>{release.summary}</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                {release.items.map((item, i) => {
                                    const meta = CATEGORY_META[item.category];
                                    const Icon = meta.icon;
                                    return (
                                        <div
                                            key={`${release.version}-${i}`}
                                            className="flex flex-col sm:flex-row sm:items-start gap-2.5 rounded-lg border bg-muted/20 p-3"
                                        >
                                            <Badge
                                                variant="outline"
                                                className={`w-fit shrink-0 gap-1 text-[11px] px-2 py-0.5 ${meta.badgeClass}`}
                                            >
                                                <Icon className="h-3 w-3" />
                                                {meta.label}
                                            </Badge>
                                            <div className="min-w-0 space-y-0.5">
                                                <p className="text-sm font-semibold leading-snug">{item.title}</p>
                                                <p className="text-xs text-muted-foreground leading-relaxed">
                                                    {item.description}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
