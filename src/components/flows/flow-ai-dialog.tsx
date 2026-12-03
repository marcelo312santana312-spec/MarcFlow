"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
    ArrowLeft,
    CheckCircle2,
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { FormatAnalysisResult } from "@/modules/flows/ai-builder";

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

    const busy = analyzing || generating || savingKey;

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
            <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Wand2 className="h-5 w-5 text-violet-600" />
                        Criar Fluxo com IA (Google Gemini)
                    </DialogTitle>
                    <DialogDescription>
                        Escreva sua ideia, responda rapidamente como quer o formato no WhatsApp e a IA monta todos os blocos prontos.
                    </DialogDescription>
                </DialogHeader>

                {/* Status / Configuração da Chave Gemini */}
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
                                        Salva criptografada (AES-256-GCM). Aceita chaves do Google Cloud / Vertex Express (<code>AQ....</code>) e do Google AI Studio (<code>AIza...</code> em{" "}
                                        <a
                                            href="https://aistudio.google.com/apikey"
                                            target="_blank"
                                            rel="noreferrer"
                                            className="font-medium text-primary underline"
                                        >
                                            aistudio.google.com/apikey
                                        </a>
                                        ).
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Conteúdo do assistente */}
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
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
                                    placeholder="Ex.: Vou começar a fabricar gelinho e quero perguntar aos clientes quais sabores eles preferem, qual formato (100ml, gourmet, kit) e deixar um campo para sugerirem sabores novos..."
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
                </div>

                <DialogFooter className="gap-2">
                    {step === 2 ? (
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
