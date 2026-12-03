"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    ClipboardPaste,
    KeyRound,
    Loader2,
    Sparkles,
    Wand2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { FormatAnalysisResult } from "@/modules/flows/ai-builder";
import { parseSurveyTextToBlueprint } from "@/modules/flows/text-parser";

const PROMPT_EXAMPLES = [
    {
        label: "Fábrica de Gelinho",
        text: "Vou começar a fabricar gelinhos artesanais e quero enviar uma pesquisa no WhatsApp perguntando aos clientes quais sabores eles preferem, qual formato/tamanho comprariam e se têm sugestão de novos sabores.",
    },
    {
        label: "Orçamento de Serviço",
        text: "Quero um fluxo de triagem para clientes que chamam pedindo orçamento: perguntar qual serviço procuram, urgência/prazo e cidade/bairro antes de passar para a equipe.",
    },
    {
        label: "Pesquisa de Satisfação",
        text: "Quero um fluxo curto de pós-venda para perguntar a nota de atendimento do cliente, o que ele mais gostou e se tem alguma sugestão de melhoria.",
    },
];

const GELINHO_PASTE_EXAMPLE = `2. Qual tipo de gelinho você prefere?
( ) Cremoso, feito com leite e bastante recheio
( ) Frutado, mais refrescante
( ) Com pedaços de frutas ou chocolate
( ) Recheado, com uma surpresa no meio
( ) Gosto de todos!

3. Qual tamanho você prefere comprar?
( ) Pequeno — para experimentar
( ) Médio — tamanho tradicional
( ) Grande — para aproveitar mais
( ) Não tenho preferência

4. Quanto você pagaria por um gelinho gourmet de boa qualidade?
( ) R$ 3,00 a R$ 4,00
( ) R$ 5,00 a R$ 6,00
( ) R$ 7,00 a R$ 8,00
( ) Mais de R$ 8,00, dependendo do sabor e dos ingredientes

5. O que mais importa para você na hora de comprar um gelinho gourmet?
( ) Sabor e qualidade
( ) Preço acessível
( ) Bastante recheio e cremosidade
( ) Ingredientes de qualidade
( ) Tamanho e quantidade
( ) Variedade de sabores`;

export function AiFlowDialog({
    open,
    onOpenChange,
    sessionId,
}: {
    open: boolean;
    onOpenChange: (o: boolean) => void;
    sessionId: string;
}) {
    const router = useRouter();
    const [tab, setTab] = useState<"paste" | "gemini">("paste");

    // Estado da aba "Colar Perguntas"
    const [pasteName, setPasteName] = useState("");
    const [pasteMode, setPasteMode] = useState<"poll" | "number" | "list">("poll");
    const [pasteButtonText, setPasteButtonText] = useState("Ver opções");
    const [pasteText, setPasteText] = useState("");
    const [pasteWelcome, setPasteWelcome] = useState("");
    const [pasteClosing, setPasteClosing] = useState("");
    const [pasteAutoPublish, setPasteAutoPublish] = useState(true);
    const [pasteMultiIndices, setPasteMultiIndices] = useState<number[]>([]);
    const [importingText, setImportingText] = useState(false);

    // Estado da aba "Gemini API"
    const [checkingKey, setCheckingKey] = useState(true);
    const [hasKey, setHasKey] = useState(false);
    const [showKeyForm, setShowKeyForm] = useState(false);
    const [apiKeyInput, setApiKeyInput] = useState("");
    const [savingKey, setSavingKey] = useState(false);
    const [step, setStep] = useState<1 | 2>(1);
    const [prompt, setPrompt] = useState("");
    const [analyzing, setAnalyzing] = useState(false);
    const [analysis, setAnalysis] = useState<FormatAnalysisResult | null>(null);
    const [flowName, setFlowName] = useState("");
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [autoPublish, setAutoPublish] = useState(true);
    const [generating, setGenerating] = useState(false);

    useEffect(() => {
        if (!open || !sessionId) return;
        let alive = true;
        setCheckingKey(true);
        fetch(`/api/flows/${sessionId}/ai-generate`)
            .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
            .then(({ ok, j }) => {
                if (!alive) return;
                setCheckingKey(false);
                const configured = Boolean(ok && j.data?.hasKey);
                setHasKey(configured);
                setShowKeyForm(!configured);
            })
            .catch(() => {
                if (!alive) return;
                setCheckingKey(false);
                setHasKey(false);
                setShowKeyForm(true);
            });
        return () => {
            alive = false;
        };
    }, [open, sessionId]);

    const parsedPreview = useMemo(() => {
        if (!pasteText.trim()) return null;
        return parseSurveyTextToBlueprint(pasteText, {
            flowName: pasteName,
            mode: pasteMode,
            buttonText: pasteButtonText,
            welcomeMessage: pasteWelcome,
            closingMessage: pasteClosing,
            multiIndices: pasteMultiIndices,
        });
    }, [pasteText, pasteName, pasteMode, pasteButtonText, pasteWelcome, pasteClosing, pasteMultiIndices]);

    const toggleMultiQuestion = (idx: number) => {
        setPasteMultiIndices((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]));
    };

    const handleImportText = async () => {
        if (!parsedPreview || parsedPreview.blueprint.steps.length === 0) {
            return toast.error("Cole um texto com perguntas (ex.: 1. Qual...? e opções abaixo).");
        }
        setImportingText(true);
        try {
            const res = await fetch(`/api/flows/${sessionId}/ai-generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "import-text",
                    rawText: pasteText,
                    flowName: pasteName.trim() || undefined,
                    mode: pasteMode,
                    buttonText: pasteMode === "list" ? pasteButtonText.trim() || "Ver opções" : undefined,
                    welcomeMessage: pasteWelcome.trim() || undefined,
                    closingMessage: pasteClosing.trim() || undefined,
                    autoPublish: pasteAutoPublish,
                    multiIndices: pasteMode === "list" ? [] : pasteMultiIndices,
                }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.data?.id) {
                toast.error(json.message || "Falha ao criar fluxo a partir do texto");
                setImportingText(false);
                return;
            }
            toast.success(json.message || "Fluxo criado com sucesso!");
            onOpenChange(false);
            router.push(`/dashboard/flows/${json.data.id}`);
        } catch {
            toast.error("Erro ao formatar e criar o fluxo");
            setImportingText(false);
        }
    };

    const saveKey = async () => {
        if (apiKeyInput.trim().length < 10) {
            return toast.error("Cole uma chave válida da API do Google Gemini");
        }
        setSavingKey(true);
        try {
            const res = await fetch(`/api/flows/${sessionId}/ai-generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "save-key", apiKey: apiKeyInput.trim() }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                toast.error(json.message || "Falha ao salvar chave");
                return;
            }
            toast.success("Chave Google Gemini salva!");
            setHasKey(true);
            setShowKeyForm(false);
            setApiKeyInput("");
        } finally {
            setSavingKey(false);
        }
    };

    const analyzePrompt = async () => {
        if (!hasKey) {
            setShowKeyForm(true);
            return toast.error("Configure sua chave do Google Gemini primeiro.");
        }
        if (prompt.trim().length < 8) {
            return toast.error("Descreva o que você deseja no fluxo (mínimo 8 caracteres).");
        }

        setAnalyzing(true);
        try {
            const res = await fetch(`/api/flows/${sessionId}/ai-generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "analyze", prompt: prompt.trim() }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.data) {
                toast.error(json.message || "Falha ao consultar o Google Gemini");
                return;
            }
            const resData = json.data as FormatAnalysisResult;
            setAnalysis(resData);
            setFlowName(resData.suggestedName || "Fluxo criado com IA");
            const defaults: Record<string, string> = {};
            for (const q of resData.questions) {
                defaults[q.id] = q.recommended || q.options[0] || "";
            }
            setAnswers(defaults);
            setStep(2);
        } catch {
            toast.error("Erro de comunicação ao analisar o texto");
        } finally {
            setAnalyzing(false);
        }
    };

    const generateFlow = async () => {
        if (!analysis) return;
        setGenerating(true);
        try {
            const payloadAnswers = analysis.questions.map((q) => ({
                question: q.question,
                answer: (answers[q.id] || q.recommended || "").trim(),
            }));

            const res = await fetch(`/api/flows/${sessionId}/ai-generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "generate",
                    prompt: prompt.trim(),
                    flowName: flowName.trim() || analysis.suggestedName,
                    autoPublish,
                    answers: payloadAnswers,
                }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.data?.id) {
                toast.error(json.message || "Falha ao gerar fluxo com IA");
                setGenerating(false);
                return;
            }
            toast.success("Fluxo criado pela IA do Google Gemini!");
            onOpenChange(false);
            router.push(`/dashboard/flows/${json.data.id}`);
        } catch {
            toast.error("Erro ao gerar fluxo");
            setGenerating(false);
        }
    };

    const busy = analyzing || generating || savingKey || importingText;
    const detectedCount = parsedPreview?.blueprint.steps.length ?? 0;

    return (
        <Dialog
            open={open}
            onOpenChange={(o) => {
                if (busy) return;
                if (!o) {
                    setStep(1);
                    setAnalysis(null);
                }
                onOpenChange(o);
            }}
        >
            <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Wand2 className="h-5 w-5 text-violet-600" />
                        Criar Fluxo por Texto ou IA
                    </DialogTitle>
                    <DialogDescription>
                        Cole um roteiro de perguntas prontas (do ChatGPT, Gemini Web ou rascunho) para montar tudo na hora, ou gere do zero pela API do Google Gemini.
                    </DialogDescription>
                </DialogHeader>

                <Tabs value={tab} onValueChange={(v) => setTab(v as "paste" | "gemini")} className="flex min-h-0 flex-1 flex-col">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="paste" className="gap-1.5">
                            <ClipboardPaste className="h-4 w-4" />
                            Colar Perguntas (Instantâneo)
                        </TabsTrigger>
                        <TabsTrigger value="gemini" className="gap-1.5">
                            <Sparkles className="h-4 w-4" />
                            Gerar do Zero (Gemini API)
                        </TabsTrigger>
                    </TabsList>

                    {/* ABA 1: COLAR PERGUNTAS PRONTAS */}
                    <TabsContent value="paste" className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium">Nome do fluxo</Label>
                                <Input
                                    value={pasteName}
                                    onChange={(e) => setPasteName(e.target.value)}
                                    placeholder="Ex.: Pesquisa Gelinho Gourmet"
                                    className="h-9"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium">Formato das opções no WhatsApp</Label>
                                <Select value={pasteMode} onValueChange={(v) => setPasteMode(v as "poll" | "number" | "list")}>
                                    <SelectTrigger className="h-9">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="poll">Enquete clicável (até 12 opções, texto completo)</SelectItem>
                                        <SelectItem value="number">Lista numerada (1, 2, 3...)</SelectItem>
                                        <SelectItem value="list">Lista suspensa (&quot;Ver opções&quot;, títulos curtos)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {pasteMode === "list" && (
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium">Texto do botão da lista suspensa</Label>
                                <Input
                                    value={pasteButtonText}
                                    onChange={(e) => setPasteButtonText(e.target.value)}
                                    maxLength={20}
                                    placeholder="Ver opções"
                                    className="h-9"
                                />
                            </div>
                        )}

                        <div className="grid gap-3 md:grid-cols-[1.2fr_1fr]">
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label className="text-xs font-medium">Cole aqui o texto com as perguntas e opções</Label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPasteText(GELINHO_PASTE_EXAMPLE);
                                            if (!pasteName) setPasteName("Pesquisa Gelinho Gourmet");
                                        }}
                                        className="text-[11px] font-medium text-primary hover:underline"
                                    >
                                        Preencher exemplo
                                    </button>
                                </div>
                                <Textarea
                                    rows={11}
                                    value={pasteText}
                                    onChange={(e) => setPasteText(e.target.value)}
                                    placeholder={`2. Qual tipo de gelinho você prefere?\n( ) Cremoso, feito com leite\n( ) Frutado, mais refrescante\n\n3. Qual tamanho prefere?\n( ) Pequeno\n( ) Médio`}
                                    className="min-h-[240px] text-xs leading-relaxed"
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    Aceita perguntas numeradas (<code>1.</code>, <code>2.</code>) ou terminadas em <code>?</code>, e opções com <code>( )</code>, <code>-</code>, <code>•</code> ou <code>a)</code>. Perguntas sem opções viram resposta aberta automática.
                                </p>
                            </div>

                            {/* Prévia ao vivo */}
                            <div className="flex flex-col rounded-lg border bg-muted/20 p-3">
                                <div className="mb-2 flex items-center justify-between">
                                    <span className="text-xs font-semibold">Prévia automática do fluxo</span>
                                    <Badge variant={detectedCount > 0 ? "secondary" : "outline"} className="text-[10px]">
                                        {detectedCount} pergunta(s)
                                    </Badge>
                                </div>

                                <div className="max-h-[240px] flex-1 space-y-2 overflow-y-auto pr-1">
                                    {!parsedPreview || detectedCount === 0 ? (
                                        <p className="py-10 text-center text-xs text-muted-foreground">
                                            Cole suas perguntas ao lado para ver como os blocos do WhatsApp serão montados.
                                        </p>
                                    ) : (
                                        parsedPreview.blueprint.steps.map((s, idx) => (
                                            <div key={idx} className="rounded-md border bg-card p-2 text-xs">
                                                <div className="flex items-center justify-between gap-1.5">
                                                    <span className="font-semibold text-foreground">
                                                        {idx + 1}. {s.kind === "menu" ? s.question : s.kind === "input" ? s.question : s.blockName}
                                                    </span>
                                                    <div className="flex shrink-0 items-center gap-1.5">
                                                        {s.kind === "menu" && pasteMode !== "list" && (
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleMultiQuestion(idx)}
                                                                title="Permitir escolher 2 ou mais opções nesta pergunta"
                                                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                                                                    pasteMultiIndices.includes(idx)
                                                                        ? "border-primary bg-primary text-primary-foreground"
                                                                        : "text-muted-foreground hover:bg-muted"
                                                                }`}
                                                            >
                                                                {pasteMultiIndices.includes(idx) ? "Múltipla ✓" : "1 escolha"}
                                                            </button>
                                                        )}
                                                        <Badge variant="outline" className="shrink-0 text-[10px]">
                                                            {s.kind === "menu"
                                                                ? `${s.options.length} opções`
                                                                : s.kind === "input"
                                                                ? "Texto aberto"
                                                                : "Mensagem"}
                                                        </Badge>
                                                    </div>
                                                </div>
                                                {s.kind === "menu" && (
                                                    <ul className="mt-1 space-y-0.5 pl-2 text-[11px] text-muted-foreground">
                                                        {s.options.slice(0, 12).map((opt, oi) => (
                                                            <li key={oi} className="truncate">
                                                                • {opt}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                        ))
                                    )}
                                </div>

                                {parsedPreview && parsedPreview.warnings.length > 0 && (
                                    <div className="mt-2 space-y-1 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-700 dark:text-amber-300">
                                        {parsedPreview.warnings.map((w, wi) => (
                                            <p key={wi} className="flex items-start gap-1">
                                                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                                                {w}
                                            </p>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label className="text-[11px] text-muted-foreground">Mensagem de boas-vindas (opcional)</Label>
                                <Input
                                    value={pasteWelcome}
                                    onChange={(e) => setPasteWelcome(e.target.value)}
                                    placeholder="Oi, {primeiro-nome}! 👋 Preparamos algumas perguntas..."
                                    className="h-8 text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-[11px] text-muted-foreground">Mensagem final de agradecimento (opcional)</Label>
                                <Input
                                    value={pasteClosing}
                                    onChange={(e) => setPasteClosing(e.target.value)}
                                    placeholder="Muito obrigado pelas suas respostas, {primeiro-nome}!"
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>

                        <label className="flex cursor-pointer items-center justify-between rounded-lg border p-2.5 text-xs">
                            <div>
                                <p className="font-medium">Publicar fluxo automaticamente após criar</p>
                                <p className="text-[11px] text-muted-foreground">
                                    Já deixa pronto para abrir o editor e clicar em <b>Disparar</b> para seus contatos.
                                </p>
                            </div>
                            <Switch checked={pasteAutoPublish} onCheckedChange={setPasteAutoPublish} />
                        </label>
                    </TabsContent>

                    {/* ABA 2: GERAR DO ZERO VIA GEMINI API */}
                    <TabsContent value="gemini" className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
                        <div className="rounded-xl border bg-muted/30 p-3 text-xs">
                            {checkingKey ? (
                                <div className="flex items-center gap-2 text-muted-foreground">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Verificando conexão com Google Gemini...
                                </div>
                            ) : (
                                <div className="space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            {hasKey ? (
                                                <>
                                                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                                        Google Gemini conectado
                                                    </span>
                                                </>
                                            ) : (
                                                <>
                                                    <KeyRound className="h-4 w-4 text-amber-600" />
                                                    <span className="font-medium text-amber-700 dark:text-amber-400">
                                                        Chave do Google Gemini necessária
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setShowKeyForm((v) => !v)}
                                            className="font-medium text-primary hover:underline"
                                        >
                                            {showKeyForm ? "Ocultar" : hasKey ? "Alterar chave" : "Configurar chave"}
                                        </button>
                                    </div>

                                    {showKeyForm && (
                                        <div className="space-y-2 border-t pt-2">
                                            <div className="flex flex-col gap-2 sm:flex-row">
                                                <Input
                                                    type="password"
                                                    value={apiKeyInput}
                                                    onChange={(e) => setApiKeyInput(e.target.value)}
                                                    placeholder="Cole sua chave Gemini (ex: AQ.... ou AIza...)"
                                                    className="h-9 flex-1 font-mono text-xs"
                                                />
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    onClick={saveKey}
                                                    disabled={savingKey || apiKeyInput.trim().length < 10}
                                                >
                                                    {savingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Salvar chave"}
                                                </Button>
                                            </div>
                                            <p className="text-[11px] text-muted-foreground">
                                                Salva criptografada (AES-256-GCM). Requer créditos/faturamento ativos no Google AI Studio (<code>aistudio.google.com/apikey</code>).
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {step === 1 ? (
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-sm font-medium">
                                        1. O que você quer perguntar ou automatizar no WhatsApp?
                                    </Label>
                                    <Textarea
                                        rows={5}
                                        value={prompt}
                                        onChange={(e) => setPrompt(e.target.value)}
                                        placeholder="Ex.: Vou começar a fabricar gelinho e quero perguntar aos clientes quais sabores eles preferem..."
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <span className="text-[11px] font-medium text-muted-foreground">
                                        Exemplos prontos (clique para preencher):
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {PROMPT_EXAMPLES.map((ex) => (
                                            <button
                                                key={ex.label}
                                                type="button"
                                                onClick={() => setPrompt(ex.text)}
                                                className="rounded-full border px-2.5 py-1 text-[11px] hover:border-primary hover:bg-primary/5"
                                            >
                                                {ex.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            analysis && (
                                <div className="space-y-4">
                                    {analysis.summary && (
                                        <div className="rounded-lg border border-violet-500/30 bg-violet-500/5 p-3 text-xs">
                                            <span className="font-semibold text-violet-700 dark:text-violet-300">Entendimento da IA: </span>
                                            {analysis.summary}
                                        </div>
                                    )}

                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-medium">Nome do fluxo</Label>
                                        <Input
                                            value={flowName}
                                            onChange={(e) => setFlowName(e.target.value)}
                                            className="h-9"
                                        />
                                    </div>

                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                                2. Escolha o formato das perguntas
                                            </Label>
                                            <Badge variant="outline" className="text-[10px]">
                                                {analysis.questions.length} pergunta(s)
                                            </Badge>
                                        </div>

                                        {analysis.questions.map((q, idx) => {
                                            const current = answers[q.id] ?? "";
                                            return (
                                                <div key={q.id} className="space-y-2 rounded-lg border p-3">
                                                    <p className="text-sm font-medium">
                                                        {idx + 1}. {q.question}
                                                    </p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {q.options.map((opt) => {
                                                            const active = current === opt;
                                                            return (
                                                                <button
                                                                    key={opt}
                                                                    type="button"
                                                                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                                                    className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                                                                        active
                                                                            ? "border-primary bg-primary text-primary-foreground"
                                                                            : "hover:bg-muted"
                                                                    }`}
                                                                >
                                                                    {opt}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                    {q.allowCustom && (
                                                        <Input
                                                            value={current}
                                                            onChange={(e) =>
                                                                setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                                                            }
                                                            placeholder="Ou escreva sua preferência personalizada..."
                                                            className="h-8 text-xs"
                                                        />
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>

                                    <label className="flex cursor-pointer items-center justify-between rounded-lg border p-3 text-xs">
                                        <div>
                                            <p className="font-medium">Publicar fluxo automaticamente após criar</p>
                                            <p className="text-[11px] text-muted-foreground">
                                                Já deixa o fluxo pronto para você clicar em <b>Disparar</b> no editor.
                                            </p>
                                        </div>
                                        <Switch checked={autoPublish} onCheckedChange={setAutoPublish} />
                                    </label>
                                </div>
                            )
                        )}
                    </TabsContent>
                </Tabs>

                <DialogFooter className="gap-2 pt-2">
                    {tab === "paste" ? (
                        <>
                            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                                Cancelar
                            </Button>
                            <Button onClick={handleImportText} disabled={busy || detectedCount === 0}>
                                {importingText ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardPaste className="h-4 w-4" />}
                                {importingText ? "Criando fluxo..." : `Formatar e criar fluxo (${detectedCount})`}
                            </Button>
                        </>
                    ) : step === 2 ? (
                        <>
                            <Button variant="outline" onClick={() => setStep(1)} disabled={busy}>
                                <ArrowLeft className="h-4 w-4" /> Voltar ao texto
                            </Button>
                            <Button onClick={generateFlow} disabled={busy}>
                                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                                {generating ? "Gerando blocos com Gemini..." : "Gerar fluxo completo"}
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                                Cancelar
                            </Button>
                            <Button onClick={analyzePrompt} disabled={busy || !hasKey || prompt.trim().length < 8}>
                                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                                {analyzing ? "Analisando com Gemini..." : "Analisar e definir formato"}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
