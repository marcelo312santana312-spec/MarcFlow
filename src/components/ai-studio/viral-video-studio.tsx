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
    CopyPlus,
    Trash2,
    Cloud,
    CloudOff,
    ExternalLink,
    FolderOpen,
    Image as ImageIcon,
    UserRound,
} from "lucide-react";
import {
    VIRAL_CHARACTERS,
    VIRAL_ENVIRONMENTS,
    detectBestEnvironmentId,
    type ViralCharacterId,
    type ViralEnvironmentId,
} from "@/modules/viral-video/assets-catalog";
import type {
    ViralVideoBrandConfig,
    ViralVideoCustomStyle,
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

interface DriveStatusState {
    connected: boolean;
    accountEmail: string | null;
    accountName: string | null;
    folderUrl: string | null;
    folderId: string | null;
    googleOAuthReady: boolean;
    redirectUri: string;
}

const ACCENT_PRESETS = ["#10b981", "#f5b935", "#ff4757", "#3b82f6", "#8b5cf6", "#ec4899"];
const VIRAL_PREFS_STORAGE_KEY = "marcflow_viral_video_prefs_v1";

export function ViralVideoStudio({
    sessionId,
    onVideoCreated,
    onSendWhatsapp,
}: {
    sessionId: string | null;
    onVideoCreated?: (item: StudioMediaItem) => void;
    onSendWhatsapp?: (item: StudioMediaItem) => void;
}) {
    const [mode, setMode] = useState<ViralVideoMode>("before-after");
    const [customStyles, setCustomStyles] = useState<ViralVideoCustomStyle[]>([]);
    const [selectedCustomStyleId, setSelectedCustomStyleId] = useState<string | null>(null);
    const [showClonePanel, setShowClonePanel] = useState(false);
    const [cloneName, setCloneName] = useState("");
    const [cloneFile, setCloneFile] = useState<File | null>(null);
    const [cloningStyle, setCloningStyle] = useState(false);
    const cloneFileRef = useRef<HTMLInputElement>(null);

    const [durationTarget, setDurationTarget] = useState<ViralVideoDurationTarget>(35);
    const [quality, setQuality] = useState<ViralVideoQuality>("720p");
    const [voiceId, setVoiceId] = useState("antonio");

    const [environmentId, setEnvironmentId] = useState<ViralEnvironmentId>("auto");
    const [customEnvironmentBase64, setCustomEnvironmentBase64] = useState<string | null>(null);
    const [characterId, setCharacterId] = useState<ViralCharacterId>("none");
    const [customCharacterBase64, setCustomCharacterBase64] = useState<string | null>(null);
    const envUploadRef = useRef<HTMLInputElement>(null);
    const charUploadRef = useRef<HTMLInputElement>(null);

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

    const [driveStatus, setDriveStatus] = useState<DriveStatusState | null>(null);
    const [driveFolderInput, setDriveFolderInput] = useState("");
    const [savingDriveFolder, setSavingDriveFolder] = useState(false);
    const [disconnectingDrive, setDisconnectingDrive] = useState(false);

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
    const prefsHydratedRef = useRef(false);

    // Restaura automaticamente as últimas opções escolhidas (duração, qualidade, voz, estilo e biblioteca)
    useEffect(() => {
        try {
            const raw = localStorage.getItem(VIRAL_PREFS_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (
                    parsed?.mode === "infinite-canvas" ||
                    parsed?.mode === "world-pan" ||
                    parsed?.mode === "before-after"
                ) {
                    setMode(parsed.mode);
                }
                if (parsed?.durationTarget === 35 || parsed?.durationTarget === 60) {
                    setDurationTarget(parsed.durationTarget);
                }
                if (parsed?.quality === "720p" || parsed?.quality === "1080p") {
                    setQuality(parsed.quality);
                }
                if (typeof parsed?.voiceId === "string" && parsed.voiceId) {
                    setVoiceId(parsed.voiceId);
                }
                if (typeof parsed?.selectedCustomStyleId === "string" && parsed.selectedCustomStyleId) {
                    setSelectedCustomStyleId(parsed.selectedCustomStyleId);
                }
                if (typeof parsed?.selectedLibraryId === "string" && parsed.selectedLibraryId) {
                    setSelectedLibraryId(parsed.selectedLibraryId);
                }
                if (typeof parsed?.environmentId === "string" && parsed.environmentId) {
                    setEnvironmentId(parsed.environmentId as ViralEnvironmentId);
                }
                if (typeof parsed?.characterId === "string" && parsed.characterId) {
                    setCharacterId(parsed.characterId as ViralCharacterId);
                }
            }
        } catch {
            // ignora localStorage inválido
        } finally {
            prefsHydratedRef.current = true;
        }
    }, []);

    // Salva automaticamente sempre que o usuário mudar duração, qualidade, voz, estilo, cenário, boneco ou biblioteca
    useEffect(() => {
        if (!prefsHydratedRef.current) return;
        try {
            localStorage.setItem(
                VIRAL_PREFS_STORAGE_KEY,
                JSON.stringify({
                    mode,
                    durationTarget,
                    quality,
                    voiceId,
                    selectedCustomStyleId,
                    selectedLibraryId,
                    environmentId,
                    characterId,
                })
            );
        } catch {
            // ignora quota/private mode
        }
    }, [mode, durationTarget, quality, voiceId, selectedCustomStyleId, selectedLibraryId, environmentId, characterId]);

    const loadInitial = useCallback(async () => {
        if (!sessionId) return;
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`);
            const data = await res.json();
            if (data.status) {
                if (data.brand) setBrand(data.brand);
                if (Array.isArray(data.styles)) setCustomStyles(data.styles);
                if (data.drive) {
                    setDriveStatus(data.drive);
                    setDriveFolderInput(data.drive.folderUrl || "");
                }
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

    // Feedback quando retorna do OAuth do Google Drive
    useEffect(() => {
        if (typeof window === "undefined") return;
        const params = new URLSearchParams(window.location.search);
        const driveFlag = params.get("drive");
        if (!driveFlag) return;
        if (driveFlag === "connected") {
            toast.success("Google Drive conectado! Cole o link da sua pasta para salvar vídeos lá automaticamente.");
            void loadInitial();
        } else if (driveFlag === "not_configured") {
            toast.error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados no servidor.");
        } else if (driveFlag === "error") {
            toast.error("Falha ao conectar Google Drive. Verifique a URL de redirect no Google Cloud.");
        }
        params.delete("drive");
        const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
        window.history.replaceState({}, "", cleanUrl);
    }, [loadInitial]);

    const handleSaveDriveFolder = async () => {
        if (!sessionId) return;
        setSavingDriveFolder(true);
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "save-drive-folder", folderUrl: driveFolderInput.trim() }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Erro ao salvar pasta do Drive");
            if (data.drive) setDriveStatus(data.drive);
            toast.success(data.message || "Pasta do Google Drive salva!");
        } catch (err: any) {
            toast.error(err?.message || "Erro ao salvar pasta do Drive.");
        } finally {
            setSavingDriveFolder(false);
        }
    };

    const handleDisconnectDrive = async () => {
        if (!sessionId) return;
        setDisconnectingDrive(true);
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "disconnect-drive" }),
            });
            const data = await res.json();
            if (data.drive) {
                setDriveStatus(data.drive);
                setDriveFolderInput("");
            }
            toast.success("Google Drive desconectado.");
        } catch {
            toast.error("Erro ao desconectar Google Drive.");
        } finally {
            setDisconnectingDrive(false);
        }
    };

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
            if (data.product?.discountText) setDiscountText(data.product.discountText);
            if (data.product?.description) {
                setTopicOrAngle(data.product.description);
            }
            const fetchedImgs: string[] = Array.isArray(data.product?.imagesBase64) && data.product.imagesBase64.length > 0
                ? data.product.imagesBase64
                : data.product?.imageBase64
                  ? [data.product.imageBase64]
                  : [];
            if (fetchedImgs.length > 0) {
                setImagesBase64((prev) => {
                    const merged = [...fetchedImgs];
                    for (const old of prev) {
                        if (!merged.includes(old) && merged.length < 5) merged.push(old);
                    }
                    return merged.slice(0, 5);
                });
            }
            const loadedParts = [
                data.product?.title ? "nome" : null,
                data.product?.priceText ? "preço" : null,
                data.product?.description ? "descrição" : null,
                fetchedImgs.length > 0 ? `${fetchedImgs.length} foto(s)` : null,
            ].filter(Boolean);
            toast.success(
                data.product?.priceText
                    ? `Carregado: ${loadedParts.join(", ")}!`
                    : `Carregado: ${loadedParts.join(", ")}. Confira ou informe o preço se quiser destacá-lo.`
            );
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

    const handleCloneStyle = async () => {
        if (!sessionId) return toast.error("Selecione uma sessão do WhatsApp.");
        if (!cloneFile) return toast.error("Selecione um vídeo MP4/MOV de referência.");
        setCloningStyle(true);
        try {
            const fd = new FormData();
            fd.append("video", cloneFile);
            fd.append("styleName", cloneName.trim() || cloneFile.name.replace(/\.[^.]+$/, "").slice(0, 32));
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                body: fd,
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Falha ao clonar estilo");
            if (Array.isArray(data.styles)) setCustomStyles(data.styles);
            if (data.style) {
                selectCustomStyle(data.style);
            }
            setCloneName("");
            setCloneFile(null);
            if (cloneFileRef.current) cloneFileRef.current.value = "";
            setShowClonePanel(false);
            toast.success(data.message || "Estilo clonado! Cores, ritmo, narração e expressões salvos.");
        } catch (err: any) {
            toast.error(err?.message || "Erro ao analisar o vídeo de referência.");
        } finally {
            setCloningStyle(false);
        }
    };

    const selectCustomStyle = (style: ViralVideoCustomStyle) => {
        setSelectedCustomStyleId(style.id);
        setMode(style.baseMode);
        setVoiceId(style.recommendedVoice || "puck");
        setDurationTarget(style.recommendedDuration === 60 ? 60 : 35);
        setBrand((prev) => ({ ...prev, accentColor: style.accentColor || prev.accentColor }));
    };

    const handleDeleteCustomStyle = async (styleId: string) => {
        if (!sessionId) return;
        try {
            const res = await fetch(`/api/ai-studio/${sessionId}/viral-video`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "delete-style", styleId }),
            });
            const data = await res.json();
            if (data.status) {
                setCustomStyles(data.styles || []);
                if (selectedCustomStyleId === styleId) setSelectedCustomStyleId(null);
                toast.success("Estilo removido.");
            }
        } catch {
            toast.error("Erro ao remover estilo.");
        }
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
                    customStyleId: selectedCustomStyleId,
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
                    environmentId,
                    customEnvironmentBase64,
                    characterId,
                    customCharacterBase64,
                    brand,
                    customStyleId: selectedCustomStyleId,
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

            {/* Armazenamento no Google Drive do Cliente (Zero uso de disco no servidor) */}
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-sky-900 dark:text-sky-300 flex items-center gap-1.5">
                            <Cloud className="h-3.5 w-3.5" />
                            {driveStatus?.connected
                                ? `Google Drive Conectado (${driveStatus.accountEmail || "Conta Google"})`
                                : "Salvar Vídeos Direto no Seu Google Drive"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {driveStatus?.connected
                                ? "Todo vídeo gerado vai automaticamente para a sua pasta do Google Drive (com .txt de link/legenda) sem ocupar espaço no servidor."
                                : "Conecte seu Google Drive e cole o link da pasta para guardar seus vídeos lá. Sem Drive conectado, vídeos ficam disponíveis por 24h no servidor."}
                        </p>
                    </div>
                    {driveStatus?.connected ? (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={disconnectingDrive}
                            onClick={() => void handleDisconnectDrive()}
                            className="h-8 text-xs gap-1.5 shrink-0 text-red-600 hover:text-red-700"
                        >
                            {disconnectingDrive ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudOff className="h-3.5 w-3.5" />}
                            Desconectar Drive
                        </Button>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            disabled={!sessionId}
                            onClick={() => {
                                if (!sessionId) return;
                                window.location.href = `/api/google-drive/connect?sessionId=${encodeURIComponent(sessionId)}`;
                            }}
                            className="h-8 text-xs gap-1.5 shrink-0 bg-sky-600 hover:bg-sky-700 text-white"
                        >
                            <Cloud className="h-3.5 w-3.5" />
                            Conectar Google Drive
                        </Button>
                    )}
                </div>

                {driveStatus?.connected && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <div className="relative flex-1">
                            <FolderOpen className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                                value={driveFolderInput}
                                onChange={(e) => setDriveFolderInput(e.target.value)}
                                placeholder="Cole o link da pasta do Google Drive (ex.: https://drive.google.com/drive/folders/...)"
                                className="h-8 pl-8 text-xs bg-background"
                            />
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={savingDriveFolder}
                            onClick={() => void handleSaveDriveFolder()}
                            className="h-8 text-xs shrink-0"
                        >
                            {savingDriveFolder ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                            Salvar Pasta
                        </Button>
                    </div>
                )}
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

            {/* 3. Modo Visual + Estilos Clonados + Duração + Qualidade + Voz */}
            <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        3. Estilo de Vídeo, Narração &amp; Expressões
                    </Label>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowClonePanel((v) => !v)}
                        className="h-7 text-xs gap-1.5 border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10"
                    >
                        <CopyPlus className="h-3.5 w-3.5" />
                        Copiar Modelo de Vídeo (Clonar Estilo)
                    </Button>
                </div>

                {/* Painel de Clonagem de Vídeo de Referência */}
                {showClonePanel && (
                    <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-3.5 space-y-3">
                        <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-purple-800 dark:text-purple-300 flex items-center gap-1.5">
                                <CopyPlus className="h-3.5 w-3.5" />
                                Copiar Estilo de um Vídeo que Você Gostou
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                                Envie um vídeo de referência (Reels, TikTok ou Status, até 45 MB). A IA analisa os quadros visuais (cores, fundo, legenda) e transcreve a fala (ritmo, tom e expressões) para salvar como um modelo reutilizável!
                            </p>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                                <Label className="text-[11px]">Nome do Modelo / Estilo</Label>
                                <Input
                                    value={cloneName}
                                    onChange={(e) => setCloneName(e.target.value)}
                                    placeholder="Ex.: Estilo Review Rápido, Estilo Tech Viral..."
                                    className="h-8 text-xs bg-background"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-[11px]">Vídeo de Referência (MP4 / MOV)</Label>
                                <input
                                    ref={cloneFileRef}
                                    type="file"
                                    accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                                    onChange={(e) => setCloneFile(e.target.files?.[0] || null)}
                                    className="block w-full text-xs text-muted-foreground file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border file:border-input file:text-xs file:font-medium file:bg-background hover:file:bg-muted cursor-pointer"
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setShowClonePanel(false)}
                                className="h-8 text-xs"
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={cloningStyle || !cloneFile}
                                onClick={() => void handleCloneStyle()}
                                className="h-8 text-xs gap-1.5 bg-purple-600 hover:bg-purple-700 text-white"
                            >
                                {cloningStyle ? (
                                    <>
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        Analisando quadros, fala e expressões...
                                    </>
                                ) : (
                                    <>
                                        <Sparkles className="h-3.5 w-3.5" />
                                        Analisar &amp; Salvar Modelo
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                )}

                {/* Grade de estilos: 3 oficiais (Antes vs Depois Pro como padrão) + estilos clonados */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setSelectedCustomStyleId(null);
                            setMode("before-after");
                            setBrand((p) => ({ ...p, accentColor: "#facc15" }));
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            !selectedCustomStyleId && mode === "before-after"
                                ? "border-yellow-500 bg-yellow-50/70 dark:bg-yellow-950/30 ring-1 ring-yellow-500/40"
                                : "border-slate-200 dark:border-slate-800 hover:bg-muted/40"
                        }`}
                    >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                            <Sparkles className="h-3.5 w-3.5 text-yellow-500 shrink-0" />
                            <span className="truncate">Antes vs Depois Pro</span>
                            <Badge className="text-[9px] px-1 py-0 h-4 bg-yellow-500 text-black hover:bg-yellow-500">
                                PADRÃO
                            </Badge>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">
                            Dark + grade 3D, timer circular, carrossel ANTES×DEPOIS, avatar pixel falando e CTA Direct
                        </p>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setSelectedCustomStyleId(null);
                            setMode("infinite-canvas");
                            if (brand.accentColor === "#f5b935" || brand.accentColor === "#facc15") {
                                setBrand((p) => ({ ...p, accentColor: "#10b981" }));
                            }
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            !selectedCustomStyleId && mode === "infinite-canvas"
                                ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:bg-muted/40"
                        }`}
                    >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                            <Layers className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span className="truncate">Infinite Canvas</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">
                            Claro quadriculado, zoom, cabos e cards (ideal p/ produtos)
                        </p>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setSelectedCustomStyleId(null);
                            setMode("world-pan");
                            if (brand.accentColor === "#10b981") {
                                setBrand((p) => ({ ...p, accentColor: "#f5b935" }));
                            }
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            !selectedCustomStyleId && mode === "world-pan"
                                ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-amber-500/30"
                                : "border-slate-200 dark:border-slate-800 hover:bg-muted/40"
                        }`}
                    >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                            <Compass className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                            <span className="truncate">World-Pan Dark</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">
                            Dark tech, parallax lateral, boneco SVG e cabines 1-2-3
                        </p>
                    </button>

                    {customStyles.map((st) => {
                        const isSel = selectedCustomStyleId === st.id;
                        return (
                            <div
                                key={st.id}
                                onClick={() => selectCustomStyle(st)}
                                className={`group relative p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                    isSel
                                        ? "border-purple-600 bg-purple-50/70 dark:bg-purple-950/30 ring-1 ring-purple-600/30"
                                        : "border-slate-200 dark:border-slate-800 hover:bg-muted/40"
                                }`}
                            >
                                <div className="flex items-center justify-between gap-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <span
                                            className="h-3 w-3 rounded-full shrink-0 border border-black/20"
                                            style={{ backgroundColor: st.accentColor }}
                                        />
                                        <span className="text-xs font-semibold truncate">{st.name}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            void handleDeleteCustomStyle(st.id);
                                        }}
                                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-red-500/15 text-muted-foreground hover:text-red-600 transition-opacity"
                                        title="Excluir estilo"
                                    >
                                        <Trash2 className="h-3 w-3" />
                                    </button>
                                </div>
                                <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">
                                    {st.description}
                                </p>
                            </div>
                        );
                    })}
                </div>

                {/* Resumo do DNA do estilo clonado ativo */}
                {selectedCustomStyleId && (() => {
                    const activeSt = customStyles.find((s) => s.id === selectedCustomStyleId);
                    if (!activeSt) return null;
                    return (
                        <div className="rounded-lg border border-purple-500/25 bg-purple-500/5 px-3 py-2 text-[11px] space-y-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-purple-800 dark:text-purple-300">
                                    🧬 Modelo ativo: {activeSt.name} (~{activeSt.pacingWpm} pal/min • {activeSt.theme === "dark" ? "Dark" : "Claro"})
                                </span>
                                <div className="flex items-center gap-1">
                                    {[activeSt.bgColor, activeSt.cardBgColor, activeSt.accentColor].map((c, i) => (
                                        <span
                                            key={i}
                                            className="h-3.5 w-3.5 rounded-full border border-black/20"
                                            style={{ backgroundColor: c }}
                                            title={c}
                                        />
                                    ))}
                                </div>
                            </div>
                            <p className="text-muted-foreground">
                                <strong>Narração:</strong> {activeSt.narrationTone}
                            </p>
                            {activeSt.signatureExpressions.length > 0 && (
                                <p className="text-muted-foreground">
                                    <strong>Expressões:</strong> {activeSt.signatureExpressions.join(" • ")}
                                </p>
                            )}
                        </div>
                    );
                })()}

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
                            <option value="antonio">Antonio Neural (Masculina PT-BR ⭐)</option>
                            <option value="thalita">Thalita Neural (Feminina PT-BR ⭐)</option>
                            <option value="francisca">Francisca Neural (Clara PT-BR)</option>
                            <option value="puck">Puck (Gemini Studio / Antonio)</option>
                            <option value="aoede">Aoede (Gemini Studio / Thalita)</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* 4. Biblioteca de Cenários/Ambientes & Apresentador 2D/3D */}
            <div className="rounded-xl border bg-muted/20 p-3.5 space-y-4">
                {/* Cenários / Ambientes */}
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
                            4. Cenário / Ambiente de Fundo
                        </Label>
                        <div className="flex items-center gap-1.5">
                            {environmentId === "auto" && !customEnvironmentBase64 && (() => {
                                const detectedId = detectBestEnvironmentId(`${productTitle} ${topicOrAngle}`);
                                const detected = VIRAL_ENVIRONMENTS.find((e) => e.id === detectedId);
                                return detected ? (
                                    <Badge variant="secondary" className="text-[10px] font-medium">
                                        ✨ IA escolheu: {detected.emoji} {detected.name}
                                    </Badge>
                                ) : null;
                            })()}
                            <input
                                ref={envUploadRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const r = new FileReader();
                                    r.onload = () => {
                                        if (typeof r.result === "string") {
                                            setCustomEnvironmentBase64(r.result);
                                            toast.success("Cenário personalizado carregado!");
                                        }
                                    };
                                    r.readAsDataURL(f);
                                    e.target.value = "";
                                }}
                            />
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => envUploadRef.current?.click()}
                                className="h-6 text-[11px] px-2 gap-1"
                            >
                                <Upload className="h-3 w-3" />
                                Subir Cenário
                            </Button>
                        </div>
                    </div>

                    {customEnvironmentBase64 && (
                        <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={customEnvironmentBase64}
                                alt="Cenário próprio"
                                className="h-12 w-8 rounded object-cover border"
                            />
                            <div className="flex-1 text-xs">
                                <p className="font-semibold text-emerald-700 dark:text-emerald-300">Cenário próprio ativo</p>
                                <p className="text-[10px] text-muted-foreground">Sua imagem será usada ao fundo com parallax suave.</p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setCustomEnvironmentBase64(null)}
                                className="h-7 text-xs text-red-600"
                            >
                                <X className="h-3.5 w-3.5" />
                            </Button>
                        </div>
                    )}

                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                        <button
                            type="button"
                            onClick={() => {
                                setCustomEnvironmentBase64(null);
                                setEnvironmentId("auto");
                            }}
                            className={`flex flex-col items-center justify-center rounded-lg border p-1.5 text-center transition-all cursor-pointer h-20 ${
                                !customEnvironmentBase64 && environmentId === "auto"
                                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-600/40"
                                    : "border-slate-200 dark:border-slate-800 hover:bg-muted/50"
                            }`}
                        >
                            <Sparkles className="h-4 w-4 text-emerald-600 mb-1" />
                            <span className="text-[10px] font-semibold leading-tight">Auto IA</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setCustomEnvironmentBase64(null);
                                setEnvironmentId("none");
                            }}
                            className={`flex flex-col items-center justify-center rounded-lg border p-1.5 text-center transition-all cursor-pointer h-20 ${
                                !customEnvironmentBase64 && environmentId === "none"
                                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-600/40"
                                    : "border-slate-200 dark:border-slate-800 hover:bg-muted/50"
                            }`}
                        >
                            <Layers className="h-4 w-4 text-slate-500 mb-1" />
                            <span className="text-[10px] font-semibold leading-tight">Só Grade</span>
                        </button>

                        {VIRAL_ENVIRONMENTS.map((env) => {
                            const selected = !customEnvironmentBase64 && environmentId === env.id;
                            return (
                                <button
                                    key={env.id}
                                    type="button"
                                    onClick={() => {
                                        setCustomEnvironmentBase64(null);
                                        setEnvironmentId(env.id);
                                    }}
                                    title={`${env.name} — ${env.shortDesc}`}
                                    className={`relative rounded-lg border overflow-hidden transition-all cursor-pointer h-20 group ${
                                        selected
                                            ? "border-emerald-600 ring-2 ring-emerald-600/40"
                                            : "border-slate-200 dark:border-slate-800 hover:border-slate-400"
                                    }`}
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={env.publicUrl}
                                        alt={env.name}
                                        className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                                    />
                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-1 py-1 text-center">
                                        <span className="text-[9px] font-bold text-white leading-tight block truncate">
                                            {env.emoji} {env.name}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Apresentador / Boneco 2D & 3D */}
                <div className="space-y-2 pt-1 border-t border-border/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                            <UserRound className="h-3.5 w-3.5 text-purple-600" />
                            Apresentador 2D &amp; 3D (opcional — entra sem caixinha no Gancho e no CTA)
                        </Label>
                        <div>
                            <input
                                ref={charUploadRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (!f) return;
                                    const r = new FileReader();
                                    r.onload = () => {
                                        if (typeof r.result === "string") {
                                            setCustomCharacterBase64(r.result);
                                            toast.success("Mascote/Avatar próprio carregado!");
                                        }
                                    };
                                    r.readAsDataURL(f);
                                    e.target.value = "";
                                }}
                            />
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => charUploadRef.current?.click()}
                                className="h-6 text-[11px] px-2 gap-1"
                            >
                                <Upload className="h-3 w-3" />
                                Subir Mascote
                            </Button>
                        </div>
                    </div>

                    {customCharacterBase64 && (
                        <div className="flex items-center gap-2.5 rounded-lg border border-purple-500/40 bg-purple-500/5 p-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={customCharacterBase64}
                                alt="Mascote próprio"
                                className="h-11 w-11 rounded-lg object-cover border"
                            />
                            <div className="flex-1 text-xs">
                                <p className="font-semibold text-purple-700 dark:text-purple-300">Mascote/Avatar próprio ativo</p>
                                <p className="text-[10px] text-muted-foreground">Aparecerá animado no canto estúdio durante o vídeo.</p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setCustomCharacterBase64(null)}
                                className="h-7 text-xs text-red-600"
                            >
                                <X className="h-3.5 w-3.5" />
                            </Button>
                        </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setCustomCharacterBase64(null);
                                setCharacterId("none");
                            }}
                            className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                                !customCharacterBase64 && characterId === "none"
                                    ? "border-purple-600 bg-purple-50/70 dark:bg-purple-950/30 ring-1 ring-purple-600/30"
                                    : "border-slate-200 dark:border-slate-800 hover:bg-muted/50"
                            }`}
                        >
                            <div className="h-11 w-11 rounded-lg bg-muted flex items-center justify-center shrink-0">
                                <X className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-xs font-semibold truncate">Só Produto</div>
                                <div className="text-[10px] text-muted-foreground leading-tight">Sem apresentador</div>
                            </div>
                        </button>

                        {VIRAL_CHARACTERS.map((ch) => {
                            const selected = !customCharacterBase64 && characterId === ch.id;
                            return (
                                <button
                                    key={ch.id}
                                    type="button"
                                    onClick={() => {
                                        setCustomCharacterBase64(null);
                                        setCharacterId(ch.id);
                                    }}
                                    className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                                        selected
                                            ? "border-purple-600 bg-purple-50/70 dark:bg-purple-950/30 ring-1 ring-purple-600/30"
                                            : "border-slate-200 dark:border-slate-800 hover:bg-muted/50"
                                    }`}
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={ch.previewUrl}
                                        alt={ch.name}
                                        className="h-11 w-11 rounded-lg object-cover object-top border shrink-0 bg-slate-50"
                                    />
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1">
                                            <span className="text-xs font-semibold truncate">{ch.name}</span>
                                            <Badge variant="outline" className="text-[9px] px-1 py-0 h-4">
                                                {ch.styleTag}
                                            </Badge>
                                        </div>
                                        <div className="text-[10px] text-muted-foreground leading-tight line-clamp-1">
                                            Recortado • Gancho &amp; CTA
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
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
                        Gerar Vídeo Viral 9:16 (
                        {mode === "before-after"
                            ? "Antes vs Depois Pro"
                            : mode === "infinite-canvas"
                              ? "Infinite Canvas"
                              : "World-Pan"}{" "}
                        • {durationTarget}s)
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
                        <div className="pt-2 border-t space-y-2.5">
                            {/* Status claro do envio ao Google Drive */}
                            <div className="flex items-center justify-between gap-2 flex-wrap rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs">
                                {activeJob.resultItem.savedToDrive && activeJob.resultItem.driveWebViewLink ? (
                                    <>
                                        <span className="text-sky-700 dark:text-sky-300 font-medium flex items-center gap-1.5">
                                            <Cloud className="h-4 w-4 shrink-0" />
                                            Enviado ao Google Drive ✓ (preview + WhatsApp ativos por 24h)
                                        </span>
                                        <a
                                            href={activeJob.resultItem.driveWebViewLink}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold"
                                        >
                                            <ExternalLink className="h-3 w-3" />
                                            Abrir no Drive
                                        </a>
                                    </>
                                ) : activeJob.driveUploadStatus === "error" ? (
                                    <span className="text-amber-700 dark:text-amber-300 text-[11px]">
                                        ⚠️ Não foi possível enviar ao Drive ({activeJob.driveUploadError || "erro"}). Vídeo disponível localmente por 24h.
                                    </span>
                                ) : (
                                    <span className="text-muted-foreground text-[11px] flex items-center gap-1.5">
                                        <CloudOff className="h-3.5 w-3.5" />
                                        Google Drive não conectado — vídeo salvo no servidor por 24h.
                                    </span>
                                )}
                            </div>

                            {/* Ações diretas: Máquina de Vendas + WhatsApp + Baixar MP4 */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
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
                                        {j.resultItem.savedToDrive && j.resultItem.driveWebViewLink ? (
                                            <a
                                                href={j.resultItem.driveWebViewLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 h-7 px-2 rounded-md bg-sky-600/15 text-sky-700 dark:text-sky-300 text-[11px] font-medium hover:bg-sky-600/25"
                                            >
                                                <Cloud className="h-3 w-3" />
                                                Drive
                                            </a>
                                        ) : (
                                            <>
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
                                            </>
                                        )}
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
