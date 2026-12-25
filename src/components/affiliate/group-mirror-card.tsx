"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Repeat, Save, Search, Loader2, Users, ShieldCheck, Clock, Play, Send, Tag } from "lucide-react";
import { toast } from "sonner";
import { OFFER_CATEGORIES } from "@/modules/affiliate/categories";

interface GroupOption {
    jid: string;
    subject: string | null;
}

interface GroupMirrorConfig {
    enabled: boolean;
    sourceGroupJids: string[];
    targetGroupJids: string[];
    maxPerDay: number;
    minIntervalMinutes: number;
    startHour: string;
    endHour: string;
    footerText: string;
    onlyWithMedia: boolean;
    categories: string[];
    includeKeywords: string[];
    excludeKeywords: string[];
    useAiCopy: boolean;
    trackClicks: boolean;
}

interface GroupMirrorStats {
    dateKey: string;
    sentToday: number;
    lastSentAt: string | null;
}

const DEFAULT_CFG: GroupMirrorConfig = {
    enabled: false,
    sourceGroupJids: [],
    targetGroupJids: [],
    maxPerDay: 10,
    minIntervalMinutes: 30,
    startHour: "08:00",
    endHour: "22:00",
    footerText: "",
    onlyWithMedia: false,
    categories: [],
    includeKeywords: [],
    excludeKeywords: [],
    useAiCopy: false,
    trackClicks: true,
};

export function AffiliateGroupMirrorCard({ sessionId }: { sessionId: string }) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [groups, setGroups] = useState<GroupOption[]>([]);
    const [config, setConfig] = useState<GroupMirrorConfig>(DEFAULT_CFG);
    const [stats, setStats] = useState<GroupMirrorStats | null>(null);
    const [sourceSearch, setSourceSearch] = useState("");
    const [targetSearch, setTargetSearch] = useState("");
    const [includeText, setIncludeText] = useState("");
    const [excludeText, setExcludeText] = useState("");
    const [testing, setTesting] = useState(false);
    const [sendingTest, setSendingTest] = useState(false);
    const [testOutput, setTestOutput] = useState<{
        convertedText: string;
        convertedLinks: Array<{ platform: string; rawUrl: string; affiliateUrl: string }>;
        productImageUrl?: string | null;
        diagnostics: string[];
        sentCount: number;
    } | null>(null);

    const loadData = useCallback(async () => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const [affRes, grpRes] = await Promise.all([
                fetch(`/api/affiliates/${encodeURIComponent(sessionId)}?limit=1`, { cache: "no-store" }),
                fetch(`/api/groups/${encodeURIComponent(sessionId)}`, { cache: "no-store" }),
            ]);
            const [affJson, grpJson] = await Promise.all([
                affRes.json().catch(() => null),
                grpRes.json().catch(() => null),
            ]);
            if (affJson?.status && affJson.data?.groupMirror) {
                const gm = { ...DEFAULT_CFG, ...affJson.data.groupMirror };
                setConfig(gm);
                setIncludeText((gm.includeKeywords || []).join(", "));
                setExcludeText((gm.excludeKeywords || []).join(", "));
            }
            if (affJson?.status && affJson.data?.groupMirrorStats) {
                setStats(affJson.data.groupMirrorStats);
            }
            if (grpJson?.status && Array.isArray(grpJson.data)) {
                setGroups(grpJson.data);
            }
        } catch {
            // silencioso
        } finally {
            setLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const toggleJid = (field: "sourceGroupJids" | "targetGroupJids", jid: string) => {
        setConfig((prev) => {
            const list = prev[field];
            const exists = list.includes(jid);
            const next = exists ? list.filter((x) => x !== jid) : [...list, jid];
            // Evita marcar o mesmo grupo como origem e destino simultaneamente
            const otherField = field === "sourceGroupJids" ? "targetGroupJids" : "sourceGroupJids";
            const otherList = exists ? prev[otherField] : prev[otherField].filter((x) => x !== jid);
            return { ...prev, [field]: next, [otherField]: otherList };
        });
    };

    const handleSave = async () => {
        if (config.enabled && (config.sourceGroupJids.length === 0 || config.targetGroupJids.length === 0)) {
            toast.error("Selecione pelo menos 1 grupo de origem e 1 grupo de destino.");
            return;
        }
        setSaving(true);
        try {
            const payload = {
                ...config,
                includeKeywords: includeText.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean),
                excludeKeywords: excludeText.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean),
            };
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ groupMirror: payload }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                toast.error(json?.message || "Erro ao salvar Captador de Ofertas.");
                return;
            }
            toast.success("Captador Automático de Ofertas salvo!");
            await loadData();
        } catch {
            toast.error("Erro ao salvar Captador de Ofertas.");
        } finally {
            setSaving(false);
        }
    };

    const handleTestMirror = async (sendToTarget: boolean) => {
        if (sendToTarget) setSendingTest(true);
        else setTesting(true);
        try {
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}/mirror-test`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sendToTarget }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                toast.error(json?.message || "Não foi possível testar com a última oferta.");
                return;
            }
            setTestOutput(json.data);
            if (sendToTarget && json.data?.sentCount > 0) {
                toast.success(`Oferta de teste enviada para ${json.data.sentCount} grupo(s) de destino!`);
            } else if (json.data?.convertedLinks?.length > 0) {
                toast.success(`${json.data.convertedLinks.length} link(s) convertido(s) com sucesso!`);
            } else {
                toast.warning("Nenhum link pôde ser convertido na última oferta — veja o diagnóstico abaixo.");
            }
        } catch {
            toast.error("Erro ao testar Captador de Ofertas.");
        } finally {
            setTesting(false);
            setSendingTest(false);
        }
    };

    const filterGroups = (q: string) => {
        const term = q.trim().toLowerCase();
        if (!term) return groups;
        return groups.filter(
            (g) => (g.subject || "").toLowerCase().includes(term) || g.jid.toLowerCase().includes(term)
        );
    };

    const filteredSources = filterGroups(sourceSearch);
    const filteredTargets = filterGroups(targetSearch);

    return (
        <Card className="border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.03] to-transparent">
            <CardHeader className="pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <Repeat className="h-5 w-5 text-emerald-600" />
                                Captador Automático de Ofertas de Grupos
                            </CardTitle>
                            <Badge variant={config.enabled ? "default" : "secondary"} className={config.enabled ? "bg-emerald-600" : ""}>
                                {config.enabled ? "Ativo" : "Desativado"}
                            </Badge>
                            {stats && (
                                <Badge variant="outline" className="gap-1 text-xs">
                                    <Clock className="h-3 w-3" />
                                    Hoje: {stats.sentToday} / {config.maxPerDay} ofertas
                                </Badge>
                            )}
                        </div>
                        <CardDescription>
                            Escuta ofertas da <strong>Shopee</strong> e <strong>Mercado Livre</strong> nos grupos de origem, troca automaticamente para o <strong>seu link de afiliado</strong> e reposta no seu grupo de promoções respeitando limite diário e horário comercial.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <Label htmlFor="mirror-enabled" className="text-xs font-medium cursor-pointer">
                            {config.enabled ? "Ligado" : "Desligado"}
                        </Label>
                        <Switch
                            id="mirror-enabled"
                            checked={config.enabled}
                            onCheckedChange={(v) => setConfig((p) => ({ ...p, enabled: v }))}
                        />
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-5">
                {loading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carregando grupos da sessão...
                    </div>
                ) : (
                    <>
                        {/* Seleção de Grupos: Origem x Destino */}
                        <div className="grid md:grid-cols-2 gap-4">
                            <div className="space-y-2 rounded-lg border p-3 bg-background/80">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                                        <Users className="h-3.5 w-3.5 text-blue-600" />
                                        Grupos de Origem (onde capturar ofertas)
                                    </Label>
                                    <Badge variant="secondary" className="text-[11px]">
                                        {config.sourceGroupJids.length} selecionado(s)
                                    </Badge>
                                </div>
                                <div className="relative">
                                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <Input
                                        value={sourceSearch}
                                        onChange={(e) => setSourceSearch(e.target.value)}
                                        placeholder="Buscar grupo de origem..."
                                        className="h-8 pl-8 text-xs"
                                    />
                                </div>
                                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                                    {filteredSources.length === 0 ? (
                                        <p className="text-xs text-muted-foreground py-3 text-center">
                                            Nenhum grupo encontrado nesta sessão.
                                        </p>
                                    ) : (
                                        filteredSources.map((g) => (
                                            <label key={g.jid} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-muted/50 rounded px-1.5 py-1">
                                                <Checkbox
                                                    checked={config.sourceGroupJids.includes(g.jid)}
                                                    onCheckedChange={() => toggleJid("sourceGroupJids", g.jid)}
                                                />
                                                <span className="truncate">{g.subject || g.jid}</span>
                                            </label>
                                        ))
                                    )}
                                </div>
                            </div>

                            <div className="space-y-2 rounded-lg border p-3 bg-background/80">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                                        <Users className="h-3.5 w-3.5 text-emerald-600" />
                                        Seu(s) Grupo(s) de Destino (onde postar)
                                    </Label>
                                    <Badge variant="secondary" className="text-[11px]">
                                        {config.targetGroupJids.length} selecionado(s)
                                    </Badge>
                                </div>
                                <div className="relative">
                                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <Input
                                        value={targetSearch}
                                        onChange={(e) => setTargetSearch(e.target.value)}
                                        placeholder="Buscar seu grupo de promoções..."
                                        className="h-8 pl-8 text-xs"
                                    />
                                </div>
                                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                                    {filteredTargets.length === 0 ? (
                                        <p className="text-xs text-muted-foreground py-3 text-center">
                                            Nenhum grupo encontrado nesta sessão.
                                        </p>
                                    ) : (
                                        filteredTargets.map((g) => (
                                            <label key={g.jid} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-muted/50 rounded px-1.5 py-1">
                                                <Checkbox
                                                    checked={config.targetGroupJids.includes(g.jid)}
                                                    onCheckedChange={() => toggleJid("targetGroupJids", g.jid)}
                                                />
                                                <span className="truncate">{g.subject || g.jid}</span>
                                            </label>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Controles Anti-Spam e Horário */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="space-y-1">
                                <Label className="text-xs">Máx. ofertas / dia</Label>
                                <Input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={config.maxPerDay}
                                    onChange={(e) => setConfig((p) => ({ ...p, maxPerDay: Math.max(1, Number(e.target.value) || 1) }))}
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Intervalo mín. (min)</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    max={360}
                                    value={config.minIntervalMinutes}
                                    onChange={(e) => setConfig((p) => ({ ...p, minIntervalMinutes: Math.max(0, Number(e.target.value) || 0) }))}
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Início (horário)</Label>
                                <Input
                                    type="time"
                                    value={config.startHour}
                                    onChange={(e) => setConfig((p) => ({ ...p, startHour: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Fim (horário)</Label>
                                <Input
                                    type="time"
                                    value={config.endHour}
                                    onChange={(e) => setConfig((p) => ({ ...p, endHour: e.target.value }))}
                                />
                            </div>
                        </div>

                        {/* Filtro de Categorias e Palavras-chave */}
                        <div className="space-y-2.5 rounded-lg border p-3 bg-background/80">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                                <Label className="text-xs font-semibold flex items-center gap-1.5">
                                    <Tag className="h-3.5 w-3.5 text-primary" />
                                    Categorias permitidas neste grupo
                                </Label>
                                <span className="text-[11px] text-muted-foreground">
                                    {config.categories.length === 0 ? "Todas as categorias" : `${config.categories.length} categoria(s) selecionada(s)`}
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setConfig((p) => ({ ...p, categories: [] }))}
                                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                        config.categories.length === 0
                                            ? "border-primary bg-primary text-primary-foreground"
                                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    ✨ Todas as categorias
                                </button>
                                {OFFER_CATEGORIES.map((cat) => {
                                    const active = config.categories.includes(cat.id);
                                    return (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() =>
                                                setConfig((p) => ({
                                                    ...p,
                                                    categories: active
                                                        ? p.categories.filter((c) => c !== cat.id)
                                                        : [...p.categories, cat.id],
                                                }))
                                            }
                                            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                                active
                                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            {cat.emoji} {cat.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-muted-foreground">Palavras-chave extras (opcional, separadas por vírgula)</Label>
                                    <Input
                                        value={includeText}
                                        onChange={(e) => setIncludeText(e.target.value)}
                                        placeholder="Ex.: protetor solar, vitamina, whey"
                                        className="h-8 text-xs"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-muted-foreground">Bloquear palavras (opcional — nunca posta se contiver)</Label>
                                    <Input
                                        value={excludeText}
                                        onChange={(e) => setExcludeText(e.target.value)}
                                        placeholder="Ex.: cerveja, bebida, infantil"
                                        className="h-8 text-xs"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-xs">Rodapé / Assinatura opcional (adicionado ao final de cada oferta)</Label>
                            <Textarea
                                rows={2}
                                value={config.footerText}
                                onChange={(e) => setConfig((p) => ({ ...p, footerText: e.target.value }))}
                                placeholder="Ex.: 🔥 Achadinhos selecionados todos os dias! Convide seus amigos para o grupo."
                            />
                        </div>

                        <div className="flex flex-col gap-3 pt-1">
                            <div className="flex flex-wrap items-center gap-4">
                                <label className="flex items-center gap-2 text-xs cursor-pointer">
                                    <Checkbox
                                        checked={config.onlyWithMedia}
                                        onCheckedChange={(c) => setConfig((p) => ({ ...p, onlyWithMedia: Boolean(c) }))}
                                    />
                                    Capturar somente ofertas com <strong>foto ou vídeo</strong>
                                </label>
                                <label className="flex items-center gap-2 text-xs cursor-pointer">
                                    <Checkbox
                                        checked={config.useAiCopy}
                                        onCheckedChange={(c) => setConfig((p) => ({ ...p, useAiCopy: Boolean(c) }))}
                                    />
                                    <span>✍️ <strong>Copy com IA</strong> (chamada persuasiva no topo)</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs cursor-pointer">
                                    <Checkbox
                                        checked={config.trackClicks}
                                        onCheckedChange={(c) => setConfig((p) => ({ ...p, trackClicks: Boolean(c) }))}
                                    />
                                    <span>📈 <strong>Rastrear cliques</strong> (<code className="text-[10px]">/go/...</code>)</span>
                                </label>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => void handleTestMirror(false)}
                                    disabled={testing || sendingTest}
                                    className="gap-1.5"
                                >
                                    {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                                    Testar com última oferta
                                </Button>
                                <Button onClick={handleSave} disabled={saving} className="gap-2">
                                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                    Salvar Captador de Ofertas
                                </Button>
                            </div>
                        </div>

                        {testOutput && (
                            <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold">
                                        Resultado do teste ({testOutput.convertedLinks.length} link(s) convertido(s))
                                    </span>
                                    {testOutput.convertedLinks.length > 0 && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => void handleTestMirror(true)}
                                            disabled={sendingTest}
                                            className="h-7 gap-1.5 text-xs"
                                        >
                                            {sendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                                            Enviar este teste no grupo de destino
                                        </Button>
                                    )}
                                </div>
                                {testOutput.convertedLinks.length > 0 && (
                                    <div className="flex flex-col sm:flex-row gap-3">
                                        {testOutput.productImageUrl && (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                                src={testOutput.productImageUrl}
                                                alt="Foto do produto"
                                                className="h-28 w-28 shrink-0 rounded-lg border bg-white object-contain p-1"
                                            />
                                        )}
                                        <pre className="flex-1 whitespace-pre-wrap rounded border bg-background p-2.5 text-[11px] max-h-40 overflow-y-auto font-sans">
                                            {testOutput.convertedText}
                                        </pre>
                                    </div>
                                )}
                                {testOutput.diagnostics.length > 0 && (
                                    <div className="space-y-0.5 text-[11px] text-muted-foreground">
                                        {testOutput.diagnostics.map((d, i) => (
                                            <p key={i} className="truncate">• {d}</p>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            Proteções ativas: anti-loop (nunca reposta do destino), anti-duplicadas (24h por produto) e pausa automática fora do horário definido.
                        </p>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
