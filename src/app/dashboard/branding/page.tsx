"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
    Palette,
    Upload,
    Trash2,
    RotateCcw,
    Save,
    Loader2,
    Building2,
    Check,
    Sparkles,
    ShieldAlert,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { MarcFlowLogo } from "@/components/brand/marcflow-logo";
import { applyBrandThemeVars } from "@/components/dashboard/brand-theme-sync";

const PRIMARY_PRESETS = [
    { name: "Esmeralda (Padrão)", hex: "#10B981" },
    { name: "Azul Royal", hex: "#2563EB" },
    { name: "Roxo Índigo", hex: "#7C3AED" },
    { name: "Rosa Coral", hex: "#E11D48" },
    { name: "Laranja Vibrante", hex: "#EA580C" },
    { name: "Ciano Tech", hex: "#0891B2" },
    { name: "Âmbar Dourado", hex: "#D97706" },
    { name: "Grafite", hex: "#18181B" },
];

const SIDEBAR_PRESETS = [
    { name: "Escuro Padrão", hex: "#0C1110" },
    { name: "Azul Marinho", hex: "#0F172A" },
    { name: "Grafite Neutro", hex: "#18181B" },
    { name: "Roxo Profundo", hex: "#1E1B4B" },
    { name: "Verde Floresta", hex: "#052E16" },
    { name: "Vinho Escuro", hex: "#2A0A18" },
];

function computeContrastText(hex: string): string {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return "#FFFFFF";
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    return lum > 0.45 ? "#0F172A" : "#FFFFFF";
}

export default function BrandingPage() {
    const router = useRouter();
    const { data: session, status: sessionStatus } = useSession();
    // @ts-ignore
    const isStaff = session?.user?.role === "STAFF";

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [uploadingLogo, setUploadingLogo] = useState(false);

    const [brandName, setBrandName] = useState("");
    const [brandLogoUrl, setBrandLogoUrl] = useState<string | null>(null);
    const [primaryColor, setPrimaryColor] = useState("#10B981");
    const [useCustomPrimary, setUseCustomPrimary] = useState(false);
    const [sidebarColor, setSidebarColor] = useState("#0C1110");
    const [useCustomSidebar, setUseCustomSidebar] = useState(false);

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        async function load() {
            try {
                const res = await fetch("/api/branding", { cache: "no-store" });
                const json = await res.json();
                if (json?.status && json?.data) {
                    const d = json.data;
                    setBrandName(d.brandName || "");
                    setBrandLogoUrl(d.brandLogoUrl || null);
                    if (d.brandPrimaryColor) {
                        setPrimaryColor(d.brandPrimaryColor);
                        setUseCustomPrimary(true);
                    }
                    if (d.brandSidebarColor) {
                        setSidebarColor(d.brandSidebarColor);
                        setUseCustomSidebar(true);
                    }
                }
            } catch {
                toast.error("Erro ao carregar identidade visual.");
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            toast.error("A imagem deve ter no máximo 2 MB.");
            return;
        }

        setUploadingLogo(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/branding/logo", {
                method: "POST",
                body: fd,
            });
            const json = await res.json();
            if (json?.status && json?.data?.brandLogoUrl) {
                setBrandLogoUrl(json.data.brandLogoUrl);
                toast.success("Logo enviada com sucesso!");
                router.refresh();
            } else {
                toast.error(json?.message || "Erro ao enviar logo.");
            }
        } catch {
            toast.error("Erro de conexão ao enviar logo.");
        } finally {
            setUploadingLogo(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleRemoveLogo = async () => {
        setUploadingLogo(true);
        try {
            const res = await fetch("/api/branding/logo", { method: "DELETE" });
            const json = await res.json();
            if (json?.status) {
                setBrandLogoUrl(null);
                toast.success("Logo removida.");
                router.refresh();
            } else {
                toast.error(json?.message || "Erro ao remover logo.");
            }
        } catch {
            toast.error("Erro ao remover logo.");
        } finally {
            setUploadingLogo(false);
        }
    };

    const handleSave = async () => {
        const finalPrimary = useCustomPrimary ? primaryColor.trim().toUpperCase() : null;
        const finalSidebar = useCustomSidebar ? sidebarColor.trim().toUpperCase() : null;

        if (finalPrimary && !/^#[0-9A-F]{6}$/.test(finalPrimary)) {
            toast.error("Cor principal inválida. Use o formato #RRGGBB.");
            return;
        }
        if (finalSidebar && !/^#[0-9A-F]{6}$/.test(finalSidebar)) {
            toast.error("Cor do menu lateral inválida. Use o formato #RRGGBB.");
            return;
        }

        setSaving(true);
        try {
            const res = await fetch("/api/branding", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    brandName: brandName.trim() || null,
                    brandPrimaryColor: finalPrimary,
                    brandSidebarColor: finalSidebar,
                }),
            });
            const json = await res.json();
            if (json?.status && json?.data) {
                applyBrandThemeVars(json.data.brandPrimaryColor, json.data.primaryForeground);
                toast.success("Identidade visual salva e aplicada!");
                router.refresh();
            } else {
                toast.error(json?.message || "Erro ao salvar identidade visual.");
            }
        } catch {
            toast.error("Erro de conexão ao salvar.");
        } finally {
            setSaving(false);
        }
    };

    const handleReset = async () => {
        if (!window.confirm("Deseja restaurar o nome, a logo e as cores para o padrão do MarcFlow?")) {
            return;
        }
        setResetting(true);
        try {
            const res = await fetch("/api/branding", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reset: true }),
            });
            const json = await res.json();
            if (json?.status) {
                setBrandName("");
                setBrandLogoUrl(null);
                setPrimaryColor("#10B981");
                setUseCustomPrimary(false);
                setSidebarColor("#0C1110");
                setUseCustomSidebar(false);
                applyBrandThemeVars(null, null);
                toast.success("Identidade visual restaurada para o padrão!");
                router.refresh();
            } else {
                toast.error(json?.message || "Erro ao restaurar padrão.");
            }
        } catch {
            toast.error("Erro ao restaurar padrão.");
        } finally {
            setResetting(false);
        }
    };

    if (sessionStatus === "loading" || loading) {
        return (
            <div className="flex items-center justify-center h-64 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Carregando identidade visual...
            </div>
        );
    }

    if (isStaff) {
        return (
            <Card className="max-w-lg mx-auto mt-10">
                <CardContent className="pt-8 pb-8 text-center space-y-3">
                    <ShieldAlert className="h-10 w-10 text-amber-500 mx-auto" />
                    <h2 className="text-lg font-semibold">Permissão restrita ao proprietário</h2>
                    <p className="text-sm text-muted-foreground">
                        Apenas o proprietário da conta pode personalizar a logo e as cores da empresa.
                    </p>
                </CardContent>
            </Card>
        );
    }

    const previewName = brandName.trim() || "MarcFlow";
    const previewPrimary = useCustomPrimary && /^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : "#10B981";
    const previewPrimaryFg = computeContrastText(previewPrimary);
    const previewSidebar = useCustomSidebar && /^#[0-9a-fA-F]{6}$/.test(sidebarColor) ? sidebarColor : "#0C1110";

    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                        <Palette className="h-6 w-6 text-primary" />
                        Identidade Visual (Sua Marca)
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Personalize o painel com a logo, o nome e as cores da sua empresa. Toda a sua equipe herda automaticamente.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleReset}
                        disabled={resetting || saving}
                        className="gap-1.5"
                    >
                        {resetting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                        Restaurar Padrão
                    </Button>
                    <Button size="sm" onClick={handleSave} disabled={saving || resetting} className="gap-1.5">
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                        Salvar Alterações
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Configuration Column */}
                <div className="lg:col-span-7 space-y-5">
                    {/* Logo & Company Name */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Building2 className="h-4 w-4 text-primary" />
                                Nome &amp; Logo da Empresa
                            </CardTitle>
                            <CardDescription>
                                Aparecem no topo do menu lateral e no menu mobile para você e seus atendentes.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            <div className="space-y-2">
                                <Label htmlFor="brand-name">Nome da empresa</Label>
                                <Input
                                    id="brand-name"
                                    value={brandName}
                                    onChange={(e) => setBrandName(e.target.value)}
                                    placeholder="Ex.: Minha Empresa"
                                    maxLength={80}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Deixe em branco para manter o nome padrão do sistema.
                                </p>
                            </div>

                            <div className="space-y-2">
                                <Label>Logo da empresa</Label>
                                <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-dashed p-4 bg-muted/20">
                                    <div
                                        className="h-16 w-16 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border"
                                        style={{ backgroundColor: previewSidebar }}
                                    >
                                        {brandLogoUrl ? (
                                            <img
                                                src={brandLogoUrl}
                                                alt="Logo da empresa"
                                                className="h-14 w-14 object-contain p-1"
                                            />
                                        ) : (
                                            <MarcFlowLogo className="h-11 w-11" />
                                        )}
                                    </div>
                                    <div className="flex-1 space-y-2">
                                        <p className="text-xs text-muted-foreground">
                                            Recomendado: imagem quadrada com fundo transparente (PNG, JPG ou WEBP, máx. 2 MB).
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                className="hidden"
                                                onChange={handleUploadLogo}
                                            />
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="secondary"
                                                disabled={uploadingLogo}
                                                onClick={() => fileInputRef.current?.click()}
                                                className="gap-1.5"
                                            >
                                                {uploadingLogo ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    <Upload className="h-3.5 w-3.5" />
                                                )}
                                                {brandLogoUrl ? "Trocar Logo" : "Enviar Logo"}
                                            </Button>
                                            {brandLogoUrl && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={uploadingLogo}
                                                    onClick={handleRemoveLogo}
                                                    className="text-rose-600 hover:text-rose-700 hover:bg-rose-500/10 gap-1"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                    Remover
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Colors */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-primary" />
                                Cores Personalizadas
                            </CardTitle>
                            <CardDescription>
                                Escolha uma paleta pronta ou qualquer cor personalizada em HEX.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {/* Primary color */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <Label>Cor Principal (botões, destaques e abas)</Label>
                                    <span className="text-xs font-mono text-muted-foreground">
                                        {useCustomPrimary ? primaryColor : "Padrão"}
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {PRIMARY_PRESETS.map((preset) => {
                                        const active = useCustomPrimary && primaryColor.toUpperCase() === preset.hex;
                                        return (
                                            <button
                                                key={preset.hex}
                                                type="button"
                                                title={preset.name}
                                                onClick={() => {
                                                    setPrimaryColor(preset.hex);
                                                    setUseCustomPrimary(true);
                                                }}
                                                className={`h-9 w-9 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ring-offset-2 ring-offset-background ${
                                                    active ? "ring-2 ring-foreground scale-105" : ""
                                                }`}
                                                style={{ backgroundColor: preset.hex }}
                                            >
                                                {active && (
                                                    <Check
                                                        className="h-4 w-4"
                                                        style={{ color: computeContrastText(preset.hex) }}
                                                    />
                                                )}
                                            </button>
                                        );
                                    })}
                                    <label
                                        title="Escolher cor livre"
                                        className="flex items-center gap-2 rounded-full border px-3 h-9 text-xs font-medium cursor-pointer hover:bg-muted/60"
                                    >
                                        <input
                                            type="color"
                                            value={/^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : "#10B981"}
                                            onChange={(e) => {
                                                setPrimaryColor(e.target.value.toUpperCase());
                                                setUseCustomPrimary(true);
                                            }}
                                            className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
                                        />
                                        <span>Livre</span>
                                    </label>
                                </div>
                                <div className="flex items-center gap-2 max-w-[200px]">
                                    <Input
                                        value={primaryColor}
                                        onChange={(e) => {
                                            setPrimaryColor(e.target.value.toUpperCase());
                                            setUseCustomPrimary(true);
                                        }}
                                        placeholder="#10B981"
                                        maxLength={7}
                                        className="font-mono text-xs h-8"
                                    />
                                </div>
                            </div>

                            {/* Sidebar color */}
                            <div className="space-y-3 pt-2 border-t">
                                <div className="flex items-center justify-between">
                                    <Label>Cor do Menu Lateral (Sidebar)</Label>
                                    <span className="text-xs font-mono text-muted-foreground">
                                        {useCustomSidebar ? sidebarColor : "Padrão"}
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {SIDEBAR_PRESETS.map((preset) => {
                                        const active = useCustomSidebar && sidebarColor.toUpperCase() === preset.hex;
                                        return (
                                            <button
                                                key={preset.hex}
                                                type="button"
                                                title={preset.name}
                                                onClick={() => {
                                                    setSidebarColor(preset.hex);
                                                    setUseCustomSidebar(true);
                                                }}
                                                className={`h-9 w-9 rounded-full flex items-center justify-center border border-white/15 transition-transform hover:scale-110 cursor-pointer ring-offset-2 ring-offset-background ${
                                                    active ? "ring-2 ring-foreground scale-105" : ""
                                                }`}
                                                style={{ backgroundColor: preset.hex }}
                                            >
                                                {active && <Check className="h-4 w-4 text-white" />}
                                            </button>
                                        );
                                    })}
                                    <label
                                        title="Escolher cor livre para o menu"
                                        className="flex items-center gap-2 rounded-full border px-3 h-9 text-xs font-medium cursor-pointer hover:bg-muted/60"
                                    >
                                        <input
                                            type="color"
                                            value={/^#[0-9a-fA-F]{6}$/.test(sidebarColor) ? sidebarColor : "#0C1110"}
                                            onChange={(e) => {
                                                setSidebarColor(e.target.value.toUpperCase());
                                                setUseCustomSidebar(true);
                                            }}
                                            className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
                                        />
                                        <span>Livre</span>
                                    </label>
                                </div>
                                <div className="flex items-center gap-2 max-w-[200px]">
                                    <Input
                                        value={sidebarColor}
                                        onChange={(e) => {
                                            setSidebarColor(e.target.value.toUpperCase());
                                            setUseCustomSidebar(true);
                                        }}
                                        placeholder="#0C1110"
                                        maxLength={7}
                                        className="font-mono text-xs h-8"
                                    />
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* Live Preview Column */}
                <div className="lg:col-span-5">
                    <Card className="sticky top-6 overflow-hidden">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Prévia ao Vivo</CardTitle>
                            <CardDescription>
                                Veja como o painel ficará após salvar.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-xl border overflow-hidden shadow-sm flex h-[320px] bg-background">
                                {/* Mini Sidebar */}
                                <div
                                    className="w-[140px] p-3 flex flex-col justify-between text-white shrink-0 transition-colors"
                                    style={{ backgroundColor: previewSidebar }}
                                >
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-2">
                                            {brandLogoUrl ? (
                                                <img
                                                    src={brandLogoUrl}
                                                    alt={previewName}
                                                    className="h-7 w-7 rounded-lg object-contain bg-white/10 p-0.5 shrink-0"
                                                />
                                            ) : (
                                                <MarcFlowLogo className="h-7 w-7 shrink-0" />
                                            )}
                                            <span className="text-xs font-bold truncate">{previewName}</span>
                                        </div>

                                        <div className="space-y-1">
                                            <div
                                                className="rounded-md px-2 py-1.5 text-[11px] font-medium"
                                                style={{
                                                    backgroundColor: previewPrimary,
                                                    color: previewPrimaryFg,
                                                }}
                                            >
                                                Painel
                                            </div>
                                            <div className="rounded-md px-2 py-1.5 text-[11px] text-white/70">
                                                Conversas
                                            </div>
                                            <div className="rounded-md px-2 py-1.5 text-[11px] text-white/70">
                                                CRM &amp; Funil
                                            </div>
                                            <div className="rounded-md px-2 py-1.5 text-[11px] text-white/70">
                                                Disparos
                                            </div>
                                        </div>
                                    </div>

                                    <div className="text-[10px] text-white/40 truncate">
                                        {session?.user?.name || "Sua Conta"}
                                    </div>
                                </div>

                                {/* Mini Content */}
                                <div className="flex-1 p-4 flex flex-col justify-between bg-muted/20">
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-semibold">Visão Geral</span>
                                            <Badge
                                                style={{
                                                    backgroundColor: `${previewPrimary}22`,
                                                    color: previewPrimary,
                                                    borderColor: `${previewPrimary}44`,
                                                }}
                                                variant="outline"
                                                className="text-[10px]"
                                            >
                                                Online
                                            </Badge>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div className="rounded-lg border bg-card p-2.5">
                                                <div className="text-[10px] text-muted-foreground">Vendas</div>
                                                <div className="text-sm font-bold mt-0.5">R$ 12.450</div>
                                            </div>
                                            <div className="rounded-lg border bg-card p-2.5">
                                                <div className="text-[10px] text-muted-foreground">Leads</div>
                                                <div className="text-sm font-bold mt-0.5">84</div>
                                            </div>
                                        </div>
                                        <div className="rounded-lg border bg-card p-3 space-y-2">
                                            <div className="h-2 w-24 rounded bg-muted" />
                                            <div className="h-2 w-full rounded bg-muted/70" />
                                            <div className="pt-1 flex gap-2">
                                                <div
                                                    className="rounded-md px-3 py-1.5 text-[11px] font-medium shadow-sm"
                                                    style={{
                                                        backgroundColor: previewPrimary,
                                                        color: previewPrimaryFg,
                                                    }}
                                                >
                                                    Novo Negócio
                                                </div>
                                                <div className="rounded-md border px-2.5 py-1.5 text-[11px] text-muted-foreground">
                                                    Exportar
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex justify-end">
                                        <div
                                            className="h-8 w-8 rounded-full shadow-md flex items-center justify-center"
                                            style={{
                                                backgroundColor: previewPrimary,
                                                color: previewPrimaryFg,
                                            }}
                                        >
                                            <Sparkles className="h-3.5 w-3.5" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
