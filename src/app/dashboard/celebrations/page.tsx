"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { QRCodeCanvas } from "qrcode.react";
import * as XLSX from "xlsx";
import { CELEBRATION_NICHE_TEMPLATES, type CelebrationNicheTemplate } from "@/modules/celebration/templates";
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
    QrCode,
    Upload,
    TicketPercent,
    ShoppingBag,
    Download,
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
    stepDaysBefore: number;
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
    couponCode: string | null;
    aiSummary: string | null;
    recommendedProductIds: string[] | null;
    aiMessagePreview: string | null;
    aiAnalyzedAt: string | null;
    convertedAt: string | null;
    convertedProductId: string | null;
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
    followUpDays: number[] | null;
    sendHourBr: number;
    maxProducts: number;
    aiEnabled: boolean;
    aiPromptHint: string | null;
    messageTemplate: string | null;
    discountPercent: number | null;
    couponPrefix: string | null;
    autoCreateDeal: boolean;
    labelName: string | null;
    productCategories: string[] | null;
    includeAffiliateLink: boolean;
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
    affiliateUrl: string | null;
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

interface ParsedImportRow {
    customerName: string;
    whatsapp: string;
    eventDay: number;
    eventMonth: number;
    eventYear?: number | null;
    occasionLabel?: string;
    preferences?: string;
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

function parseDateParts(raw: string): { day: number; month: number; year?: number } | null {
    const str = String(raw || "").trim();
    const dmy = str.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
    if (dmy) {
        const day = Number(dmy[1]);
        const month = Number(dmy[2]);
        const yearRaw = dmy[3] ? Number(dmy[3]) : undefined;
        const year = yearRaw && yearRaw < 100 ? 1900 + yearRaw : yearRaw;
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return { day, month, year };
        }
    }
    const ymd = str.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
    if (ymd) {
        const year = Number(ymd[1]);
        const month = Number(ymd[2]);
        const day = Number(ymd[3]);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return { day, month, year };
        }
    }
    return null;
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
        followUp2Days: true,
        followUpSameDay: true,
        sendHourBr: 9,
        maxProducts: 2,
        aiEnabled: true,
        aiPromptHint: "",
        messageTemplate: "",
        discountPercent: "",
        couponPrefix: "NIVER",
        autoCreateDeal: true,
        labelName: "Aniversariante",
        productCategories: [] as string[],
        includeAffiliateLink: true,
        themeColor: "#10b981",
        isActive: true,
        questions: DEFAULT_QUESTIONS as CelebrationQuestion[],
    });

    // Submission busy & Sale modal
    const [busySubmissionId, setBusySubmissionId] = useState<string | null>(null);
    const [saleModalSub, setSaleModalSub] = useState<CelebrationSubmission | null>(null);
    const [saleProductId, setSaleProductId] = useState<string>("");

    // QR Code modal
    const [qrForm, setQrForm] = useState<CelebrationForm | null>(null);
    const qrWrapRef = useRef<HTMLDivElement | null>(null);

    // Import modal
    const [importFormTarget, setImportFormTarget] = useState<CelebrationForm | null>(null);
    const [importText, setImportText] = useState("");
    const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
    const [importingRows, setImportingRows] = useState(false);

    // Quick Product Modal (photo + stock + price + affiliate link)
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
        affiliateUrl: "",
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

    const availableCategories = useMemo(() => {
        const set = new Set<string>();
        for (const p of products) {
            if (p.category?.trim()) set.add(p.category.trim());
        }
        return Array.from(set).sort();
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
            description:
                "Cadastre sua data especial e suas preferências para receber presentes e ofertas exclusivas no seu WhatsApp!",
            whatsappSessionId: sessions.find((s) => s.status === "CONNECTED")?.id || "__auto__",
            daysBefore: 7,
            followUp2Days: true,
            followUpSameDay: true,
            sendHourBr: 9,
            maxProducts: 2,
            aiEnabled: true,
            aiPromptHint:
                "Seja simpático, destaque o cupom exclusivo de aniversário e recomende itens disponíveis em estoque com ótimo custo-benefício.",
            messageTemplate: "",
            discountPercent: "10",
            couponPrefix: "NIVER",
            autoCreateDeal: true,
            labelName: "Aniversariante",
            productCategories: [],
            includeAffiliateLink: true,
            themeColor: "#10b981",
            isActive: true,
            questions: DEFAULT_QUESTIONS.map((q) => ({ ...q })),
        });
        setFormDialogOpen(true);
    };

    const openCreateFromTemplate = (tpl: CelebrationNicheTemplate) => {
        setEditingForm(null);
        setFormDraft({
            title: tpl.formTitle,
            description: tpl.formDescription,
            whatsappSessionId: sessions.find((s) => s.status === "CONNECTED")?.id || "__auto__",
            daysBefore: 7,
            followUp2Days: true,
            followUpSameDay: true,
            sendHourBr: 9,
            maxProducts: 2,
            aiEnabled: true,
            aiPromptHint: tpl.aiPromptHint,
            messageTemplate: "",
            discountPercent: tpl.discountPercent > 0 ? String(tpl.discountPercent) : "",
            couponPrefix: tpl.couponPrefix,
            autoCreateDeal: true,
            labelName: tpl.labelName,
            productCategories: [],
            includeAffiliateLink: true,
            themeColor: "#10b981",
            isActive: true,
            questions: tpl.questions.map((q) => ({ ...q })),
        });
        setFormDialogOpen(true);
    };

    const openEditForm = (f: CelebrationForm) => {
        const fDays = Array.isArray(f.followUpDays) ? f.followUpDays : [];
        setEditingForm(f);
        setFormDraft({
            title: f.title,
            description: f.description || "",
            whatsappSessionId: f.whatsappSessionId || "__auto__",
            daysBefore: f.daysBefore,
            followUp2Days: fDays.includes(2),
            followUpSameDay: fDays.includes(0),
            sendHourBr: f.sendHourBr,
            maxProducts: f.maxProducts,
            aiEnabled: f.aiEnabled,
            aiPromptHint: f.aiPromptHint || "",
            messageTemplate: f.messageTemplate || "",
            discountPercent: f.discountPercent ? String(f.discountPercent) : "",
            couponPrefix: f.couponPrefix || "NIVER",
            autoCreateDeal: f.autoCreateDeal ?? true,
            labelName: f.labelName ?? "Aniversariante",
            productCategories: Array.isArray(f.productCategories) ? f.productCategories : [],
            includeAffiliateLink: f.includeAffiliateLink ?? true,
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
            const followUpDays: number[] = [];
            if (formDraft.followUp2Days && Number(formDraft.daysBefore) > 2) followUpDays.push(2);
            if (formDraft.followUpSameDay && Number(formDraft.daysBefore) > 0) followUpDays.push(0);

            const discountPct = formDraft.discountPercent.trim()
                ? Math.max(0, Math.min(95, Number(formDraft.discountPercent.trim()) || 0))
                : null;

            const payload = {
                title: formDraft.title,
                description: formDraft.description,
                whatsappSessionId:
                    formDraft.whatsappSessionId === "__auto__" ? null : formDraft.whatsappSessionId,
                daysBefore: Number(formDraft.daysBefore),
                followUpDays,
                sendHourBr: Number(formDraft.sendHourBr),
                maxProducts: Number(formDraft.maxProducts),
                aiEnabled: formDraft.aiEnabled,
                aiPromptHint: formDraft.aiPromptHint,
                messageTemplate: formDraft.messageTemplate,
                discountPercent: discountPct,
                couponPrefix: formDraft.couponPrefix.trim() || null,
                autoCreateDeal: formDraft.autoCreateDeal,
                labelName: formDraft.labelName.trim() || null,
                productCategories: formDraft.productCategories,
                includeAffiliateLink: formDraft.includeAffiliateLink,
                themeColor: formDraft.themeColor,
                isActive: formDraft.isActive,
                questions: formDraft.questions,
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

    const handleSubmissionAction = async (
        submissionId: string,
        action: "analyze" | "send_test" | "mark_sale",
        extra?: { productId?: string }
    ) => {
        setBusySubmissionId(submissionId);
        try {
            const res = await fetch(`/api/celebrations/submissions/${submissionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, ...extra }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            toast.success(json.message);
            if (action === "mark_sale") setSaleModalSub(null);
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
                affiliateUrl: prod.affiliateUrl || "",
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
                affiliateUrl: "",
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
                affiliateUrl: prodDraft.affiliateUrl.trim() || null,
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

    const toggleCategoryFilter = (cat: string) => {
        setFormDraft((prev) => {
            const exists = prev.productCategories.includes(cat);
            return {
                ...prev,
                productCategories: exists
                    ? prev.productCategories.filter((c) => c !== cat)
                    : [...prev.productCategories, cat],
            };
        });
    };

    const copyPublicLink = (slug: string) => {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const url = `${origin}/f/${slug}`;
        navigator.clipboard.writeText(url);
        toast.success("Link do formulário copiado!");
    };

    const downloadQrPng = () => {
        const canvas = qrWrapRef.current?.querySelector("canvas");
        if (!canvas || !qrForm) return;
        const url = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = url;
        a.download = `qrcode-${qrForm.slug}.png`;
        a.click();
    };

    const parseTextLinesToImportRows = (rawText: string): ParsedImportRow[] => {
        const lines = rawText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);

        const parsed: ParsedImportRow[] = [];
        for (const line of lines) {
            const cols = line.split(/[;,\t]/).map((c) => c.trim());
            if (cols.length < 3) continue;
            // Skip header row
            if (/^nome/i.test(cols[0])) continue;
            const dateParts = parseDateParts(cols[2]);
            if (!dateParts) continue;
            parsed.push({
                customerName: cols[0],
                whatsapp: cols[1],
                eventDay: dateParts.day,
                eventMonth: dateParts.month,
                eventYear: dateParts.year || null,
                occasionLabel: cols[3] || "Aniversário",
                preferences: cols[4] || undefined,
            });
        }
        return parsed;
    };

    const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: "array" });
            const sheet = wb.Sheets[wb.SheetNames[0]];
            const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false });

            const parsed: ParsedImportRow[] = [];
            for (const row of rows) {
                if (!row || row.length < 3) continue;
                const name = String(row[0] || "").trim();
                if (!name || /^nome/i.test(name)) continue;
                const phone = String(row[1] || "").trim();
                const dateParts = parseDateParts(String(row[2] || ""));
                if (!phone || !dateParts) continue;
                parsed.push({
                    customerName: name,
                    whatsapp: phone,
                    eventDay: dateParts.day,
                    eventMonth: dateParts.month,
                    eventYear: dateParts.year || null,
                    occasionLabel: String(row[3] || "").trim() || "Aniversário",
                    preferences: String(row[4] || "").trim() || undefined,
                });
            }
            setImportRows(parsed);
            toast.success(`${parsed.length} contato(s) pronto(s) para importar.`);
        } catch {
            toast.error("Não foi possível ler a planilha. Verifique se é CSV ou XLSX.");
        }
    };

    const handleConfirmImport = async () => {
        if (!importFormTarget || importRows.length === 0) return;
        setImportingRows(true);
        try {
            const res = await fetch(`/api/celebrations/forms/${importFormTarget.id}/import`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ rows: importRows }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            toast.success(json.message);
            setImportFormTarget(null);
            setImportRows([]);
            setImportText("");
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || "Erro na importação");
        } finally {
            setImportingRows(false);
        }
    };

    const publicBaseUrl = typeof window !== "undefined" ? window.location.origin : "";

    return (
        <div className="space-y-6 p-4 md:p-8 max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
                        <Cake className="h-7 w-7 text-emerald-500" />
                        Aniversários & Forms IA
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Capture datas especiais, ative régua automática com cupom e IA conectada ao estoque, CRM Kanban, QR Code e chat WhatsApp.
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
                        <p className="text-xs text-muted-foreground">
                            {allSubmissions.filter((s) => s.convertedAt).length} venda(s) fechada(s)
                        </p>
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
                        <Card className="border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-950/10">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm flex items-center gap-2">
                                    <Sparkles className="h-4 w-4 text-emerald-600" />
                                    Modelos Prontos por Nicho (1 Clique para Começar)
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Escolha um nicho abaixo para preencher automaticamente perguntas, cupom, etiqueta CRM e instruções de IA.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                                    {CELEBRATION_NICHE_TEMPLATES.map((tpl) => (
                                        <button
                                            key={tpl.id}
                                            type="button"
                                            onClick={() => openCreateFromTemplate(tpl)}
                                            className="text-left rounded-lg border bg-card p-3 hover:border-emerald-500 hover:shadow-sm transition-all flex flex-col justify-between gap-2"
                                        >
                                            <div className="space-y-1">
                                                <div className="flex items-center justify-between gap-1">
                                                    <span className="font-semibold text-xs">{tpl.name}</span>
                                                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                                        {tpl.badge}
                                                    </Badge>
                                                </div>
                                                <p className="text-[11px] text-muted-foreground line-clamp-2">
                                                    {tpl.description}
                                                </p>
                                            </div>
                                            <span className="text-[11px] font-medium text-emerald-600">
                                                Usar modelo →
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>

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
                                {forms.map((form) => {
                                    const fDays = Array.isArray(form.followUpDays) ? form.followUpDays : [];
                                    const cats = Array.isArray(form.productCategories) ? form.productCategories : [];
                                    return (
                                        <Card key={form.id} className={!form.isActive ? "opacity-70" : ""}>
                                            <CardHeader className="pb-3">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <CardTitle className="text-lg">{form.title}</CardTitle>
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
                                                <div className="flex flex-wrap gap-1.5 text-xs">
                                                    <Badge variant="outline">
                                                        Régua: {form.daysBefore}d
                                                        {fDays.length > 0 ? ` + ${fDays.map((d) => `${d}d`).join(", ")}` : ""} às{" "}
                                                        {String(form.sendHourBr).padStart(2, "0")}h
                                                    </Badge>
                                                    {form.discountPercent ? (
                                                        <Badge variant="outline" className="text-emerald-600 border-emerald-500/40">
                                                            <TicketPercent className="h-3 w-3 mr-1" />
                                                            {form.discountPercent}% OFF ({form.couponPrefix || "NIVER"})
                                                        </Badge>
                                                    ) : null}
                                                    {form.autoCreateDeal && <Badge variant="outline">CRM Kanban</Badge>}
                                                    {form.labelName && <Badge variant="outline">Tag: {form.labelName}</Badge>}
                                                    {cats.length > 0 && (
                                                        <Badge variant="outline">Categorias: {cats.join(", ")}</Badge>
                                                    )}
                                                    <Badge variant="secondary">{form.submissions.length} cadastro(s)</Badge>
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

                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                                                    <div className="flex items-center gap-1.5">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => setQrForm(form)}
                                                        >
                                                            <QrCode className="h-3.5 w-3.5 mr-1" />
                                                            QR Code
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => {
                                                                setImportFormTarget(form);
                                                                setImportRows([]);
                                                                setImportText("");
                                                            }}
                                                        >
                                                            <Upload className="h-3.5 w-3.5 mr-1" />
                                                            Importar CSV
                                                        </Button>
                                                    </div>
                                                    <div className="flex items-center gap-1.5">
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
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        )}
                    </TabsContent>

                    {/* TAB 2: SUBMISSIONS & AI ANALYSIS */}
                    <TabsContent value="submissions" className="space-y-4">
                        {allSubmissions.length === 0 ? (
                            <Card>
                                <CardContent className="py-12 text-center text-muted-foreground">
                                    Nenhuma resposta recebida ainda. Compartilhe o link, QR Code ou importe sua base de clientes!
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
                                                            {sub.couponCode && (
                                                                <Badge variant="outline" className="font-mono text-emerald-600">
                                                                    🎟️ {sub.couponCode}
                                                                </Badge>
                                                            )}
                                                            {sub.convertedAt && (
                                                                <Badge className="bg-emerald-600 text-white">
                                                                    ✅ Venda Fechada
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-muted-foreground mt-1">
                                                            WhatsApp: <span className="font-mono">{sub.whatsapp}</span> • Formulário:{" "}
                                                            {sub.formTitle}
                                                        </p>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {!sub.convertedAt && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={isBusy}
                                                                onClick={() => {
                                                                    setSaleModalSub(sub);
                                                                    setSaleProductId(
                                                                        recProducts[0]?.id ||
                                                                            products.find((p) => p.isActive)?.id ||
                                                                            ""
                                                                    );
                                                                }}
                                                            >
                                                                <ShoppingBag className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                                                                Dar Baixa / Venda
                                                            </Button>
                                                        )}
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
                                                                {d.occasionDate} ({d.stepDaysBefore ?? 7}d • {d.status})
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
                                A IA recomenda apenas produtos <strong>ativos</strong> com <strong>estoque disponível</strong>. Cadastre foto, preço e link de compra/afiliado.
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
                                                                  ? "Estoque livre"
                                                                  : prod.stockQty > 0
                                                                    ? `${prod.stockQty} un. em estoque`
                                                                    : "Esgotado"}
                                                        </Badge>
                                                        {prod.category && (
                                                            <Badge variant="outline" className="text-[11px]">
                                                                {prod.category}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex justify-end border-t pt-2">
                                                <Button variant="outline" size="sm" onClick={() => openProductModal(prod)}>
                                                    <Edit className="h-3.5 w-3.5 mr-1" />
                                                    Editar Produto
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
                            Configure a régua de disparos, cupom de desconto, filtros de categoria, CRM e perguntas para a IA.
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
                                <Label>1º Disparo (dias antes)</Label>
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
                                <Label>Sessão WhatsApp</Label>
                                <Select
                                    value={formDraft.whatsappSessionId}
                                    onValueChange={(v) => setFormDraft({ ...formDraft, whatsappSessionId: v })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__auto__">Automático (primeira conectada)</SelectItem>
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

                        {/* Régua de Follow-up & Cupom */}
                        <div className="rounded-lg border p-3 space-y-3">
                            <div className="text-xs font-semibold">Régua de Follow-up, Cupom & Integração CRM</div>
                            <div className="grid sm:grid-cols-2 gap-3 text-sm">
                                <label className="flex items-center justify-between rounded border px-3 py-2">
                                    <span className="text-xs">Lembrete automático 2 dias antes</span>
                                    <Switch
                                        checked={formDraft.followUp2Days}
                                        onCheckedChange={(c) => setFormDraft({ ...formDraft, followUp2Days: c })}
                                    />
                                </label>
                                <label className="flex items-center justify-between rounded border px-3 py-2">
                                    <span className="text-xs">Felicitação no dia exato (0d)</span>
                                    <Switch
                                        checked={formDraft.followUpSameDay}
                                        onCheckedChange={(c) => setFormDraft({ ...formDraft, followUpSameDay: c })}
                                    />
                                </label>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-xs">Desconto (%)</Label>
                                    <Input
                                        type="number"
                                        min={0}
                                        max={95}
                                        placeholder="Ex: 10"
                                        value={formDraft.discountPercent}
                                        onChange={(e) => setFormDraft({ ...formDraft, discountPercent: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Prefixo Cupom</Label>
                                    <Input
                                        placeholder="NIVER"
                                        value={formDraft.couponPrefix}
                                        onChange={(e) => setFormDraft({ ...formDraft, couponPrefix: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Etiqueta WhatsApp</Label>
                                    <Input
                                        placeholder="Aniversariante"
                                        value={formDraft.labelName}
                                        onChange={(e) => setFormDraft({ ...formDraft, labelName: e.target.value })}
                                    />
                                </div>
                                <div className="flex items-end pb-1">
                                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                                        <Switch
                                            checked={formDraft.autoCreateDeal}
                                            onCheckedChange={(c) => setFormDraft({ ...formDraft, autoCreateDeal: c })}
                                        />
                                        Criar card CRM
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* Filtro de Categorias */}
                        {availableCategories.length > 0 && (
                            <div className="rounded-lg border p-3 space-y-2">
                                <Label className="text-xs font-semibold">
                                    Filtrar categorias do estoque (deixe vazio para usar todo o catálogo)
                                </Label>
                                <div className="flex flex-wrap gap-1.5">
                                    {availableCategories.map((cat) => {
                                        const active = formDraft.productCategories.includes(cat);
                                        return (
                                            <button
                                                key={cat}
                                                type="button"
                                                onClick={() => toggleCategoryFilter(cat)}
                                                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                                    active
                                                        ? "bg-emerald-600 text-white border-transparent"
                                                        : "bg-background hover:bg-muted"
                                                }`}
                                            >
                                                {cat}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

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
                                placeholder="Instruções extras para a IA..."
                                value={formDraft.aiPromptHint}
                                onChange={(e) => setFormDraft({ ...formDraft, aiPromptHint: e.target.value })}
                            />
                            <label className="flex items-center justify-between pt-1">
                                <span className="text-xs text-muted-foreground">
                                    Incluir link de compra / afiliado do produto na legenda
                                </span>
                                <Switch
                                    checked={formDraft.includeAffiliateLink}
                                    onCheckedChange={(c) => setFormDraft({ ...formDraft, includeAffiliateLink: c })}
                                />
                            </label>
                        </div>

                        {/* Perguntas customizáveis */}
                        <div className="space-y-2 border-t pt-3">
                            <div className="flex items-center justify-between">
                                <Label className="font-semibold">Perguntas de Preferência</Label>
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
                                                placeholder="Opções separadas por vírgula"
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

            {/* DIALOG: QR CODE BALCÃO */}
            <Dialog open={Boolean(qrForm)} onOpenChange={(open) => !open && setQrForm(null)}>
                <DialogContent className="max-w-sm text-center">
                    <DialogHeader>
                        <DialogTitle>QR Code para Balcão / Embalagem</DialogTitle>
                        <DialogDescription>
                            Imprima e deixe visível para seus clientes escanearem e cadastrarem o aniversário em segundos.
                        </DialogDescription>
                    </DialogHeader>
                    {qrForm && (
                        <div className="flex flex-col items-center gap-4 py-2">
                            <div ref={qrWrapRef} className="rounded-xl border bg-white p-4 shadow-sm">
                                <QRCodeCanvas
                                    value={`${publicBaseUrl}/f/${qrForm.slug}`}
                                    size={220}
                                    level="M"
                                />
                            </div>
                            <p className="text-xs font-mono text-muted-foreground break-all">
                                {publicBaseUrl}/f/{qrForm.slug}
                            </p>
                        </div>
                    )}
                    <DialogFooter className="sm:justify-center gap-2">
                        <Button variant="outline" onClick={() => qrForm && copyPublicLink(qrForm.slug)}>
                            <Copy className="h-4 w-4 mr-1" />
                            Copiar Link
                        </Button>
                        <Button onClick={downloadQrPng}>
                            <Download className="h-4 w-4 mr-1" />
                            Baixar PNG
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* DIALOG: IMPORTAÇÃO CSV / PLANILHA */}
            <Dialog
                open={Boolean(importFormTarget)}
                onOpenChange={(open) => !open && setImportFormTarget(null)}
            >
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Importar Base de Clientes ({importFormTarget?.title})</DialogTitle>
                        <DialogDescription>
                            Envie uma planilha (.csv, .xlsx) ou cole linhas no formato:{" "}
                            <span className="font-mono text-xs">Nome; WhatsApp; DD/MM; Ocasião; Preferências</span>
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                        <div>
                            <Label className="text-xs">Enviar planilha (.xlsx, .xls, .csv)</Label>
                            <Input
                                type="file"
                                accept=".csv,.xlsx,.xls"
                                onChange={handleImportFile}
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label className="text-xs">Ou cole diretamente os dados aqui:</Label>
                            <Textarea
                                rows={5}
                                className="mt-1 font-mono text-xs"
                                placeholder={"Maria Silva; 11999998888; 15/06; Aniversário; Perfume doce\nJoão Pedro; 11988887777; 22/08; Aniversário; Amadeirado"}
                                value={importText}
                                onChange={(e) => {
                                    setImportText(e.target.value);
                                    setImportRows(parseTextLinesToImportRows(e.target.value));
                                }}
                            />
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {importRows.length} contato(s) válido(s) identificado(s) para importar.
                        </p>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setImportFormTarget(null)}>
                            Cancelar
                        </Button>
                        <Button
                            disabled={importingRows || importRows.length === 0}
                            onClick={handleConfirmImport}
                        >
                            {importingRows && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            Importar {importRows.length} Cliente(s)
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* DIALOG: DAR BAIXA NA VENDA + ESTOQUE */}
            <Dialog open={Boolean(saleModalSub)} onOpenChange={(open) => !open && setSaleModalSub(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Registrar Venda & Baixar Estoque</DialogTitle>
                        <DialogDescription>
                            Confirme qual item do estoque {saleModalSub?.customerName} comprou para reduzir 1 unidade e encerrar os follow-ups deste ciclo.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        <Label>Produto Vendido</Label>
                        <Select value={saleProductId} onValueChange={setSaleProductId}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecione o produto..." />
                            </SelectTrigger>
                            <SelectContent>
                                {products.map((p) => (
                                    <SelectItem key={p.id} value={p.id}>
                                        {p.name} ({formatBRL(p.priceCents)} •{" "}
                                        {p.stockQty === null ? "Livre" : `${p.stockQty} un.`})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSaleModalSub(null)}>
                            Cancelar
                        </Button>
                        <Button
                            disabled={!saleModalSub || busySubmissionId === saleModalSub.id}
                            onClick={() =>
                                saleModalSub &&
                                handleSubmissionAction(saleModalSub.id, "mark_sale", {
                                    productId: saleProductId || undefined,
                                })
                            }
                        >
                            {busySubmissionId === saleModalSub?.id && (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            )}
                            Confirmar Venda (-1 Estoque)
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* DIALOG: PRODUTO + FOTO + ESTOQUE + AFILIADO */}
            <Dialog open={prodModalOpen} onOpenChange={setProdModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{editingProduct ? "Editar Produto & Estoque" : "Novo Produto com Foto"}</DialogTitle>
                        <DialogDescription>
                            Produtos ativos com estoque disponível podem ser recomendados pela IA com foto, preço e link no WhatsApp.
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
                            <Label>Link de Compra / Afiliado (opcional)</Label>
                            <Input
                                placeholder="https://sua-loja-ou-link-afiliado..."
                                value={prodDraft.affiliateUrl}
                                onChange={(e) => setProdDraft({ ...prodDraft, affiliateUrl: e.target.value })}
                            />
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
