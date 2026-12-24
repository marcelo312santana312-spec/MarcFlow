"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
    MessageSquarePlus,
    Lightbulb,
    HelpCircle,
    Bug,
    Send,
    Loader2,
    ArrowLeft,
    CheckCircle2,
    Clock,
    MessageSquare,
    ShieldCheck,
    ExternalLink,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type FeedbackType = "SUGGESTION" | "QUESTION" | "BUG";
type FeedbackStatus = "OPEN" | "IN_REVIEW" | "ANSWERED" | "RESOLVED";

interface FeedbackMessageItem {
    id: string;
    content: string;
    isAdminReply: boolean;
    createdAt: string;
    sender?: {
        id: string;
        name: string | null;
        email: string;
        role: string;
    };
}

interface FeedbackSummary {
    id: string;
    type: FeedbackType;
    subject: string;
    pageUrl: string | null;
    status: FeedbackStatus;
    unreadByUser: boolean;
    unreadByAdmin: boolean;
    createdAt: string;
    updatedAt: string;
    messageCount: number;
    lastMessage: {
        id: string;
        content: string;
        isAdminReply: boolean;
        createdAt: string;
    } | null;
}

interface FeedbackDetail {
    id: string;
    type: FeedbackType;
    subject: string;
    pageUrl: string | null;
    status: FeedbackStatus;
    createdAt: string;
    updatedAt: string;
    messages: FeedbackMessageItem[];
}

const TYPE_META: Record<FeedbackType, { label: string; icon: React.ElementType; badgeClass: string }> = {
    SUGGESTION: {
        label: "Sugestão",
        icon: Lightbulb,
        badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    },
    QUESTION: {
        label: "Dúvida",
        icon: HelpCircle,
        badgeClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
    },
    BUG: {
        label: "Problema",
        icon: Bug,
        badgeClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    },
};

const STATUS_META: Record<FeedbackStatus, { label: string; badgeClass: string }> = {
    OPEN: {
        label: "Aberta",
        badgeClass: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30",
    },
    IN_REVIEW: {
        label: "Em análise",
        badgeClass: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30",
    },
    ANSWERED: {
        label: "Respondida",
        badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    },
    RESOLVED: {
        label: "Resolvida",
        badgeClass: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-500/30",
    },
};

function formatDateTime(iso: string) {
    try {
        return new Date(iso).toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return "";
    }
}

const INTRO_STORAGE_KEY = "marcflow_feedback_intro_seen_v1";

export function FeedbackWidget() {
    const pathname = usePathname();
    const router = useRouter();
    const { data: session } = useSession();
    // @ts-ignore
    const isSuperAdmin = session?.user?.role === "SUPERADMIN";

    const [open, setOpen] = useState(false);
    const [showIntro, setShowIntro] = useState(false);
    const [activeTab, setActiveTab] = useState<"new" | "history">("new");

    // New feedback form
    const [type, setType] = useState<FeedbackType>("SUGGESTION");
    const [subject, setSubject] = useState("");
    const [message, setMessage] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // History & detail
    const [items, setItems] = useState<FeedbackSummary[]>([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [adminUnreadCount, setAdminUnreadCount] = useState(0);
    const [loadingList, setLoadingList] = useState(false);

    const [selectedThread, setSelectedThread] = useState<FeedbackDetail | null>(null);
    const [loadingThread, setLoadingThread] = useState(false);
    const [replyText, setReplyText] = useState("");
    const [sendingReply, setSendingReply] = useState(false);

    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    const fetchSummary = useCallback(async (silent = false) => {
        if (!silent) setLoadingList(true);
        try {
            const res = await fetch("/api/feedback", { cache: "no-store" });
            const json = await res.json();
            if (json?.status && json?.data) {
                setItems(json.data.items || []);
                setUnreadCount(json.data.unreadCount || 0);
                setAdminUnreadCount(json.data.adminUnreadCount || 0);
            }
        } catch {
            // silent failure for background polling
        } finally {
            if (!silent) setLoadingList(false);
        }
    }, []);

    useEffect(() => {
        fetchSummary(true);
        const timer = setInterval(() => fetchSummary(true), 60000);
        return () => clearInterval(timer);
    }, [fetchSummary]);

    useEffect(() => {
        try {
            if (localStorage.getItem(INTRO_STORAGE_KEY) === "1") return;
        } catch {
            return;
        }
        const t = setTimeout(() => setShowIntro(true), 800);
        return () => clearTimeout(t);
    }, []);

    const dismissIntro = useCallback(() => {
        setShowIntro(false);
        try {
            localStorage.setItem(INTRO_STORAGE_KEY, "1");
        } catch {}
    }, []);

    useEffect(() => {
        if (open) {
            fetchSummary(false);
        }
    }, [open, fetchSummary]);

    useEffect(() => {
        if (selectedThread?.messages?.length) {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }
    }, [selectedThread?.messages?.length]);

    const openThread = async (id: string) => {
        setLoadingThread(true);
        try {
            const res = await fetch(`/api/feedback/${id}`, { cache: "no-store" });
            const json = await res.json();
            if (json?.status && json?.data) {
                setSelectedThread(json.data);
                fetchSummary(true);
            } else {
                toast.error(json?.message || "Não foi possível abrir a conversa.");
            }
        } catch {
            toast.error("Erro ao abrir conversa.");
        } finally {
            setLoadingThread(false);
        }
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (subject.trim().length < 3 || message.trim().length < 3) {
            toast.error("Preencha o assunto e a mensagem.");
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch("/api/feedback", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type,
                    subject: subject.trim(),
                    message: message.trim(),
                    pageUrl: pathname || "/dashboard",
                }),
            });
            const json = await res.json();
            if (json?.status && json?.data) {
                toast.success("Sua mensagem foi enviada para o administrador!");
                setSubject("");
                setMessage("");
                setActiveTab("history");
                setSelectedThread(json.data);
                fetchSummary(true);
            } else {
                toast.error(json?.message || "Erro ao enviar mensagem.");
            }
        } catch {
            toast.error("Erro de conexão ao enviar mensagem.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSendReply = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedThread || !replyText.trim()) return;
        setSendingReply(true);
        try {
            const res = await fetch(`/api/feedback/${selectedThread.id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: replyText.trim(), asAdmin: false }),
            });
            const json = await res.json();
            if (json?.status && json?.data?.message) {
                setReplyText("");
                setSelectedThread((prev) =>
                    prev
                        ? {
                              ...prev,
                              status: json.data.feedback?.status || prev.status,
                              messages: [...prev.messages, json.data.message],
                          }
                        : prev
                );
                fetchSummary(true);
            } else {
                toast.error(json?.message || "Erro ao enviar resposta.");
            }
        } catch {
            toast.error("Erro ao enviar resposta.");
        } finally {
            setSendingReply(false);
        }
    };

    const handleMarkResolved = async () => {
        if (!selectedThread) return;
        try {
            const res = await fetch(`/api/feedback/${selectedThread.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "RESOLVED" }),
            });
            const json = await res.json();
            if (json?.status) {
                toast.success("Interação marcada como resolvida!");
                setSelectedThread((prev) => (prev ? { ...prev, status: "RESOLVED" } : prev));
                fetchSummary(true);
            }
        } catch {
            toast.error("Erro ao atualizar status.");
        }
    };

    // Hide floating button on the admin feedback page and chat screen to avoid overlapping the message composer
    if (pathname === "/dashboard/feedback" || pathname?.startsWith("/dashboard/chat")) return null;

    const badgeTotal = isSuperAdmin ? adminUnreadCount + unreadCount : unreadCount;

    return (
        <>
            {showIntro && !open && (
                <div
                    role="status"
                    className="fixed bottom-20 right-5 z-40 w-72 rounded-2xl border bg-popover text-popover-foreground shadow-xl p-3.5 animate-in fade-in slide-in-from-bottom-2 duration-300"
                >
                    <div className="flex items-start gap-2.5">
                        <div className="h-8 w-8 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5">
                            <Lightbulb className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-1">
                                <p className="text-xs font-semibold leading-snug">
                                    Dúvidas ou sugestões?
                                </p>
                                <button
                                    type="button"
                                    onClick={dismissIntro}
                                    aria-label="Fechar aviso"
                                    className="text-muted-foreground hover:text-foreground transition-colors p-0.5 -mr-1 -mt-0.5 cursor-pointer"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </div>
                            <p className="text-[11px] text-muted-foreground leading-relaxed mt-1">
                                Clique neste botão sempre que quiser tirar uma dúvida ou sugerir melhorias no sistema.
                            </p>
                            <div className="flex items-center justify-end gap-2 mt-2.5">
                                <button
                                    type="button"
                                    onClick={dismissIntro}
                                    className="text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                >
                                    Entendi
                                </button>
                                <Button
                                    size="sm"
                                    className="h-6 px-2.5 text-[11px]"
                                    onClick={() => {
                                        dismissIntro();
                                        setOpen(true);
                                    }}
                                >
                                    Enviar agora
                                </Button>
                            </div>
                        </div>
                    </div>
                    <div className="absolute -bottom-1.5 right-4 h-3 w-3 rotate-45 border-r border-b bg-popover" />
                </div>
            )}

            <button
                type="button"
                onClick={() => {
                    if (showIntro) dismissIntro();
                    setOpen(true);
                }}
                aria-label="Dúvidas e Sugestões"
                title="Dúvidas e Sugestões de Melhoria"
                className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 hover:shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer"
            >
                <MessageSquarePlus className="h-5 w-5" />
                {badgeTotal > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white shadow ring-2 ring-background">
                        {badgeTotal > 99 ? "99+" : badgeTotal}
                    </span>
                )}
            </button>

            <Dialog
                open={open}
                onOpenChange={(next) => {
                    setOpen(next);
                    if (!next) setSelectedThread(null);
                }}
            >
                <DialogContent className="sm:max-w-[540px] max-h-[88vh] flex flex-col p-0 overflow-hidden">
                    <DialogHeader className="px-5 pt-5 pb-3 border-b bg-muted/30">
                        <div className="flex items-start justify-between gap-3 pr-6">
                            <div>
                                <DialogTitle className="flex items-center gap-2 text-lg">
                                    <MessageSquarePlus className="h-5 w-5 text-primary" />
                                    Dúvidas &amp; Sugestões
                                </DialogTitle>
                                <DialogDescription className="text-xs mt-1">
                                    Envie uma dúvida, ideia de melhoria ou relate um problema diretamente para a equipe.
                                </DialogDescription>
                            </div>
                            {isSuperAdmin && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="shrink-0 gap-1.5 text-xs"
                                    onClick={() => {
                                        setOpen(false);
                                        router.push("/dashboard/feedback");
                                    }}
                                >
                                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                                    Painel Admin
                                    {adminUnreadCount > 0 && (
                                        <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                                            {adminUnreadCount}
                                        </Badge>
                                    )}
                                    <ExternalLink className="h-3 w-3 opacity-60" />
                                </Button>
                            )}
                        </div>
                    </DialogHeader>

                    {selectedThread ? (
                        <div className="flex flex-col flex-1 min-h-0">
                            <div className="flex items-center justify-between gap-2 px-5 py-2.5 border-b bg-background">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 shrink-0"
                                        onClick={() => setSelectedThread(null)}
                                    >
                                        <ArrowLeft className="h-4 w-4" />
                                    </Button>
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold truncate">{selectedThread.subject}</p>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            <Badge
                                                variant="outline"
                                                className={`text-[10px] px-1.5 py-0 ${TYPE_META[selectedThread.type]?.badgeClass || ""}`}
                                            >
                                                {TYPE_META[selectedThread.type]?.label || selectedThread.type}
                                            </Badge>
                                            <Badge
                                                variant="outline"
                                                className={`text-[10px] px-1.5 py-0 ${STATUS_META[selectedThread.status]?.badgeClass || ""}`}
                                            >
                                                {STATUS_META[selectedThread.status]?.label || selectedThread.status}
                                            </Badge>
                                        </div>
                                    </div>
                                </div>
                                {selectedThread.status !== "RESOLVED" && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-xs h-7 gap-1 shrink-0"
                                        onClick={handleMarkResolved}
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                        Resolver
                                    </Button>
                                )}
                            </div>

                            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-muted/15 min-h-[240px] max-h-[420px]">
                                {loadingThread ? (
                                    <div className="flex items-center justify-center py-10 text-muted-foreground">
                                        <Loader2 className="h-5 w-5 animate-spin mr-2" />
                                        Carregando mensagens...
                                    </div>
                                ) : (
                                    selectedThread.messages.map((m) => (
                                        <div
                                            key={m.id}
                                            className={`flex flex-col ${m.isAdminReply ? "items-start" : "items-end"}`}
                                        >
                                            <div
                                                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                                                    m.isAdminReply
                                                        ? "bg-card border text-card-foreground rounded-tl-sm"
                                                        : "bg-primary text-primary-foreground rounded-tr-sm"
                                                }`}
                                            >
                                                {m.isAdminReply && (
                                                    <div className="flex items-center gap-1 text-[11px] font-semibold text-primary mb-1">
                                                        <ShieldCheck className="h-3 w-3" />
                                                        {m.sender?.name || "Administrador"}
                                                    </div>
                                                )}
                                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                                    {m.content}
                                                </p>
                                            </div>
                                            <span className="text-[10px] text-muted-foreground mt-1 px-1">
                                                {formatDateTime(m.createdAt)}
                                            </span>
                                        </div>
                                    ))
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            <form onSubmit={handleSendReply} className="p-3 border-t bg-background flex gap-2">
                                <Input
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    placeholder="Escreva uma nova mensagem..."
                                    disabled={sendingReply}
                                    className="flex-1"
                                />
                                <Button type="submit" size="sm" disabled={sendingReply || !replyText.trim()}>
                                    {sendingReply ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <Send className="h-4 w-4" />
                                    )}
                                </Button>
                            </form>
                        </div>
                    ) : (
                        <Tabs
                            value={activeTab}
                            onValueChange={(v) => setActiveTab(v as "new" | "history")}
                            className="flex flex-col flex-1 min-h-0"
                        >
                            <div className="px-5 pt-3">
                                <TabsList className="grid w-full grid-cols-2">
                                    <TabsTrigger value="new">Nova mensagem</TabsTrigger>
                                    <TabsTrigger value="history" className="gap-1.5">
                                        Minhas interações
                                        {unreadCount > 0 && (
                                            <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                                                {unreadCount}
                                            </Badge>
                                        )}
                                    </TabsTrigger>
                                </TabsList>
                            </div>

                            <TabsContent value="new" className="p-5 pt-4 m-0 overflow-y-auto">
                                <form onSubmit={handleCreate} className="space-y-4">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-medium">Tipo de interação</Label>
                                        <div className="grid grid-cols-3 gap-2">
                                            {(["SUGGESTION", "QUESTION", "BUG"] as FeedbackType[]).map((opt) => {
                                                const meta = TYPE_META[opt];
                                                const Icon = meta.icon;
                                                const active = type === opt;
                                                return (
                                                    <button
                                                        key={opt}
                                                        type="button"
                                                        onClick={() => setType(opt)}
                                                        className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-xs font-medium transition-all cursor-pointer ${
                                                            active
                                                                ? "border-primary bg-primary/10 text-primary shadow-sm"
                                                                : "border-border hover:bg-muted/60 text-muted-foreground"
                                                        }`}
                                                    >
                                                        <Icon className="h-4 w-4" />
                                                        {meta.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="feedback-subject" className="text-xs font-medium">
                                            Assunto
                                        </Label>
                                        <Input
                                            id="feedback-subject"
                                            value={subject}
                                            onChange={(e) => setSubject(e.target.value)}
                                            placeholder={
                                                type === "SUGGESTION"
                                                    ? "Ex.: Adicionar filtro por data nos relatórios"
                                                    : type === "QUESTION"
                                                    ? "Ex.: Como conectar um segundo número no WhatsApp?"
                                                    : "Ex.: Erro ao exportar CSV nos fluxos"
                                            }
                                            maxLength={200}
                                            required
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="feedback-message" className="text-xs font-medium">
                                            Detalhes
                                        </Label>
                                        <Textarea
                                            id="feedback-message"
                                            value={message}
                                            onChange={(e) => setMessage(e.target.value)}
                                            placeholder="Explique sua dúvida ou sugestão com o máximo de detalhes..."
                                            rows={4}
                                            maxLength={4000}
                                            required
                                        />
                                    </div>

                                    <div className="flex items-center justify-between pt-1">
                                        <span className="text-[11px] text-muted-foreground truncate max-w-[260px]">
                                            Tela atual: <code className="text-[10px]">{pathname || "/dashboard"}</code>
                                        </span>
                                        <Button type="submit" disabled={submitting} className="gap-1.5">
                                            {submitting ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <Send className="h-4 w-4" />
                                            )}
                                            Enviar
                                        </Button>
                                    </div>
                                </form>
                            </TabsContent>

                            <TabsContent
                                value="history"
                                className="p-5 pt-3 m-0 overflow-y-auto max-h-[430px] space-y-2.5"
                            >
                                {loadingList ? (
                                    <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                        Carregando suas interações...
                                    </div>
                                ) : items.length === 0 ? (
                                    <div className="text-center py-10 text-muted-foreground space-y-2">
                                        <MessageSquare className="h-8 w-8 mx-auto opacity-30" />
                                        <p className="text-sm font-medium">Nenhuma interação ainda</p>
                                        <p className="text-xs">
                                            Envie sua primeira dúvida ou sugestão na aba ao lado.
                                        </p>
                                    </div>
                                ) : (
                                    items.map((item) => {
                                        const typeMeta = TYPE_META[item.type] || TYPE_META.SUGGESTION;
                                        const statusMeta = STATUS_META[item.status] || STATUS_META.OPEN;
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => openThread(item.id)}
                                                className={`w-full text-left rounded-xl border p-3.5 transition-all hover:border-primary/40 hover:bg-muted/40 cursor-pointer ${
                                                    item.unreadByUser ? "border-primary/50 bg-primary/5" : "bg-card"
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        {item.unreadByUser && (
                                                            <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                                                        )}
                                                        <p className="text-sm font-semibold truncate">{item.subject}</p>
                                                    </div>
                                                    <Badge
                                                        variant="outline"
                                                        className={`text-[10px] shrink-0 ${statusMeta.badgeClass}`}
                                                    >
                                                        {statusMeta.label}
                                                    </Badge>
                                                </div>
                                                {item.lastMessage && (
                                                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                                                        {item.lastMessage.isAdminReply ? "Admin: " : "Você: "}
                                                        {item.lastMessage.content}
                                                    </p>
                                                )}
                                                <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-muted-foreground">
                                                    <div className="flex items-center gap-1.5">
                                                        <Badge
                                                            variant="outline"
                                                            className={`text-[10px] px-1.5 py-0 ${typeMeta.badgeClass}`}
                                                        >
                                                            {typeMeta.label}
                                                        </Badge>
                                                        <span>
                                                            {item.messageCount}{" "}
                                                            {item.messageCount === 1 ? "mensagem" : "mensagens"}
                                                        </span>
                                                    </div>
                                                    <span className="flex items-center gap-1">
                                                        <Clock className="h-3 w-3" />
                                                        {formatDateTime(item.updatedAt)}
                                                    </span>
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </TabsContent>
                        </Tabs>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
