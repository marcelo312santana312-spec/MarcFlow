"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
    Sparkles,
    Link2,
    Upload,
    X,
    Loader2,
    Wand2,
    Rocket,
    Download,
    Send,
    Palette,
    CheckCircle2,
    AlertCircle,
    Film,
    Layers,
    Compass,
} from "lucide-react";
import type {
    ViralVideoBrandConfig,
    ViralVideoDurationTarget,
    ViralVideoJobState,
    ViralVideoMode,
    ViralVideoQuality,
    ViralVideoScript,
} from "@/modules/viral-video/types";

interface StudioMediaItem {
    id: string;
    type: "image" | "video";
    prompt: string;
    caption?: string;
    model: string;
    aspectRatio: string;
    filename: string;
    url: string;
    localPath: string;
    createdAt: string;
}

interface LibraryOption {
    id: string;
    name: string;
}

const ACCENT_PRESETS = ["#10b981", "#f5b935", "#ff4757", "#3b82f6", "#8b5cf6", "#ec4899"];

export function ViralVideoStudio({
    sessionId,
    onVideoCreated,
    onSendWhatsapp,
}: {
    sessionId: string | null;
    onVideoCreated?: (item: StudioMediaItem) => void;
    onSendWhatsapp?: (item: StudioMediaItem) => void;
}) {
    const [mode, setMode] = useState<ViralVideoMode>("infinite-canvas");
    const [durationTarget, setDurationTarget] = useState<ViralVideoDurationTarget>(35);
    const [quality, setQuality] = useState<ViralVideoQuality>("720p");
    const [voiceId, setVoiceId] = useState("puck");

    const [productUrl, setProductUrl] = useState("");
    const [productTitle, setProductTitle] = useState("");
    const [priceText, setPriceText] = useState("");
    const [discountText, setDiscountText] = useState("");
    const [topicOrAngle, setTopicOrAngle] = useState("");
    const [imagesBase64, setImagesBase64] = useState<string[]>([]);

    const [brand, setBrand] = useState<ViralVideoBrandConfig>({
        badgeInitials: "MS",
        topTag: "IA • BRASIL",
        accentColor: "#10b981",
        ctaText: "Link no Status →",
        ctaSubtext: "Oferta por tempo limitado",
    });
    const [showBrandBox, setShowBrandBox] = useState(false);

    const [fetchingProduct, setFetchingProduct] = useState(false);
    const [previewingScript, setPreviewingScript] = useState(false);
    const [scriptPreview, setScriptPreview] = useState<ViralVideoScript | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const [jobs, setJobs] = useState<ViralVideoJobState[]>([]);
    const [activeJob, setActiveJob] = useState<ViralVideoJobState | null>(null);
    const [libraries, setLibraries] = useState<LibraryOption[]>([]);
    const [selectedLibraryId, setSelectedLibraryId] = useState("");
    const [sendingAutoId, setSendingAutoId] = useState<string | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const notifiedDoneRef = useRef<Set<string>>(new Set());

    const loadInitial = useCallback(async () => {
        if (!sessionId) return;
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`);
            const data = await res.json();
            if (data.status) {
                if (data.brand) setBrand(data.brand);
                if (Array.isArray(data.jobs)) {
                    setJobs(data.jobs);
                    const running = data.jobs.find(
                        (j: ViralVideoJobState) => j.status !== "done" && j.status !== "error"
                    );
                    if (running) setActiveJob(running);
                }
                if (Array.isArray(data.libraries)) {
                    setLibraries(data.libraries);
                    if (data.libraries[0]?.id) {
                        setSelectedLibraryId((prev) => prev || data.libraries[0].id);
                    }
                }
            }
        } catch {
            // non-blocking
        }
    }, [sessionId]);

    useEffect(() => {
        void loadInitial();
    }, [loadInitial]);

    // Polling leve enquanto há job em andamento
    useEffect(() => {
        if (!sessionId || !activeJob) return;
        if (activeJob.status === "done" || activeJob.status === "error") return;

        const timer = setInterval(async () => {
            try {
                const res = await fetch(
                    `/api/ai-studio/${sessionId}/viral-video?jobId=${encodeURIComponent(activeJob.id)}`
                );
                const data = await res.json();
                if (!data.status || !data.job) return;
                const updated: ViralVideoJobState = data.job;
                setActiveJob(updated);
                setJobs((prev) => [updated, ...prev.filter((j) => j.id !== updated.id)]);

                if (updated.status === "done" && updated.resultItem && !notifiedDoneRef.current.has(updated.id)) {
                    notifiedDoneRef.current.add(updated.id);
                    toast.success("🎬 Vídeo viral renderizado com sucesso!");
                    onVideoCreated?.({
                        id: updated.resultItem.id,
                        type: "video",
                        prompt: updated.resultItem.title,
                        caption: updated.resultItem.caption,
                        model: updated.mode === "infinite-canvas" ? "viral-infinite-canvas" : "viral-world-pan",
                        aspectRatio: "9:16",
                        filename: updated.resultItem.filename,
                        url: updated.resultItem.url,
                        localPath: updated.resultItem.localPath,
                        createdAt: updated.finishedAt || new Date().toISOString(),
                    });
                } else if (updated.status === "error" && !notifiedDoneRef.current.has(updated.id)) {
                    notifiedDoneRef.current.add(updated.id);
                    toast.error(updated.error || "Erro ao renderizar vídeo viral.");
                }
            } catch {
                // ignora falha transitória de rede
            }
        }, 2500);

        return () => clearInterval(timer);
    }, [sessionId, activeJob, onVideoCreated]);

    const handleFetchProduct = async () => {
        if (!sessionId) return toast.error("Selecione uma sessão do WhatsApp.");
        if (!productUrl.trim()) return toast.error("Cole o link do Mercado Livre ou Shopee.");
        setFetchingProduct(true);
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "fetch-product", productUrl: productUrl.trim() }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Falha ao buscar produto");
            if (data.product?.title) setProductTitle(data.product.title);
            if (data.product?.priceText) setPriceText(data.product.priceText);
            if (data.product?.imageBase64) {
                setImagesBase64((prev) => [data.product.imageBase64, ...prev.slice(0, 4)]);
            }
            toast.success("Dados e foto do produto carregados!");
        } catch (err: any) {
            toast.error(err?.message || "Não foi possível importar o produto.");
        } finally {
            setFetchingProduct(false);
        }
    };

    const handleUploadImages = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []).slice(0, 5 - imagesBase64.length);
        for (const file of files) {
            const reader = new FileReader();
            reader.onload = () => {
                const res = String(reader.result || "");
                if (res.startsWith("data:image/")) {
                    setImagesBase64((prev) => [...prev, res].slice(0, 5));
                }
            };
            reader.readAsDataURL(file);
        }
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handlePreviewScript = async () => {
        if (!sessionId) return toast.error("Selecione uma sessão.");
        if (!topicOrAngle.trim() && !productTitle.trim()) {
            return toast.error("Informe o nome do produto ou o tema do vídeo.");
        }
        setPreviewingScript(true);
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "preview-script",
                    mode,
                    durationTarget,
                    topicOrAngle: topicOrAngle.trim(),
                    productTitle: productTitle.trim(),
                    priceText: priceText.trim(),
                    discountText: discountText.trim(),
                    brand,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Erro ao gerar roteiro");
            setScriptPreview(data.script);
            toast.success("Roteiro de 6 cenas pronto! Revise se quiser e clique em Gerar Vídeo.");
        } catch (err: any) {
            toast.error(err?.message || "Erro ao gerar roteiro.");
        } finally {
            setPreviewingScript(false);
        }
    };

    const handleGenerateVideo = async () => {
        if (!sessionId) return toast.error("Selecione uma sessão do WhatsApp.");
        if (!topicOrAngle.trim() && !productTitle.trim() && !scriptPreview?.narration) {
            return toast.error("Preencha o produto ou tema do vídeo antes de gerar.");
        }
        setSubmitting(true);
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "generate",
                    mode,
                    durationTarget,
                    quality,
                    voiceId,
                    topicOrAngle: topicOrAngle.trim(),
                    productUrl: productUrl.trim() || null,
                    productTitle: productTitle.trim() || null,
                    priceText: priceText.trim() || null,
                    discountText: discountText.trim() || null,
                    productImagesBase64: imagesBase64,
                    brand,
                    customScript: scriptPreview,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Falha ao iniciar geração");
            setActiveJob(data.job);
            setJobs((prev) => [data.job, ...prev.filter((j) => j.id !== data.job.id)]);
            toast.success("Produção iniciada! Acompanhe o progresso em tempo real abaixo.");
        } catch (err: any) {
            toast.error(err?.message || "Erro ao iniciar produção do vídeo.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSendToAutoPilot = async (job: ViralVideoJobState) => {
        if (!sessionId || !job.resultItem) return;
        if (!selectedLibraryId) {
            return toast.error("Crie primeiro uma biblioteca em Máquina de Vendas (/dashboard/autopilot).");
        }
        setSendingAutoId(job.id);
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "send-to-autopilot",
                    filename: job.resultItem.filename,
                    libraryId: selectedLibraryId,
                    title: job.resultItem.title,
                    caption: job.resultItem.caption,
                    productUrl: job.resultItem.productUrl || productUrl.trim() || null,
                    priceText: job.resultItem.priceText || priceText.trim() || null,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Erro ao enviar para Máquina de Vendas");
            toast.success(data.message || "Enviado para Máquina de Vendas!");
        } catch (err: any) {
            toast.error(err?.message || "Falha ao enviar para Máquina de Vendas.");
        } finally {
            setSendingAutoId(null);
        }
    };

    const isJobBusy = Boolean(activeJob && activeJob.status !== "done" && activeJob.status !== "error");

    return (
        <div className="space-y-5">
            {/* Banner explicativo */}
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5" />
                        Skill Vídeos Virais 9:16 (Infinite Canvas &amp; World-Pan) — Custo ~R$ 0
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                        Gera roteiro IA de 6 cenas + narração PT-BR + legendas sincronizadas via Groq Whisper + efeitos sonoros + MP4 pronto para Status, Reels e TikTok.
                    </p>
                </div>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowBrandBox((v) => !v)}
                    className="h-8 text-xs gap-1.5 shrink-0"
                >
                    <Palette className="h-3.5 w-3.5" />
                    Marca ({brand.badgeInitials})
                </Button>
            </div>

            {/* Personalização da Marca (por cliente do SaaS) */}
            {showBrandBox && (
                <div className="rounded-xl border bg-muted/30 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">Identidade Visual do Vídeo (Personalizável por Cliente)</Label>
                        <span className="text-[11px] text-muted-foreground">Salva automaticamente ao gerar</span>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                            <Label className="text-[11px]">Selo / Iniciais (topo direito)</Label>
                            <Input
                                value={brand.badgeInitials}
                                maxLength={4}
                                onChange={(e) => setBrand((p) => ({ ...p, badgeInitials: e.target.value.toUpperCase() }))}
                                placeholder="MS"
                                className="h-8 text-xs"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[11px]">Tag do Topo (esquerdo)</Label>
                            <Input
                                value={brand.topTag}
                                maxLength={30}
                                onChange={(e) => setBrand((p) => ({ ...p, topTag: e.target.value }))}
                                placeholder="IA • BRASIL"
                                className="h-8 text-xs"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[11px]">CTA do Botão Final</Label>
                            <Input
                                value={brand.ctaText}
                                maxLength={42}
                                onChange={(e) => setBrand((p) => ({ ...p, ctaText: e.target.value }))}
                                placeholder="Link no Status →"
                                className="h-8 text-xs"
                            />
                        </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5 items-center">
                        <div className="space-y-1">
                            <Label className="text-[11px]">Subtexto do CTA (opcional)</Label>
                            <Input
                                value={brand.ctaSubtext || ""}
                                maxLength={60}
                                onChange={(e) => setBrand((p) => ({ ...p, ctaSubtext: e.target.value }))}
                                placeholder="Oferta por tempo limitado"
                                className="h-8 text-xs"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[11px]">Cor de Destaque</Label>
                            <div className="flex items-center gap-1.5">
                                {ACCENT_PRESETS.map((c) => (
                                    <button
                                        key={c}
                                        type="button"
                                        onClick={() => setBrand((p) => ({ ...p, accentColor: c }))}
                                        className={`h-6 w-6 rounded-full border-2 cursor-pointer transition-transform ${
                                            brand.accentColor === c ? "scale-110 border-slate-900 dark:border-white" : "border-transparent"
                                        }`}
                                        style={{ backgroundColor: c }}
                                        title={c}
                                    />
                                ))}
                                <input
                                    type="color"
                                    value={brand.accentColor}
                                    onChange={(e) => setBrand((p) => ({ ...p, accentColor: e.target.value }))}
                                    className="h-6 w-8 rounded cursor-pointer border-0 bg-transparent"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 1. Link do Produto (Mercado Livre / Shopee) */}
            <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-emerald-600" />
                    1. Link do Produto (Mercado Livre / Shopee — opcional)
                </Label>
                <div className="flex gap-2">
                    <Input
                        value={productUrl}
                        onChange={(e) => setProductUrl(e.target.value)}
                        placeholder="https://meli.la/... ou https://produto.mercadolivre.com.br/..."
                        className="text-xs"
                    />
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={fetchingProduct || !productUrl.trim()}
                        onClick={() => void handleFetchProduct()}
                        className="shrink-0 text-xs gap-1.5"
                    >
                        {fetchingProduct ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        Puxar Foto &amp; Dados
                    </Button>
                </div>
            </div>

            {/* 2. Produto, Preço, Desconto e Ângulo/Tema */}
            <div className="grid sm:grid-cols-3 gap-2.5">
                <div className="space-y-1 sm:col-span-1">
                    <Label className="text-xs">Nome do Produto / Título</Label>
                    <Input
                        value={productTitle}
                        onChange={(e) => setProductTitle(e.target.value)}
                        placeholder="Ex.: Ventilador de Teto LED 60W"
                        className="text-xs"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-xs">Preço (falado no vídeo)</Label>
                    <Input
                        value={priceText}
                        onChange={(e) => setPriceText(e.target.value)}
                        placeholder="Ex.: R$ 57,97"
                        className="text-xs"
                    />
                </div>
                <div className="space-y-1">
                    <Label className="text-xs">Desconto / Condição</Label>
                    <Input
                        value={discountText}
                        onChange={(e) => setDiscountText(e.target.value)}
                        placeholder="Ex.: 26% OFF"
                        className="text-xs"
                    />
                </div>
            </div>

            <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        2. Tema ou Ângulo de Venda (O que o vídeo deve destacar)
                    </Label>
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={previewingScript || (!topicOrAngle.trim() && !productTitle.trim())}
                        onClick={() => void handlePreviewScript()}
                        className="h-7 text-xs gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                    >
                        {previewingScript ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                        Pré-gerar Roteiro (6 Cenas)
                    </Button>
                </div>
                <Textarea
                    rows={3}
                    value={topicOrAngle}
                    onChange={(e) => setTopicOrAngle(e.target.value)}
                    placeholder="Ex.: Explique por que toda casa precisa desse ventilador com LED nesse calorão, economiza energia, vem com controle remoto e destaque o preço promocional..."
                    className="resize-none text-xs"
                />
            </div>

            {/* Fotos do produto (até 5) */}
            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                    <Label className="text-xs">Fotos do Produto (até 5 imagens — usadas nas cenas)</Label>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={handleUploadImages}
                    />
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={imagesBase64.length >= 5}
                        onClick={() => fileInputRef.current?.click()}
                        className="h-7 text-xs gap-1.5"
                    >
                        <Upload className="h-3 w-3" />
                        Adicionar Fotos ({imagesBase64.length}/5)
                    </Button>
                </div>
                {imagesBase64.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                        {imagesBase64.map((src, idx) => (
                            <div key={idx} className="relative h-16 w-16 rounded-lg border overflow-hidden bg-muted">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={src} alt={`Foto ${idx + 1}`} className="h-full w-full object-cover" />
                                <button
                                    type="button"
                                    onClick={() => setImagesBase64((prev) => prev.filter((_, i) => i !== idx))}
                                    className="absolute top-0.5 right-0.5 rounded-full bg-black/75 p-0.5 text-white hover:bg-red-600"
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* 3. Modo Visual + Duração + Qualidade + Voz */}
            <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        3. Estilo de Animação (Skill v3)
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setMode("infinite-canvas");
                                if (brand.accentColor === "#f5b935") {
                                    setBrand((p) => ({ ...p, accentColor: "#10b981" }));
                                }
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                mode === "infinite-canvas"
                                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30"
                                    : "border-slate-200 dark:border-slate-800 hover:bg-muted/40"
                            }`}
                        >
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                                <Layers className="h-3.5 w-3.5 text-emerald-600" />
                                Infinite Canvas
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                                Claro quadriculado, zoom, cabos e cards (ideal p/ produtos)
                            </p>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMode("world-pan");
                                if (brand.accentColor === "#10b981") {
                                    setBrand((p) => ({ ...p, accentColor: "#f5b935" }));
                                }
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                mode === "world-pan"
                                    ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30"
                                    : "border-slate-200 dark:border-slate-800 hover:bg-muted/40"
                            }`}
                        >
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                                <Compass className="h-3.5 w-3.5 text-amber-500" />
                                World-Pan Dark
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                                Dark tech, parallax lateral, boneco SVG e cabines 1-2-3
                            </p>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                        <Label className="text-[11px]">Duração</Label>
                        <select
                            value={durationTarget}
                            onChange={(e) => setDurationTarget(Number(e.target.value) === 60 ? 60 : 35)}
                            className="w-full h-9 rounded-lg border bg-background px-2 text-xs"
                        >
                            <option value={35}>~35s (Ágil)</option>
                            <option value={60}>~60s (Vendas)</option>
                        </select>
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px]">Qualidade</Label>
                        <select
                            value={quality}
                            onChange={(e) => setQuality(e.target.value === "1080p" ? "1080p" : "720p")}
                            className="w-full h-9 rounded-lg border bg-background px-2 text-xs"
                        >
                            <option value="720p">720p (Rápido)</option>
                            <option value="1080p">1080p Full HD</option>
                        </select>
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px]">Voz PT-BR</Label>
                        <select
                            value={voiceId}
                            onChange={(e) => setVoiceId(e.target.value)}
                            className="w-full h-9 rounded-lg border bg-background px-2 text-xs"
                        >
                            <option value="puck">Puck (Masculina)</option>
                            <option value="aoede">Aoede (Feminina)</option>
                            <option value="kore">Kore (Expressiva)</option>
                            <option value="antonio">Antonio (Neural)</option>
                            <option value="thalita">Thalita (Neural)</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Editor opcional do Roteiro pré-gerado */}
            {scriptPreview && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                            ✍️ Roteiro Pré-gerado (editável antes de renderizar)
                        </span>
                        <button
                            type="button"
                            onClick={() => setScriptPreview(null)}
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                        >
                            Descartar
                        </button>
                    </div>
                    <div className="space-y-1">
                        <Label className="text-[11px]">Narração Falada (PT-BR)</Label>
                        <Textarea
                            rows={4}
                            value={scriptPreview.narration}
                            onChange={(e) =>
                                setScriptPreview((prev) => (prev ? { ...prev, narration: e.target.value } : prev))
                            }
                            className="text-xs bg-background"
                        />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {scriptPreview.scenes.map((sc) => (
                            <div key={sc.index} className="rounded-lg border bg-background p-2 text-[11px]">
                                <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    {sc.stepLabel} • {sc.badge}
                                </div>
                                <div className="font-medium truncate">{sc.headline}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Botão Principal */}
            <Button
                type="button"
                disabled={submitting || isJobBusy}
                onClick={() => void handleGenerateVideo()}
                className="w-full h-11 text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
            >
                {submitting || isJobBusy ? (
                    <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {activeJob?.stepLabel || "Produzindo vídeo viral..."}
                    </>
                ) : (
                    <>
                        <Film className="h-4 w-4" />
                        Gerar Vídeo Viral 9:16 ({mode === "infinite-canvas" ? "Infinite Canvas" : "World-Pan"} • {durationTarget}s)
                    </>
                )}
            </Button>

            {/* Barra de progresso ao vivo */}
            {activeJob && (
                <div className="rounded-xl border p-3.5 space-y-2.5 bg-card">
                    <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold flex items-center gap-1.5">
                            {activeJob.status === "done" ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : activeJob.status === "error" ? (
                                <AlertCircle className="h-4 w-4 text-red-500" />
                            ) : (
                                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                            )}
                            {activeJob.title}
                        </span>
                        <Badge variant={activeJob.status === "error" ? "destructive" : "secondary"}>
                            {activeJob.progress}%
                        </Badge>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                        <div
                            className={`h-full transition-all duration-300 ${
                                activeJob.status === "error" ? "bg-red-500" : "bg-emerald-500"
                            }`}
                            style={{ width: `${activeJob.progress}%` }}
                        />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                        {activeJob.status === "error" ? activeJob.error : activeJob.stepLabel}
                    </p>

                    {activeJob.status === "done" && activeJob.resultItem && (
                        <div className="pt-2 border-t flex flex-col sm:flex-row sm:items-center gap-2">
                            {libraries.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-1">
                                    <select
                                        value={selectedLibraryId}
                                        onChange={(e) => setSelectedLibraryId(e.target.value)}
                                        className="h-8 rounded-lg border bg-background px-2 text-xs flex-1 min-w-0"
                                    >
                                        {libraries.map((lib) => (
                                            <option key={lib.id} value={lib.id}>
                                                {lib.name}
                                            </option>
                                        ))}
                                    </select>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={sendingAutoId === activeJob.id}
                                        onClick={() => void handleSendToAutoPilot(activeJob)}
                                        className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                                    >
                                        {sendingAutoId === activeJob.id ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <Rocket className="h-3.5 w-3.5" />
                                        )}
                                        Enviar p/ Máquina de Vendas
                                    </Button>
                                </div>
                            )}
                            <div className="flex items-center gap-1.5">
                                {onSendWhatsapp && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs gap-1"
                                        onClick={() =>
                                            activeJob.resultItem &&
                                            onSendWhatsapp({
                                                id: activeJob.resultItem.id,
                                                type: "video",
                                                prompt: activeJob.resultItem.title,
                                                caption: activeJob.resultItem.caption,
                                                model: activeJob.mode,
                                                aspectRatio: "9:16",
                                                filename: activeJob.resultItem.filename,
                                                url: activeJob.resultItem.url,
                                                localPath: activeJob.resultItem.localPath,
                                                createdAt: activeJob.finishedAt || new Date().toISOString(),
                                            })
                                        }
                                    >
                                        <Send className="h-3.5 w-3.5" />
                                        WhatsApp
                                    </Button>
                                )}
                                <a
                                    href={activeJob.resultItem.url}
                                    download={activeJob.resultItem.filename}
                                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border text-xs font-medium hover:bg-muted"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    MP4
                                </a>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Histórico recente da sessão */}
            {jobs.length > 1 && (
                <div className="space-y-1.5">
                    <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Últimos Vídeos Virais desta Sessão
                    </Label>
                    <div className="space-y-1.5">
                        {jobs.slice(0, 5).map((j) => (
                            <div
                                key={j.id}
                                className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                            >
                                <div className="min-w-0">
                                    <p className="font-medium truncate">{j.title}</p>
                                    <p className="text-[10px] text-muted-foreground">
                                        {j.mode === "infinite-canvas" ? "Infinite Canvas" : "World-Pan"} • {j.quality} •{" "}
                                        {j.status === "done"
                                            ? `${j.resultItem?.durationSec || 35}s pronto`
                                            : j.status === "error"
                                              ? "Erro"
                                              : `${j.progress}%`}
                                    </p>
                                </div>
                                {j.status === "done" && j.resultItem && (
                                    <div className="flex items-center gap-1 shrink-0">
                                        {libraries.length > 0 && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="secondary"
                                                disabled={sendingAutoId === j.id}
                                                onClick={() => void handleSendToAutoPilot(j)}
                                                className="h-7 text-[11px] gap-1"
                                            >
                                                <Rocket className="h-3 w-3" />
                                                Máquina
                                            </Button>
                                        )}
                                        <a
                                            href={j.resultItem.url}
                                            download={j.resultItem.filename}
                                            className="inline-flex items-center justify-center h-7 w-7 rounded-md border hover:bg-muted"
                                            title="Baixar MP4"
                                        >
                                            <Download className="h-3 w-3" />
                                        </a>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
