"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
    AI_PROVIDER_PRESETS,
    type AiProviderType,
} from "@/lib/ai-providers";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    ArrowDown,
    ArrowUp,
    CheckCircle2,
    Clock,
    ExternalLink,
    Loader2,
    Plus,
    Save,
    Shuffle,
    Trash2,
    Zap,
} from "lucide-react";

interface ProviderRow {
    id: string;
    type: AiProviderType;
    label: string;
    apiKey: string;
    hasApiKey?: boolean;
    model: string;
    baseUrl?: string;
    enabled: boolean;
    runtime?: {
        state: "READY" | "COOLDOWN";
        remainingSeconds: number;
        reason?: string;
    };
}

interface AiProvidersRouterCardProps {
    sessionId: string;
}

const PROVIDER_TYPES: AiProviderType[] = [
    "groq",
    "gemini",
    "openrouter",
    "cerebras",
    "mistral",
    "openai_compatible",
];

export function AiProvidersRouterCard({ sessionId }: AiProvidersRouterCardProps) {
    const [providers, setProviders] = useState<ProviderRow[]>([]);
    const [lastUsed, setLastUsed] = useState<{ label: string; at: number } | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [newType, setNewType] = useState<AiProviderType>("groq");
    const [testResult, setTestResult] = useState<{
        ok: boolean;
        usedLabel?: string;
        latencyMs?: number;
        attempts: Array<{ label: string; ok: boolean; error?: string }>;
    } | null>(null);

    const fetchProviders = useCallback(async () => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/ai-providers`);
            const json = await res.json();
            if (res.ok && json.data) {
                setProviders(json.data.providers || []);
                setLastUsed(json.data.lastUsed || null);
            }
        } catch {
            // silencioso
        } finally {
            setLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        fetchProviders();
    }, [fetchProviders]);

    const handleAddProvider = () => {
        const preset = AI_PROVIDER_PRESETS[newType];
        const entry: ProviderRow = {
            id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: newType,
            label: preset.label,
            apiKey: "",
            model: preset.defaultModel,
            baseUrl: preset.defaultBaseUrl || "",
            enabled: true,
        };
        setProviders((prev) => [...prev, entry]);
    };

    const moveProvider = (index: number, delta: -1 | 1) => {
        const target = index + delta;
        if (target < 0 || target >= providers.length) return;
        setProviders((prev) => {
            const copy = [...prev];
            const [item] = copy.splice(index, 1);
            copy.splice(target, 0, item);
            return copy;
        });
    };

    const updateProvider = (index: number, patch: Partial<ProviderRow>) => {
        setProviders((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
    };

    const removeProvider = (index: number) => {
        setProviders((prev) => prev.filter((_, i) => i !== index));
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/ai-providers`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    providers: providers.map((p) => ({
                        id: p.id,
                        type: p.type,
                        label: p.label,
                        apiKey: p.apiKey,
                        model: p.model,
                        baseUrl: p.baseUrl || "",
                        enabled: p.enabled,
                    })),
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao salvar");
            setProviders(json.data?.providers || []);
            setLastUsed(json.data?.lastUsed || null);
            toast.success("Fila de provedores de IA salva!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar fila de IA");
        } finally {
            setSaving(false);
        }
    };

    const handleTest = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/ai-providers`, {
                method: "POST",
            });
            const json = await res.json();
            if (json.data) {
                setTestResult(json.data);
            }
            if (res.ok && json.status) {
                toast.success(json.message || "Fila testada com sucesso!");
            } else {
                toast.error(json.message || "Nenhum provedor respondeu");
            }
            fetchProviders();
        } catch {
            toast.error("Erro ao testar fila de IA");
        } finally {
            setTesting(false);
        }
    };

    return (
        <Card className="border-emerald-500/30">
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle className="flex items-center gap-2 text-base">
                            <Shuffle className="h-5 w-5 text-emerald-600" />
                            Roteador Multi-IA com Fallback Automático (Créditos Grátis)
                        </CardTitle>
                        <CardDescription className="text-xs mt-1">
                            Cadastre vários provedores de IA em ordem de prioridade (Groq, Gemini, OpenRouter :free, Cerebras, Mistral ou Proxy). Se um atingir o limite/cota (429/402) ou cair, o sistema troca automaticamente para o próximo da fila sem parar o atendimento.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleTest}
                            disabled={testing || saving}
                            className="h-8 text-xs gap-1.5"
                        >
                            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5 text-amber-500" />}
                            Testar fila agora
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleSave}
                            disabled={saving}
                            className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                            Salvar Fila de IA
                        </Button>
                    </div>
                </div>
                {lastUsed && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>
                            Último provedor que respondeu: <strong className="text-foreground">{lastUsed.label}</strong> ({new Date(lastUsed.at).toLocaleTimeString("pt-BR")})
                        </span>
                    </div>
                )}
            </CardHeader>

            <CardContent className="space-y-4">
                {/* Barra de adicionar provedor */}
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2.5">
                    <Select value={newType} onValueChange={(v) => setNewType(v as AiProviderType)}>
                        <SelectTrigger className="h-8 w-[260px] text-xs bg-background">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {PROVIDER_TYPES.map((t) => (
                                <SelectItem key={t} value={t} className="text-xs">
                                    {AI_PROVIDER_PRESETS[t].label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button type="button" size="sm" variant="secondary" className="h-8 text-xs gap-1.5" onClick={handleAddProvider}>
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar à fila
                    </Button>
                    <span className="text-[11px] text-muted-foreground">
                        Dica: comece com <strong>Groq</strong> → <strong>Gemini</strong> → <strong>OpenRouter (:free)</strong> → <strong>Cerebras</strong>.
                    </span>
                </div>

                {loading && providers.length === 0 ? (
                    <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carregando provedores...
                    </div>
                ) : providers.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                        Nenhum provedor extra na fila ainda. Enquanto a fila estiver vazia, o sistema usa a chave do Google Gemini configurada acima. Clique em <strong>Adicionar à fila</strong> para ativar a troca automática entre IAs!
                    </div>
                ) : (
                    <div className="space-y-3">
                        {providers.map((p, idx) => {
                            const preset = AI_PROVIDER_PRESETS[p.type];
                            const inCooldown = p.runtime?.state === "COOLDOWN";
                            return (
                                <div
                                    key={p.id}
                                    className={`rounded-lg border p-3 space-y-3 transition-colors ${
                                        !p.enabled
                                            ? "opacity-60 bg-muted/20"
                                            : inCooldown
                                              ? "border-amber-500/40 bg-amber-500/5"
                                              : "bg-card"
                                    }`}
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <Badge variant="outline" className="font-mono text-[11px]">
                                                #{idx + 1}
                                            </Badge>
                                            <span className="text-sm font-semibold">{p.label}</span>
                                            {inCooldown ? (
                                                <Badge variant="outline" className="text-[10px] gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300">
                                                    <Clock className="h-2.5 w-2.5" />
                                                    Em pausa ({Math.ceil((p.runtime?.remainingSeconds || 60) / 60)}m)
                                                </Badge>
                                            ) : p.enabled && (p.hasApiKey || p.apiKey) ? (
                                                <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                                    Pronto
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <Switch
                                                checked={p.enabled}
                                                onCheckedChange={(v) => updateProvider(idx, { enabled: v })}
                                            />
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7"
                                                disabled={idx === 0}
                                                title="Subir prioridade"
                                                onClick={() => moveProvider(idx, -1)}
                                            >
                                                <ArrowUp className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7"
                                                disabled={idx === providers.length - 1}
                                                title="Descer prioridade"
                                                onClick={() => moveProvider(idx, 1)}
                                            >
                                                <ArrowDown className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7 text-red-500 hover:text-red-600"
                                                title="Remover provedor"
                                                onClick={() => removeProvider(idx)}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between">
                                                <Label className="text-xs">API Key</Label>
                                                <a
                                                    href={preset.apiKeyUrl}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                                                >
                                                    Gerar chave grátis
                                                    <ExternalLink className="h-2.5 w-2.5" />
                                                </a>
                                            </div>
                                            <Input
                                                type="password"
                                                className="h-8 text-xs"
                                                placeholder={preset.apiKeyPlaceholder}
                                                value={p.apiKey}
                                                onChange={(e) => updateProvider(idx, { apiKey: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <Label className="text-xs">Modelo</Label>
                                            <Input
                                                className="h-8 text-xs font-mono"
                                                placeholder={preset.defaultModel}
                                                value={p.model}
                                                onChange={(e) => updateProvider(idx, { model: e.target.value })}
                                            />
                                            <div className="flex flex-wrap gap-1 pt-0.5">
                                                {preset.suggestedModels.map((m) => (
                                                    <button
                                                        key={m}
                                                        type="button"
                                                        onClick={() => updateProvider(idx, { model: m })}
                                                        className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                                                    >
                                                        {m}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    {p.type === "openai_compatible" && (
                                        <div className="space-y-1">
                                            <Label className="text-xs">URL do Endpoint (OpenAI-compatible)</Label>
                                            <Input
                                                className="h-8 text-xs font-mono"
                                                placeholder="https://api.openai.com/v1/chat/completions"
                                                value={p.baseUrl || ""}
                                                onChange={(e) => updateProvider(idx, { baseUrl: e.target.value })}
                                            />
                                        </div>
                                    )}

                                    <p className="text-[11px] text-muted-foreground">{preset.freeTierNote}</p>
                                </div>
                            );
                        })}
                    </div>
                )}

                {testResult && (
                    <div
                        className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                            testResult.ok
                                ? "border-emerald-500/40 bg-emerald-500/10"
                                : "border-rose-500/40 bg-rose-500/10"
                        }`}
                    >
                        <p className="font-semibold">
                            {testResult.ok
                                ? `✅ Respondido por ${testResult.usedLabel} em ${testResult.latencyMs}ms`
                                : "❌ Nenhum provedor respondeu no teste"}
                        </p>
                        <div className="space-y-0.5">
                            {testResult.attempts.map((a, i) => (
                                <p key={i} className="text-[11px]">
                                    {a.ok ? "✅" : "⚠️"} <strong>{a.label}:</strong>{" "}
                                    {a.ok ? "OK" : a.error || "Falhou"}
                                </p>
                            ))}
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
