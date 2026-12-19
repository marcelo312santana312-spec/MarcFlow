"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
    Copy,
    Download,
    ExternalLink,
    Loader2,
    MapPin,
    Pencil,
    Plus,
    QrCode,
    Trash2,
    MessageSquare,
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

export function CrmPublicFormsTab({ pipelines, sessions, isStaff }: Props) {
    const [forms, setForms] = useState<CrmPublicFormRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [qrImages, setQrImages] = useState<Record<string, string>>({});
    const [modalOpen, setModalOpen] = useState(false);
    const [editingFormId, setEditingFormId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const [formState, setFormState] = useState({
        title: "Solicitações & Reclamações do Condomínio",
        subtitle: "Escaneie o QR Code, registre sua solicitação e acompanhe pelo WhatsApp.",
        locationLabel: "Elevador / Áreas Comuns",
        pipelineId: pipelines[0]?.id || "",
        stageId: pipelines[0]?.stages?.[0]?.id || "",
        sessionId: sessions[0]?.sessionId || "",
        extraFieldLabel: "Bloco / Apartamento",
        extraFieldRequired: true,
        categoriesText: "Manutenção, Reclamação, Sugestão, Encomenda / Portaria, Reserva de Área Comum",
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
        const defaultPipeline = pipelines[0];
        setFormState({
            title: "Solicitações & Reclamações do Condomínio",
            subtitle: "Escaneie o QR Code, registre sua solicitação e acompanhe pelo WhatsApp.",
            locationLabel: "Elevador / Áreas Comuns",
            pipelineId: defaultPipeline?.id || "",
            stageId: defaultPipeline?.stages?.[0]?.id || "",
            sessionId: sessions[0]?.sessionId || "",
            extraFieldLabel: "Bloco / Apartamento",
            extraFieldRequired: true,
            categoriesText: "Manutenção, Reclamação, Sugestão, Encomenda / Portaria, Reserva de Área Comum",
            defaultPriority: "NORMAL",
            sendWhatsappConfirm: true,
            confirmMessage:
                "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) referente a *{extra}* — Protocolo *{protocolo}*. Nossa administração já está cuidando disso!",
        });
        setModalOpen(true);
    };

    const openEditModal = (row: CrmPublicFormRow) => {
        setEditingFormId(row.id);
        setFormState({
            title: row.title,
            subtitle: row.subtitle || "",
            locationLabel: row.locationLabel || "",
            pipelineId: row.pipeline?.id || pipelines[0]?.id || "",
            stageId: row.stage?.id || "",
            sessionId: row.session?.sessionId || sessions[0]?.sessionId || "",
            extraFieldLabel: row.extraFieldLabel || "",
            extraFieldRequired: Boolean(row.extraFieldRequired),
            categoriesText: Array.isArray(row.categoriesJson) ? row.categoriesJson.join(", ") : "",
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
                extraFieldLabel: "Bloco / Apartamento",
                extraFieldRequired: true,
                categoriesText: "Manutenção, Reclamação, Sugestão, Encomenda / Portaria, Reserva de Área Comum",
                confirmMessage:
                    "Olá {nome}! ✅ Recebemos sua solicitação ({categoria}) referente a *{extra}* — Protocolo *{protocolo}*. Nossa administração já está analisando!",
            }));
        } else {
            setFormState((prev) => ({
                ...prev,
                title: "Solicite seu Orçamento Rápido",
                subtitle: "Preencha em 15 segundos e receba nossa proposta direto no seu WhatsApp.",
                locationLabel: "Balcão / Instagram",
                extraFieldLabel: "Bairro / Cidade",
                extraFieldRequired: false,
                categoriesText: "Orçamento, Dúvida Técnica, Entrega / Frete, Pós-venda",
                confirmMessage:
                    "Olá {nome}! ✅ Recebemos seu pedido ({categoria}) — Protocolo *{protocolo}*. Um consultor já está preparando seu retorno por aqui!",
            }));
        }
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formState.pipelineId || !formState.stageId || !formState.sessionId) {
            toast.error("Selecione o Funil, Etapa e Sessão WhatsApp.");
            return;
        }
        setSaving(true);
        try {
            const categories = formState.categoriesText
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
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
                    extraFieldLabel: formState.extraFieldLabel.trim() || null,
                    extraFieldRequired: formState.extraFieldRequired,
                    categories,
                    defaultPriority: formState.defaultPriority,
                    sendWhatsappConfirm: formState.sendWhatsappConfirm,
                    confirmMessage: formState.confirmMessage,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Erro ao salvar formulário");
            toast.success(editingFormId ? "Formulário atualizado! O mesmo QR Code continua funcionando." : "Formulário e QR Code criados!");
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

            // Fundo branco com borda elegante
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Faixa superior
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

            // QR Code centralizado
            ctx.drawImage(qrCanvas, (canvas.width - 640) / 2, 260, 640, 640);

            // Instrução de rodapé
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

            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <QrCode className="h-5 w-5 text-[#0E8A4F]" />
                            {editingFormId ? "Editar Formulário Público" : "Novo Formulário Público + QR Code"}
                        </DialogTitle>
                        <DialogDescription>
                            {editingFormId
                                ? "Alterações são aplicadas na hora mantendo o mesmo link e o mesmo QR Code já impresso."
                                : "Cada envio feito pelo celular cai automaticamente como um card no seu CRM."}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("condominio")}>
                            🏢 Modelo Condomínio (Portaria / Áreas Comuns)
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("orcamento")}>
                            🏗️ Modelo Orçamento / Captação de Leads
                        </Button>
                    </div>

                    <form onSubmit={handleCreate} className="space-y-3.5">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label>Título do Formulário *</Label>
                                <Input
                                    required
                                    value={formState.title}
                                    onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                                    placeholder="Ex.: Solicitações do Condomínio"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Local do QR Code (opcional)</Label>
                                <Input
                                    value={formState.locationLabel}
                                    onChange={(e) => setFormState({ ...formState, locationLabel: e.target.value })}
                                    placeholder="Ex.: Elevador Torre A, Garagem..."
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Subtítulo / Instrução</Label>
                            <Input
                                value={formState.subtitle}
                                onChange={(e) => setFormState({ ...formState, subtitle: e.target.value })}
                            />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5">
                                <Label>Funil de Destino *</Label>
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
                                    <SelectTrigger>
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
                                <Label>Coluna / Etapa *</Label>
                                <Select
                                    value={formState.stageId}
                                    onValueChange={(val) => setFormState({ ...formState, stageId: val })}
                                >
                                    <SelectTrigger>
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
                                <Label>Sessão WhatsApp *</Label>
                                <Select
                                    value={formState.sessionId}
                                    onValueChange={(val) => setFormState({ ...formState, sessionId: val })}
                                >
                                    <SelectTrigger>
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

                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label>Campo Extra (ex.: Bloco / Apto, Placa, Bairro)</Label>
                                <Input
                                    value={formState.extraFieldLabel}
                                    onChange={(e) => setFormState({ ...formState, extraFieldLabel: e.target.value })}
                                    placeholder="Deixe vazio para ocultar"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Categorias (separadas por vírgula)</Label>
                                <Input
                                    value={formState.categoriesText}
                                    onChange={(e) => setFormState({ ...formState, categoriesText: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="space-y-2 rounded-lg border p-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <p className="text-xs font-semibold">Enviar confirmação automática no WhatsApp</p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Use {"{nome}"}, {"{categoria}"}, {"{extra}"} e {"{protocolo}"}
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

                        <DialogFooter>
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
