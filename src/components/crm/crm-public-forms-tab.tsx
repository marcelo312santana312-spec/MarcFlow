"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
    ArrowDown,
    ArrowUp,
    Copy,
    Download,
    ExternalLink,
    Loader2,
    MapPin,
    MessageSquare,
    Pencil,
    Plus,
    QrCode,
    Send,
    Smartphone,
    Trash2,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type CustomFieldType = "text" | "textarea" | "number" | "date" | "select";

interface CustomFieldDef {
    id: string;
    label: string;
    type: CustomFieldType;
    required: boolean;
    placeholder?: string;
    options?: string[];
}

interface FormPipeline {
    id: string;
    name: string;
    stages: Array<{ id: string; name: string; color: string }>;
}

interface FormSession {
    id: string;
    sessionId: string;
    name: string;
    status: string;
}

interface CrmPublicFormRow {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    locationLabel: string | null;
    extraFieldLabel: string | null;
    extraFieldRequired: boolean;
    customFieldsJson: CustomFieldDef[] | null;
    categoriesJson: string[] | null;
    defaultPriority: string;
    sendWhatsappConfirm: boolean;
    confirmMessage: string | null;
    isActive: boolean;
    submissionCount: number;
    pipeline: { id: string; name: string };
    stage: { id: string; name: string; color: string };
    session: { id: string; sessionId: string; name: string; status: string };
}

interface Props {
    pipelines: FormPipeline[];
    sessions: FormSession[];
    isStaff: boolean;
}

const QUICK_FIELD_SUGGESTIONS: Array<{ label: string; type: CustomFieldType; placeholder: string; required: boolean; options?: string[] }> = [
    { label: "Bloco / Apartamento", type: "text", placeholder: "Ex.: Torre B - Apto 42", required: true },
    { label: "Bairro / Endereço", type: "text", placeholder: "Ex.: Centro, Rua X", required: false },
    { label: "Data desejada", type: "date", placeholder: "", required: false },
    { label: "Modelo / Placa do Veículo", type: "text", placeholder: "Ex.: Onix 2022 - ABC1D23", required: false },
    { label: "CPF / CNPJ", type: "text", placeholder: "Somente números", required: false },
    { label: "Melhor turno para retorno", type: "select", placeholder: "", required: false, options: ["Manhã", "Tarde", "Noite"] },
];

function makeFieldId(): string {
    return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function CrmPublicFormsTab({ pipelines, sessions, isStaff }: Props) {
    const [forms, setForms] = useState<CrmPublicFormRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [qrImages, setQrImages] = useState<Record<string, string>>({});
    const [modalOpen, setModalOpen] = useState(false);
    const [editingFormId, setEditingFormId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [newCategoryInput, setNewCategoryInput] = useState("");

    const [formState, setFormState] = useState({
        title: "Solicitações & Reclamações do Condomínio",
        subtitle: "Escaneie o QR Code, registre sua solicitação e acompanhe pelo WhatsApp.",
        locationLabel: "Elevador / Áreas Comuns",
        pipelineId: pipelines[0]?.id || "",
        stageId: pipelines[0]?.stages?.[0]?.id || "",
        sessionId: sessions[0]?.sessionId || "",
        categories: ["Manutenção", "Reclamação", "Sugestão", "Encomenda / Portaria", "Reserva de Área Comum"],
        customFields: [
            {
                id: "cf_bloco",
                label: "Bloco / Apartamento",
                type: "text" as CustomFieldType,
                required: true,
                placeholder: "Ex.: Torre A - Apto 102",
            },
        ] as CustomFieldDef[],
        defaultPriority: "NORMAL" as "LOW" | "NORMAL" | "HIGH" | "URGENT",
        sendWhatsappConfirm: true,
        confirmMessage:
            "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) referente a *{extra}* — Protocolo *{protocolo}*. Nossa administração já está cuidando disso!",
    });

    const getPublicUrl = (slug: string) => {
        if (typeof window === "undefined") return `/f/${slug}`;
        return `${window.location.origin}/f/${slug}`;
    };

    const loadForms = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/crm/forms");
            const json = await res.json();
            if (res.ok && Array.isArray(json.data)) {
                setForms(json.data);
                const map: Record<string, string> = {};
                await Promise.all(
                    json.data.map(async (f: CrmPublicFormRow) => {
                        try {
                            map[f.id] = await QRCode.toDataURL(getPublicUrl(f.slug), {
                                width: 320,
                                margin: 2,
                                color: { dark: "#0f172a", light: "#ffffff" },
                            });
                        } catch {
                            // ignore
                        }
                    })
                );
                setQrImages(map);
            }
        } catch {
            toast.error("Erro ao carregar formulários públicos");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadForms();
    }, [loadForms]);

    const openCreateModal = () => {
        setEditingFormId(null);
        setNewCategoryInput("");
        const defaultPipeline = pipelines[0];
        setFormState({
            title: "Solicitações & Reclamações do Condomínio",
            subtitle: "Escaneie o QR Code, registre sua solicitação e acompanhe pelo WhatsApp.",
            locationLabel: "Elevador / Áreas Comuns",
            pipelineId: defaultPipeline?.id || "",
            stageId: defaultPipeline?.stages?.[0]?.id || "",
            sessionId: sessions[0]?.sessionId || "",
            categories: ["Manutenção", "Reclamação", "Sugestão", "Encomenda / Portaria", "Reserva de Área Comum"],
            customFields: [
                {
                    id: makeFieldId(),
                    label: "Bloco / Apartamento",
                    type: "text",
                    required: true,
                    placeholder: "Ex.: Torre A - Apto 102",
                },
            ],
            defaultPriority: "NORMAL",
            sendWhatsappConfirm: true,
            confirmMessage:
                "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) referente a *{extra}* — Protocolo *{protocolo}*. Nossa administração já está cuidando disso!",
        });
        setModalOpen(true);
    };

    const openEditModal = (row: CrmPublicFormRow) => {
        setEditingFormId(row.id);
        setNewCategoryInput("");
        const resolvedFields: CustomFieldDef[] = Array.isArray(row.customFieldsJson)
            ? row.customFieldsJson
            : row.extraFieldLabel
            ? [
                  {
                      id: "extra",
                      label: row.extraFieldLabel,
                      type: "text",
                      required: Boolean(row.extraFieldRequired),
                      placeholder: "",
                  },
              ]
            : [];

        setFormState({
            title: row.title,
            subtitle: row.subtitle || "",
            locationLabel: row.locationLabel || "",
            pipelineId: row.pipeline?.id || pipelines[0]?.id || "",
            stageId: row.stage?.id || "",
            sessionId: row.session?.sessionId || sessions[0]?.sessionId || "",
            categories: Array.isArray(row.categoriesJson) ? row.categoriesJson : [],
            customFields: resolvedFields,
            defaultPriority: (row.defaultPriority as "LOW" | "NORMAL" | "HIGH" | "URGENT") || "NORMAL",
            sendWhatsappConfirm: Boolean(row.sendWhatsappConfirm),
            confirmMessage: row.confirmMessage || "",
        });
        setModalOpen(true);
    };

    const applyPreset = (preset: "condominio" | "orcamento") => {
        if (preset === "condominio") {
            setFormState((prev) => ({
                ...prev,
                title: "Solicitações & Reclamações do Condomínio",
                subtitle: "Aponte a câmera do celular, registre sua ocorrência ou sugestão e receba confirmação no WhatsApp.",
                locationLabel: "Elevador / Áreas Comuns",
                categories: ["Manutenção", "Reclamação", "Sugestão", "Encomenda / Portaria", "Reserva de Área Comum"],
                customFields: [
                    { id: makeFieldId(), label: "Bloco / Apartamento", type: "text", required: true, placeholder: "Ex.: Torre B - Apto 42" },
                    { id: makeFieldId(), label: "Local do ocorrido", type: "select", required: false, options: ["Elevador", "Garagem", "Portaria", "Salão de Festas", "Área Externa"] },
                ],
                confirmMessage:
                    "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) referente a *{extra}* — Protocolo *{protocolo}*. Nossa administração já está analisando!",
            }));
        } else {
            setFormState((prev) => ({
                ...prev,
                title: "Solicite seu Orçamento Rápido",
                subtitle: "Preencha em 15 segundos e receba nossa proposta direto no seu WhatsApp.",
                locationLabel: "Balcão / Instagram",
                categories: ["Orçamento", "Dúvida Técnica", "Entrega / Frete", "Pós-venda"],
                customFields: [
                    { id: makeFieldId(), label: "Bairro / Cidade", type: "text", required: true, placeholder: "Para cálculo de frete" },
                    { id: makeFieldId(), label: "Prazo desejado", type: "date", required: false, placeholder: "" },
                ],
                confirmMessage:
                    "Olá {nome}! ✅ Recebemos seu pedido ({categoria}) — Protocolo *{protocolo}*. Um consultor já está preparando seu retorno por aqui!",
            }));
        }
    };

    const addCategory = () => {
        const clean = newCategoryInput.trim();
        if (!clean) return;
        if (formState.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
            setNewCategoryInput("");
            return;
        }
        setFormState((prev) => ({ ...prev, categories: [...prev.categories, clean] }));
        setNewCategoryInput("");
    };

    const removeCategory = (cat: string) => {
        setFormState((prev) => ({ ...prev, categories: prev.categories.filter((c) => c !== cat) }));
    };

    const addCustomField = (preset?: (typeof QUICK_FIELD_SUGGESTIONS)[number]) => {
        const next: CustomFieldDef = preset
            ? {
                  id: makeFieldId(),
                  label: preset.label,
                  type: preset.type,
                  required: preset.required,
                  placeholder: preset.placeholder,
                  options: preset.options ? [...preset.options] : undefined,
              }
            : {
                  id: makeFieldId(),
                  label: "",
                  type: "text",
                  required: false,
                  placeholder: "",
              };
        setFormState((prev) => ({ ...prev, customFields: [...prev.customFields, next] }));
    };

    const updateCustomField = (idx: number, patch: Partial<CustomFieldDef>) => {
        setFormState((prev) => ({
            ...prev,
            customFields: prev.customFields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
        }));
    };

    const moveCustomField = (idx: number, dir: -1 | 1) => {
        setFormState((prev) => {
            const target = idx + dir;
            if (target < 0 || target >= prev.customFields.length) return prev;
            const copy = [...prev.customFields];
            [copy[idx], copy[target]] = [copy[target], copy[idx]];
            return { ...prev, customFields: copy };
        });
    };

    const removeCustomField = (idx: number) => {
        setFormState((prev) => ({
            ...prev,
            customFields: prev.customFields.filter((_, i) => i !== idx),
        }));
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formState.pipelineId || !formState.stageId || !formState.sessionId) {
            toast.error("Selecione o Funil, Etapa e Sessão WhatsApp.");
            return;
        }
        const cleanedFields = formState.customFields
            .map((f) => ({
                ...f,
                label: f.label.trim(),
                placeholder: (f.placeholder || "").trim(),
                options: f.type === "select" ? (f.options || []).map((o) => o.trim()).filter(Boolean) : undefined,
            }))
            .filter((f) => f.label.length > 0);

        setSaving(true);
        try {
            const endpoint = editingFormId ? `/api/crm/forms/${editingFormId}` : "/api/crm/forms";
            const method = editingFormId ? "PATCH" : "POST";
            const res = await fetch(endpoint, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: formState.title,
                    subtitle: formState.subtitle,
                    locationLabel: formState.locationLabel,
                    pipelineId: formState.pipelineId,
                    stageId: formState.stageId,
                    sessionId: formState.sessionId,
                    customFields: cleanedFields,
                    extraFieldLabel: cleanedFields[0]?.label || null,
                    extraFieldRequired: cleanedFields[0]?.required ?? false,
                    categories: formState.categories,
                    defaultPriority: formState.defaultPriority,
                    sendWhatsappConfirm: formState.sendWhatsappConfirm,
                    confirmMessage: formState.confirmMessage,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Erro ao salvar formulário");
            toast.success(
                editingFormId
                    ? "Formulário atualizado! O mesmo QR Code continua funcionando."
                    : "Formulário e QR Code criados!"
            );
            setModalOpen(false);
            setEditingFormId(null);
            loadForms();
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar formulário");
        } finally {
            setSaving(false);
        }
    };

    const toggleActive = async (row: CrmPublicFormRow) => {
        try {
            const res = await fetch(`/api/crm/forms/${row.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive: !row.isActive }),
            });
            if (!res.ok) throw new Error();
            setForms((prev) => prev.map((f) => (f.id === row.id ? { ...f, isActive: !row.isActive } : f)));
            toast.success(!row.isActive ? "Formulário ativado" : "Formulário pausado");
        } catch {
            toast.error("Erro ao alterar status");
        }
    };

    const deleteForm = async (row: CrmPublicFormRow) => {
        if (!confirm(`Excluir o formulário "${row.title}"? O QR Code deixará de funcionar.`)) return;
        try {
            const res = await fetch(`/api/crm/forms/${row.id}`, { method: "DELETE" });
            if (!res.ok) throw new Error();
            setForms((prev) => prev.filter((f) => f.id !== row.id));
            toast.success("Formulário excluído");
        } catch {
            toast.error("Erro ao excluir formulário");
        }
    };

    const downloadPrintablePoster = async (row: CrmPublicFormRow) => {
        try {
            const url = getPublicUrl(row.slug);
            const qrCanvas = document.createElement("canvas");
            await QRCode.toCanvas(qrCanvas, url, {
                width: 640,
                margin: 2,
                color: { dark: "#0f172a", light: "#ffffff" },
            });

            const canvas = document.createElement("canvas");
            canvas.width = 900;
            canvas.height = 1180;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;

            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            ctx.fillStyle = "#0E8A4F";
            ctx.fillRect(0, 0, canvas.width, 210);

            ctx.fillStyle = "#ffffff";
            ctx.textAlign = "center";
            ctx.font = "bold 40px sans-serif";
            const titleText = row.title.length > 34 ? `${row.title.slice(0, 34)}…` : row.title;
            ctx.fillText(titleText, canvas.width / 2, 105);

            if (row.locationLabel) {
                ctx.font = "600 26px sans-serif";
                ctx.fillStyle = "#d1fae5";
                ctx.fillText(`📍 ${row.locationLabel}`, canvas.width / 2, 162);
            }

            ctx.drawImage(qrCanvas, (canvas.width - 640) / 2, 260, 640, 640);

            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 32px sans-serif";
            ctx.fillText("Aponte a câmera do celular para o QR Code", canvas.width / 2, 975);

            ctx.fillStyle = "#475569";
            ctx.font = "22px sans-serif";
            ctx.fillText("Registre sua solicitação ou reclamação em 15 segundos", canvas.width / 2, 1025);

            ctx.fillStyle = "#64748b";
            ctx.font = "18px monospace";
            ctx.fillText(url, canvas.width / 2, 1110);

            const link = document.createElement("a");
            link.download = `qrcode-${row.slug}.png`;
            link.href = canvas.toDataURL("image/png");
            link.click();
            toast.success("Cartaz QR Code baixado pronto para imprimir!");
        } catch {
            toast.error("Erro ao gerar cartaz do QR Code");
        }
    };

    const selectedPipeline = pipelines.find((p) => p.id === formState.pipelineId);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">
                        Formulários Públicos & QR Code integrados ao CRM
                    </h3>
                    <p className="text-xs text-muted-foreground">
                        Imprima QR Codes para áreas comuns, balcão ou link na bio — cada envio cria um card automático no Kanban e confirma no WhatsApp.
                    </p>
                </div>
                {!isStaff && (
                    <Button size="sm" onClick={openCreateModal} className="gap-1.5 bg-[#0E8A4F] text-white hover:bg-[#0B7442]">
                        <Plus className="h-4 w-4" />
                        Novo Formulário QR Code
                    </Button>
                )}
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Carregando formulários...
                </div>
            ) : forms.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                        <QrCode className="h-10 w-10 text-muted-foreground/60" />
                        <h4 className="mt-3 text-sm font-semibold">Nenhum formulário QR Code criado ainda</h4>
                        <p className="mt-1 max-w-md text-xs text-muted-foreground">
                            Crie um formulário para condomínios (elevador, portaria, garagem) ou captação de orçamentos e baixe o cartaz QR pronto para imprimir.
                        </p>
                        {!isStaff && (
                            <Button size="sm" onClick={openCreateModal} className="mt-4 gap-1.5">
                                <Plus className="h-4 w-4" />
                                Criar primeiro formulário
                            </Button>
                        )}
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {forms.map((row) => {
                        const url = getPublicUrl(row.slug);
                        return (
                            <Card key={row.id} className={!row.isActive ? "opacity-65" : ""}>
                                <CardHeader className="pb-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <CardTitle className="truncate text-sm font-bold">{row.title}</CardTitle>
                                            {row.locationLabel && (
                                                <CardDescription className="mt-0.5 flex items-center gap-1 text-xs">
                                                    <MapPin className="h-3 w-3 shrink-0" />
                                                    <span className="truncate">{row.locationLabel}</span>
                                                </CardDescription>
                                            )}
                                        </div>
                                        {!isStaff && (
                                            <Switch
                                                checked={row.isActive}
                                                onCheckedChange={() => toggleActive(row)}
                                                title={row.isActive ? "Ativo" : "Pausado"}
                                            />
                                        )}
                                    </div>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                    <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-2.5">
                                        {qrImages[row.id] ? (
                                            <img
                                                src={qrImages[row.id]}
                                                alt={`QR Code ${row.title}`}
                                                className="h-24 w-24 shrink-0 rounded-md border bg-white p-1"
                                            />
                                        ) : (
                                            <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-md border bg-white">
                                                <QrCode className="h-8 w-8 text-muted-foreground" />
                                            </div>
                                        )}
                                        <div className="min-w-0 space-y-1 text-xs">
                                            <p className="text-muted-foreground">
                                                Destino:{" "}
                                                <span className="font-medium text-foreground">
                                                    {row.pipeline.name} → {row.stage.name}
                                                </span>
                                            </p>
                                            <p className="text-muted-foreground">
                                                Recebidas:{" "}
                                                <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
                                                    {row.submissionCount}
                                                </Badge>
                                            </p>
                                            {row.sendWhatsappConfirm && (
                                                <p className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                                                    <MessageSquare className="h-3 w-3" />
                                                    Confirmação WhatsApp ativa
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="h-8 flex-1 gap-1.5 text-xs bg-[#0E8A4F] text-white hover:bg-[#0B7442]"
                                            onClick={() => downloadPrintablePoster(row)}
                                        >
                                            <Download className="h-3.5 w-3.5" />
                                            Baixar Cartaz QR
                                        </Button>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="outline"
                                            className="h-8 w-8"
                                            title="Copiar link público"
                                            onClick={() => {
                                                navigator.clipboard.writeText(url);
                                                toast.success("Link copiado!");
                                            }}
                                        >
                                            <Copy className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="outline"
                                            className="h-8 w-8"
                                            title="Abrir formulário"
                                            onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
                                        >
                                            <ExternalLink className="h-3.5 w-3.5" />
                                        </Button>
                                        {!isStaff && (
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="outline"
                                                className="h-8 w-8"
                                                title="Editar formulário"
                                                onClick={() => openEditModal(row)}
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                        {!isStaff && (
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-8 w-8 text-rose-500 hover:text-rose-600"
                                                title="Excluir formulário"
                                                onClick={() => deleteForm(row)}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}

            {/* MODAL AMPLO (2 COLUNAS: CONSTRUTOR VISUAL + PREVIEW AO VIVO NO CELULAR) */}
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent className="flex h-[92vh] w-[96vw] max-w-6xl flex-col overflow-hidden p-0 sm:max-w-6xl">
                    <DialogHeader className="shrink-0 border-b px-6 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                            <div>
                                <DialogTitle className="flex items-center gap-2 text-base">
                                    <QrCode className="h-5 w-5 text-[#0E8A4F]" />
                                    {editingFormId ? "Editar Formulário Público" : "Construtor de Formulário Público + QR Code"}
                                </DialogTitle>
                                <DialogDescription className="text-xs">
                                    {editingFormId
                                        ? "As alterações valem na hora mantendo o mesmo link e o mesmo QR Code já impresso."
                                        : "Monte os campos personalizados à esquerda e veja em tempo real como fica no celular à direita."}
                                </DialogDescription>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("condominio")}>
                                    🏢 Modelo Condomínio
                                </Button>
                                <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("orcamento")}>
                                    🏗️ Modelo Orçamento
                                </Button>
                            </div>
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-12">
                            {/* COLUNA ESQUERDA: CONSTRUTOR */}
                            <div className="space-y-5 overflow-y-auto px-6 py-5 lg:col-span-7">
                                {/* 1. Identidade e Destino */}
                                <div className="space-y-3 rounded-xl border bg-card p-4">
                                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                                        1. Cabeçalho e Destino no CRM
                                    </p>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Título do Formulário *</Label>
                                            <Input
                                                required
                                                value={formState.title}
                                                onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                                                placeholder="Ex.: Solicitações do Condomínio"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Local do QR Code (opcional)</Label>
                                            <Input
                                                value={formState.locationLabel}
                                                onChange={(e) => setFormState({ ...formState, locationLabel: e.target.value })}
                                                placeholder="Ex.: Elevador Torre A, Garagem..."
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Subtítulo / Instrução</Label>
                                        <Input
                                            value={formState.subtitle}
                                            onChange={(e) => setFormState({ ...formState, subtitle: e.target.value })}
                                        />
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Funil de Destino *</Label>
                                            <Select
                                                value={formState.pipelineId}
                                                onValueChange={(val) => {
                                                    const p = pipelines.find((x) => x.id === val);
                                                    setFormState({
                                                        ...formState,
                                                        pipelineId: val,
                                                        stageId: p?.stages?.[0]?.id || "",
                                                    });
                                                }}
                                            >
                                                <SelectTrigger className="h-9 text-xs">
                                                    <SelectValue placeholder="Selecione" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {pipelines.map((p) => (
                                                        <SelectItem key={p.id} value={p.id}>
                                                            {p.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Coluna / Etapa *</Label>
                                            <Select
                                                value={formState.stageId}
                                                onValueChange={(val) => setFormState({ ...formState, stageId: val })}
                                            >
                                                <SelectTrigger className="h-9 text-xs">
                                                    <SelectValue placeholder="Selecione" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {(selectedPipeline?.stages || []).map((st) => (
                                                        <SelectItem key={st.id} value={st.id}>
                                                            {st.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Sessão WhatsApp *</Label>
                                            <Select
                                                value={formState.sessionId}
                                                onValueChange={(val) => setFormState({ ...formState, sessionId: val })}
                                            >
                                                <SelectTrigger className="h-9 text-xs">
                                                    <SelectValue placeholder="Selecione" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {sessions.map((s) => (
                                                        <SelectItem key={s.id} value={s.sessionId}>
                                                            {s.name || s.sessionId}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                </div>

                                {/* 2. Categorias em Chips Interativos */}
                                <div className="space-y-3 rounded-xl border bg-card p-4">
                                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                                        2. Botões de Categoria (ex.: Manutenção, Reclamação...)
                                    </p>
                                    <div className="flex gap-2">
                                        <Input
                                            value={newCategoryInput}
                                            onChange={(e) => setNewCategoryInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    e.preventDefault();
                                                    addCategory();
                                                }
                                            }}
                                            placeholder="Digite uma categoria e pressione Enter..."
                                            className="h-9 text-xs"
                                        />
                                        <Button type="button" size="sm" variant="outline" onClick={addCategory} className="h-9 shrink-0 gap-1">
                                            <Plus className="h-3.5 w-3.5" />
                                            Adicionar
                                        </Button>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {formState.categories.length === 0 ? (
                                            <span className="text-xs text-muted-foreground">Nenhuma categoria (oculta a seção no formulário).</span>
                                        ) : (
                                            formState.categories.map((cat) => (
                                                <span
                                                    key={cat}
                                                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                                                >
                                                    {cat}
                                                    <button
                                                        type="button"
                                                        onClick={() => removeCategory(cat)}
                                                        className="rounded-full p-0.5 hover:bg-emerald-500/20"
                                                    >
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </span>
                                            ))
                                        )}
                                    </div>
                                </div>

                                {/* 3. Construtor Visual de Campos Personalizados */}
                                <div className="space-y-3 rounded-xl border bg-card p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                                                3. Campos Personalizados do Formulário
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">
                                                Nome, WhatsApp, Urgência e Descrição já vêm incluídos. Adicione quantos campos extras quiser:
                                            </p>
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => addCustomField()}
                                            className="h-8 gap-1 text-xs"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Novo Campo
                                        </Button>
                                    </div>

                                    {/* Atalhos de 1 clique */}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] text-muted-foreground">Atalhos:</span>
                                        {QUICK_FIELD_SUGGESTIONS.map((sug) => (
                                            <button
                                                key={sug.label}
                                                type="button"
                                                onClick={() => addCustomField(sug)}
                                                className="rounded-md border border-dashed border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground hover:border-emerald-500/50 hover:bg-emerald-500/10"
                                            >
                                                + {sug.label}
                                            </button>
                                        ))}
                                    </div>

                                    {formState.customFields.length === 0 ? (
                                        <div className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                                            Nenhum campo extra adicionado. Clique em <b>+ Novo Campo</b> ou em um dos atalhos acima.
                                        </div>
                                    ) : (
                                        <div className="space-y-2.5">
                                            {formState.customFields.map((field, idx) => (
                                                <div key={field.id} className="space-y-2 rounded-lg border bg-muted/20 p-3">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Input
                                                            value={field.label}
                                                            onChange={(e) => updateCustomField(idx, { label: e.target.value })}
                                                            placeholder="Nome do campo (ex.: Bloco / Apartamento)"
                                                            className="h-8 min-w-[180px] flex-1 bg-background text-xs font-medium"
                                                        />
                                                        <Select
                                                            value={field.type}
                                                            onValueChange={(v) =>
                                                                updateCustomField(idx, {
                                                                    type: v as CustomFieldType,
                                                                    ...(v === "select" && !field.options?.length ? { options: ["Opção 1", "Opção 2"] } : {}),
                                                                })
                                                            }
                                                        >
                                                            <SelectTrigger className="h-8 w-[140px] bg-background text-xs">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="text">Texto curto</SelectItem>
                                                                <SelectItem value="textarea">Texto longo</SelectItem>
                                                                <SelectItem value="number">Número</SelectItem>
                                                                <SelectItem value="date">Data</SelectItem>
                                                                <SelectItem value="select">Lista de opções</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                            <Switch
                                                                checked={field.required}
                                                                onCheckedChange={(checked) => updateCustomField(idx, { required: checked })}
                                                            />
                                                            Obrig.
                                                        </label>
                                                        <div className="flex items-center gap-0.5">
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-7 w-7"
                                                                disabled={idx === 0}
                                                                onClick={() => moveCustomField(idx, -1)}
                                                                title="Mover para cima"
                                                            >
                                                                <ArrowUp className="h-3.5 w-3.5" />
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-7 w-7"
                                                                disabled={idx === formState.customFields.length - 1}
                                                                onClick={() => moveCustomField(idx, 1)}
                                                                title="Mover para baixo"
                                                            >
                                                                <ArrowDown className="h-3.5 w-3.5" />
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-7 w-7 text-rose-500 hover:text-rose-600"
                                                                onClick={() => removeCustomField(idx)}
                                                                title="Remover campo"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        </div>
                                                    </div>

                                                    {field.type === "select" ? (
                                                        <Input
                                                            value={(field.options || []).join(", ")}
                                                            onChange={(e) =>
                                                                updateCustomField(idx, {
                                                                    options: e.target.value.split(",").map((s) => s.trim()),
                                                                })
                                                            }
                                                            placeholder="Opções da lista separadas por vírgula (ex.: Manhã, Tarde, Noite)"
                                                            className="h-8 bg-background text-xs"
                                                        />
                                                    ) : field.type !== "date" ? (
                                                        <Input
                                                            value={field.placeholder || ""}
                                                            onChange={(e) => updateCustomField(idx, { placeholder: e.target.value })}
                                                            placeholder="Texto de exemplo dentro do campo (opcional)"
                                                            className="h-8 bg-background text-xs"
                                                        />
                                                    ) : null}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* 4. Confirmação no WhatsApp */}
                                <div className="space-y-2 rounded-xl border bg-card p-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                                                4. Confirmação Automática no WhatsApp
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">
                                                Variáveis: {"{nome}"}, {"{categoria}"}, {"{extra}"} e {"{protocolo}"}
                                            </p>
                                        </div>
                                        <Switch
                                            checked={formState.sendWhatsappConfirm}
                                            onCheckedChange={(checked) =>
                                                setFormState({ ...formState, sendWhatsappConfirm: checked })
                                            }
                                        />
                                    </div>
                                    {formState.sendWhatsappConfirm && (
                                        <Textarea
                                            rows={2}
                                            className="text-xs"
                                            value={formState.confirmMessage}
                                            onChange={(e) => setFormState({ ...formState, confirmMessage: e.target.value })}
                                        />
                                    )}
                                </div>
                            </div>

                            {/* COLUNA DIREITA: PREVIEW AO VIVO EM MOLDURA DE CELULAR */}
                            <div className="hidden flex-col border-l bg-muted/30 p-5 lg:col-span-5 lg:flex">
                                <div className="mb-3 flex items-center justify-between">
                                    <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                        <Smartphone className="h-4 w-4 text-emerald-600" />
                                        Pré-visualização ao vivo (Celular)
                                    </span>
                                    <Badge variant="outline" className="text-[10px]">
                                        Tempo real
                                    </Badge>
                                </div>

                                <div className="mx-auto flex min-h-0 w-full max-w-[340px] flex-1 flex-col overflow-hidden rounded-[28px] border-[6px] border-slate-800 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                                    <div className="flex-1 overflow-y-auto">
                                        <div className="bg-[#0E8A4F] px-4 py-4 text-white">
                                            <h4 className="text-sm font-bold leading-snug">
                                                {formState.title || "Título do Formulário"}
                                            </h4>
                                            {formState.subtitle && (
                                                <p className="mt-1 text-[11px] text-white/90">{formState.subtitle}</p>
                                            )}
                                            {formState.locationLabel && (
                                                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-medium">
                                                    <MapPin className="h-3 w-3" />
                                                    {formState.locationLabel}
                                                </span>
                                            )}
                                        </div>

                                        <div className="space-y-3 p-4 text-left">
                                            {formState.categories.length > 0 && (
                                                <div className="space-y-1.5">
                                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                        Tipo / Categoria
                                                    </p>
                                                    <div className="flex flex-wrap gap-1">
                                                        {formState.categories.map((c, idx) => (
                                                            <span
                                                                key={c}
                                                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                                                    idx === 0
                                                                        ? "border-[#0E8A4F] bg-[#0E8A4F] text-white"
                                                                        : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                                                }`}
                                                            >
                                                                {c}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            <div className="grid grid-cols-2 gap-2">
                                                <div className="space-y-1">
                                                    <span className="text-[10px] font-medium text-muted-foreground">Seu Nome *</span>
                                                    <div className="h-7 rounded border bg-slate-50 px-2 text-[10px] leading-7 text-slate-400 dark:bg-slate-800">
                                                        Maria Silva
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-[10px] font-medium text-muted-foreground">WhatsApp *</span>
                                                    <div className="h-7 rounded border bg-slate-50 px-2 text-[10px] leading-7 text-slate-400 dark:bg-slate-800">
                                                        11 99999-8888
                                                    </div>
                                                </div>
                                            </div>

                                            {formState.customFields
                                                .filter((f) => f.label.trim())
                                                .map((f) => (
                                                    <div key={f.id} className="space-y-1">
                                                        <span className="text-[10px] font-medium text-muted-foreground">
                                                            {f.label} {f.required ? "*" : "(opcional)"}
                                                        </span>
                                                        <div
                                                            className={`rounded border bg-slate-50 px-2 text-[10px] text-slate-400 dark:bg-slate-800 ${
                                                                f.type === "textarea" ? "h-12 py-1.5" : "h-7 leading-7"
                                                            }`}
                                                        >
                                                            {f.type === "select"
                                                                ? (f.options?.filter(Boolean).join(" / ") || "Selecione...")
                                                                : f.type === "date"
                                                                ? "dd/mm/aaaa"
                                                                : f.placeholder || `Informe ${f.label.toLowerCase()}`}
                                                        </div>
                                                    </div>
                                                ))}

                                            <div className="space-y-1">
                                                <span className="text-[10px] font-medium text-muted-foreground">
                                                    Descrição da solicitação *
                                                </span>
                                                <div className="h-14 rounded border bg-slate-50 p-2 text-[10px] text-slate-400 dark:bg-slate-800">
                                                    Conte com detalhes...
                                                </div>
                                            </div>

                                            <div className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0E8A4F] text-xs font-semibold text-white">
                                                <Send className="h-3 w-3" />
                                                Enviar solicitação
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <DialogFooter className="shrink-0 border-t bg-card px-6 py-3">
                            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={saving} className="bg-[#0E8A4F] text-white hover:bg-[#0B7442]">
                                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {editingFormId ? "Salvar Alterações" : "Criar Formulário & QR Code"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
