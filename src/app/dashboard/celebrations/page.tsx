"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Cake,
    Copy,
    ExternalLink,
    Loader2,
    Package,
    Plus,
    Send,
    Sparkles,
    Trash2,
    Edit,
    ImagePlus,
    CalendarClock,
    CheckCircle2,
    Users,
} from "lucide-react";

interface CelebrationQuestion {
    id: string;
    label: string;
    type: "text" | "select" | "multiselect";
    options?: string[];
    required?: boolean;
    placeholder?: string;
}

interface CelebrationDispatch {
    id: string;
    targetYear: number;
    occasionDate: string;
    status: string;
    messageText: string;
    aiAnalysis: string | null;
    errorMessage: string | null;
    createdAt: string;
}

interface CelebrationSubmission {
    id: string;
    formId: string;
    customerName: string;
    whatsapp: string;
    occasionLabel: string;
    eventDay: number;
    eventMonth: number;
    eventYear: number | null;
    answers: Record<string, string | string[]>;
    aiSummary: string | null;
    recommendedProductIds: string[] | null;
    aiMessagePreview: string | null;
    aiAnalyzedAt: string | null;
    daysRemaining: number;
    nextOccasionDate: string;
    willNotifySoon: boolean;
    createdAt: string;
    dispatches: CelebrationDispatch[];
}

interface CelebrationForm {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    whatsappSessionId: string | null;
    daysBefore: number;
    sendHourBr: number;
    maxProducts: number;
    aiEnabled: boolean;
    aiPromptHint: string | null;
    messageTemplate: string | null;
    themeColor: string;
    isActive: boolean;
    questions: CelebrationQuestion[];
    submissions: CelebrationSubmission[];
}

interface ProductItem {
    id: string;
    name: string;
    description: string | null;
    priceCents: number;
    pixKey: string | null;
    imageUrl: string | null;
    category: string | null;
    stockQty: number | null;
    isActive: boolean;
}

interface SessionItem {
    id: string;
    sessionId: string;
    name: string;
    status: string;
}

const DEFAULT_QUESTIONS: CelebrationQuestion[] = [
    {
        id: "preferencia_estilo",
        label: "Qual estilo ou categoria de produto você mais gosta?",
        type: "text",
        required: true,
        placeholder: "Ex: Perfumes doces, amadeirados, kits presente...",
    },
    {
        id: "faixa_orcamento",
        label: "Qual faixa de valor costuma preferir?",
        type: "select",
        required: false,
        options: ["Até R$ 100", "Entre R$ 100 e R$ 250", "Acima de R$ 250", "Sem preferência"],
    },
];

function formatBRL(cents: number): string {
    return (Number(cents || 0) / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

function parseBRLInputToCents(val: string): number {
    const cleaned = val.replace(/[^\d.,]/g, "").replace(",", ".");
    const num = parseFloat(cleaned);
    if (isNaN(num)) return 0;
    return Math.round(num * 100);
}

export default function CelebrationsDashboardPage() {
    const [loading, setLoading] = useState(true);
    const [forms, setForms] = useState<CelebrationForm[]>([]);
    const [sessions, setSessions] = useState<SessionItem[]>([]);
    const [products, setProducts] = useState<ProductItem[]>([]);

    // Form Modal
    const [formDialogOpen, setFormDialogOpen] = useState(false);
    const [editingForm, setEditingForm] = useState<CelebrationForm | null>(null);
    const [savingForm, setSavingForm] = useState(false);
    const [formDraft, setFormDraft] = useState({
        title: "",
        description: "",
        whatsappSessionId: "__auto__",
        daysBefore: 7,
        sendHourBr: 9,
        maxProducts: 2,
        aiEnabled: true,
        aiPromptHint: "",
        messageTemplate: "",
        themeColor: "#10b981",
        isActive: true,
        questions: DEFAULT_QUESTIONS as CelebrationQuestion[],
    });

    // Submission busy states
    const [busySubmissionId, setBusySubmissionId] = useState<string | null>(null);

    // Quick Product Modal (photo + stock + price)
    const [prodModalOpen, setProdModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [savingProduct, setSavingProduct] = useState(false);
    const [prodDraft, setProdDraft] = useState({
        name: "",
        category: "",
        priceReais: "",
        stockQty: "",
        pixKey: "",
        imageUrl: "",
        description: "",
        isActive: true,
    });

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/celebrations/forms");
            const json = await res.json();
            if (!res.ok || !json.status) {
                throw new Error(json.message || "Falha ao carregar dados.");
            }
            setForms(json.data.forms || []);
            setSessions(json.data.sessions || []);
            setProducts(json.data.products || []);
        } catch (err: any) {
            toast.error(err.message || "Erro ao carregar módulo");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const productMap = useMemo(() => {
        const map = new Map<string, ProductItem>();
        for (const p of products) map.set(p.id, p);
        return map;
    }, [products]);

    const allSubmissions = useMemo(() => {
        return forms
            .flatMap((f) => f.submissions.map((s) => ({ ...s, formTitle: f.title, daysBefore: f.daysBefore })))
            .sort((a, b) => a.daysRemaining - b.daysRemaining);
    }, [forms]);

    const inStockCount = useMemo(
        () => products.filter((p) => p.isActive && (p.stockQty === null || p.stockQty > 0)).length,
        [products]
    );

    const openCreateForm = () => {
        setEditingForm(null);
        setFormDraft({
            title: "Lista VIP de Aniversário",
            description: "Cadastre sua data especial e suas preferências para receber presentes e ofertas exclusivas no seu WhatsApp 7 dias antes!",
            whatsappSessionId: sessions.find((s) => s.status === "CONNECTED")?.id || "__auto__",
            daysBefore: 7,
            sendHourBr: 9,
            maxProducts: 2,
            aiEnabled: true,
            aiPromptHint: "Seja simpático, destaque o benefício de antecipar o presente de aniversário e recomende itens disponíveis em estoque com ótimo custo-benefício.",
            messageTemplate: "",
            themeColor: "#10b981",
            isActive: true,
            questions: DEFAULT_QUESTIONS.map((q) => ({ ...q })),
        });
        setFormDialogOpen(true);
    };

    const openEditForm = (f: CelebrationForm) => {
        setEditingForm(f);
        setFormDraft({
            title: f.title,
            description: f.description || "",
            whatsappSessionId: f.whatsappSessionId || "__auto__",
            daysBefore: f.daysBefore,
            sendHourBr: f.sendHourBr,
            maxProducts: f.maxProducts,
            aiEnabled: f.aiEnabled,
            aiPromptHint: f.aiPromptHint || "",
            messageTemplate: f.messageTemplate || "",
            themeColor: f.themeColor || "#10b981",
            isActive: f.isActive,
            questions: Array.isArray(f.questions) ? f.questions : DEFAULT_QUESTIONS,
        });
        setFormDialogOpen(true);
    };

    const handleSaveForm = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingForm(true);
        try {
            const payload = {
                ...formDraft,
                whatsappSessionId:
                    formDraft.whatsappSessionId === "__auto__" ? null : formDraft.whatsappSessionId,
                daysBefore: Number(formDraft.daysBefore),
                sendHourBr: Number(formDraft.sendHourBr),
                maxProducts: Number(formDraft.maxProducts),
            };
            const url = editingForm ? `/api/celebrations/forms/${editingForm.id}` : "/api/celebrations/forms";
            const method = editingForm ? "PATCH" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);

            toast.success(editingForm ? "Formulário atualizado!" : "Formulário criado!");
            setFormDialogOpen(false);
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar formulário");
        } finally {
            setSavingForm(false);
        }
    };

    const handleDeleteForm = async (id: string) => {
        if (!confirm("Excluir este formulário e todos os cadastros vinculados?")) return;
        try {
            const res = await fetch(`/api/celebrations/forms/${id}`, { method: "DELETE" });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            toast.success("Formulário removido");
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro ao excluir");
        }
    };

    const handleSubmissionAction = async (submissionId: string, action: "analyze" | "send_test") => {
        setBusySubmissionId(submissionId);
        try {
            const res = await fetch(`/api/celebrations/submissions/${submissionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            toast.success(json.message);
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro ao executar ação");
        } finally {
            setBusySubmissionId(null);
        }
    };

    const handleDeleteSubmission = async (submissionId: string) => {
        if (!confirm("Remover este cadastro de cliente?")) return;
        try {
            const res = await fetch(`/api/celebrations/submissions/${submissionId}`, { method: "DELETE" });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            toast.success("Cadastro excluído");
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro ao excluir");
        }
    };

    const openProductModal = (prod?: ProductItem) => {
        if (prod) {
            setEditingProduct(prod);
            setProdDraft({
                name: prod.name,
                category: prod.category || "",
                priceReais: (prod.priceCents / 100).toFixed(2).replace(".", ","),
                stockQty: prod.stockQty !== null && prod.stockQty !== undefined ? String(prod.stockQty) : "",
                pixKey: prod.pixKey || "",
                imageUrl: prod.imageUrl || "",
                description: prod.description || "",
                isActive: prod.isActive,
            });
        } else {
            setEditingProduct(null);
            setProdDraft({
                name: "",
                category: "",
                priceReais: "",
                stockQty: "10",
                pixKey: "",
                imageUrl: "",
                description: "",
                isActive: true,
            });
        }
        setProdModalOpen(true);
    };

    const handleUploadProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingImage(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/crm/products/upload", { method: "POST", body: fd });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            setProdDraft((prev) => ({ ...prev, imageUrl: json.data.imageUrl }));
            toast.success("Foto enviada com sucesso!");
        } catch (err: any) {
            toast.error(err.message || "Erro no upload da foto");
        } finally {
            setUploadingImage(false);
        }
    };

    const handleSaveProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingProduct(true);
        try {
            const trimmedStock = prodDraft.stockQty.trim();
            const stockQty = trimmedStock === "" ? null : Math.max(0, parseInt(trimmedStock, 10) || 0);
            const payload = {
                name: prodDraft.name.trim(),
                category: prodDraft.category.trim() || null,
                priceCents: parseBRLInputToCents(prodDraft.priceReais),
                stockQty,
                pixKey: prodDraft.pixKey.trim() || null,
                imageUrl: prodDraft.imageUrl.trim() || null,
                description: prodDraft.description.trim() || null,
                isActive: prodDraft.isActive,
            };

            const url = editingProduct ? `/api/crm/products/${editingProduct.id}` : "/api/crm/products";
            const method = editingProduct ? "PATCH" : "POST";
            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);

            toast.success(editingProduct ? "Produto atualizado!" : "Produto cadastrado!");
            setProdModalOpen(false);
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar produto");
        } finally {
            setSavingProduct(false);
        }
    };

    const addQuestion = () => {
        setFormDraft((prev) => ({
            ...prev,
            questions: [
                ...prev.questions,
                {
                    id: `q_${Date.now()}`,
                    label: "Nova pergunta de preferência",
                    type: "text",
                    required: false,
                    placeholder: "Digite aqui...",
                },
            ],
        }));
    };

    const updateQuestion = (idx: number, patch: Partial<CelebrationQuestion>) => {
        setFormDraft((prev) => ({
            ...prev,
            questions: prev.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
        }));
    };

    const removeQuestion = (idx: number) => {
        setFormDraft((prev) => ({
            ...prev,
            questions: prev.questions.filter((_, i) => i !== idx),
        }));
    };

    const copyPublicLink = (slug: string) => {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const url = `${origin}/f/${slug}`;
        navigator.clipboard.writeText(url);
        toast.success("Link do formulário copiado!");
    };

    return (
        <div className="space-y-6 p-4 md:p-8 max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
                        <Cake className="h-7 w-7 text-emerald-500" />
                        Aniversários & Forms IA
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Capture datas comemorativas, deixe a IA cruzar respostas com seu estoque e envie ofertas com foto e preço no WhatsApp 7 dias antes.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={() => openProductModal()}>
                        <Package className="h-4 w-4 mr-2" />
                        Novo Produto / Foto
                    </Button>
                    <Button onClick={openCreateForm}>
                        <Plus className="h-4 w-4 mr-2" />
                        Novo Formulário
                    </Button>
                </div>
            </div>

            {/* KPIs */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium">Formulários Ativos</CardTitle>
                        <Sparkles className="h-4 w-4 text-emerald-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{forms.filter((f) => f.isActive).length}</div>
                        <p className="text-xs text-muted-foreground">{forms.length} criados no total</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium">Clientes Cadastrados</CardTitle>
                        <Users className="h-4 w-4 text-blue-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{allSubmissions.length}</div>
                        <p className="text-xs text-muted-foreground">Datas comemorativas monitoradas</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium">Próximos 14 Dias</CardTitle>
                        <CalendarClock className="h-4 w-4 text-amber-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {allSubmissions.filter((s) => s.daysRemaining <= 14).length}
                        </div>
                        <p className="text-xs text-muted-foreground">Comemorações se aproximando</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium">Produtos em Estoque</CardTitle>
                        <Package className="h-4 w-4 text-violet-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{inStockCount}</div>
                        <p className="text-xs text-muted-foreground">Disponíveis para recomendação IA</p>
                    </CardContent>
                </Card>
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Carregando campanhas...
                </div>
            ) : (
                <Tabs defaultValue="forms" className="space-y-4">
                    <TabsList>
                        <TabsTrigger value="forms">Formulários ({forms.length})</TabsTrigger>
                        <TabsTrigger value="submissions">Respostas & Análise IA ({allSubmissions.length})</TabsTrigger>
                        <TabsTrigger value="stock">Estoque & Fotos ({products.length})</TabsTrigger>
                    </TabsList>

                    {/* TAB 1: FORMS */}
                    <TabsContent value="forms" className="space-y-4">
                        {forms.length === 0 ? (
                            <Card>
                                <CardContent className="py-12 text-center space-y-3">
                                    <Cake className="h-10 w-10 text-muted-foreground mx-auto" />
                                    <p className="text-muted-foreground">
                                        Nenhum formulário criado ainda. Crie seu primeiro link para capturar aniversários e recomendações com IA!
                                    </p>
                                    <Button onClick={openCreateForm}>
                                        <Plus className="h-4 w-4 mr-2" />
                                        Criar Formulário
                                    </Button>
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="grid gap-4 md:grid-cols-2">
                                {forms.map((form) => (
                                    <Card key={form.id} className={!form.isActive ? "opacity-70" : ""}>
                                        <CardHeader className="pb-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <CardTitle className="text-lg flex items-center gap-2">
                                                        {form.title}
                                                    </CardTitle>
                                                    <CardDescription className="mt-1 line-clamp-2">
                                                        {form.description || "Sem descrição"}
                                                    </CardDescription>
                                                </div>
                                                <Badge variant={form.isActive ? "default" : "secondary"}>
                                                    {form.isActive ? "Ativo" : "Pausado"}
                                                </Badge>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="space-y-3">
                                            <div className="flex flex-wrap gap-2 text-xs">
                                                <Badge variant="outline">
                                                    Disparo: {form.daysBefore} dias antes às {String(form.sendHourBr).padStart(2, "0")}h
                                                </Badge>
                                                <Badge variant="outline">
                                                    Até {form.maxProducts} produto(s) do estoque
                                                </Badge>
                                                <Badge variant="outline">
                                                    {form.aiEnabled ? "IA Gemini Ativa" : "Template Padrão"}
                                                </Badge>
                                                <Badge variant="secondary">
                                                    {form.submissions.length} resposta(s)
                                                </Badge>
                                            </div>

                                            <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
                                                <span className="truncate font-mono flex-1">/f/{form.slug}</span>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-7 px-2"
                                                    onClick={() => copyPublicLink(form.slug)}
                                                >
                                                    <Copy className="h-3.5 w-3.5 mr-1" />
                                                    Copiar
                                                </Button>
                                                <Button variant="ghost" size="sm" className="h-7 px-2" asChild>
                                                    <a href={`/f/${form.slug}`} target="_blank" rel="noreferrer">
                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                    </a>
                                                </Button>
                                            </div>

                                            <div className="flex items-center justify-end gap-2 pt-2 border-t">
                                                <Button variant="outline" size="sm" onClick={() => openEditForm(form)}>
                                                    <Edit className="h-3.5 w-3.5 mr-1" />
                                                    Configurar
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="text-destructive"
                                                    onClick={() => handleDeleteForm(form.id)}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </TabsContent>

                    {/* TAB 2: SUBMISSIONS & AI ANALYSIS */}
                    <TabsContent value="submissions" className="space-y-4">
                        {allSubmissions.length === 0 ? (
                            <Card>
                                <CardContent className="py-12 text-center text-muted-foreground">
                                    Nenhuma resposta recebida ainda. Compartilhe o link do seu formulário com seus clientes!
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="space-y-3">
                                {allSubmissions.map((sub) => {
                                    const recProducts = (sub.recommendedProductIds || [])
                                        .map((pid) => productMap.get(pid))
                                        .filter((p): p is ProductItem => Boolean(p));
                                    const isBusy = busySubmissionId === sub.id;

                                    return (
                                        <Card key={sub.id}>
                                            <CardContent className="pt-5 space-y-4">
                                                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                                    <div>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <h3 className="font-semibold text-base">{sub.customerName}</h3>
                                                            <Badge variant="outline">{sub.occasionLabel}</Badge>
                                                            <Badge
                                                                variant={sub.daysRemaining <= sub.daysBefore ? "default" : "secondary"}
                                                            >
                                                                {String(sub.eventDay).padStart(2, "0")}/
                                                                {String(sub.eventMonth).padStart(2, "0")} •{" "}
                                                                {sub.daysRemaining === 0
                                                                    ? "É hoje!"
                                                                    : `Faltam ${sub.daysRemaining} dia(s)`}
                                                            </Badge>
                                                        </div>
                                                        <p className="text-xs text-muted-foreground mt-1">
                                                            WhatsApp: <span className="font-mono">{sub.whatsapp}</span> • Formulário:{" "}
                                                            {sub.formTitle}
                                                        </p>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            disabled={isBusy}
                                                            onClick={() => handleSubmissionAction(sub.id, "analyze")}
                                                        >
                                                            {isBusy ? (
                                                                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                                                            ) : (
                                                                <Sparkles className="h-3.5 w-3.5 mr-1" />
                                                            )}
                                                            Reanalisar com IA
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            disabled={isBusy}
                                                            onClick={() => handleSubmissionAction(sub.id, "send_test")}
                                                        >
                                                            <Send className="h-3.5 w-3.5 mr-1" />
                                                            Enviar Teste WhatsApp Agora
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="text-destructive"
                                                            onClick={() => handleDeleteSubmission(sub.id)}
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                </div>

                                                {/* Respostas do cliente */}
                                                {sub.answers && Object.keys(sub.answers).length > 0 && (
                                                    <div className="rounded-lg bg-muted/50 p-3 text-xs space-y-1">
                                                        <p className="font-medium text-muted-foreground">Respostas enviadas:</p>
                                                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                                                            {Object.entries(sub.answers).map(([k, v]) => (
                                                                <span key={k}>
                                                                    <strong className="text-foreground">{k}:</strong>{" "}
                                                                    {Array.isArray(v) ? v.join(", ") : v}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Análise da IA + Produtos em Estoque */}
                                                <div className="grid gap-3 md:grid-cols-2">
                                                    <div className="rounded-lg border p-3 space-y-1.5">
                                                        <div className="text-xs font-semibold flex items-center gap-1.5 text-emerald-600">
                                                            <Sparkles className="h-3.5 w-3.5" />
                                                            Análise da IA & Mensagem Prévia
                                                        </div>
                                                        <p className="text-xs text-muted-foreground">
                                                            {sub.aiSummary || "Aguardando análise."}
                                                        </p>
                                                        {sub.aiMessagePreview && (
                                                            <p className="text-xs bg-muted/60 rounded p-2 whitespace-pre-wrap">
                                                                {sub.aiMessagePreview}
                                                            </p>
                                                        )}
                                                    </div>

                                                    <div className="rounded-lg border p-3 space-y-2">
                                                        <div className="text-xs font-semibold flex items-center gap-1.5">
                                                            <Package className="h-3.5 w-3.5 text-violet-500" />
                                                            Produtos em Estoque Selecionados
                                                        </div>
                                                        {recProducts.length === 0 ? (
                                                            <p className="text-xs text-muted-foreground">
                                                                Nenhum produto ativo em estoque encontrado. Cadastre produtos na aba Estoque & Fotos.
                                                            </p>
                                                        ) : (
                                                            <div className="space-y-2">
                                                                {recProducts.map((p) => (
                                                                    <div
                                                                        key={p.id}
                                                                        className="flex items-center gap-2.5 rounded-md bg-muted/40 p-2"
                                                                    >
                                                                        {p.imageUrl ? (
                                                                            <img
                                                                                src={p.imageUrl}
                                                                                alt={p.name}
                                                                                className="h-10 w-10 rounded object-cover border"
                                                                            />
                                                                        ) : (
                                                                            <div className="h-10 w-10 rounded bg-muted flex items-center justify-center text-muted-foreground">
                                                                                <Package className="h-4 w-4" />
                                                                            </div>
                                                                        )}
                                                                        <div className="flex-1 min-w-0">
                                                                            <p className="text-xs font-medium truncate">{p.name}</p>
                                                                            <p className="text-xs text-emerald-600 font-semibold">
                                                                                {formatBRL(p.priceCents)} •{" "}
                                                                                <span className="text-muted-foreground font-normal">
                                                                                    {p.stockQty === null
                                                                                        ? "Ilimitado"
                                                                                        : `${p.stockQty} em estoque`}
                                                                                </span>
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {sub.dispatches && sub.dispatches.length > 0 && (
                                                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                                        Histórico:
                                                        {sub.dispatches.map((d) => (
                                                            <Badge key={d.id} variant="outline" className="text-[11px]">
                                                                {d.occasionDate} ({d.status})
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                )}
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        )}
                    </TabsContent>

                    {/* TAB 3: STOCK & PHOTOS */}
                    <TabsContent value="stock" className="space-y-4">
                        <div className="flex items-center justify-between">
                            <p className="text-sm text-muted-foreground">
                                A IA recomenda apenas produtos <strong>ativos</strong> com <strong>estoque disponível</strong> (ou sem limite). Cadastre foto e preço para enviar junto no WhatsApp.
                            </p>
                            <Button size="sm" onClick={() => openProductModal()}>
                                <Plus className="h-4 w-4 mr-1" />
                                Cadastrar Produto
                            </Button>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {products.map((prod) => {
                                const inStock = prod.isActive && (prod.stockQty === null || prod.stockQty > 0);
                                return (
                                    <Card key={prod.id} className={!inStock ? "opacity-65" : ""}>
                                        <CardContent className="pt-4 space-y-3">
                                            <div className="flex gap-3">
                                                {prod.imageUrl ? (
                                                    <img
                                                        src={prod.imageUrl}
                                                        alt={prod.name}
                                                        className="h-16 w-16 rounded-lg object-cover border shrink-0"
                                                    />
                                                ) : (
                                                    <div className="h-16 w-16 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                                                        <ImagePlus className="h-6 w-6" />
                                                    </div>
                                                )}
                                                <div className="flex-1 min-w-0">
                                                    <h4 className="font-semibold text-sm truncate">{prod.name}</h4>
                                                    <p className="text-base font-bold text-emerald-600">
                                                        {formatBRL(prod.priceCents)}
                                                    </p>
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        <Badge variant={inStock ? "default" : "secondary"} className="text-[11px]">
                                                            {!prod.isActive
                                                                ? "Inativo"
                                                                : prod.stockQty === null
                                                                  ? "Em estoque (ilimitado)"
                                                                  : prod.stockQty > 0
                                                                    ? `${prod.stockQty} un. em estoque`
                                                                    : "Esgotado (0 un.)"}
                                                        </Badge>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex justify-end border-t pt-2">
                                                <Button variant="outline" size="sm" onClick={() => openProductModal(prod)}>
                                                    <Edit className="h-3.5 w-3.5 mr-1" />
                                                    Foto / Estoque
                                                </Button>
                                            </div>
                                        </CardContent>
                                    </Card>
                                );
                            })}
                        </div>
                    </TabsContent>
                </Tabs>
            )}

            {/* DIALOG: FORM BUILDER */}
            <Dialog open={formDialogOpen} onOpenChange={setFormDialogOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingForm ? "Editar Formulário" : "Novo Formulário de Data Especial"}</DialogTitle>
                        <DialogDescription>
                            Defina quando a mensagem automática será enviada (ex.: 7 dias antes) e as perguntas para a IA cruzar com seu estoque.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSaveForm} className="space-y-4">
                        <div className="grid sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label>Título do Formulário *</Label>
                                <Input
                                    required
                                    value={formDraft.title}
                                    onChange={(e) => setFormDraft({ ...formDraft, title: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label>Descrição exibida para o cliente</Label>
                                <Textarea
                                    rows={2}
                                    value={formDraft.description}
                                    onChange={(e) => setFormDraft({ ...formDraft, description: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Enviar quantos dias antes?</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    max={90}
                                    value={formDraft.daysBefore}
                                    onChange={(e) => setFormDraft({ ...formDraft, daysBefore: Number(e.target.value) })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Horário do disparo (Brasília)</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    max={23}
                                    value={formDraft.sendHourBr}
                                    onChange={(e) => setFormDraft({ ...formDraft, sendHourBr: Number(e.target.value) })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Sessão WhatsApp para envio</Label>
                                <Select
                                    value={formDraft.whatsappSessionId}
                                    onValueChange={(v) => setFormDraft({ ...formDraft, whatsappSessionId: v })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__auto__">Primeira sessão conectada (Automático)</SelectItem>
                                        {sessions.map((s) => (
                                            <SelectItem key={s.id} value={s.id}>
                                                {s.name} ({s.status})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Máx. produtos por envio</Label>
                                <Select
                                    value={String(formDraft.maxProducts)}
                                    onValueChange={(v) => setFormDraft({ ...formDraft, maxProducts: Number(v) })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="1">1 produto com foto e preço</SelectItem>
                                        <SelectItem value="2">2 produtos com foto e preço</SelectItem>
                                        <SelectItem value="3">3 produtos com foto e preço</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-2 rounded-lg border p-3">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="ai-toggle" className="font-semibold">
                                    Usar IA para analisar respostas e escolher estoque
                                </Label>
                                <Switch
                                    id="ai-toggle"
                                    checked={formDraft.aiEnabled}
                                    onCheckedChange={(c) => setFormDraft({ ...formDraft, aiEnabled: c })}
                                />
                            </div>
                            <Textarea
                                rows={2}
                                placeholder="Instruções extras para a IA (tom de voz da loja, condição especial de aniversário...)"
                                value={formDraft.aiPromptHint}
                                onChange={(e) => setFormDraft({ ...formDraft, aiPromptHint: e.target.value })}
                            />
                        </div>

                        {/* Perguntas customizáveis */}
                        <div className="space-y-2 border-t pt-3">
                            <div className="flex items-center justify-between">
                                <Label className="font-semibold">Perguntas de Preferência do Formulário</Label>
                                <Button type="button" variant="outline" size="sm" onClick={addQuestion}>
                                    <Plus className="h-3.5 w-3.5 mr-1" />
                                    Adicionar Pergunta
                                </Button>
                            </div>
                            <div className="space-y-2">
                                {formDraft.questions.map((q, idx) => (
                                    <div key={q.id} className="rounded-md border p-2.5 space-y-2 bg-muted/30">
                                        <div className="flex gap-2">
                                            <Input
                                                value={q.label}
                                                placeholder="Texto da pergunta"
                                                onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                                            />
                                            <Select
                                                value={q.type}
                                                onValueChange={(v) =>
                                                    updateQuestion(idx, {
                                                        type: v as CelebrationQuestion["type"],
                                                        options:
                                                            v === "text" ? undefined : q.options || ["Opção 1", "Opção 2"],
                                                    })
                                                }
                                            >
                                                <SelectTrigger className="w-36 shrink-0">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="text">Texto livre</SelectItem>
                                                    <SelectItem value="select">Lista única</SelectItem>
                                                    <SelectItem value="multiselect">Múltipla escolha</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="text-destructive shrink-0"
                                                onClick={() => removeQuestion(idx)}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                        {(q.type === "select" || q.type === "multiselect") && (
                                            <Input
                                                placeholder="Opções separadas por vírgula (ex: Perfume Doce, Cítrico, Amadeirado)"
                                                value={(q.options || []).join(", ")}
                                                onChange={(e) =>
                                                    updateQuestion(idx, {
                                                        options: e.target.value
                                                            .split(",")
                                                            .map((s) => s.trim())
                                                            .filter(Boolean),
                                                    })
                                                }
                                            />
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-2">
                            <Label htmlFor="form-active">Formulário ativo</Label>
                            <Switch
                                id="form-active"
                                checked={formDraft.isActive}
                                onCheckedChange={(c) => setFormDraft({ ...formDraft, isActive: c })}
                            />
                        </div>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setFormDialogOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={savingForm}>
                                {savingForm && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Salvar Formulário
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* DIALOG: PRODUTO + FOTO + ESTOQUE */}
            <Dialog open={prodModalOpen} onOpenChange={setProdModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{editingProduct ? "Editar Produto & Estoque" : "Novo Produto com Foto"}</DialogTitle>
                        <DialogDescription>
                            Produtos ativos com estoque disponível podem ser recomendados pela IA com foto e preço no WhatsApp.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSaveProduct} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>Nome do Produto *</Label>
                            <Input
                                required
                                placeholder="Ex: Perfume Importado Velvet 100ml"
                                value={prodDraft.name}
                                onChange={(e) => setProdDraft({ ...prodDraft, name: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            <div className="space-y-1.5">
                                <Label>Preço (R$) *</Label>
                                <Input
                                    required
                                    placeholder="199,90"
                                    value={prodDraft.priceReais}
                                    onChange={(e) => setProdDraft({ ...prodDraft, priceReais: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Estoque (un.)</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    placeholder="Ilimitado"
                                    value={prodDraft.stockQty}
                                    onChange={(e) => setProdDraft({ ...prodDraft, stockQty: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Categoria</Label>
                                <Input
                                    placeholder="Perfumes"
                                    value={prodDraft.category}
                                    onChange={(e) => setProdDraft({ ...prodDraft, category: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Foto do Produto</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    placeholder="URL da imagem ou faça upload ->"
                                    value={prodDraft.imageUrl}
                                    onChange={(e) => setProdDraft({ ...prodDraft, imageUrl: e.target.value })}
                                />
                                <label className="inline-flex cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-xs font-medium hover:bg-muted shrink-0">
                                    {uploadingImage ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enviar Foto"}
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        className="hidden"
                                        onChange={handleUploadProductPhoto}
                                    />
                                </label>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Chave PIX (opcional)</Label>
                            <Input
                                placeholder="pix@sualoja.com.br"
                                value={prodDraft.pixKey}
                                onChange={(e) => setProdDraft({ ...prodDraft, pixKey: e.target.value })}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label>Descrição (usada pela IA e na legenda)</Label>
                            <Textarea
                                rows={2}
                                placeholder="Notas olfativas, diferenciais, tamanho..."
                                value={prodDraft.description}
                                onChange={(e) => setProdDraft({ ...prodDraft, description: e.target.value })}
                            />
                        </div>

                        <div className="flex items-center justify-between">
                            <Label htmlFor="cel-prod-active">Produto ativo no catálogo</Label>
                            <Switch
                                id="cel-prod-active"
                                checked={prodDraft.isActive}
                                onCheckedChange={(c) => setProdDraft({ ...prodDraft, isActive: c })}
                            />
                        </div>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setProdModalOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={savingProduct}>
                                {savingProduct && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Salvar Produto
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
