"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
    MessageSquareHeart,
    Search,
    RefreshCw,
    Lightbulb,
    HelpCircle,
    Bug,
    Send,
    Loader2,
    ShieldCheck,
    User as UserIcon,
    Clock,
    Globe,
    Trash2,
    CheckCircle2,
    Inbox,
    ShieldAlert,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

type FeedbackType = "SUGGESTION" | "QUESTION" | "BUG";
type FeedbackStatus = "OPEN" | "IN_REVIEW" | "ANSWERED" | "RESOLVED";

interface UserInfo {
    id: string;
    name: string | null;
    email: string;
    role: string;
}

interface FeedbackSummary {
    id: string;
    userId: string;
    user: UserInfo;
    type: FeedbackType;
    subject: string;
    pageUrl: string | null;
    status: FeedbackStatus;
    unreadByAdmin: boolean;
    unreadByUser: boolean;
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

interface FeedbackMessageItem {
    id: string;
    content: string;
    isAdminReply: boolean;
    createdAt: string;
    sender: UserInfo;
}

interface FeedbackDetail {
    id: string;
    userId: string;
    user: UserInfo;
    type: FeedbackType;
    subject: string;
    pageUrl: string | null;
    status: FeedbackStatus;
    unreadByAdmin: boolean;
    unreadByUser: boolean;
    createdAt: string;
    updatedAt: string;
    messages: FeedbackMessageItem[];
}

interface Stats {
    total: number;
    open: number;
    inReview: number;
    answered: number;
    resolved: number;
    unreadByAdmin: number;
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
            year: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return "";
    }
}

export default function AdminFeedbackPage() {
    const { data: session, status: sessionStatus } = useSession();
    // @ts-ignore
    const isSuperAdmin = session?.user?.role === "SUPERADMIN";

    const [items, setItems] = useState<FeedbackSummary[]>([]);
    const [stats, setStats] = useState<Stats>({
        total: 0,
        open: 0,
        inReview: 0,
        answered: 0,
        resolved: 0,
        unreadByAdmin: 0,
    });
    const [loading, setLoading] = useState(true);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");
    const [typeFilter, setTypeFilter] = useState("ALL");

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [detail, setDetail] = useState<FeedbackDetail | null>(null);
    const [loadingDetail, setLoadingDetail] = useState(false);

    const [replyText, setReplyText] = useState("");
    const [sendingReply, setSendingReply] = useState(false);
    const [updatingStatus, setUpdatingStatus] = useState(false);
    const [deleting, setDeleting] = useState(false);

    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    const fetchList = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ scope: "admin" });
            if (statusFilter !== "ALL") params.set("status", statusFilter);
            if (typeFilter !== "ALL") params.set("type", typeFilter);
            if (search.trim()) params.set("q", search.trim());

            const res = await fetch(`/api/feedback?${params.toString()}`, { cache: "no-store" });
            const json = await res.json();
            if (json?.status && json?.data) {
                setItems(json.data.items || []);
                if (json.data.stats) setStats(json.data.stats);
            } else {
                toast.error(json?.message || "Erro ao carregar interações.");
            }
        } catch {
            toast.error("Erro de conexão ao carregar interações.");
        } finally {
            setLoading(false);
        }
    }, [statusFilter, typeFilter, search]);

    useEffect(() => {
        if (sessionStatus === "authenticated" && isSuperAdmin) {
            fetchList();
        }
    }, [sessionStatus, isSuperAdmin, fetchList]);

    const openDetail = useCallback(async (id: string) => {
        setSelectedId(id);
        setLoadingDetail(true);
        try {
            const res = await fetch(`/api/feedback/${id}?scope=admin`, { cache: "no-store" });
            const json = await res.json();
            if (json?.status && json?.data) {
                setDetail(json.data);
                setItems((prev) =>
                    prev.map((item) => (item.id === id ? { ...item, unreadByAdmin: false } : item))
                );
                setStats((prev) => {
                    const wasUnread = items.find((i) => i.id === id)?.unreadByAdmin;
                    return wasUnread
                        ? { ...prev, unreadByAdmin: Math.max(0, prev.unreadByAdmin - 1) }
                        : prev;
                });
            } else {
                toast.error(json?.message || "Não foi possível abrir a interação.");
            }
        } catch {
            toast.error("Erro ao abrir conversa.");
        } finally {
            setLoadingDetail(false);
        }
    }, [items]);

    useEffect(() => {
        if (detail?.messages?.length) {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }
    }, [detail?.messages?.length]);

    const handleReply = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!detail || !replyText.trim()) return;
        setSendingReply(true);
        try {
            const res = await fetch(`/api/feedback/${detail.id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: replyText.trim(), asAdmin: true }),
            });
            const json = await res.json();
            if (json?.status && json?.data?.message) {
                setReplyText("");
                const newMsg: FeedbackMessageItem = json.data.message;
                const nextStatus: FeedbackStatus = json.data.feedback?.status || detail.status;
                setDetail((prev) =>
                    prev
                        ? {
                              ...prev,
                              status: nextStatus,
                              messages: [...prev.messages, newMsg],
                          }
                        : prev
                );
                toast.success("Resposta enviada ao usuário!");
                fetchList();
            } else {
                toast.error(json?.message || "Erro ao enviar resposta.");
            }
        } catch {
            toast.error("Erro de conexão ao enviar resposta.");
        } finally {
            setSendingReply(false);
        }
    };

    const handleStatusChange = async (nextStatus: FeedbackStatus) => {
        if (!detail) return;
        setUpdatingStatus(true);
        try {
            const res = await fetch(`/api/feedback/${detail.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: nextStatus }),
            });
            const json = await res.json();
            if (json?.status) {
                setDetail((prev) => (prev ? { ...prev, status: nextStatus } : prev));
                toast.success(`Status alterado para "${STATUS_META[nextStatus].label}".`);
                fetchList();
            } else {
                toast.error(json?.message || "Erro ao atualizar status.");
            }
        } catch {
            toast.error("Erro ao atualizar status.");
        } finally {
            setUpdatingStatus(false);
        }
    };

    const handleDelete = async () => {
        if (!detail) return;
        if (!window.confirm("Deseja realmente excluir esta interação e todo o histórico de mensagens?")) {
            return;
        }
        setDeleting(true);
        try {
            const res = await fetch(`/api/feedback/${detail.id}`, { method: "DELETE" });
            const json = await res.json();
            if (json?.status) {
                toast.success("Interação removida.");
                setDetail(null);
                setSelectedId(null);
                fetchList();
            } else {
                toast.error(json?.message || "Erro ao remover.");
            }
        } catch {
            toast.error("Erro ao remover interação.");
        } finally {
            setDeleting(false);
        }
    };

    if (sessionStatus === "loading") {
        return (
            <div className="flex items-center justify-center h-64 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Carregando...
            </div>
        );
    }

    if (!isSuperAdmin) {
        return (
            <Card className="max-w-lg mx-auto mt-10">
                <CardContent className="pt-8 pb-8 text-center space-y-3">
                    <ShieldAlert className="h-10 w-10 text-rose-500 mx-auto" />
                    <h2 className="text-lg font-semibold">Acesso restrito ao Administrador</h2>
                    <p className="text-sm text-muted-foreground">
                        Esta página é exclusiva do SuperAdmin para gerenciar dúvidas e sugestões dos usuários.
                    </p>
                </CardContent>
            </Card>
        );
    }

    return (
        <div className="space-y-5 max-w-[1440px] mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                        <MessageSquareHeart className="h-6 w-6 text-primary" />
                        Dúvidas &amp; Sugestões dos Usuários
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Acompanhe todas as interações enviadas pelo botão flutuante e responda diretamente aos usuários.
                    </p>
                </div>
                <Button variant="outline" size="sm" onClick={fetchList} disabled={loading} className="gap-1.5 w-fit">
                    <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                    Atualizar
                </Button>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card>
                    <CardHeader className="pb-1.5 pt-4 px-4">
                        <CardTitle className="text-xs font-medium text-muted-foreground">
                            Total de Interações
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4">
                        <div className="text-2xl font-bold">{stats.total}</div>
                    </CardContent>
                </Card>

                <Card className={stats.unreadByAdmin > 0 ? "border-rose-500/40 bg-rose-500/5" : ""}>
                    <CardHeader className="pb-1.5 pt-4 px-4">
                        <CardTitle className="text-xs font-medium text-muted-foreground">
                            Não Lidas (Ação Admin)
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4">
                        <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">
                            {stats.unreadByAdmin}
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-1.5 pt-4 px-4">
                        <CardTitle className="text-xs font-medium text-muted-foreground">
                            Abertas / Em Análise
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4">
                        <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                            {stats.open + stats.inReview}
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-1.5 pt-4 px-4">
                        <CardTitle className="text-xs font-medium text-muted-foreground">
                            Respondidas / Resolvidas
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4">
                        <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                            {stats.answered + stats.resolved}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                    <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar por assunto, mensagem, nome ou e-mail do usuário..."
                        className="pl-9"
                    />
                </div>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="w-full sm:w-[170px]">
                        <SelectValue placeholder="Tipo" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="ALL">Todos os tipos</SelectItem>
                        <SelectItem value="SUGGESTION">Sugestão</SelectItem>
                        <SelectItem value="QUESTION">Dúvida</SelectItem>
                        <SelectItem value="BUG">Problema</SelectItem>
                    </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-full sm:w-[170px]">
                        <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="ALL">Todos os status</SelectItem>
                        <SelectItem value="OPEN">Aberta</SelectItem>
                        <SelectItem value="IN_REVIEW">Em análise</SelectItem>
                        <SelectItem value="ANSWERED">Respondida</SelectItem>
                        <SelectItem value="RESOLVED">Resolvida</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            {/* Master-Detail Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
                {/* List */}
                <Card className="lg:col-span-5 flex flex-col overflow-hidden max-h-[680px]">
                    <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Interações ({items.length})
                        </span>
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y">
                        {loading ? (
                            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                Carregando...
                            </div>
                        ) : items.length === 0 ? (
                            <div className="text-center py-16 px-4 text-muted-foreground space-y-2">
                                <Inbox className="h-9 w-9 mx-auto opacity-30" />
                                <p className="text-sm font-medium">Nenhuma interação encontrada</p>
                                <p className="text-xs">
                                    Quando os usuários enviarem dúvidas ou sugestões pelo botão flutuante, elas aparecerão aqui.
                                </p>
                            </div>
                        ) : (
                            items.map((item) => {
                                const typeMeta = TYPE_META[item.type] || TYPE_META.SUGGESTION;
                                const statusMeta = STATUS_META[item.status] || STATUS_META.OPEN;
                                const isSelected = selectedId === item.id;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => openDetail(item.id)}
                                        className={`w-full text-left p-4 transition-colors hover:bg-muted/50 cursor-pointer ${
                                            isSelected
                                                ? "bg-primary/10 border-l-2 border-l-primary"
                                                : item.unreadByAdmin
                                                ? "bg-rose-500/5"
                                                : ""
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                {item.unreadByAdmin && (
                                                    <span
                                                        className="h-2 w-2 rounded-full bg-rose-500 shrink-0"
                                                        title="Não lida"
                                                    />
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

                                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                                            <UserIcon className="h-3 w-3 shrink-0" />
                                            <span className="truncate font-medium text-foreground/80">
                                                {item.user.name || item.user.email}
                                            </span>
                                            {item.user.name && (
                                                <span className="truncate opacity-70">({item.user.email})</span>
                                            )}
                                        </div>

                                        {item.lastMessage && (
                                            <p className="text-xs text-muted-foreground line-clamp-2 mt-1.5">
                                                {item.lastMessage.isAdminReply ? "Você: " : ""}
                                                {item.lastMessage.content}
                                            </p>
                                        )}

                                        <div className="flex items-center justify-between gap-2 mt-2.5 text-[11px] text-muted-foreground">
                                            <div className="flex items-center gap-1.5">
                                                <Badge
                                                    variant="outline"
                                                    className={`text-[10px] px-1.5 py-0 ${typeMeta.badgeClass}`}
                                                >
                                                    {typeMeta.label}
                                                </Badge>
                                                <span>
                                                    {item.messageCount}{" "}
                                                    {item.messageCount === 1 ? "msg" : "msgs"}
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
                    </div>
                </Card>

                {/* Conversation Detail */}
                <Card className="lg:col-span-7 flex flex-col overflow-hidden max-h-[680px]">
                    {!selectedId ? (
                        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted-foreground space-y-2">
                            <MessageSquareHeart className="h-10 w-10 opacity-25" />
                            <p className="text-sm font-medium">Selecione uma interação à esquerda</p>
                            <p className="text-xs max-w-sm">
                                Clique em qualquer dúvida ou sugestão para ler todo o histórico e responder ao usuário.
                            </p>
                        </div>
                    ) : loadingDetail || !detail ? (
                        <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
                            <Loader2 className="h-5 w-5 animate-spin mr-2" />
                            Carregando histórico...
                        </div>
                    ) : (
                        <>
                            {/* Detail Header */}
                            <div className="p-4 border-b bg-muted/20 space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <Badge
                                                variant="outline"
                                                className={`text-[11px] ${TYPE_META[detail.type]?.badgeClass || ""}`}
                                            >
                                                {TYPE_META[detail.type]?.label || detail.type}
                                            </Badge>
                                            <h2 className="text-base font-bold break-words">{detail.subject}</h2>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1.5">
                                            <span className="flex items-center gap-1">
                                                <UserIcon className="h-3.5 w-3.5" />
                                                <strong>{detail.user.name || "Sem nome"}</strong> ({detail.user.email})
                                            </span>
                                            {detail.pageUrl && (
                                                <span className="flex items-center gap-1">
                                                    <Globe className="h-3.5 w-3.5" />
                                                    <code>{detail.pageUrl}</code>
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <Select
                                            value={detail.status}
                                            onValueChange={(v) => handleStatusChange(v as FeedbackStatus)}
                                            disabled={updatingStatus}
                                        >
                                            <SelectTrigger className="w-[140px] h-8 text-xs">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="OPEN">Aberta</SelectItem>
                                                <SelectItem value="IN_REVIEW">Em análise</SelectItem>
                                                <SelectItem value="ANSWERED">Respondida</SelectItem>
                                                <SelectItem value="RESOLVED">Resolvida</SelectItem>
                                            </SelectContent>
                                        </Select>

                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 text-muted-foreground hover:text-rose-500"
                                            onClick={handleDelete}
                                            disabled={deleting}
                                            title="Excluir interação"
                                        >
                                            {deleting ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <Trash2 className="h-4 w-4" />
                                            )}
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            {/* Messages Timeline */}
                            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/10">
                                {detail.messages.map((m) => (
                                    <div
                                        key={m.id}
                                        className={`flex flex-col ${m.isAdminReply ? "items-end" : "items-start"}`}
                                    >
                                        <div
                                            className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                                                m.isAdminReply
                                                    ? "bg-primary text-primary-foreground rounded-tr-sm"
                                                    : "bg-card border text-card-foreground rounded-tl-sm"
                                            }`}
                                        >
                                            <div
                                                className={`flex items-center gap-1.5 text-[11px] font-semibold mb-1 ${
                                                    m.isAdminReply ? "text-primary-foreground/85" : "text-muted-foreground"
                                                }`}
                                            >
                                                {m.isAdminReply ? (
                                                    <>
                                                        <ShieldCheck className="h-3.5 w-3.5" />
                                                        Admin ({m.sender.name || m.sender.email})
                                                    </>
                                                ) : (
                                                    <>
                                                        <UserIcon className="h-3.5 w-3.5" />
                                                        {m.sender.name || m.sender.email}
                                                    </>
                                                )}
                                            </div>
                                            <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                                        </div>
                                        <span className="text-[10px] text-muted-foreground mt-1 px-1">
                                            {formatDateTime(m.createdAt)}
                                        </span>
                                    </div>
                                ))}
                                <div ref={messagesEndRef} />
                            </div>

                            {/* Reply Box */}
                            <form onSubmit={handleReply} className="p-3.5 border-t bg-background space-y-2">
                                <Textarea
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    onKeyDown={(e) => {
                                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                            e.preventDefault();
                                            handleReply();
                                        }
                                    }}
                                    placeholder="Escreva sua resposta para o usuário... (Ctrl+Enter para enviar)"
                                    rows={3}
                                    disabled={sendingReply}
                                />
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                        O usuário será notificado no botão flutuante assim que você responder.
                                    </span>
                                    <Button type="submit" size="sm" disabled={sendingReply || !replyText.trim()} className="gap-1.5">
                                        {sendingReply ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Send className="h-4 w-4" />
                                        )}
                                        Enviar Resposta
                                    </Button>
                                </div>
                            </form>
                        </>
                    )}
                </Card>
            </div>
        </div>
    );
}
