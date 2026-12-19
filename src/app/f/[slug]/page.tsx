"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Loader2, MapPin, Send, AlertCircle, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface PublicCustomField {
    id: string;
    label: string;
    type: "text" | "textarea" | "number" | "date" | "select";
    required: boolean;
    placeholder?: string;
    options?: string[];
}

interface PublicFormData {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    locationLabel: string | null;
    extraFieldLabel: string | null;
    extraFieldRequired: boolean;
    customFields: PublicCustomField[];
    categories: string[];
    brand: {
        name: string | null;
        logoUrl: string | null;
        primaryColor: string;
    };
}

export default function PublicCrmFormPage() {
    const params = useParams<{ slug: string }>();
    const slug = params?.slug;

    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState<PublicFormData | null>(null);
    const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);

    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [category, setCategory] = useState("");
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const [urgency, setUrgency] = useState<"NORMAL" | "HIGH" | "URGENT">("NORMAL");
    const [description, setDescription] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [submitted, setSubmitted] = useState<{ protocol: string; whatsappSent: boolean } | null>(null);

    useEffect(() => {
        if (!slug) return;
        let cancelled = false;
        (async () => {
            setLoading(true);
            try {
                const res = await fetch(`/api/public/forms/${encodeURIComponent(slug)}`);
                const json = await res.json();
                if (!cancelled) {
                    if (res.ok && json.data) {
                        setForm(json.data);
                        if (json.data.categories?.length > 0) {
                            setCategory(json.data.categories[0]);
                        }
                    } else {
                        setNotFoundMsg(json.message || "Formulário não encontrado.");
                    }
                }
            } catch {
                if (!cancelled) setNotFoundMsg("Não foi possível carregar este formulário.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [slug]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!slug || !form) return;
        setErrorMsg(null);
        setSubmitting(true);
        try {
            const res = await fetch(`/api/public/forms/${encodeURIComponent(slug)}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name,
                    phone,
                    category: category || "Solicitação",
                    extraValue: Object.values(customValues)[0] || "",
                    customValues,
                    description,
                    urgency,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                throw new Error(json.message || "Não foi possível enviar sua solicitação.");
            }
            setSubmitted({
                protocol: json.data.protocol,
                whatsappSent: Boolean(json.data.whatsappSent),
            });
        } catch (err: any) {
            setErrorMsg(err?.message || "Erro ao enviar solicitação.");
        } finally {
            setSubmitting(false);
        }
    };

    const primaryColor = form?.brand?.primaryColor || "#0E8A4F";

    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Carregando formulário...
                </div>
            </div>
        );
    }

    if (notFoundMsg || !form) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
                <div className="w-full max-w-md rounded-2xl border bg-white p-8 text-center shadow-sm dark:bg-slate-900">
                    <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
                    <h1 className="mt-3 text-lg font-semibold">Formulário indisponível</h1>
                    <p className="mt-1.5 text-sm text-muted-foreground">{notFoundMsg}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 px-4 py-6 sm:py-10 dark:bg-slate-950">
            <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {/* Cabeçalho com White-Label */}
                <div
                    className="px-6 py-6 text-white"
                    style={{ backgroundColor: primaryColor }}
                >
                    {form.brand.logoUrl && (
                        <img
                            src={form.brand.logoUrl}
                            alt={form.brand.name || form.title}
                            className="mb-3 h-10 max-w-[180px] rounded bg-white/95 object-contain px-2 py-1"
                        />
                    )}
                    {form.brand.name && !form.brand.logoUrl && (
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/85">
                            {form.brand.name}
                        </p>
                    )}
                    <h1 className="text-xl font-bold leading-tight">{form.title}</h1>
                    {form.subtitle && (
                        <p className="mt-1.5 text-sm text-white/90">{form.subtitle}</p>
                    )}
                    {form.locationLabel && (
                        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-medium backdrop-blur-sm">
                            <MapPin className="h-3.5 w-3.5" />
                            {form.locationLabel}
                        </div>
                    )}
                </div>

                {submitted ? (
                    <div className="space-y-4 p-6 text-center sm:p-8">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                            <CheckCircle2 className="h-8 w-8" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-foreground">Solicitação enviada!</h2>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Seu registro já foi encaminhado para a equipe responsável.
                            </p>
                        </div>
                        <div className="rounded-xl border border-dashed border-emerald-500/40 bg-emerald-50/70 px-4 py-3 dark:bg-emerald-950/30">
                            <p className="text-xs text-muted-foreground">Número de Protocolo</p>
                            <p className="mt-0.5 font-mono text-lg font-bold tracking-wider text-emerald-700 dark:text-emerald-300">
                                {submitted.protocol}
                            </p>
                        </div>
                        {submitted.whatsappSent && (
                            <p className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                                <MessageSquare className="h-3.5 w-3.5" />
                                Enviamos uma confirmação para o seu WhatsApp.
                            </p>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            onClick={() => {
                                setSubmitted(null);
                                setDescription("");
                                setCustomValues({});
                            }}
                        >
                            Enviar nova solicitação
                        </Button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4 p-6">
                        {errorMsg && (
                            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{errorMsg}</span>
                            </div>
                        )}

                        {form.categories.length > 0 && (
                            <div className="space-y-2">
                                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    Tipo / Categoria
                                </Label>
                                <div className="flex flex-wrap gap-1.5">
                                    {form.categories.map((cat) => {
                                        const active = category === cat;
                                        return (
                                            <button
                                                key={cat}
                                                type="button"
                                                onClick={() => setCategory(cat)}
                                                style={active ? { backgroundColor: primaryColor, borderColor: primaryColor } : undefined}
                                                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                                                    active
                                                        ? "text-white"
                                                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                                }`}
                                            >
                                                {cat}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="pub-name">Seu Nome *</Label>
                                <Input
                                    id="pub-name"
                                    required
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Ex.: Maria Silva"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="pub-phone">WhatsApp (com DDD) *</Label>
                                <Input
                                    id="pub-phone"
                                    required
                                    type="tel"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    placeholder="Ex.: 11 99999-8888"
                                />
                            </div>
                        </div>

                        {(form.customFields || []).map((field) => (
                            <div key={field.id} className="space-y-1.5">
                                <Label htmlFor={`pub-cf-${field.id}`}>
                                    {field.label} {field.required ? "*" : "(opcional)"}
                                </Label>
                                {field.type === "textarea" ? (
                                    <Textarea
                                        id={`pub-cf-${field.id}`}
                                        required={field.required}
                                        rows={2}
                                        value={customValues[field.id] || ""}
                                        onChange={(e) => setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                                        placeholder={field.placeholder || `Informe ${field.label.toLowerCase()}`}
                                    />
                                ) : field.type === "select" ? (
                                    <select
                                        id={`pub-cf-${field.id}`}
                                        required={field.required}
                                        value={customValues[field.id] || ""}
                                        onChange={(e) => setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <option value="">Selecione...</option>
                                        {(field.options || []).map((opt) => (
                                            <option key={opt} value={opt}>
                                                {opt}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <Input
                                        id={`pub-cf-${field.id}`}
                                        type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                                        required={field.required}
                                        value={customValues[field.id] || ""}
                                        onChange={(e) => setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                                        placeholder={field.placeholder || `Informe ${field.label.toLowerCase()}`}
                                    />
                                )}
                            </div>
                        ))}

                        <div className="space-y-1.5">
                            <Label>Urgência</Label>
                            <div className="grid grid-cols-3 gap-2">
                                {(
                                    [
                                        { value: "NORMAL", label: "Normal" },
                                        { value: "HIGH", label: "Alta" },
                                        { value: "URGENT", label: "Urgente" },
                                    ] as const
                                ).map((opt) => (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => setUrgency(opt.value)}
                                        className={`rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                                            urgency === opt.value
                                                ? opt.value === "URGENT"
                                                    ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                                                    : opt.value === "HIGH"
                                                    ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                                    : "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="pub-desc">Descrição da solicitação *</Label>
                            <Textarea
                                id="pub-desc"
                                required
                                rows={4}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Conte com detalhes o que precisa ou o que aconteceu..."
                            />
                        </div>

                        <Button
                            type="submit"
                            disabled={submitting}
                            style={{ backgroundColor: primaryColor }}
                            className="h-11 w-full gap-2 text-sm font-semibold text-white hover:opacity-95"
                        >
                            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                            {submitting ? "Enviando..." : "Enviar solicitação"}
                        </Button>
                    </form>
                )}
            </div>
        </div>
    );
}
