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
import { Sparkles, Save, Search, Loader2, Users, Clock, Send, Tag, KeyRound, Eye, EyeOff, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { OFFER_CATEGORIES } from "@/modules/affiliate/categories";

interface GroupOption {
    jid: string;
    subject: string | null;
}

interface MlHunterConfig {
    enabled: boolean;
    targetGroupJids: string[];
    categories: string[];
    includeKeywords: string[];
    excludeKeywords: string[];
    scheduleTimes: string[];
    minDiscountPercent: number;
    onlyFreeShipping: boolean;
    minSoldQuantity: number;
    useAiCopy: boolean;
    trackClicks: boolean;
    footerText: string;
}

interface MlHunterStats {
    dateKey: string;
    sentToday: number;
    lastSentAt: string | null;
}

const DEFAULT_ML_HUNTER: MlHunterConfig = {
    enabled: false,
    targetGroupJids: [],
    categories: [],
    includeKeywords: [],
    excludeKeywords: [],
    scheduleTimes: ["08:45", "10:15", "11:45", "13:15", "14:45", "16:15", "17:45", "19:15", "20:45", "21:30"],
    minDiscountPercent: 15,
    onlyFreeShipping: false,
    minSoldQuantity: 10,
    useAiCopy: false,
    trackClicks: true,
    footerText: "",
};

const TIME_PRESETS = [
    { label: "3x/dia", times: ["09:15", "13:15", "19:15"] },
    { label: "5x/dia", times: ["09:15", "11:45", "14:45", "18:15", "20:45"] },
    {
        label: "10x/dia (08:45–21:30)",
        times: ["08:45", "10:15", "11:45", "13:15", "14:45", "16:15", "17:45", "19:15", "20:45", "21:30"],
    },
];

export function MlHunterCard({ sessionId }: { sessionId: string }) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [groups, setGroups] = useState<GroupOption[]>([]);
    const [config, setConfig] = useState<MlHunterConfig>(DEFAULT_ML_HUNTER);
    const [stats, setStats] = useState<MlHunterStats | null>(null);
    const [clientId, setClientId] = useState("");
    const [clientSecret, setClientSecret] = useState("");
    const [hasClientSecret, setHasClientSecret] = useState(false);
    const [clientSecretPreview, setClientSecretPreview] = useState("");
    const [showSecret, setShowSecret] = useState(false);
    const [targetSearch, setTargetSearch] = useState("");
    const [timesText, setTimesText] = useState(DEFAULT_ML_HUNTER.scheduleTimes.join(", "));
    const [includeText, setIncludeText] = useState("");
    const [excludeText, setExcludeText] = useState("");
    const [hunting, setHunting] = useState(false);
    const [posting, setPosting] = useState(false);
    const [preview, setPreview] = useState<{
        offer: { title: string; price: number; discountPercent: number; imageUrl: string; matchedCategory?: string };
        previewText: string;
        scannedCount: number;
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
            if (affJson?.status && affJson.data) {
                if (affJson.data.mlHunter) {
                    const h = { ...DEFAULT_ML_HUNTER, ...affJson.data.mlHunter };
                    setConfig(h);
                    setTimesText((h.scheduleTimes || []).join(", "));
                    setIncludeText((h.includeKeywords || []).join(", "));
                    setExcludeText((h.excludeKeywords || []).join(", "));
                }
                if (affJson.data.mlHunterStats) setStats(affJson.data.mlHunterStats);
                if (affJson.data.mercadolivre) {
                    setClientId(affJson.data.mercadolivre.clientId || "");
                    setHasClientSecret(Boolean(affJson.data.mercadolivre.hasClientSecret));
                    setClientSecretPreview(affJson.data.mercadolivre.clientSecretPreview || "");
                }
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

    const buildPayload = (): MlHunterConfig => ({
        ...config,
        scheduleTimes: timesText
            .split(/[,;\s]+/)
            .map((t) => t.trim())
            .filter((t) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(t)),
        includeKeywords: includeText.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean),
        excludeKeywords: excludeText.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean),
    });

    const handleSave = async () => {
        const payload = buildPayload();
        if (payload.enabled && payload.targetGroupJids.length === 0) {
            toast.error("Selecione pelo menos 1 grupo de destino para o Buscador Mercado Livre.");
            return;
        }
        if (payload.scheduleTimes.length === 0) {
            toast.error("Informe pelo menos um horário válido no formato HH:MM.");
            return;
        }
        setSaving(true);
        try {
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mercadolivre: {
                        clientId: clientId.trim(),
                        ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
                    },
                    mlHunter: payload,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                toast.error(json?.message || "Erro ao salvar Buscador Mercado Livre.");
                return;
            }
            setClientSecret("");
            toast.success("Buscador Automático Mercado Livre salvo!");
            await loadData();
        } catch {
            toast.error("Erro ao salvar Buscador Mercado Livre.");
        } finally {
            setSaving(false);
        }
    };

    const handleRunHunter = async (sendToTarget: boolean) => {
        const payload = buildPayload();
        if (sendToTarget && payload.targetGroupJids.length === 0) {
            toast.error("Selecione pelo menos 1 grupo de destino antes de postar.");
            return;
        }
        if (sendToTarget) setPosting(true);
        else setHunting(true);
        try {
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}/ml-hunter-run`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sendToTarget,
                    hunterOverride: payload,
                    clientId: clientId.trim() || undefined,
                    clientSecret: clientSecret.trim() || undefined,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                toast.error(json?.message || "Nenhuma oferta encontrada no Mercado Livre.");
                return;
            }
            setPreview(json.data);
            if (sendToTarget && json.data?.sentCount > 0) {
                toast.success(`Oferta Mercado Livre postada com foto em ${json.data.sentCount} grupo(s)!`);
                await loadData();
            } else {
                toast.success(`Oferta encontrada entre ${json.data?.scannedCount || 0} produtos do Mercado Livre!`);
            }
        } catch {
            toast.error("Erro ao buscar oferta no Mercado Livre.");
        } finally {
            setHunting(false);
            setPosting(false);
        }
    };

    const filteredTargets = targetSearch.trim()
        ? groups.filter(
              (g) =>
                  (g.subject || "").toLowerCase().includes(targetSearch.toLowerCase()) ||
                  g.jid.toLowerCase().includes(targetSearch.toLowerCase())
          )
        : groups;

    return (
        <Card className="border-yellow-500/35 bg-gradient-to-br from-yellow-500/[0.05] to-transparent">
            <CardHeader className="pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <ShoppingBag className="h-5 w-5 text-yellow-600" />
                                Buscador Automático de Ofertas Mercado Livre (API Oficial)
                            </CardTitle>
                            <Badge variant={config.enabled ? "default" : "secondary"} className={config.enabled ? "bg-yellow-600" : ""}>
                                {config.enabled ? "Piloto Automático ON" : "Desativado"}
                            </Badge>
                            {stats && (
                                <Badge variant="outline" className="gap-1 text-xs">
                                    <Clock className="h-3 w-3" />
                                    Hoje: {stats.sentToday} postada(s)
                                </Badge>
                            )}
                        </div>
                        <CardDescription>
                            Busca automaticamente ofertas reais com desconto direto na <strong>API Oficial do Mercado Livre</strong> por categoria, gera seu link curto de afiliado e posta com <strong>foto oficial + preço + % OFF</strong> nos horários definidos!
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <Label htmlFor="ml-hunter-enabled" className="text-xs font-medium cursor-pointer">
                            {config.enabled ? "Ligado" : "Desligado"}
                        </Label>
                        <Switch
                            id="ml-hunter-enabled"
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
                        Carregando configurações do Buscador Mercado Livre...
                    </div>
                ) : (
                    <>
                        {/* Credenciais OAuth Mercado Livre Developers */}
                        <div className="space-y-2.5 rounded-lg border border-yellow-500/30 p-3 bg-background/80">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                                <Label className="text-xs font-semibold flex items-center gap-1.5">
                                    <KeyRound className="h-3.5 w-3.5 text-yellow-600" />
                                    Credenciais do App (Mercado Livre Developers)
                                </Label>
                                {clientId && hasClientSecret && (
                                    <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600">
                                        Client ID & Secret salvos
                                    </Badge>
                                )}
                            </div>
                            <div className="grid sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-muted-foreground">Client ID (App ID)</Label>
                                    <Input
                                        value={clientId}
                                        onChange={(e) => setClientId(e.target.value)}
                                        placeholder="Ex.: 1811533446752369"
                                        className="h-8 text-xs font-mono"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-muted-foreground">
                                        Client Secret {hasClientSecret && clientSecretPreview ? `(atual: ${clientSecretPreview})` : ""}
                                    </Label>
                                    <div className="relative">
                                        <Input
                                            type={showSecret ? "text" : "password"}
                                            value={clientSecret}
                                            onChange={(e) => setClientSecret(e.target.value)}
                                            placeholder={hasClientSecret ? "Deixe vazio para manter a atual" : "Cole sua Secret Key do ML Developers"}
                                            className="h-8 text-xs font-mono pr-8"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowSecret((s) => !s)}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        >
                                            {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Categorias */}
                        <div className="space-y-2.5 rounded-lg border p-3 bg-background/80">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                                <Label className="text-xs font-semibold flex items-center gap-1.5">
                                    <Tag className="h-3.5 w-3.5 text-yellow-600" />
                                    Qual categoria buscar no Mercado Livre?
                                </Label>
                                <span className="text-[11px] text-muted-foreground">
                                    {config.categories.length === 0 ? "Todas as categorias" : `${config.categories.length} selecionada(s)`}
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setConfig((p) => ({ ...p, categories: [] }))}
                                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                        config.categories.length === 0
                                            ? "border-yellow-600 bg-yellow-600 text-white"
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
                                                    ? "border-yellow-600 bg-yellow-600 text-white"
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
                                    <Label className="text-[11px] text-muted-foreground">Buscar por palavras-chave (opcional — substitui categoria)</Label>
                                    <Input
                                        value={includeText}
                                        onChange={(e) => setIncludeText(e.target.value)}
                                        placeholder="Ex.: protetor solar, airfryer, fralda pampers"
                                        className="h-8 text-xs"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-muted-foreground">Bloquear palavras (opcional)</Label>
                                    <Input
                                        value={excludeText}
                                        onChange={(e) => setExcludeText(e.target.value)}
                                        placeholder="Ex.: usado, recondicionado, infantil"
                                        className="h-8 text-xs"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Destino + Horários */}
                        <div className="grid md:grid-cols-2 gap-4">
                            <div className="space-y-2 rounded-lg border p-3 bg-background/80">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                                        <Users className="h-3.5 w-3.5 text-emerald-600" />
                                        Grupo(s) de Destino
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
                                        placeholder="Buscar grupo de promoções..."
                                        className="h-8 pl-8 text-xs"
                                    />
                                </div>
                                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                                    {filteredTargets.length === 0 ? (
                                        <p className="text-xs text-muted-foreground py-3 text-center">Nenhum grupo encontrado.</p>
                                    ) : (
                                        filteredTargets.map((g) => (
                                            <label key={g.jid} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-muted/50 rounded px-1.5 py-1">
                                                <Checkbox
                                                    checked={config.targetGroupJids.includes(g.jid)}
                                                    onCheckedChange={(c) =>
                                                        setConfig((p) => ({
                                                            ...p,
                                                            targetGroupJids: c
                                                                ? [...p.targetGroupJids, g.jid]
                                                                : p.targetGroupJids.filter((x) => x !== g.jid),
                                                        }))
                                                    }
                                                />
                                                <span className="truncate">{g.subject || g.jid}</span>
                                            </label>
                                        ))
                                    )}
                                </div>
                            </div>

                            <div className="space-y-3 rounded-lg border p-3 bg-background/80">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold">Horários de postagem automática</Label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {TIME_PRESETS.map((pr) => (
                                            <Button
                                                key={pr.label}
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-6 px-2 text-[11px]"
                                                onClick={() => setTimesText(pr.times.join(", "))}
                                            >
                                                {pr.label}
                                            </Button>
                                        ))}
                                    </div>
                                    <Input
                                        value={timesText}
                                        onChange={(e) => setTimesText(e.target.value)}
                                        placeholder="08:45, 11:45, 15:15, 19:15"
                                        className="h-8 text-xs font-mono"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="space-y-1">
                                        <Label className="text-[11px]">Desconto mínimo (%)</Label>
                                        <Input
                                            type="number"
                                            min={5}
                                            max={90}
                                            value={config.minDiscountPercent}
                                            onChange={(e) =>
                                                setConfig((p) => ({ ...p, minDiscountPercent: Math.max(5, Number(e.target.value) || 5) }))
                                            }
                                            className="h-8 text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-[11px]">Vendas mínimas</Label>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={50000}
                                            value={config.minSoldQuantity}
                                            onChange={(e) =>
                                                setConfig((p) => ({ ...p, minSoldQuantity: Math.max(0, Number(e.target.value) || 0) }))
                                            }
                                            className="h-8 text-xs"
                                        />
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-3 pt-1">
                                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                                        <Checkbox
                                            checked={config.onlyFreeShipping}
                                            onCheckedChange={(c) => setConfig((p) => ({ ...p, onlyFreeShipping: Boolean(c) }))}
                                        />
                                        <span>🚚 Só <strong>Frete Grátis</strong></span>
                                    </label>
                                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                                        <Checkbox
                                            checked={config.useAiCopy}
                                            onCheckedChange={(c) => setConfig((p) => ({ ...p, useAiCopy: Boolean(c) }))}
                                        />
                                        <span>✍️ <strong>Copy com IA</strong></span>
                                    </label>
                                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                                        <Checkbox
                                            checked={config.trackClicks}
                                            onCheckedChange={(c) => setConfig((p) => ({ ...p, trackClicks: Boolean(c) }))}
                                        />
                                        <span>📈 <strong>Rastrear cliques</strong></span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs">Rodapé opcional (adicionado ao final de cada oferta)</Label>
                            <Textarea
                                rows={2}
                                value={config.footerText}
                                onChange={(e) => setConfig((p) => ({ ...p, footerText: e.target.value }))}
                                placeholder="Ex.: 🔥 Achadinhos selecionados todos os dias!"
                            />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => void handleRunHunter(false)}
                                disabled={hunting || posting}
                                className="gap-1.5"
                            >
                                {hunting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-yellow-600" />}
                                Buscar oferta de teste
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => void handleRunHunter(true)}
                                disabled={hunting || posting}
                                className="gap-1.5"
                            >
                                {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                Postar 1 oferta agora
                            </Button>
                            <Button onClick={handleSave} disabled={saving} className="gap-2">
                                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                                Salvar Buscador Mercado Livre
                            </Button>
                        </div>

                        {preview && (
                            <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <span className="font-semibold">
                                        Oferta encontrada ({preview.offer.discountPercent}% OFF)
                                    </span>
                                    <span className="text-[11px] text-muted-foreground">
                                        {preview.scannedCount} produtos analisados
                                    </span>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-3">
                                    {preview.offer.imageUrl && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={preview.offer.imageUrl}
                                            alt={preview.offer.title}
                                            className="h-28 w-28 shrink-0 rounded-lg border bg-white object-contain p-1"
                                        />
                                    )}
                                    <pre className="flex-1 whitespace-pre-wrap rounded border bg-background p-2.5 text-[11px] max-h-44 overflow-y-auto font-sans">
                                        {preview.previewText}
                                    </pre>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
