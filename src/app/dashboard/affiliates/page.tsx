"use client";

import { useState, useEffect } from "react";
import { useSession as useSessionProvider } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    ShoppingBag,
    Save,
    RefreshCw,
    Eye,
    EyeOff,
    Play,
    CheckCircle2,
    AlertCircle,
    MessageSquareText,
    RotateCcw,
    Copy,
    Sparkles,
    Link2,
    BarChart3,
    TrendingUp,
    ExternalLink,
    XCircle,
    Clock,
    Check,
    ArrowUpRight,
    Bot,
    Calendar,
    Search,
    X,
    Filter,
    HelpCircle,
    BookOpen,
    ChevronDown,
    ChevronRight,
    Globe,
    Repeat,
    KeyRound,
    SlidersHorizontal,
    ChevronsDownUp,
    ChevronsUpDown,
    Download,
} from "lucide-react";
import { toast } from "sonner";
import {
    AffiliatePublicPortalCard,
    type AffiliatePortalState,
} from "@/components/affiliate/public-portal-card";
import { AffiliateGroupMirrorCard } from "@/components/affiliate/group-mirror-card";
import { ShopeeHunterCard } from "@/components/affiliate/shopee-hunter-card";
import { MlHunterCard } from "@/components/affiliate/ml-hunter-card";
import { AffiliateClickAnalyticsCard } from "@/components/affiliate/click-analytics-card";
import { AffiliateGroupEngagementCard } from "@/components/affiliate/group-engagement-card";

interface ConversionRecord {
    id: string;
    sessionId: string;
    platform: string;
    originalUrl: string;
    affiliateUrl?: string | null;
    productId?: string | null;
    productTitle?: string | null;
    tag?: string | null;
    senderJid?: string | null;
    originChannel?: "private" | "mirror" | "hunter" | "public" | "group" | "unknown";
    originLabel?: string;
    recipientName?: string;
    recipientDetail?: string;
    clicks?: number | null;
    status: string;
    errorMessage?: string | null;
    createdAt: string;
}

interface AffiliateStats {
    total: number;
    shopee: number;
    mercadolivre: number;
    recent: ConversionRecord[];
    filteredTotal?: number;
}

interface AffiliateTemplatesState {
    singleSuccess: string;
    multiHeader: string;
    multiItem: string;
    nonProductUrl: string;
    invalidUrl: string;
    unavailablePlatform: string;
    replyWhenUnavailable: boolean;
}

const DEFAULT_TEMPLATES: AffiliateTemplatesState = {
    singleSuccess: "Aqui está o link do produto ({plataforma}):\n{link}",
    multiHeader: "",
    multiItem: "{indice}. {plataforma} ({id}): {link}",
    nonProductUrl:
        "O link enviado do {plataforma} aponta para um perfil, busca ou página geral. Por favor, envie a URL direta da página do produto.",
    invalidUrl:
        "Não foi possível validar o link enviado. Por favor, envie uma URL oficial direta da página do produto.",
    unavailablePlatform:
        "Não foi possível gerar o link de afiliado para {plataforma} no momento.",
    replyWhenUnavailable: true,
};

type AffiliateSectionKey =
    | "hunter"
    | "mlHunter"
    | "mirror"
    | "clicks"
    | "engagement"
    | "portal"
    | "history"
    | "credentials"
    | "general"
    | "templates"
    | "simulator";

const ALL_SECTION_KEYS: AffiliateSectionKey[] = [
    "hunter",
    "mlHunter",
    "mirror",
    "clicks",
    "engagement",
    "portal",
    "history",
    "credentials",
    "general",
    "templates",
    "simulator",
];

function CollapsibleAffiliateSection({
    title,
    subtitle,
    icon: Icon,
    iconClassName,
    badge,
    open,
    onToggle,
    children,
}: {
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    iconClassName?: string;
    badge?: React.ReactNode;
    open: boolean;
    onToggle: () => void;
    children: React.ReactNode;
}) {
    return (
        <div className="rounded-xl border border-border/70 bg-card shadow-xs overflow-hidden">
            <button
                type="button"
                onClick={onToggle}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-muted/40 transition-colors cursor-pointer"
            >
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted/60">
                        <Icon className={`h-4.5 w-4.5 ${iconClassName || "text-primary"}`} />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm sm:text-base font-semibold text-foreground">{title}</span>
                            {badge}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
                    </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground">
                    {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </span>
            </button>
            {open && <div className="border-t border-border/60 p-3 sm:p-4 bg-background/50">{children}</div>}
        </div>
    );
}

export default function AffiliatesPage() {
    const { sessionId } = useSessionProvider();

    const [openSections, setOpenSections] = useState<Record<AffiliateSectionKey, boolean>>({
        hunter: false,
        mlHunter: false,
        mirror: false,
        clicks: false,
        engagement: false,
        portal: false,
        history: false,
        credentials: false,
        general: false,
        templates: false,
        simulator: false,
    });

    const toggleSection = (key: AffiliateSectionKey) =>
        setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

    const setAllSections = (open: boolean) =>
        setOpenSections(
            ALL_SECTION_KEYS.reduce((acc, k) => {
                acc[k] = open;
                return acc;
            }, {} as Record<AffiliateSectionKey, boolean>)
        );

    const anySectionOpen = ALL_SECTION_KEYS.some((k) => openSections[k]);

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    // Estado principal
    const [enabled, setEnabled] = useState(true);

    // Shopee
    const [shopeeEnabled, setShopeeEnabled] = useState(true);
    const [shopeeAppId, setShopeeAppId] = useState("");
    const [shopeeSecret, setShopeeSecret] = useState("");
    const [shopeeHasSecret, setShopeeHasSecret] = useState(false);
    const [shopeeSecretPreview, setShopeeSecretPreview] = useState("");
    const [shopeeApiUrl, setShopeeApiUrl] = useState("https://open-api.affiliate.shopee.com.br/graphql");
    const [shopeeConfigured, setShopeeConfigured] = useState(false);
    const [showShopeeSecret, setShowShopeeSecret] = useState(false);

    // Mercado Livre (configuração opcional por empresa)
    const [mlEnabled, setMlEnabled] = useState(false);
    const [mlApiUrl, setMlApiUrl] = useState("");
    const [mlTag, setMlTag] = useState("");
    const [mlToken, setMlToken] = useState("");
    const [mlHasToken, setMlHasToken] = useState(false);
    const [mlTokenPreview, setMlTokenPreview] = useState("");
    const [mlConfigured, setMlConfigured] = useState(false);
    const [showMlToken, setShowMlToken] = useState(false);
    const [mlGuideOpen, setMlGuideOpen] = useState(false);

    // Templates de mensagem
    const [templates, setTemplates] = useState<AffiliateTemplatesState>(DEFAULT_TEMPLATES);
    const [activeTemplateField, setActiveTemplateField] = useState<keyof Omit<AffiliateTemplatesState, "replyWhenUnavailable">>("singleSuccess");

    // Simulador / Testador ao vivo
    const [testInput, setTestInput] = useState("");
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState<any | null>(null);

    // Dashboard / Estatísticas de Conversão
    const [stats, setStats] = useState<AffiliateStats>({
        total: 0,
        shopee: 0,
        mercadolivre: 0,
        recent: [],
    });
    const [copiedId, setCopiedId] = useState<string | null>(null);

    // Filtros de busca no histórico de links
    const [filterStartDate, setFilterStartDate] = useState("");
    const [filterEndDate, setFilterEndDate] = useState("");
    const [filterPlatform, setFilterPlatform] = useState("all");
    const [filterStatus, setFilterStatus] = useState("all");
    const [filterSearch, setFilterSearch] = useState("");
    const [dateQuickRange, setDateQuickRange] = useState("all");

    // Site público seguro de conversão
    const [portalConfigured, setPortalConfigured] = useState(false);
    const [portalState, setPortalState] = useState<AffiliatePortalState>({
        slug: "",
        title: "Conversor Seguro de Ofertas",
        subtitle: "Cole abaixo o link de um produto do Mercado Livre ou Shopee para receber seu link comissionado oficial.",
        themeColor: "#10b981",
        accessPin: "",
        rateLimitPerMin: 12,
        groupInviteUrl: "",
        groupButtonLabel: "",
        isActive: true,
    });

    const handleQuickDate = (range: string) => {
        setDateQuickRange(range);
        const today = new Date();
        const formatDate = (d: Date) => d.toISOString().split("T")[0];

        if (range === "today") {
            const t = formatDate(today);
            setFilterStartDate(t);
            setFilterEndDate(t);
        } else if (range === "yesterday") {
            const y = new Date();
            y.setDate(y.getDate() - 1);
            const str = formatDate(y);
            setFilterStartDate(str);
            setFilterEndDate(str);
        } else if (range === "7days") {
            const past = new Date();
            past.setDate(past.getDate() - 7);
            setFilterStartDate(formatDate(past));
            setFilterEndDate(formatDate(today));
        } else if (range === "30days") {
            const past = new Date();
            past.setDate(past.getDate() - 30);
            setFilterStartDate(formatDate(past));
            setFilterEndDate(formatDate(today));
        } else if (range === "all") {
            setFilterStartDate("");
            setFilterEndDate("");
        }
    };

    const handleClearFilters = () => {
        setFilterStartDate("");
        setFilterEndDate("");
        setFilterPlatform("all");
        setFilterStatus("all");
        setFilterSearch("");
        setDateQuickRange("all");
    };

    const isFilterActive = Boolean(
        filterStartDate || filterEndDate || filterPlatform !== "all" || filterStatus !== "all" || filterSearch.trim()
    );

    // Bot de IA Gemini (Status e controle rápido)
    const [aiEnabled, setAiEnabled] = useState(false);
    const [togglingAi, setTogglingAi] = useState(false);

    const handleToggleAi = async (checked: boolean) => {
        setTogglingAi(true);
        setAiEnabled(checked);
        try {
            const res = await fetch(`/api/sessions/${sessionId}/bot-config`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ aiEnabled: checked })
            });
            if (res.ok) {
                toast.success(checked ? "Atendimento com IA (Gemini) ativado!" : "Atendimento com IA (Gemini) desativado com sucesso!");
            } else {
                setAiEnabled(!checked);
                toast.error("Falha ao salvar status da IA.");
            }
        } catch {
            setAiEnabled(!checked);
            toast.error("Erro de conexão ao alterar status da IA.");
        } finally {
            setTogglingAi(false);
        }
    };

    const handleCopyLink = (id: string, url: string) => {
        navigator.clipboard.writeText(url);
        setCopiedId(id);
        toast.success("Link de afiliado copiado!");
        setTimeout(() => setCopiedId(null), 2000);
    };

    const formatSender = (jid?: string | null) => {
        if (!jid) return "Simulação/Sistema";
        const cleaned = jid.replace("@s.whatsapp.net", "").replace("@c.us", "").replace("@lid", "");
        if (cleaned.startsWith("55") && cleaned.length >= 12) {
            const ddd = cleaned.slice(2, 4);
            const num = cleaned.slice(4);
            return `+55 (${ddd}) ${num}`;
        }
        return cleaned;
    };

    const loadSettings = async (overrideFilters?: {
        startDate?: string;
        endDate?: string;
        platform?: string;
        status?: string;
        search?: string;
    }) => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const sDate = overrideFilters?.startDate !== undefined ? overrideFilters.startDate : filterStartDate;
            const eDate = overrideFilters?.endDate !== undefined ? overrideFilters.endDate : filterEndDate;
            const plat = overrideFilters?.platform !== undefined ? overrideFilters.platform : filterPlatform;
            const stat = overrideFilters?.status !== undefined ? overrideFilters.status : filterStatus;
            const q = overrideFilters?.search !== undefined ? overrideFilters.search : filterSearch;

            const params = new URLSearchParams();
            if (sDate) params.set("startDate", sDate);
            if (eDate) params.set("endDate", eDate);
            if (plat && plat !== "all") params.set("platform", plat);
            if (stat && stat !== "all") params.set("status", stat);
            if (q && q.trim()) params.set("search", q.trim());

            const qs = params.toString() ? `?${params.toString()}` : "";
            const res = await fetch(`/api/affiliates/${sessionId}${qs}`);
            const json = await res.json();
            if (res.ok && json.status && json.data) {
                const d = json.data;
                setEnabled(Boolean(d.enabled));

                setShopeeEnabled(Boolean(d.shopee?.enabled));
                setShopeeAppId(d.shopee?.appId || "");
                setShopeeSecret("");
                setShopeeHasSecret(Boolean(d.shopee?.hasSecret));
                setShopeeSecretPreview(d.shopee?.secretPreview || "");
                setShopeeApiUrl(d.shopee?.apiUrl || "https://open-api.affiliate.shopee.com.br/graphql");
                setShopeeConfigured(Boolean(d.shopee?.configured));

                setMlEnabled(Boolean(d.mercadolivre?.enabled));
                setMlApiUrl(d.mercadolivre?.apiUrl || "");
                setMlTag(d.mercadolivre?.tag || "");
                setMlToken("");
                setMlHasToken(Boolean(d.mercadolivre?.hasToken));
                setMlTokenPreview(d.mercadolivre?.tokenPreview || "");
                setMlConfigured(Boolean(d.mercadolivre?.configured));

                if (d.stats) {
                    setStats({
                        total: Number(d.stats.total) || 0,
                        shopee: Number(d.stats.shopee) || 0,
                        mercadolivre: Number(d.stats.mercadolivre) || 0,
                        recent: Array.isArray(d.stats.recent) ? d.stats.recent : [],
                        filteredTotal: d.stats.filteredTotal !== undefined ? Number(d.stats.filteredTotal) : undefined,
                    });
                }

                if (d.templates) {
                    setTemplates({
                        ...DEFAULT_TEMPLATES,
                        ...d.templates,
                    });
                }

                if (d.portal) {
                    setPortalConfigured(true);
                    setPortalState({
                        slug: d.portal.slug || `ofertas-${sessionId}`,
                        title: d.portal.title || "Conversor Seguro de Ofertas",
                        subtitle: d.portal.subtitle || "",
                        themeColor: d.portal.themeColor || "#10b981",
                        accessPin: d.portal.accessPin || "",
                        rateLimitPerMin: Number(d.portal.rateLimitPerMin || 12),
                        groupInviteUrl: d.portal.groupInviteUrl || "",
                        groupButtonLabel: d.portal.groupButtonLabel || "",
                        isActive: d.portal.isActive !== false,
                    });
                } else {
                    setPortalConfigured(false);
                    setPortalState((prev) => ({
                        ...prev,
                        slug: prev.slug || `ofertas-${sessionId}`,
                    }));
                }
            }

            // Carrega status da IA Gemini
            try {
                const botRes = await fetch(`/api/sessions/${sessionId}/bot-config`);
                const botJson = await botRes.json();
                if (botRes.ok && botJson.status && botJson.data) {
                    setAiEnabled(Boolean(botJson.data.aiEnabled));
                }
            } catch {}
        } catch {
            toast.error("Não foi possível carregar as configurações de afiliados.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!sessionId) return;
        const timer = setTimeout(() => {
            loadSettings();
        }, 250);
        return () => clearTimeout(timer);
    }, [sessionId, filterStartDate, filterEndDate, filterPlatform, filterStatus, filterSearch]);

    const handleSave = async () => {
        if (!sessionId) return;
        setSaving(true);
        try {
            const res = await fetch(`/api/affiliates/${sessionId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    enabled,
                    shopee: {
                        enabled: shopeeEnabled,
                        appId: shopeeAppId,
                        secret: shopeeSecret, // Se vazio, o backend preserva o segredo atual
                        apiUrl: shopeeApiUrl,
                    },
                    mercadolivre: {
                        enabled: mlEnabled,
                        apiUrl: mlApiUrl,
                        tag: mlTag,
                        token: mlToken, // Se vazio, o backend preserva o token atual
                    },
                    templates,
                    portal: {
                        ...portalState,
                        slug: portalState.slug || `ofertas-${sessionId}`,
                    },
                }),
            });

            const json = await res.json();
            if (res.ok && json.status) {
                toast.success("Configurações e mensagens de afiliados salvas com sucesso!");
                await loadSettings();
            } else {
                toast.error(json.message || "Falha ao salvar configurações.");
            }
        } catch {
            toast.error("Erro ao salvar configurações de afiliados.");
        } finally {
            setSaving(false);
        }
    };

    const handleInsertVariable = (variable: string) => {
        setTemplates((prev) => ({
            ...prev,
            [activeTemplateField]: `${prev[activeTemplateField] || ""}${variable}`,
        }));
        toast.info(`Variável ${variable} inserida no campo selecionado.`);
    };

    const handleRestoreDefaultTemplates = () => {
        setTemplates(DEFAULT_TEMPLATES);
        toast.info("Textos padrão restaurados. Clique em Salvar para aplicar.");
    };

    const handleRunTest = async () => {
        if (!sessionId) return;
        if (!testInput.trim()) {
            toast.warning("Cole um link ou mensagem com link para testar.");
            return;
        }
        setTesting(true);
        setTestResult(null);
        try {
            const res = await fetch(`/api/affiliates/${sessionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ testText: testInput }),
            });
            const json = await res.json();
            if (res.ok && json.status) {
                setTestResult(json.data);
                if (json.data?.replied) {
                    toast.success("Simulação concluída com sucesso!");
                } else {
                    toast.info(`Simulação concluída (${json.data?.skippedReason || "sem resposta"}).`);
                }
                await loadSettings();
            } else {
                toast.error(json.message || "Falha ao testar link.");
            }
        } catch {
            toast.error("Erro ao executar teste de conversão.");
        } finally {
            setTesting(false);
        }
    };

    return (
        <SessionGuard>
            <div className="space-y-6">
                {/* Cabeçalho */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h2 className="text-xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
                            <ShoppingBag className="h-7 w-7 text-primary" />
                            Links de Afiliados (Shopee & Mercado Livre)
                        </h2>
                        <p className="text-muted-foreground text-sm mt-1">
                            Gerencie suas credenciais (App ID, Secret / Token) e personalize as mensagens automáticas enviadas no WhatsApp.
                        </p>
                    </div>
                    <Button onClick={handleSave} disabled={saving || loading || !sessionId} className="w-full sm:w-auto">
                        {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Salvar todas as configurações
                    </Button>
                </div>

                {/* Dashboard de Métricas */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="border-border/60 shadow-sm">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-xs sm:text-sm font-medium">Total de Conversões</CardTitle>
                            <BarChart3 className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold tracking-tight">{stats.total}</div>
                            <p className="text-xs text-muted-foreground mt-1">Links processados</p>
                        </CardContent>
                    </Card>

                    <Card className="border-orange-500/30 bg-orange-500/5 shadow-sm">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-xs sm:text-sm font-medium text-orange-600 dark:text-orange-400">
                                Shopee Afiliados
                            </CardTitle>
                            <ShoppingBag className="h-4 w-4 text-orange-500" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold tracking-tight text-orange-600 dark:text-orange-400">
                                {stats.shopee}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">Gerados com sucesso</p>
                        </CardContent>
                    </Card>

                    <Card className="border-yellow-500/30 bg-yellow-500/5 shadow-sm">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-xs sm:text-sm font-medium text-yellow-600 dark:text-yellow-400">
                                Mercado Livre
                            </CardTitle>
                            <Sparkles className="h-4 w-4 text-yellow-500" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold tracking-tight text-yellow-600 dark:text-yellow-400">
                                {stats.mercadolivre}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                                {mlTag ? `Etiqueta: ${mlTag}` : "Integração opcional por empresa"}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="border-emerald-500/30 bg-emerald-500/5 shadow-sm">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-xs sm:text-sm font-medium text-emerald-600 dark:text-emerald-400">
                                Taxa de Sucesso
                            </CardTitle>
                            <TrendingUp className="h-4 w-4 text-emerald-500" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                                {stats.total > 0
                                    ? `${Math.round(((stats.shopee + stats.mercadolivre) / stats.total) * 100)}%`
                                    : "100%"}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">Links convertidos válidos</p>
                        </CardContent>
                    </Card>
                </div>

                {/* Barra de controle rápido: Expandir / Recolher seções */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs text-muted-foreground">
                        Clique em qualquer funcionalidade abaixo para abrir ou recolher.
                    </p>
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs gap-1.5"
                            onClick={() => setAllSections(!anySectionOpen)}
                        >
                            {anySectionOpen ? (
                                <>
                                    <ChevronsDownUp className="h-3.5 w-3.5" />
                                    Recolher tudo
                                </>
                            ) : (
                                <>
                                    <ChevronsUpDown className="h-3.5 w-3.5" />
                                    Expandir tudo
                                </>
                            )}
                        </Button>
                    </div>
                </div>

                {/* Buscador Automático Direto na API da Shopee (Sem grupo de origem) */}
                {sessionId && (
                    <CollapsibleAffiliateSection
                        title="Buscador Automático de Ofertas Shopee"
                        subtitle="Garimpa sozinho na API oficial da Shopee por categoria (Farmácia, Pet, Casa, Todas...) e posta com foto no seu grupo."
                        icon={ShoppingBag}
                        iconClassName="text-orange-500"
                        open={openSections.hunter}
                        onToggle={() => toggleSection("hunter")}
                    >
                        <ShopeeHunterCard sessionId={sessionId} />
                    </CollapsibleAffiliateSection>
                )}

                {/* Buscador Automático Direto na API do Mercado Livre (Sem grupo de origem) */}
                {sessionId && (
                    <CollapsibleAffiliateSection
                        title="Buscador Automático de Ofertas Mercado Livre"
                        subtitle="Garimpa sozinho na API oficial do Mercado Livre (Client ID + Secret) por categoria e posta com foto e seu link de afiliado."
                        icon={ShoppingBag}
                        iconClassName="text-yellow-600"
                        open={openSections.mlHunter}
                        onToggle={() => toggleSection("mlHunter")}
                    >
                        <MlHunterCard sessionId={sessionId} />
                    </CollapsibleAffiliateSection>
                )}

                {/* Captador Automático de Ofertas de Grupos (Espelho de Promoções) */}
                {sessionId && (
                    <CollapsibleAffiliateSection
                        title="Captador Automático de Ofertas de Grupos"
                        subtitle="Escuta ofertas Shopee e Mercado Livre em grupos de origem, troca para o seu link de afiliado e reposta com foto."
                        icon={Repeat}
                        iconClassName="text-emerald-600"
                        open={openSections.mirror}
                        onToggle={() => toggleSection("mirror")}
                    >
                        <AffiliateGroupMirrorCard sessionId={sessionId} />
                    </CollapsibleAffiliateSection>
                )}

                {/* Ranking de Cliques & Melhor Horário (/go/...) */}
                {sessionId && (
                    <CollapsibleAffiliateSection
                        title="Ranking de Cliques & Melhor Horário"
                        subtitle="Acompanhe quantos cliques reais cada oferta recebeu no grupo e descubra o melhor horário de postagem."
                        icon={BarChart3}
                        iconClassName="text-emerald-500"
                        open={openSections.clicks}
                        onToggle={() => toggleSection("clicks")}
                    >
                        <AffiliateClickAnalyticsCard sessionId={sessionId} />
                    </CollapsibleAffiliateSection>
                )}

                {/* Enquete Semanal, Oferta Campeã no Status & Vitrine Pública */}
                {sessionId && (
                    <CollapsibleAffiliateSection
                        title="Engajamento, Status & Vitrine Pública"
                        subtitle="Enquete automática semanal no grupo, Oferta Campeã no Status do WhatsApp e link da Vitrine para Bio."
                        icon={Sparkles}
                        iconClassName="text-indigo-500"
                        open={openSections.engagement}
                        onToggle={() => toggleSection("engagement")}
                    >
                        <AffiliateGroupEngagementCard
                            sessionId={sessionId}
                            portalSlug={portalConfigured ? portalState.slug : undefined}
                            portalActive={portalConfigured && portalState.isActive}
                        />
                    </CollapsibleAffiliateSection>
                )}

                {/* Site Público Seguro de Conversão */}
                {sessionId && (
                    <CollapsibleAffiliateSection
                        title="Site Público de Conversão de Links"
                        subtitle="Link público personalizado para clientes e equipe converterem produtos Shopee e Mercado Livre."
                        icon={Globe}
                        iconClassName="text-blue-600"
                        badge={
                            portalState.isActive ? (
                                <Badge variant="outline" className="text-[11px] border-emerald-500/40 text-emerald-600">
                                    Ativo
                                </Badge>
                            ) : undefined
                        }
                        open={openSections.portal}
                        onToggle={() => toggleSection("portal")}
                    >
                        <AffiliatePublicPortalCard
                            sessionId={sessionId}
                            portal={portalState}
                            configuredOnce={portalConfigured}
                            onChange={setPortalState}
                            onSavePortal={handleSave}
                            saving={saving}
                        />
                    </CollapsibleAffiliateSection>
                )}

                {/* Histórico Recente de Conversões */}
                <CollapsibleAffiliateSection
                    title="Histórico de Links Gerados"
                    subtitle="Acompanhe todos os links convertidos por data, plataforma e status."
                    icon={Clock}
                    iconClassName="text-primary"
                    badge={
                        <Badge variant="secondary" className="text-[11px]">
                            {stats.total} link(s)
                        </Badge>
                    }
                    open={openSections.history}
                    onToggle={() => toggleSection("history")}
                >
                <Card className="border-0 shadow-none">
                    <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4">
                        <div>
                            <div className="flex items-center gap-2">
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <Clock className="h-5 w-5 text-primary" />
                                    Histórico de Links Gerados
                                </CardTitle>
                                {stats.filteredTotal !== undefined && stats.filteredTotal !== stats.total ? (
                                    <Badge variant="secondary" className="text-xs">
                                        {stats.recent.length} de {stats.filteredTotal} {stats.filteredTotal === 1 ? "filtrado" : "filtrados"} (total: {stats.total})
                                    </Badge>
                                ) : stats.recent.length > 0 ? (
                                    <Badge variant="secondary" className="text-xs">
                                        {stats.recent.length} {stats.recent.length === 1 ? "registro" : "registros"}
                                    </Badge>
                                ) : null}
                            </div>
                            <CardDescription className="mt-1">
                                Acompanhe os links recebidos no WhatsApp e convertidos para seus links comissionados (use o filtro de data e busca abaixo).
                            </CardDescription>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => loadSettings()}
                            disabled={loading || !sessionId}
                            className="self-start sm:self-auto h-8 text-xs"
                        >
                            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                            Atualizar
                        </Button>
                    </CardHeader>
                    <CardContent className="p-0 sm:p-6 sm:pt-0 space-y-4">
                        {/* Barra de Filtros de Data e Busca */}
                        <div className="p-3.5 sm:p-4 rounded-lg border bg-muted/20 mx-4 sm:mx-0 space-y-3">
                            {/* Linha 1: Campo de Busca e Botões Rápidos de Data */}
                            <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
                                <div className="relative flex-1 min-w-[220px]">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        placeholder="Buscar por link, produto (MLB/Shopee) ou número..."
                                        value={filterSearch}
                                        onChange={(e) => setFilterSearch(e.target.value)}
                                        className="pl-9 pr-8 h-9 text-xs bg-background"
                                    />
                                    {filterSearch && (
                                        <button
                                            type="button"
                                            onClick={() => setFilterSearch("")}
                                            className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                                            title="Limpar busca"
                                        >
                                            <X className="h-4 w-4" />
                                        </button>
                                    )}
                                </div>

                                {/* Botões rápidos de intervalo de data */}
                                <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-xs text-muted-foreground mr-1 flex items-center gap-1 font-medium">
                                        <Calendar className="h-3.5 w-3.5" /> Período:
                                    </span>
                                    <Button
                                        type="button"
                                        variant={dateQuickRange === "all" ? "default" : "outline"}
                                        size="sm"
                                        className="h-7 text-xs px-2.5"
                                        onClick={() => handleQuickDate("all")}
                                    >
                                        Todos
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={dateQuickRange === "today" ? "default" : "outline"}
                                        size="sm"
                                        className="h-7 text-xs px-2.5"
                                        onClick={() => handleQuickDate("today")}
                                    >
                                        Hoje
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={dateQuickRange === "yesterday" ? "default" : "outline"}
                                        size="sm"
                                        className="h-7 text-xs px-2.5"
                                        onClick={() => handleQuickDate("yesterday")}
                                    >
                                        Ontem
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={dateQuickRange === "7days" ? "default" : "outline"}
                                        size="sm"
                                        className="h-7 text-xs px-2.5"
                                        onClick={() => handleQuickDate("7days")}
                                    >
                                        7 dias
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={dateQuickRange === "30days" ? "default" : "outline"}
                                        size="sm"
                                        className="h-7 text-xs px-2.5"
                                        onClick={() => handleQuickDate("30days")}
                                    >
                                        30 dias
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-xs px-2.5 gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                                        disabled={stats.recent.length === 0}
                                        onClick={() => {
                                            const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
                                            const header = [
                                                "Data",
                                                "Loja",
                                                "Produto",
                                                "ID Produto",
                                                "Origem",
                                                "Contato / Grupo",
                                                "Detalhe",
                                                "Cliques",
                                                "Status",
                                                "Link Afiliado",
                                                "Link Original",
                                            ].join(";");
                                            const rows = stats.recent.map((it) =>
                                                [
                                                    new Date(it.createdAt).toLocaleString("pt-BR"),
                                                    it.platform === "mercadolivre" ? "Mercado Livre" : it.platform === "shopee" ? "Shopee" : it.platform,
                                                    it.productTitle || "",
                                                    it.productId || "",
                                                    it.originLabel || "",
                                                    it.recipientName || formatSender(it.senderJid),
                                                    it.recipientDetail || "",
                                                    it.clicks ?? "",
                                                    it.status,
                                                    it.affiliateUrl || "",
                                                    it.originalUrl || "",
                                                ]
                                                    .map(esc)
                                                    .join(";")
                                            );
                                            const csv = "\uFEFF" + [header, ...rows].join("\r\n");
                                            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                                            const url = URL.createObjectURL(blob);
                                            const a = document.createElement("a");
                                            a.href = url;
                                            a.download = `afiliados-conversoes-${sessionId}-${new Date().toISOString().slice(0, 10)}.csv`;
                                            a.click();
                                            URL.revokeObjectURL(url);
                                            toast.success("Planilha CSV exportada para conciliação!");
                                        }}
                                    >
                                        <Download className="h-3.5 w-3.5" />
                                        Exportar CSV
                                    </Button>
                                </div>
                            </div>

                            {/* Linha 2: Filtro por data específica (De/Até), Plataforma, Status e Limpar */}
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/50">
                                <div className="flex items-center gap-1.5 text-xs">
                                    <span className="text-muted-foreground font-medium">De:</span>
                                    <Input
                                        type="date"
                                        value={filterStartDate}
                                        onChange={(e) => {
                                            setFilterStartDate(e.target.value);
                                            setDateQuickRange("custom");
                                        }}
                                        className="h-7 w-[130px] text-xs px-2 py-0 bg-background"
                                    />
                                </div>
                                <div className="flex items-center gap-1.5 text-xs">
                                    <span className="text-muted-foreground font-medium">Até:</span>
                                    <Input
                                        type="date"
                                        value={filterEndDate}
                                        onChange={(e) => {
                                            setFilterEndDate(e.target.value);
                                            setDateQuickRange("custom");
                                        }}
                                        className="h-7 w-[130px] text-xs px-2 py-0 bg-background"
                                    />
                                </div>

                                {/* Filtro por Plataforma */}
                                <div className="flex items-center gap-1 ml-0 sm:ml-2">
                                    <Button
                                        type="button"
                                        variant={filterPlatform === "all" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 text-xs px-2"
                                        onClick={() => setFilterPlatform("all")}
                                    >
                                        Todas
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={filterPlatform === "shopee" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 text-xs px-2 text-orange-600 dark:text-orange-400"
                                        onClick={() => setFilterPlatform("shopee")}
                                    >
                                        🛍️ Shopee
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={filterPlatform === "mercadolivre" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 text-xs px-2 text-yellow-700 dark:text-yellow-400"
                                        onClick={() => setFilterPlatform("mercadolivre")}
                                    >
                                        🟡 Meli
                                    </Button>
                                </div>

                                {/* Filtro por Status */}
                                <div className="flex items-center gap-1">
                                    <Button
                                        type="button"
                                        variant={filterStatus === "all" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 text-xs px-2"
                                        onClick={() => setFilterStatus("all")}
                                    >
                                        Todos
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={filterStatus === "success" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 text-xs px-2 text-emerald-600 dark:text-emerald-400"
                                        onClick={() => setFilterStatus("success")}
                                    >
                                        ✅ OK
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={filterStatus === "error" ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 text-xs px-2 text-destructive"
                                        onClick={() => setFilterStatus("error")}
                                    >
                                        ❌ Erros
                                    </Button>
                                </div>

                                {/* Botão Limpar Filtros */}
                                {isFilterActive && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={handleClearFilters}
                                        className="h-7 text-xs text-muted-foreground hover:text-foreground ml-auto"
                                    >
                                        <X className="h-3 w-3 mr-1" /> Limpar filtros
                                    </Button>
                                )}
                            </div>
                        </div>

                        {stats.recent.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 px-4 text-center border-t sm:border rounded-lg bg-muted/10 mx-4 sm:mx-0 my-4 sm:my-0">
                                {isFilterActive ? (
                                    <>
                                        <Filter className="h-10 w-10 text-muted-foreground/50 mb-3" />
                                        <p className="font-medium text-sm text-foreground">Nenhum link encontrado para os filtros selecionados</p>
                                        <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                                            Tente alterar as datas selecionadas, limpar o termo de busca ou selecionar outra plataforma.
                                        </p>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleClearFilters}
                                            className="mt-3 h-8 text-xs"
                                        >
                                            <X className="h-3.5 w-3.5 mr-1" /> Limpar Filtros
                                        </Button>
                                    </>
                                ) : (
                                    <>
                                        <ShoppingBag className="h-10 w-10 text-muted-foreground/50 mb-3" />
                                        <p className="font-medium text-sm text-foreground">Nenhuma conversão registrada ainda</p>
                                        <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                                            Envie um link de produto no WhatsApp da sua sessão ou utilize o simulador abaixo para testar a geração automática.
                                        </p>
                                    </>
                                )}
                            </div>
                        ) : (
                            <div className="border rounded-md overflow-x-auto overflow-y-auto max-h-[420px] relative sidebar-scrollbar shadow-inner">
                                <Table>
                                    <TableHeader className="sticky top-0 bg-background/95 backdrop-blur z-10 border-b shadow-sm">
                                        <TableRow className="hover:bg-transparent">
                                            <TableHead className="w-[110px] bg-background font-semibold">Plataforma</TableHead>
                                            <TableHead className="w-[130px] bg-background font-semibold">Data / Hora</TableHead>
                                            <TableHead className="min-w-[210px] bg-background font-semibold">Produto</TableHead>
                                            <TableHead className="min-w-[180px] bg-background font-semibold">Origem / Destinatário</TableHead>
                                            <TableHead className="w-[80px] text-center bg-background font-semibold">Cliques</TableHead>
                                            <TableHead className="min-w-[200px] bg-background font-semibold">Link de Afiliado</TableHead>
                                            <TableHead className="w-[90px] text-right bg-background font-semibold">Status</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {stats.recent.map((item) => (
                                            <TableRow key={item.id}>
                                                <TableCell>
                                                    {item.platform === "shopee" ? (
                                                        <Badge variant="outline" className="border-orange-500/40 text-orange-600 dark:text-orange-400 bg-orange-500/10 text-xs font-medium">
                                                            🛍️ Shopee
                                                        </Badge>
                                                    ) : item.platform === "mercadolivre" ? (
                                                        <Badge variant="outline" className="border-yellow-500/40 text-yellow-700 dark:text-yellow-400 bg-yellow-500/10 text-xs font-medium">
                                                            🟡 Meli
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="secondary" className="text-xs">
                                                            {item.platform}
                                                        </Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                                    {new Date(item.createdAt).toLocaleString("pt-BR", {
                                                        day: "2-digit",
                                                        month: "2-digit",
                                                        hour: "2-digit",
                                                        minute: "2-digit",
                                                    })}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="max-w-[250px] space-y-0.5">
                                                        <div className="flex items-center gap-1.5">
                                                            <span
                                                                className="text-xs font-medium text-foreground truncate"
                                                                title={item.productTitle || item.originalUrl}
                                                            >
                                                                {item.productTitle || item.originalUrl}
                                                            </span>
                                                            <a
                                                                href={/^https?:\/\//i.test(item.originalUrl) ? item.originalUrl : "#"}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="text-muted-foreground hover:text-foreground shrink-0"
                                                                title="Abrir produto original"
                                                            >
                                                                <ExternalLink className="h-3 w-3" />
                                                            </a>
                                                        </div>
                                                        {item.productId && (
                                                            <div className="text-[10px] font-mono text-muted-foreground">
                                                                ID: {item.productId}
                                                            </div>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="max-w-[210px] space-y-0.5">
                                                        <div className="flex items-center gap-1.5">
                                                            <span
                                                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                                                    item.originChannel === "mirror"
                                                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                                                        : item.originChannel === "hunter"
                                                                          ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                                                          : item.originChannel === "public"
                                                                            ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                                                            : "bg-muted text-muted-foreground"
                                                                }`}
                                                            >
                                                                {item.originLabel || "Direto"}
                                                            </span>
                                                            <span className="text-xs font-medium truncate" title={item.recipientName || formatSender(item.senderJid)}>
                                                                {item.recipientName || formatSender(item.senderJid)}
                                                            </span>
                                                        </div>
                                                        {item.recipientDetail && (
                                                            <div className="text-[10px] font-mono text-muted-foreground truncate">
                                                                {item.recipientDetail}
                                                            </div>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-center">
                                                    {item.clicks !== null && item.clicks !== undefined ? (
                                                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                                                            {item.clicks}
                                                        </span>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">—</span>
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    {item.status === "success" && item.affiliateUrl ? (
                                                        <div className="flex items-center gap-2 max-w-[260px]">
                                                            <span className="text-xs truncate font-medium text-emerald-600 dark:text-emerald-400" title={item.affiliateUrl}>
                                                                {item.affiliateUrl}
                                                            </span>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-6 w-6 shrink-0"
                                                                onClick={() => handleCopyLink(item.id, item.affiliateUrl!)}
                                                                title="Copiar link gerado"
                                                            >
                                                                {copiedId === item.id ? (
                                                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                                                ) : (
                                                                    <Copy className="h-3.5 w-3.5" />
                                                                )}
                                                            </Button>
                                                            <a
                                                                href={/^https?:\/\//i.test(item.affiliateUrl) ? item.affiliateUrl : "#"}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="text-muted-foreground hover:text-foreground shrink-0"
                                                                title="Testar link gerado"
                                                            >
                                                                <ArrowUpRight className="h-3.5 w-3.5" />
                                                            </a>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-destructive italic" title={item.errorMessage || "Erro na geração"}>
                                                            {item.errorMessage || "Falha na geração"}
                                                        </span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    {item.status === "success" ? (
                                                        <Badge variant="default" className="bg-emerald-600 hover:bg-emerald-700 text-xs">
                                                            <CheckCircle2 className="h-3 w-3 mr-1" /> OK
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="destructive" className="text-xs">
                                                            <XCircle className="h-3 w-3 mr-1" /> Erro
                                                        </Badge>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </CardContent>
                </Card>
                </CollapsibleAffiliateSection>

                {/* Credenciais das Plataformas */}
                <CollapsibleAffiliateSection
                    title="Credenciais Shopee & Mercado Livre"
                    subtitle="Configure App ID, Secret da Shopee, Tag e Cookie/Token do Mercado Livre."
                    icon={KeyRound}
                    iconClassName="text-amber-600"
                    badge={
                        <div className="flex items-center gap-1">
                            {shopeeConfigured && (
                                <Badge variant="outline" className="text-[10px] border-orange-500/40 text-orange-600">
                                    Shopee OK
                                </Badge>
                            )}
                            {mlConfigured && (
                                <Badge variant="outline" className="text-[10px] border-yellow-500/40 text-yellow-700 dark:text-yellow-400">
                                    ML OK
                                </Badge>
                            )}
                        </div>
                    }
                    open={openSections.credentials}
                    onToggle={() => toggleSection("credentials")}
                >
                <div className="grid lg:grid-cols-2 gap-6">
                    {/* Card Shopee */}
                    <Card>
                        <CardHeader className="pb-4">
                            <div className="flex items-center justify-between">
                                <div className="space-y-1">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <span>🛍️ Shopee Afiliados</span>
                                        {shopeeConfigured ? (
                                            <Badge variant="default" className="bg-emerald-600 hover:bg-emerald-700 text-xs">
                                                <CheckCircle2 className="h-3 w-3 mr-1" /> Configurado
                                            </Badge>
                                        ) : (
                                            <Badge variant="secondary" className="text-xs">
                                                <AlertCircle className="h-3 w-3 mr-1" /> Pendente
                                            </Badge>
                                        )}
                                    </CardTitle>
                                    <CardDescription>
                                        API Oficial GraphQL da Shopee Open Platform (`generateShortLink`).
                                    </CardDescription>
                                </div>
                                <Switch
                                    checked={shopeeEnabled}
                                    onCheckedChange={setShopeeEnabled}
                                    aria-label="Ativar Shopee"
                                />
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid gap-2">
                                <Label htmlFor="shopee-app-id">App ID da Shopee</Label>
                                <Input
                                    id="shopee-app-id"
                                    placeholder="Ex.: 18351070841"
                                    value={shopeeAppId}
                                    onChange={(e) => setShopeeAppId(e.target.value)}
                                />
                            </div>

                            <div className="grid gap-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="shopee-secret">Secret (Chave Secreta)</Label>
                                    {shopeeHasSecret && (
                                        <span className="text-[11px] text-emerald-600 font-mono">
                                            Salvo: {shopeeSecretPreview}
                                        </span>
                                    )}
                                </div>
                                <div className="relative">
                                    <Input
                                        id="shopee-secret"
                                        type={showShopeeSecret ? "text" : "password"}
                                        placeholder={
                                            shopeeHasSecret
                                                ? "Deixe em branco para manter o Secret atual ou digite um novo..."
                                                : "Cole seu Secret da Shopee API..."
                                        }
                                        value={shopeeSecret}
                                        onChange={(e) => setShopeeSecret(e.target.value)}
                                        className="pr-10"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowShopeeSecret((v) => !v)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        {showShopeeSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    Assinatura SHA-256 gerada automaticamente a cada requisição.
                                </p>
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="shopee-api-url">Endpoint da API (GraphQL)</Label>
                                <Input
                                    id="shopee-api-url"
                                    placeholder="https://open-api.affiliate.shopee.com.br/graphql"
                                    value={shopeeApiUrl}
                                    onChange={(e) => setShopeeApiUrl(e.target.value)}
                                />
                            </div>
                        </CardContent>
                    </Card>

                    {/* Card Mercado Livre */}
                    <Card>
                        <CardHeader className="pb-4">
                            <div className="flex items-center justify-between">
                                <div className="space-y-1">
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <span>🤝 Mercado Livre Afiliados</span>
                                        {mlConfigured ? (
                                            <Badge variant="default" className="bg-emerald-600 hover:bg-emerald-700 text-xs">
                                                <CheckCircle2 className="h-3 w-3 mr-1" /> Configurado
                                            </Badge>
                                        ) : (
                                            <Badge variant="secondary" className="text-xs">
                                                <AlertCircle className="h-3 w-3 mr-1" /> Pendente
                                            </Badge>
                                        )}
                                    </CardTitle>
                                    <CardDescription>
                                        Gere links direto com seu Cookie de Afiliado ou via Webhook autorizado.
                                    </CardDescription>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs gap-1.5"
                                        onClick={() => setMlGuideOpen(true)}
                                    >
                                        <HelpCircle className="h-3.5 w-3.5 text-yellow-600" />
                                        Como pegar o Token
                                    </Button>
                                    <Switch
                                        checked={mlEnabled}
                                        onCheckedChange={setMlEnabled}
                                        aria-label="Ativar Mercado Livre"
                                    />
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid sm:grid-cols-2 gap-3">
                                <div className="grid gap-2">
                                    <Label htmlFor="ml-tag">Etiqueta de Afiliado (Tag) *</Label>
                                    <Input
                                        id="ml-tag"
                                        placeholder="Ex: sua-tag-afiliado"
                                        value={mlTag}
                                        onChange={(e) => setMlTag(e.target.value)}
                                    />
                                </div>
                                <div className="grid gap-2">
                                    <Label htmlFor="ml-api-url">URL do Webhook de Conversão (opcional)</Label>
                                    <Input
                                        id="ml-api-url"
                                        placeholder="Deixe vazio se usar Cookie direto"
                                        value={mlApiUrl}
                                        onChange={(e) => setMlApiUrl(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-2">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Label htmlFor="ml-token">Token / Cookie de Sessão</Label>
                                        <button
                                            type="button"
                                            onClick={() => setMlGuideOpen(true)}
                                            className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1"
                                        >
                                            <BookOpen className="h-3 w-3" />
                                            Ver passo a passo
                                        </button>
                                    </div>
                                    {mlHasToken && (
                                        <span className="text-[11px] text-emerald-600 font-mono">
                                            Salvo: {mlTokenPreview}
                                        </span>
                                    )}
                                </div>
                                <div className="relative">
                                    <Input
                                        id="ml-token"
                                        type={showMlToken ? "text" : "password"}
                                        placeholder={
                                            mlHasToken
                                                ? "Deixe em branco para manter o Token atual ou digite um novo..."
                                                : "Cole seu Token de autenticação..."
                                        }
                                        value={mlToken}
                                        onChange={(e) => setMlToken(e.target.value)}
                                        className="pr-10"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowMlToken((v) => !v)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        {showMlToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    Caso você não utilize Mercado Livre por enquanto, deixe desativado acima para ignorar links do ML silenciosamente.
                                </p>
                            </div>
                        </CardContent>
                    </Card>
                </div>
                </CollapsibleAffiliateSection>

                {/* Chave Geral & Assistente de IA */}
                <CollapsibleAffiliateSection
                    title="Auto-resposta no Privado & Assistente de IA"
                    subtitle="Ative/desative a resposta automática no WhatsApp privado e o Assistente de IA geral."
                    icon={SlidersHorizontal}
                    iconClassName="text-primary"
                    badge={
                        enabled ? (
                            <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600">
                                Privado ON
                            </Badge>
                        ) : undefined
                    }
                    open={openSections.general}
                    onToggle={() => toggleSection("general")}
                >
                    <div className="space-y-4">
                        <Card className="border-primary/30">
                            <CardContent className="pt-6">
                                <div className="flex items-center justify-between space-x-4">
                                    <div className="space-y-1">
                                        <Label htmlFor="affiliate-global-enabled" className="text-base font-semibold cursor-pointer">
                                            Responder automaticamente com link de afiliado no privado
                                        </Label>
                                        <p className="text-xs text-muted-foreground">
                                            Quando ativado, sempre que alguém enviar um link de produto da Shopee ou do Mercado Livre em conversa privada, o bot valida o produto e responde com o seu link de afiliado.
                                        </p>
                                    </div>
                                    <Switch
                                        id="affiliate-global-enabled"
                                        checked={enabled}
                                        onCheckedChange={setEnabled}
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        <Card className={`border transition-colors ${aiEnabled ? "border-amber-500/30 bg-amber-500/5" : "border-muted/50 bg-muted/10"}`}>
                            <CardContent className="pt-6">
                                <div className="flex items-center justify-between space-x-4">
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <Bot className="h-5 w-5 text-primary" />
                                            <Label htmlFor="ai-assistant-toggle" className="text-base font-semibold cursor-pointer">
                                                Assistente de IA Geral
                                            </Label>
                                            {aiEnabled ? (
                                                <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30">
                                                    Ativo no WhatsApp
                                                </Badge>
                                            ) : (
                                                <Badge variant="secondary" className="text-xs">
                                                    Desativado
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            {aiEnabled
                                                ? "O atendimento por IA está ativo para dúvidas normais. Links de afiliados têm prioridade total."
                                                : "O atendimento automático por IA está desativado. O WhatsApp responderá apenas com links de afiliados e fluxos."}
                                        </p>
                                    </div>
                                    <Switch
                                        id="ai-assistant-toggle"
                                        checked={aiEnabled}
                                        disabled={togglingAi || loading || !sessionId}
                                        onCheckedChange={handleToggleAi}
                                    />
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </CollapsibleAffiliateSection>

                {/* Personalização das Mensagens de Resposta */}
                <CollapsibleAffiliateSection
                    title="Personalizar Mensagens de Resposta"
                    subtitle="Edite o texto padrão enviado quando o bot converte 1 ou vários links no privado."
                    icon={MessageSquareText}
                    iconClassName="text-indigo-500"
                    open={openSections.templates}
                    onToggle={() => toggleSection("templates")}
                >
                <Card className="border-0 shadow-none">
                    <CardHeader>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <CardTitle className="flex items-center gap-2">
                                    <MessageSquareText className="h-5 w-5 text-primary" />
                                    Personalizar Mensagens de Resposta
                                </CardTitle>
                                <CardDescription>
                                    Personalize exatamente o texto que o bot responde no WhatsApp quando converte um produto.
                                </CardDescription>
                            </div>
                            <Button variant="outline" size="sm" onClick={handleRestoreDefaultTemplates}>
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                Restaurar textos padrão
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        {/* Barra de Variáveis */}
                        <div className="rounded-lg border bg-muted/40 p-3 flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-muted-foreground mr-1">
                                Variáveis disponíveis (clique para inserir no campo selecionado):
                            </span>
                            {[
                                { tag: "{link}", desc: "Link de afiliado gerado" },
                                { tag: "{plataforma}", desc: "Shopee ou Mercado Livre" },
                                { tag: "{id}", desc: "ID do produto" },
                                { tag: "{indice}", desc: "Número do item (1, 2...)" },
                            ].map((v) => (
                                <button
                                    key={v.tag}
                                    type="button"
                                    onClick={() => handleInsertVariable(v.tag)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-background border hover:border-primary hover:text-primary transition-colors shadow-xs"
                                    title={v.desc}
                                >
                                    <Sparkles className="h-3 w-3 text-primary" />
                                    {v.tag}
                                    <span className="font-sans text-[10px] text-muted-foreground">({v.desc})</span>
                                </button>
                            ))}
                        </div>

                        <div className="grid md:grid-cols-2 gap-6">
                            {/* Mensagem principal (1 produto) */}
                            <div className="space-y-2">
                                <Label htmlFor="tpl-single" className="font-semibold">
                                    ✅ Resposta quando 1 link é convertido com sucesso
                                </Label>
                                <Textarea
                                    id="tpl-single"
                                    rows={4}
                                    value={templates.singleSuccess}
                                    onFocus={() => setActiveTemplateField("singleSuccess")}
                                    onChange={(e) =>
                                        setTemplates((prev) => ({ ...prev, singleSuccess: e.target.value }))
                                    }
                                    placeholder="Aqui está o link do produto ({plataforma}):&#10;{link}"
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    Dica: Use <code>{"{link}"}</code> onde deseja que o link convertido apareça.
                                </p>
                            </div>

                            {/* Múltiplos links na mesma mensagem */}
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="tpl-multi-header" className="font-semibold">
                                        📦 Cabeçalho para múltiplos links (opcional)
                                    </Label>
                                    <Input
                                        id="tpl-multi-header"
                                        value={templates.multiHeader}
                                        onFocus={() => setActiveTemplateField("multiHeader")}
                                        onChange={(e) =>
                                            setTemplates((prev) => ({ ...prev, multiHeader: e.target.value }))
                                        }
                                        placeholder="Ex.: Confira os links convertidos abaixo:"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="tpl-multi-item" className="font-semibold">
                                        📋 Formato de cada item (quando enviam vários links juntos)
                                    </Label>
                                    <Input
                                        id="tpl-multi-item"
                                        value={templates.multiItem}
                                        onFocus={() => setActiveTemplateField("multiItem")}
                                        onChange={(e) =>
                                            setTemplates((prev) => ({ ...prev, multiItem: e.target.value }))
                                        }
                                        placeholder="{indice}. {plataforma}: {link}"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid md:grid-cols-2 gap-6 pt-4 border-t">
                            {/* Link não é produto (perfil/busca/loja) */}
                            <div className="space-y-2">
                                <Label htmlFor="tpl-non-product">
                                    ⚠️ Resposta quando enviam link de perfil, loja ou busca (não é produto)
                                </Label>
                                <Textarea
                                    id="tpl-non-product"
                                    rows={3}
                                    value={templates.nonProductUrl}
                                    onFocus={() => setActiveTemplateField("nonProductUrl")}
                                    onChange={(e) =>
                                        setTemplates((prev) => ({ ...prev, nonProductUrl: e.target.value }))
                                    }
                                />
                            </div>

                            {/* Link inválido ou quebrado */}
                            <div className="space-y-2">
                                <Label htmlFor="tpl-invalid">
                                    ❌ Resposta quando o link está quebrado ou não pôde ser validado
                                </Label>
                                <Textarea
                                    id="tpl-invalid"
                                    rows={3}
                                    value={templates.invalidUrl}
                                    onFocus={() => setActiveTemplateField("invalidUrl")}
                                    onChange={(e) =>
                                        setTemplates((prev) => ({ ...prev, invalidUrl: e.target.value }))
                                    }
                                />
                            </div>
                        </div>

                        {/* Plataforma indisponível / desativada */}
                        <div className="pt-4 border-t space-y-4">
                            <div className="flex items-center justify-between border p-3 rounded-lg bg-muted/20">
                                <div className="space-y-0.5">
                                    <Label htmlFor="reply-when-unavailable" className="cursor-pointer font-medium">
                                        Avisar o remetente quando uma plataforma estiver desativada ou sem credenciais
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        Se desmarcado, o bot ficará em silêncio caso receba um link de uma plataforma que você ainda não configurou (ex.: Mercado Livre).
                                    </p>
                                </div>
                                <Switch
                                    id="reply-when-unavailable"
                                    checked={templates.replyWhenUnavailable}
                                    onCheckedChange={(c) =>
                                        setTemplates((prev) => ({ ...prev, replyWhenUnavailable: c }))
                                    }
                                />
                            </div>

                            {templates.replyWhenUnavailable && (
                                <div className="space-y-2">
                                    <Label htmlFor="tpl-unavailable">
                                        Mensagem quando a plataforma estiver desativada/indisponível
                                    </Label>
                                    <Input
                                        id="tpl-unavailable"
                                        value={templates.unavailablePlatform}
                                        onFocus={() => setActiveTemplateField("unavailablePlatform")}
                                        onChange={(e) =>
                                            setTemplates((prev) => ({
                                                ...prev,
                                                unavailablePlatform: e.target.value,
                                            }))
                                        }
                                    />
                                </div>
                            )}
                        </div>

                        <div className="pt-2">
                            <Button onClick={handleSave} disabled={saving || !sessionId}>
                                {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                Salvar credenciais e mensagens
                            </Button>
                        </div>
                    </CardContent>
                </Card>
                </CollapsibleAffiliateSection>

                {/* Simulador / Testador ao Vivo */}
                <CollapsibleAffiliateSection
                    title="Simulador / Testar Conversão de Link"
                    subtitle="Cole qualquer link Shopee ou Mercado Livre para testar suas credenciais na hora."
                    icon={Link2}
                    iconClassName="text-primary"
                    open={openSections.simulator}
                    onToggle={() => toggleSection("simulator")}
                >
                <Card className="border-0 shadow-none">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Link2 className="h-5 w-5 text-primary" />
                            Testar Conversão de Link Agora
                        </CardTitle>
                        <CardDescription>
                            Cole abaixo qualquer link da Shopee (curto `s.shopee.com.br` ou direto) ou do Mercado Livre para testar suas credenciais e ver como ficará a mensagem final.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex flex-col sm:flex-row gap-3">
                            <Input
                                placeholder="Ex.: Olha esse produto https://s.shopee.com.br/3B3RVbF6pM"
                                value={testInput}
                                onChange={(e) => setTestInput(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && handleRunTest()}
                                className="flex-1"
                            />
                            <Button onClick={handleRunTest} disabled={testing || !sessionId}>
                                {testing ? (
                                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Play className="mr-2 h-4 w-4" />
                                )}
                                Testar Conversão
                            </Button>
                        </div>

                        {testResult && (
                            <div className="rounded-lg border bg-muted/30 p-4 space-y-3 animate-in fade-in duration-200">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                        Prévia da Resposta no WhatsApp
                                    </span>
                                    {testResult.replyText && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-xs"
                                            onClick={() => {
                                                navigator.clipboard.writeText(testResult.replyText);
                                                toast.success("Resposta copiada para a área de transferência!");
                                            }}
                                        >
                                            <Copy className="h-3.5 w-3.5 mr-1" /> Copiar resposta
                                        </Button>
                                    )}
                                </div>

                                {testResult.replyText ? (
                                    <pre className="whitespace-pre-wrap text-sm bg-background border rounded-md p-3 font-sans">
                                        {testResult.replyText}
                                    </pre>
                                ) : (
                                    <p className="text-sm text-muted-foreground italic">
                                        Nenhuma mensagem seria enviada (motivo: <code>{testResult.skippedReason || "silenciado"}</code>).
                                    </p>
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>
                </CollapsibleAffiliateSection>

                {/* Modal de Instruções: Como obter o Token/Cookie do Mercado Livre */}
                <Dialog open={mlGuideOpen} onOpenChange={setMlGuideOpen}>
                    <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <BookOpen className="h-5 w-5 text-yellow-600" />
                                Como obter o Token / Cookie do Mercado Livre Afiliados
                            </DialogTitle>
                            <DialogDescription>
                                Siga estes passos para gerar links comissionados direto pela sua conta do Programa de Afiliados do Mercado Livre.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4 text-sm">
                            <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-3 space-y-1 text-xs">
                                <p className="font-semibold text-yellow-700 dark:text-yellow-400">
                                    Pré-requisito obrigatório
                                </p>
                                <p className="text-muted-foreground">
                                    Sua conta precisa estar aprovada no{" "}
                                    <a
                                        href="https://www.mercadolivre.com.br/afiliados"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="underline font-medium text-foreground"
                                    >
                                        Programa de Afiliados do Mercado Livre
                                    </a>{" "}
                                    e possuir uma <strong>Etiqueta / Tag de rastreamento</strong> ativa.
                                </p>
                            </div>

                            <ol className="list-decimal list-inside space-y-3 text-muted-foreground">
                                <li>
                                    <strong className="text-foreground">Acesse o Gerador de Links logado:</strong> abra{" "}
                                    <a
                                        href="https://www.mercadolivre.com.br/afiliados/linkbuilder"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="underline text-primary"
                                    >
                                        mercadolivre.com.br/afiliados/linkbuilder
                                    </a>{" "}
                                    no navegador Chrome ou Edge usando a sua conta de afiliado.
                                </li>
                                <li>
                                    <strong className="text-foreground">Abra o DevTools (Inspecionar):</strong> pressione{" "}
                                    <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">F12</code> (ou{" "}
                                    <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">Ctrl + Shift + I</code>) e clique na aba{" "}
                                    <strong className="text-foreground">Rede (Network)</strong>.
                                </li>
                                <li>
                                    <strong className="text-foreground">Gere 1 link qualquer de teste:</strong> cole a URL de qualquer produto no Gerador do Mercado Livre e clique em <em>Gerar</em>.
                                </li>
                                <li>
                                    <strong className="text-foreground">Copie o Cookie de sessão:</strong> na aba <em>Rede</em>, clique na requisição chamada{" "}
                                    <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">createLink</code> (ou{" "}
                                    <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">linkbuilder</code>), abra{" "}
                                    <strong className="text-foreground">Cabeçalhos da Requisição (Request Headers)</strong>, localize{" "}
                                    <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">cookie:</code> e copie todo o conteúdo dele (onde aparecem valores como{" "}
                                    <code className="px-1 rounded bg-muted">ssid=...</code> e{" "}
                                    <code className="px-1 rounded bg-muted">orguserid=...</code>).
                                </li>
                                <li>
                                    <strong className="text-foreground">Cole no MarcFlow e salve:</strong>
                                    <ul className="list-disc list-inside ml-4 mt-1.5 space-y-1 text-xs">
                                        <li>
                                            Em <strong>Etiqueta de Afiliado (Tag)</strong>: digite a sua tag do painel ML.
                                        </li>
                                        <li>
                                            Em <strong>Token / Cookie de Sessão</strong>: cole o valor completo do <code className="px-1 rounded bg-muted">cookie</code> copiado.
                                        </li>
                                        <li>
                                            Em <strong>URL do Webhook de Conversão</strong>: pode deixar <strong>em branco</strong> ao usar o Cookie direto (ou informe a URL do seu webhook n8n/API própria caso utilize Bearer Token externo).
                                        </li>
                                    </ul>
                                </li>
                            </ol>

                            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
                                <p className="font-semibold text-foreground">Dica de segurança e renovação:</p>
                                <p>
                                    O Cookie funciona apenas para gerar links de afiliado pela sua conta aqui no servidor e não fica visível no site público. Evite clicar em &quot;Sair&quot; nessa aba do navegador para não invalidar o token; caso expire após semanas, basta repetir o passo 4 e salvar novamente.
                                </p>
                            </div>
                        </div>

                        <DialogFooter className="gap-2 sm:justify-between">
                            <Button type="button" variant="outline" asChild>
                                <a
                                    href="https://www.mercadolivre.com.br/afiliados/linkbuilder"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <ExternalLink className="h-4 w-4 mr-1.5" />
                                    Abrir Linkbuilder do Mercado Livre
                                </a>
                            </Button>
                            <Button type="button" onClick={() => setMlGuideOpen(false)}>
                                Entendi
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </SessionGuard>
    );
}
