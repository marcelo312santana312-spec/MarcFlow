"use client";

import { useEffect, useState, use } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Cake, CheckCircle2, Gift, Loader2, Sparkles, Phone } from "lucide-react";

interface CelebrationQuestion {
    id: string;
    label: string;
    type: "text" | "select" | "multiselect";
    options?: string[];
    required?: boolean;
    placeholder?: string;
}

interface PublicFormData {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    daysBefore: number;
    themeColor: string;
    questions: CelebrationQuestion[];
}

const MONTHS = [
    { value: "1", label: "Janeiro" },
    { value: "2", label: "Fevereiro" },
    { value: "3", label: "Março" },
    { value: "4", label: "Abril" },
    { value: "5", label: "Maio" },
    { value: "6", label: "Junho" },
    { value: "7", label: "Julho" },
    { value: "8", label: "Agosto" },
    { value: "9", label: "Setembro" },
    { value: "10", label: "Outubro" },
    { value: "11", label: "Novembro" },
    { value: "12", label: "Dezembro" },
];

const OCCASIONS = [
    "Aniversário",
    "Aniversário de Casamento / Namoro",
    "Presente / Data Especial",
    "Formatura / Conquista",
];

export default function PublicCelebrationFormPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { slug } = use(params);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState<PublicFormData | null>(null);
    const [notFoundError, setNotFoundError] = useState<string | null>(null);

    const [customerName, setCustomerName] = useState("");
    const [whatsapp, setWhatsapp] = useState("");
    const [occasionLabel, setOccasionLabel] = useState("Aniversário");
    const [eventDay, setEventDay] = useState("15");
    const [eventMonth, setEventMonth] = useState("1");
    const [eventYear, setEventYear] = useState("");
    const [answers, setAnswers] = useState<Record<string, string | string[]>>({});

    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        fetch(`/api/forms/public/${encodeURIComponent(slug)}`)
            .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
            .then(({ ok, j }) => {
                if (!active) return;
                if (!ok || !j?.status) {
                    setNotFoundError(j?.message || "Formulário não encontrado.");
                } else {
                    setForm(j.data);
                }
            })
            .catch(() => {
                if (active) setNotFoundError("Não foi possível carregar o formulário.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [slug]);

    const toggleMultiOption = (qId: string, option: string) => {
        setAnswers((prev) => {
            const current = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
            const exists = current.includes(option);
            return {
                ...prev,
                [qId]: exists ? current.filter((item) => item !== option) : [...current, option],
            };
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitError(null);
        if (!form) return;

        for (const q of form.questions || []) {
            if (q.required) {
                const val = answers[q.id];
                const empty = Array.isArray(val) ? val.length === 0 : !String(val || "").trim();
                if (empty) {
                    setSubmitError(`Por favor, responda: "${q.label}"`);
                    return;
                }
            }
        }

        setSubmitting(true);
        try {
            const res = await fetch(`/api/forms/public/${encodeURIComponent(slug)}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    customerName: customerName.trim(),
                    whatsapp: whatsapp.trim(),
                    occasionLabel,
                    eventDay: Number(eventDay),
                    eventMonth: Number(eventMonth),
                    eventYear: eventYear.trim() ? Number(eventYear.trim()) : null,
                    answers,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                throw new Error(json.message || "Erro ao enviar cadastro.");
            }
            setSubmittedMessage(json.message);
        } catch (err: any) {
            setSubmitError(err.message || "Erro ao enviar cadastro.");
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 p-4">
                <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Carregando formulário...
                </div>
            </div>
        );
    }

    if (notFoundError || !form) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 p-4">
                <Card className="w-full max-w-md text-center">
                    <CardHeader>
                        <CardTitle>Formulário Indisponível</CardTitle>
                        <CardDescription>{notFoundError || "Link inválido ou expirado."}</CardDescription>
                    </CardHeader>
                </Card>
            </div>
        );
    }

    const accent = form.themeColor || "#10b981";

    if (submittedMessage) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-emerald-50/50 to-slate-100 p-4">
                <Card className="w-full max-w-lg border-t-4 shadow-lg" style={{ borderTopColor: accent }}>
                    <CardContent className="pt-10 pb-10 text-center space-y-4">
                        <div
                            className="mx-auto flex h-16 w-16 items-center justify-center rounded-full"
                            style={{ backgroundColor: `${accent}20`, color: accent }}
                        >
                            <CheckCircle2 className="h-9 w-9" />
                        </div>
                        <h1 className="text-2xl font-bold tracking-tight">Tudo pronto, {customerName.split(" ")[0]}!</h1>
                        <p className="text-muted-foreground max-w-md mx-auto leading-relaxed">
                            {submittedMessage}
                        </p>
                        <div className="pt-2">
                            <Badge variant="secondary" className="gap-1.5 px-3 py-1">
                                <Sparkles className="h-3.5 w-3.5" />
                                Selecionaremos os melhores itens em estoque para você
                            </Badge>
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 py-10 px-4">
            <div className="mx-auto max-w-xl">
                <Card className="border-t-4 shadow-xl" style={{ borderTopColor: accent }}>
                    <CardHeader className="space-y-2 pb-4">
                        <div className="flex items-center gap-2">
                            <span
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
                                style={{ backgroundColor: `${accent}20`, color: accent }}
                            >
                                <Cake className="h-5 w-5" />
                            </span>
                            <div>
                                <Badge variant="outline" className="mb-1 text-xs">
                                    <Gift className="h-3 w-3 mr-1" />
                                    Clube de Datas Especiais
                                </Badge>
                                <CardTitle className="text-xl sm:text-2xl">{form.title}</CardTitle>
                            </div>
                        </div>
                        {form.description && (
                            <CardDescription className="text-sm leading-relaxed">
                                {form.description}
                            </CardDescription>
                        )}
                    </CardHeader>

                    <CardContent>
                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-1.5">
                                <Label htmlFor="cust-name">Seu Nome Completo *</Label>
                                <Input
                                    id="cust-name"
                                    required
                                    placeholder="Ex: Maria Clara Oliveira"
                                    value={customerName}
                                    onChange={(e) => setCustomerName(e.target.value)}
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="cust-wa" className="flex items-center gap-1.5">
                                    <Phone className="h-3.5 w-3.5" />
                                    WhatsApp (com DDD) *
                                </Label>
                                <Input
                                    id="cust-wa"
                                    required
                                    type="tel"
                                    placeholder="Ex: (11) 99999-9999"
                                    value={whatsapp}
                                    onChange={(e) => setWhatsapp(e.target.value)}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Enviaremos sua surpresa e sugestões personalizadas {form.daysBefore} dias antes da data.
                                </p>
                            </div>

                            <div className="space-y-1.5">
                                <Label>Qual data estamos comemorando? *</Label>
                                <Select value={occasionLabel} onValueChange={setOccasionLabel}>
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {OCCASIONS.map((occ) => (
                                            <SelectItem key={occ} value={occ}>
                                                {occ}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid grid-cols-3 gap-3">
                                <div className="space-y-1.5">
                                    <Label>Dia *</Label>
                                    <Select value={eventDay} onValueChange={setEventDay}>
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                                                <SelectItem key={d} value={d}>
                                                    {d.padStart(2, "0")}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Mês *</Label>
                                    <Select value={eventMonth} onValueChange={setEventMonth}>
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {MONTHS.map((m) => (
                                                <SelectItem key={m.value} value={m.value}>
                                                    {m.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Ano (opcional)</Label>
                                    <Input
                                        type="number"
                                        min={1920}
                                        max={2100}
                                        placeholder="Ex: 1995"
                                        value={eventYear}
                                        onChange={(e) => setEventYear(e.target.value)}
                                    />
                                </div>
                            </div>

                            {(form.questions || []).length > 0 && (
                                <div className="space-y-4 pt-2 border-t">
                                    <div className="flex items-center gap-1.5 text-sm font-medium">
                                        <Sparkles className="h-4 w-4" style={{ color: accent }} />
                                        Suas preferências (para acertarmos na recomendação!)
                                    </div>
                                    {form.questions.map((q) => (
                                        <div key={q.id} className="space-y-1.5">
                                            <Label>
                                                {q.label} {q.required ? "*" : ""}
                                            </Label>
                                            {q.type === "text" && (
                                                <Textarea
                                                    rows={2}
                                                    required={q.required}
                                                    placeholder={q.placeholder || "Digite sua resposta..."}
                                                    value={typeof answers[q.id] === "string" ? (answers[q.id] as string) : ""}
                                                    onChange={(e) =>
                                                        setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                                                    }
                                                />
                                            )}
                                            {q.type === "select" && (
                                                <Select
                                                    value={typeof answers[q.id] === "string" ? (answers[q.id] as string) : ""}
                                                    onValueChange={(val) =>
                                                        setAnswers((prev) => ({ ...prev, [q.id]: val }))
                                                    }
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Selecione uma opção..." />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {(q.options || []).map((opt) => (
                                                            <SelectItem key={opt} value={opt}>
                                                                {opt}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                            {q.type === "multiselect" && (
                                                <div className="flex flex-wrap gap-2 pt-1">
                                                    {(q.options || []).map((opt) => {
                                                        const selected = Array.isArray(answers[q.id])
                                                            ? (answers[q.id] as string[]).includes(opt)
                                                            : false;
                                                        return (
                                                            <button
                                                                key={opt}
                                                                type="button"
                                                                onClick={() => toggleMultiOption(q.id, opt)}
                                                                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                                                    selected
                                                                        ? "text-white border-transparent"
                                                                        : "bg-background hover:bg-muted"
                                                                }`}
                                                                style={selected ? { backgroundColor: accent } : undefined}
                                                            >
                                                                {opt}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {submitError && (
                                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                                    {submitError}
                                </div>
                            )}

                            <Button
                                type="submit"
                                className="w-full h-11 text-base font-semibold text-white"
                                style={{ backgroundColor: accent }}
                                disabled={submitting}
                            >
                                {submitting ? (
                                    <>
                                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                        Salvando cadastro...
                                    </>
                                ) : (
                                    "Confirmar Data Especial"
                                )}
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
