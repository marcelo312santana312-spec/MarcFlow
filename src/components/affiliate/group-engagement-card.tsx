"use client";

import { useCallback, useEffect, useState } from "react";
import {
    BarChart2,
    Copy,
    ExternalLink,
    Loader2,
    Save,
    Search,
    Send,
    Smartphone,
    Store,
    Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusPrivacyDialog } from "@/components/whatsapp/status-privacy-dialog";

interface GroupOption {
    jid: string;
    subject: string | null;
}

interface EngagementConfig {
    pollEnabled: boolean;
    pollDayOfWeek: number;
    pollHour: string;
    pollQuestion: string;
    pollOptions: string[];
    pollTargetGroupJids: string[];
    statusEnabled: boolean;
    statusHour: string;
    statusCaptionPrefix: string;
}

const DEFAULT_ENGAGEMENT: EngagementConfig = {
    pollEnabled: false,
    pollDayOfWeek: 1,
    pollHour: "10:00",
    pollQuestion: "🛍️ Qual categoria você quer ver MAIS ofertas essa semana?",
    pollOptions: [
        "💊 Farmácia & Beleza",
        "🏠 Casa & Cozinha",
        "📱 Eletrônicos & Tech",
        "🐾 Pet Shop",
        "👟 Moda & Esporte",
    ],
    pollTargetGroupJids: [],
    statusEnabled: false,
    statusHour: "18:30",
    statusCaptionPrefix: "🔥 ACHADO DO DIA! Aproveite antes que acabe:",
};

const WEEKDAYS = [
    { value: "0", label: "Domingo" },
    { value: "1", label: "Segunda-feira" },
    { value: "2", label: "Terça-feira" },
    { value: "3", label: "Quarta-feira" },
    { value: "4", label: "Quinta-feira" },
    { value: "5", label: "Sexta-feira" },
    { value: "6", label: "Sábado" },
];

export function AffiliateGroupEngagementCard({
    sessionId,
    portalSlug,
    portalActive,
}: {
    sessionId: string;
    portalSlug?: string;
    portalActive?: boolean;
}) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [sendingPoll, setSendingPoll] = useState(false);
    const [sendingStatus, setSendingStatus] = useState(false);
    const [groups, setGroups] = useState<GroupOption[]>([]);
    const [groupSearch, setGroupSearch] = useState("");
    const [config, setConfig] = useState<EngagementConfig>(DEFAULT_ENGAGEMENT);
    const [optionsText, setOptionsText] = useState(DEFAULT_ENGAGEMENT.pollOptions.join("\n"));

    const loadAll = useCallback(async () => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const [affRes, grpRes] = await Promise.all([
                fetch(`/api/affiliates/${encodeURIComponent(sessionId)}`),
                fetch(`/api/sessions/${encodeURIComponent(sessionId)}/groups`),
            ]);
            const affJson = await affRes.json().catch(() => null);
            const grpJson = await grpRes.json().catch(() => null);

            if (affRes.ok && affJson?.data?.groupEngagement) {
                const eng = { ...DEFAULT_ENGAGEMENT, ...affJson.data.groupEngagement };
                setConfig(eng);
                setOptionsText((eng.pollOptions || DEFAULT_ENGAGEMENT.pollOptions).join("\n"));
            }

            const rawGroups = Array.isArray(grpJson?.data)
                ? grpJson.data
                : Array.isArray(grpJson?.groups)
                  ? grpJson.groups
                  : [];
            setGroups(
                rawGroups
                    .map((g: any) => ({
                        jid: String(g.jid || g.id || ""),
                        subject: g.subject || g.name || null,
                    }))
                    .filter((g: GroupOption) => g.jid.endsWith("@g.us"))
            );
        } catch {
            // silencioso
        } finally {
            setLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const buildPayload = (): EngagementConfig => {
        const parsedOptions = optionsText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 12);
        return {
            ...config,
            pollOptions: parsedOptions.length >= 2 ? parsedOptions : DEFAULT_ENGAGEMENT.pollOptions,
        };
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const payload = buildPayload();
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ groupEngagement: payload }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                toast.error(json?.message || "Erro ao salvar configurações de engajamento.");
                return;
            }
            setConfig(payload);
            toast.success("Configurações de Enquete e Status salvas!");
        } catch {
            toast.error("Erro de rede ao salvar configurações.");
        } finally {
            setSaving(false);
        }
    };

    const handleRunAction = async (action: "poll" | "status") => {
        if (action === "poll") setSendingPoll(true);
        else setSendingStatus(true);
        try {
            const res = await fetch(`/api/affiliates/${encodeURIComponent(sessionId)}/engagement-run`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, engagementOverride: buildPayload() }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                toast.error(json?.message || "Não foi possível executar.");
                return;
            }
            toast.success(json.message || "Executado com sucesso!");
        } catch {
            toast.error("Erro de rede ao executar ação.");
        } finally {
            setSendingPoll(false);
            setSendingStatus(false);
        }
    };

    const toggleGroup = (jid: string) => {
        setConfig((prev) => ({
            ...prev,
            pollTargetGroupJids: prev.pollTargetGroupJids.includes(jid)
                ? prev.pollTargetGroupJids.filter((j) => j !== jid)
                : [...prev.pollTargetGroupJids, jid],
        }));
    };

    const filteredGroups = groups.filter((g) => {
        const q = groupSearch.trim().toLowerCase();
        if (!q) return true;
        return (g.subject || "").toLowerCase().includes(q) || g.jid.toLowerCase().includes(q);
    });

    const vitrineUrl =
        typeof window !== "undefined" && portalSlug
            ? `${window.location.origin}/ofertas/${portalSlug}`
            : portalSlug
              ? `/ofertas/${portalSlug}`
              : "";

    if (loading) {
        return (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando engajamento, Status e Vitrine...
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* 1. Vitrine Pública das Ofertas do Dia (Bio do Instagram/TikTok) */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                        <Store className="h-4 w-4 text-emerald-600" />
                        <span className="text-xs font-semibold">
                            🛍️ Vitrine Pública das Ofertas do Dia (Link na Bio)
                        </span>
                    </div>
                    {portalSlug && portalActive ? (
                        <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600">
                            Vitrine ativa
                        </Badge>
                    ) : (
                        <Badge variant="secondary" className="text-[10px]">
                            Ative o Site Público abaixo para liberar
                        </Badge>
                    )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                    Toda oferta postada com <strong>Rastrear cliques</strong> aparece automaticamente nesta vitrine estilo{" "}
                    <em>achadinhos</em> com seus links de afiliado — pronta para colocar na bio do Instagram e TikTok.
                </p>
                {portalSlug ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Input value={vitrineUrl} readOnly className="h-8 text-xs font-mono flex-1 min-w-[220px]" />
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1.5"
                            onClick={() => {
                                navigator.clipboard?.writeText(vitrineUrl);
                                toast.success("Link da Vitrine copiado para a bio!");
                            }}
                        >
                            <Copy className="h-3.5 w-3.5" />
                            Copiar
                        </Button>
                        <Button type="button" size="sm" variant="secondary" className="h-8 text-xs gap-1.5" asChild>
                            <a href={vitrineUrl} target="_blank" rel="noreferrer">
                                <ExternalLink className="h-3.5 w-3.5" />
                                Abrir Vitrine
                            </a>
                        </Button>
                    </div>
                ) : (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Salve primeiro o seu slug na seção <strong>Site Público de Conversão de Links</strong> logo abaixo para gerar o link da Vitrine.
                    </p>
                )}
            </div>

            {/* 2. Enquete Automática Semanal no Grupo */}
            <div className="rounded-xl border border-border/70 p-4 space-y-3.5 bg-background/80">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <BarChart2 className="h-4 w-4 text-indigo-500" />
                        <div>
                            <div className="text-xs font-semibold">📊 Enquete Automática Semanal no Grupo</div>
                            <div className="text-[11px] text-muted-foreground">
                                Dispara uma enquete nativa do WhatsApp toda semana para aumentar engajamento e descobrir o que o grupo quer comprar.
                            </div>
                        </div>
                    </div>
                    <Switch
                        checked={config.pollEnabled}
                        onCheckedChange={(v) => setConfig((p) => ({ ...p, pollEnabled: v }))}
                    />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                        <Label className="text-[11px]">Dia da semana</Label>
                        <Select
                            value={String(config.pollDayOfWeek)}
                            onValueChange={(v) => setConfig((p) => ({ ...p, pollDayOfWeek: Number(v) }))}
                        >
                            <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {WEEKDAYS.map((d) => (
                                    <SelectItem key={d.value} value={d.value}>
                                        {d.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px]">Horário (Brasília)</Label>
                        <Input
                            type="time"
                            value={config.pollHour}
                            onChange={(e) => setConfig((p) => ({ ...p, pollHour: e.target.value }))}
                            className="h-8 text-xs"
                        />
                    </div>
                </div>

                <div className="space-y-1">
                    <Label className="text-[11px]">Pergunta da enquete</Label>
                    <Input
                        value={config.pollQuestion}
                        onChange={(e) => setConfig((p) => ({ ...p, pollQuestion: e.target.value }))}
                        className="h-8 text-xs"
                    />
                </div>

                <div className="grid md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                        <Label className="text-[11px]">Opções da enquete (1 por linha, mín. 2)</Label>
                        <Textarea
                            rows={5}
                            value={optionsText}
                            onChange={(e) => setOptionsText(e.target.value)}
                            className="text-xs"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <Label className="text-[11px] flex items-center gap-1">
                                <Users className="h-3.5 w-3.5 text-emerald-600" />
                                Grupos da enquete (vazio = usa os dos Buscadores)
                            </Label>
                            <Badge variant="secondary" className="text-[10px]">
                                {config.pollTargetGroupJids.length}
                            </Badge>
                        </div>
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <Input
                                value={groupSearch}
                                onChange={(e) => setGroupSearch(e.target.value)}
                                placeholder="Filtrar grupo..."
                                className="h-7 pl-8 text-xs"
                            />
                        </div>
                        <div className="max-h-28 overflow-y-auto border rounded-md p-1.5 space-y-1">
                            {filteredGroups.length === 0 ? (
                                <p className="text-[11px] text-muted-foreground text-center py-2">Nenhum grupo encontrado.</p>
                            ) : (
                                filteredGroups.map((g) => (
                                    <label
                                        key={g.jid}
                                        className="flex items-center gap-2 text-xs cursor-pointer hover:bg-muted/50 rounded px-1 py-0.5"
                                    >
                                        <Checkbox
                                            checked={config.pollTargetGroupJids.includes(g.jid)}
                                            onCheckedChange={() => toggleGroup(g.jid)}
                                        />
                                        <span className="truncate">{g.subject || g.jid}</span>
                                    </label>
                                ))
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex justify-end">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sendingPoll}
                        onClick={() => void handleRunAction("poll")}
                        className="gap-1.5 text-xs"
                    >
                        {sendingPoll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                        Enviar Enquete Agora
                    </Button>
                </div>
            </div>

            {/* 3. Oferta Campeã do Dia no Status do WhatsApp */}
            <div className="rounded-xl border border-border/70 p-4 space-y-3 bg-background/80">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Smartphone className="h-4 w-4 text-emerald-600" />
                        <div>
                            <div className="text-xs font-semibold">📱 Oferta Campeã do Dia no Status do WhatsApp</div>
                            <div className="text-[11px] text-muted-foreground">
                                Escolhe automaticamente a oferta de maior desconto do dia e publica no seu Status do WhatsApp com foto e link clicável.
                            </div>
                        </div>
                    </div>
                    <Switch
                        checked={config.statusEnabled}
                        onCheckedChange={(v) => setConfig((p) => ({ ...p, statusEnabled: v }))}
                    />
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                        <Label className="text-[11px]">Horário diário no Status</Label>
                        <Input
                            type="time"
                            value={config.statusHour}
                            onChange={(e) => setConfig((p) => ({ ...p, statusHour: e.target.value }))}
                            className="h-8 text-xs"
                        />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                        <Label className="text-[11px]">Chamada no topo do Status</Label>
                        <Input
                            value={config.statusCaptionPrefix}
                            onChange={(e) => setConfig((p) => ({ ...p, statusCaptionPrefix: e.target.value }))}
                            className="h-8 text-xs"
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                    <StatusPrivacyDialog sessionId={sessionId} triggerLabel="Restrições do Status" />
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sendingStatus}
                        onClick={() => void handleRunAction("status")}
                        className="gap-1.5 text-xs"
                    >
                        {sendingStatus ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
                        Postar Oferta Campeã no Status Agora
                    </Button>
                    <Button type="button" size="sm" disabled={saving} onClick={handleSave} className="gap-1.5 text-xs">
                        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Salvar Engajamento & Status
                    </Button>
                </div>
            </div>
        </div>
    );
}
