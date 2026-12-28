"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Lock, Save, Search, ShieldAlert, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";

interface ContactItem {
    jid: string;
    label: string;
    phone: string;
}

interface StatusPrivacyState {
    mode: "all_except" | "only_share_with";
    excludedJids: string[];
    excludedPhones: string[];
    allowedJids: string[];
    allowedPhones: string[];
}

const DEFAULT_PRIVACY: StatusPrivacyState = {
    mode: "all_except",
    excludedJids: [],
    excludedPhones: [],
    allowedJids: [],
    allowedPhones: [],
};

export function StatusPrivacyDialog({
    sessionId,
    triggerLabel = "Privacidade do Status",
    size = "sm",
}: {
    sessionId: string;
    triggerLabel?: string;
    size?: "sm" | "default";
}) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [contacts, setContacts] = useState<ContactItem[]>([]);
    const [search, setSearch] = useState("");
    const [privacy, setPrivacy] = useState<StatusPrivacyState>(DEFAULT_PRIVACY);
    const [manualPhonesText, setManualPhonesText] = useState("");
    const [sessionName, setSessionName] = useState("");

    const load = useCallback(async () => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/status-privacy`);
            const json = await res.json().catch(() => null);
            if (res.ok && json?.status && json?.data) {
                const sp: StatusPrivacyState = { ...DEFAULT_PRIVACY, ...json.data.statusPrivacy };
                setPrivacy(sp);
                setContacts(Array.isArray(json.data.contacts) ? json.data.contacts : []);
                setSessionName(json.data.sessionName || sessionId);
                const phones = sp.mode === "only_share_with" ? sp.allowedPhones : sp.excludedPhones;
                setManualPhonesText((phones || []).join("\n"));
            }
        } catch {
            toast.error("Não foi possível carregar a lista de privacidade do Status.");
        } finally {
            setLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        if (open) load();
    }, [open, load]);

    const handleModeChange = (nextMode: "all_except" | "only_share_with") => {
        setPrivacy((prev) => ({ ...prev, mode: nextMode }));
        const phones = nextMode === "only_share_with" ? privacy.allowedPhones : privacy.excludedPhones;
        setManualPhonesText((phones || []).join("\n"));
    };

    const toggleContact = (jid: string) => {
        setPrivacy((prev) => {
            const key = prev.mode === "only_share_with" ? "allowedJids" : "excludedJids";
            const list = prev[key];
            const next = list.includes(jid) ? list.filter((x) => x !== jid) : [...list, jid];
            return { ...prev, [key]: next };
        });
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const parsedPhones = manualPhonesText
                .split(/[\r\n,;]+/)
                .map((p) => p.replace(/\D/g, ""))
                .filter((d) => d.length >= 8 && d.length <= 15);

            const payload: StatusPrivacyState = {
                ...privacy,
                ...(privacy.mode === "only_share_with"
                    ? { allowedPhones: Array.from(new Set(parsedPhones)) }
                    : { excludedPhones: Array.from(new Set(parsedPhones)) }),
            };

            const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/status-privacy`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ statusPrivacy: payload }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.status) {
                toast.error(json?.message || "Erro ao salvar privacidade do Status.");
                return;
            }
            setPrivacy(payload);
            toast.success("Restrições do Status salvas! Todos os próximos Status respeitarão esta lista.");
            setOpen(false);
        } catch {
            toast.error("Erro de rede ao salvar privacidade do Status.");
        } finally {
            setSaving(false);
        }
    };

    const activeList = privacy.mode === "only_share_with" ? privacy.allowedJids : privacy.excludedJids;
    const filteredContacts = contacts.filter((c) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return c.label.toLowerCase().includes(q) || c.phone.includes(q);
    });

    const restrictedCount =
        privacy.mode === "only_share_with"
            ? privacy.allowedJids.length + privacy.allowedPhones.length
            : privacy.excludedJids.length + privacy.excludedPhones.length;

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button type="button" variant="outline" size={size} className="gap-1.5 text-xs">
                    <Lock className="h-3.5 w-3.5 text-amber-600" />
                    {triggerLabel}
                    {restrictedCount > 0 && (
                        <Badge variant="secondary" className="ml-0.5 px-1.5 text-[10px]">
                            {restrictedCount}
                        </Badge>
                    )}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg max-h-[88vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base">
                        <Lock className="h-4 w-4 text-amber-600" />
                        Privacidade do Status ({sessionName || sessionId})
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        O WhatsApp Web/Baileys não herda automaticamente a lista de restrição do celular ao postar Status pelo servidor. Defina aqui quem <strong>não deve ver</strong> seus Status automáticos.
                    </DialogDescription>
                </DialogHeader>

                {loading ? (
                    <div className="flex items-center justify-center py-8 gap-2 text-xs text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carregando contatos e restrições...
                    </div>
                ) : (
                    <div className="space-y-4 overflow-y-auto pr-1 flex-1">
                        {/* Modo */}
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => handleModeChange("all_except")}
                                className={`rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer ${
                                    privacy.mode === "all_except"
                                        ? "border-amber-500 bg-amber-500/10 font-semibold"
                                        : "border-border hover:bg-muted/50"
                                }`}
                            >
                                🚫 Meus contatos, exceto...
                                <p className="text-[11px] font-normal text-muted-foreground mt-0.5">
                                    Oculta o Status das pessoas marcadas abaixo
                                </p>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleModeChange("only_share_with")}
                                className={`rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer ${
                                    privacy.mode === "only_share_with"
                                        ? "border-emerald-500 bg-emerald-500/10 font-semibold"
                                        : "border-border hover:bg-muted/50"
                                }`}
                            >
                                ✅ Compartilhar somente com...
                                <p className="text-[11px] font-normal text-muted-foreground mt-0.5">
                                    Apenas os contatos marcados abaixo verão
                                </p>
                            </button>
                        </div>

                        {/* Seleção de contatos */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold flex items-center gap-1.5">
                                    <Users className="h-3.5 w-3.5 text-primary" />
                                    {privacy.mode === "only_share_with"
                                        ? "Contatos autorizados a ver o Status"
                                        : "Contatos bloqueados de ver o Status"}
                                </Label>
                                <Badge variant="secondary" className="text-[10px]">
                                    {activeList.length} selecionado(s)
                                </Badge>
                            </div>
                            <div className="relative">
                                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                                <Input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Buscar por nome ou telefone..."
                                    className="h-8 pl-8 text-xs"
                                />
                            </div>
                            <div className="max-h-48 overflow-y-auto rounded-lg border p-1.5 space-y-1 bg-background">
                                {filteredContacts.length === 0 ? (
                                    <p className="text-xs text-muted-foreground text-center py-4">
                                        Nenhum contato encontrado.
                                    </p>
                                ) : (
                                    filteredContacts.slice(0, 200).map((c) => (
                                        <label
                                            key={c.jid}
                                            className="flex items-center justify-between gap-2 text-xs px-2 py-1.5 rounded hover:bg-muted/60 cursor-pointer"
                                        >
                                            <span className="flex items-center gap-2 min-w-0">
                                                <Checkbox
                                                    checked={activeList.includes(c.jid)}
                                                    onCheckedChange={() => toggleContact(c.jid)}
                                                />
                                                <span className="truncate font-medium">{c.label}</span>
                                            </span>
                                            <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                                                {c.phone}
                                            </span>
                                        </label>
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Números manuais */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                                {privacy.mode === "only_share_with"
                                    ? "Ou digite números permitidos (com DDD, 1 por linha)"
                                    : "Ou digite números para OCULTAR do Status (com DDD, 1 por linha)"}
                            </Label>
                            <Textarea
                                rows={3}
                                value={manualPhonesText}
                                onChange={(e) => setManualPhonesText(e.target.value)}
                                placeholder={"11999998888\n11988887777"}
                                className="text-xs font-mono"
                            />
                            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                <ShieldAlert className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                Funciona com ou sem DDI 55 e com ou sem o 9º dígito.
                            </p>
                        </div>
                    </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t">
                    <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                        Cancelar
                    </Button>
                    <Button type="button" size="sm" disabled={saving || loading} onClick={handleSave} className="gap-1.5">
                        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Salvar Restrições
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
