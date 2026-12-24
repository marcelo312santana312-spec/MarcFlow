"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession as useAuthSession } from "next-auth/react";
import { useSession as useWaSession } from "@/components/dashboard/session-provider";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CrmAnalyticsDashboard } from "@/components/crm/crm-analytics-dashboard";
import { CrmPublicFormsTab } from "@/components/crm/crm-public-forms-tab";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import {
    Kanban,
    BarChart3,
    Headphones,
    QrCode,
    Plus,
    Search,
    MessageSquare,
    Clock,
    DollarSign,
    TrendingUp,
    CheckCircle2,
    Trash2,
    Edit,
    Copy,
    Loader2,
    UserCheck,
    Bot,
    AlertTriangle,
    StickyNote,
    Send,
    Calendar,
    Archive,
    RotateCcw,
    History,
    Settings2,
    Sparkles,
    Package,
    Smartphone,
    Download,
    FileSpreadsheet,
    RefreshCw,
    Phone,
    Flag,
    ArrowUpDown,
    Paperclip,
    Upload,
    FileText,
    ExternalLink,
    List,
    LayoutGrid,
} from "lucide-react";

interface PipelineStage {
    id: string;
    pipelineId: string;
    name: string;
    color: string;
    order: number;
    isWon: boolean;
    isLost: boolean;
    adminOnly?: boolean;
    autoMessage?: string | null;
}

interface Pipeline {
    id: string;
    name: string;
    isDefault: boolean;
    autoRenewalEnabled?: boolean;
    autoRenewalAfterDays?: number;
    autoRenewalTargetStageId?: string | null;
    autoRenewalFollowUpDays?: number;
    hideLostFromStaffAfterDays?: number;
    stages: PipelineStage[];
}

interface DealNote {
    id: string;
    dealId: string;
    authorName: string | null;
    content: string;
    createdAt: string;
}

interface DealAttachment {
    id: string;
    dealId: string;
    fileName: string;
    storedName: string;
    mimeType: string;
    sizeBytes: number;
    category: string;
    uploadedByName: string | null;
    createdAt: string;
}

interface DealAuditLog {
    id: string;
    dealId: string;
    actorName: string;
    action: string;
    summary: string;
    createdAt: string;
}

interface Deal {
    id: string;
    pipelineId: string;
    stageId: string;
    sessionId: string;
    contactJid: string;
    contactName: string | null;
    contactPhone: string | null;
    title: string;
    valueCents: number;
    status: "OPEN" | "WON" | "LOST";
    priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
    assignedUserId?: string | null;
    assignedUser?: Agent | null;
    productId?: string | null;
    product?: { id: string; name: string; priceCents: number; stockQty: number | null } | null;
    lostReason?: string | null;
    pauseFollowUpOnReply?: boolean;
    followUpAt: string | null;
    lastInteractionAt: string;
    unreadCount?: number;
    archivedAt?: string | null;
    createdAt: string;
    stage: PipelineStage;
    session: { id: string; sessionId: string; name: string };
    notes?: DealNote[];
    attachments?: DealAttachment[];
    audits?: DealAuditLog[];
    _count?: { notes: number; attachments: number; audits: number };
}

interface Agent {
    id: string;
    name: string | null;
    email: string;
    role: string;
}

interface Ticket {
    id: string;
    sessionId: string;
    contactJid: string;
    contactName: string | null;
    assignedUserId: string | null;
    status: "OPEN" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "RESOLVED";
    priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
    botPausedUntil: string | null;
    slaDueAt: string | null;
    lastMessageAt: string;
    assignedUser: Agent | null;
    session: { id: string; sessionId: string; name: string };
}

interface Product {
    id: string;
    name: string;
    description: string | null;
    priceCents: number;
    pixKey: string | null;
    imageUrl: string | null;
    affiliateUrl: string | null;
    category: string | null;
    stockQty: number | null;
    isActive: boolean;
}

function formatBRL(cents: number): string {
    return (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
}

function parseBRLInputToCents(val: string): number {
    const cleaned = val.replace(/[^\d.,]/g, "").replace(",", ".");
    const num = parseFloat(cleaned);
    if (isNaN(num) || num < 0) return 0;
    return Math.round(num * 100);
}

function formatPhoneClean(jid: string, fallback?: string | null): string {
    const raw = (fallback || jid.split("@")[0] || "").replace(/\D/g, "");
    if (raw.startsWith("55") && (raw.length === 12 || raw.length === 13)) {
        const ddd = raw.slice(2, 4);
        const rest = raw.slice(4);
        return `+55 (${ddd}) ${rest.slice(0, rest.length - 4)}-${rest.slice(-4)}`;
    }
    if (jid.endsWith("@lid") && !fallback) {
        return "WhatsApp (sem nº público)";
    }
    return raw || jid.split("@")[0];
}

const TICKET_STATUS_LABELS: Record<string, { label: string; className: string }> = {
    OPEN: { label: "Aberto", className: "bg-blue-500/15 text-blue-600 border-blue-500/30" },
    IN_PROGRESS: { label: "Em Atendimento", className: "bg-amber-500/15 text-amber-600 border-amber-500/30" },
    WAITING_CUSTOMER: { label: "Aguardando Cliente", className: "bg-purple-500/15 text-purple-600 border-purple-500/30" },
    RESOLVED: { label: "Resolvido", className: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30" },
};

const TICKET_PRIORITY_LABELS: Record<string, { label: string; className: string }> = {
    LOW: { label: "Baixa", className: "bg-slate-500/15 text-slate-600 border-slate-500/30" },
    NORMAL: { label: "Normal", className: "bg-sky-500/15 text-sky-600 border-sky-500/30" },
    HIGH: { label: "Alta", className: "bg-orange-500/15 text-orange-600 border-orange-500/30" },
    URGENT: { label: "Urgente", className: "bg-red-500/15 text-red-600 border-red-500/30" },
};

export default function CrmPage() {
    const router = useRouter();
    const { data: authData } = useAuthSession();
    const { sessions, sessionId: activeSessionSlug } = useWaSession();
    const currentUserId = authData?.user?.id;
    const isStaff = (authData?.user as any)?.role === "STAFF";

    const [activeTab, setActiveTab] = useState("kanban");
    const [loading, setLoading] = useState(true);

    // Pipelines & Deals
    const [pipelines, setPipelines] = useState<Pipeline[]>([]);
    const [selectedPipelineId, setSelectedPipelineId] = useState<string>("");
    const [deals, setDeals] = useState<Deal[]>([]);
    const [dealSearch, setDealSearch] = useState("");
    const [dealStatusFilter, setDealStatusFilter] = useState<"ACTIVE" | "OPEN" | "WON" | "LOST" | "ARCHIVED">("ACTIVE");
    const [dealOwnerFilter, setDealOwnerFilter] = useState<string>("ALL");
    const [dealPriorityFilter, setDealPriorityFilter] = useState<string>("ALL");
    const [radarFilter, setRadarFilter] = useState<"ALL" | "UNREAD" | "STALLED" | "OVERDUE" | "HOT">("ALL");
    const [crmViewMode, setCrmViewMode] = useState<"kanban" | "list">("kanban");
    const [mobileStageFilter, setMobileStageFilter] = useState<string>("ALL");

    // Alterna automaticamente para Visão Lista limpa em celulares (< 768px)
    useEffect(() => {
        if (typeof window !== "undefined" && window.innerWidth < 768) {
            setCrmViewMode("list");
        }
    }, []);
    const [stalledHours, setStalledHours] = useState<number>(48);
    const [dealSort, setDealSort] = useState<"FOLLOWUP_ASC" | "PRIORITY_DESC" | "UPDATED_DESC" | "CREATED_DESC" | "VALUE_DESC">("FOLLOWUP_ASC");
    const [sessionFilter, setSessionFilter] = useState<string>("ALL");
    const [draggedDealId, setDraggedDealId] = useState<string | null>(null);

    // Top synchronized horizontal scrollbar for Kanban
    const topScrollRef = useRef<HTMLDivElement | null>(null);
    const topScrollInnerRef = useRef<HTMLDivElement | null>(null);
    const boardScrollRef = useRef<HTMLDivElement | null>(null);
    const isSyncingScrollRef = useRef(false);

    // Pipeline Manager Modal
    const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
    const [pipelineForm, setPipelineForm] = useState<{
        id?: string;
        name: string;
        autoRenewalEnabled: boolean;
        autoRenewalAfterDays: number;
        autoRenewalTargetStageId: string;
        autoRenewalFollowUpDays: number;
        hideLostFromStaffAfterDays: number;
        stages: Array<{
            id?: string;
            name: string;
            color: string;
            isWon: boolean;
            isLost: boolean;
            adminOnly: boolean;
            autoMessage: string;
        }>;
    }>({
        name: "",
        autoRenewalEnabled: false,
        autoRenewalAfterDays: 30,
        autoRenewalTargetStageId: "",
        autoRenewalFollowUpDays: 330,
        hideLostFromStaffAfterDays: 0,
        stages: [],
    });
    const [savingPipeline, setSavingPipeline] = useState(false);

    // CRM Automation Settings Modal
    const [crmAutoModalOpen, setCrmAutoModalOpen] = useState(false);
    const [crmAutoForm, setCrmAutoForm] = useState({
        autoLeadEnabled: false,
        autoLeadPipelineId: "",
        autoSlaMinutes: 30,
        autoSendFollowUpMessage: true,
        followUp1: "",
        followUp2: "",
        followUp3: "",
        stalledHours: 48,
        weeklyReportEnabled: false,
        weeklyReportPhone: "",
        weeklyReportDay: 5,
        weeklyReportHour: 18,
        leadRouletteEnabled: false,
        leadRouletteAgentIds: [] as string[],
    });
    const [savingCrmAuto, setSavingCrmAuto] = useState(false);
    const [sendingWeeklyReport, setSendingWeeklyReport] = useState(false);

    // Lost Reason Prompt
    const [lostModal, setLostModal] = useState<{ dealId: string; stageId: string; stageName: string } | null>(null);
    const [lostReasonInput, setLostReasonInput] = useState("");

    // New Deal Modal
    const [newDealOpen, setNewDealOpen] = useState(false);
    const [newDealForm, setNewDealForm] = useState({
        title: "",
        contactName: "",
        contactPhone: "",
        valueReais: "",
        priority: "NORMAL" as "LOW" | "NORMAL" | "HIGH" | "URGENT",
        stageId: "",
        sessionId: "",
        assignedUserId: "",
        productId: "",
        pauseFollowUpOnReply: true,
        followUpAt: "",
    });
    const [savingDeal, setSavingDeal] = useState(false);

    // Deal Details Modal
    const [selectedDeal, setSelectedDeal] = useState<Deal | null>(null);
    const [dealModalTab, setDealModalTab] = useState<"attachments" | "notes" | "audit">("notes");
    const [attachmentCategory, setAttachmentCategory] = useState<"PROPOSTA" | "CONTRATO" | "DOCUMENTO" | "OUTRO">("PROPOSTA");
    const [uploadingAttachment, setUploadingAttachment] = useState(false);
    const [sendingAttachmentId, setSendingAttachmentId] = useState<string | null>(null);
    const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
    const attachmentInputRef = useRef<HTMLInputElement | null>(null);
    const [editDealForm, setEditDealForm] = useState({
        title: "",
        contactName: "",
        contactPhone: "",
        valueReais: "",
        priority: "NORMAL" as "LOW" | "NORMAL" | "HIGH" | "URGENT",
        stageId: "",
        assignedUserId: "",
        productId: "",
        lostReason: "",
        pauseFollowUpOnReply: true,
        followUpAt: "",
    });
    const [savingDealDetails, setSavingDealDetails] = useState(false);
    const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);
    const [newNoteText, setNewNoteText] = useState("");
    const [addingNote, setAddingNote] = useState(false);

    // Tickets
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [agents, setAgents] = useState<Agent[]>([]);
    const [ticketStatusFilter, setTicketStatusFilter] = useState("ALL");
    const [ticketAgentFilter, setTicketAgentFilter] = useState("ALL");

    // Products
    const [products, setProducts] = useState<Product[]>([]);
    const [productSearch, setProductSearch] = useState("");
    const [productModalOpen, setProductModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const [productForm, setProductForm] = useState({
        name: "",
        category: "",
        priceReais: "",
        stockQty: "",
        imageUrl: "",
        affiliateUrl: "",
        pixKey: "",
        description: "",
        isActive: true,
    });
    const [savingProduct, setSavingProduct] = useState(false);
    const [uploadingProdPhoto, setUploadingProdPhoto] = useState(false);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const includeArchivedQuery = dealStatusFilter === "ARCHIVED" ? "?includeArchived=true" : "";
            const [pRes, dRes, tRes, prRes] = await Promise.all([
                fetch("/api/crm/pipelines"),
                fetch(`/api/crm/deals${includeArchivedQuery}`),
                fetch("/api/crm/tickets"),
                fetch("/api/crm/products"),
            ]);

            if (pRes.ok) {
                const pJson = await pRes.json();
                const list: Pipeline[] = pJson.data || [];
                setPipelines(list);
                if (list.length > 0) {
                    setSelectedPipelineId((prev) =>
                        prev && list.some((p) => p.id === prev) ? prev : list[0].id
                    );
                }
            }
            if (dRes.ok) {
                const dJson = await dRes.json();
                setDeals(dJson.data || []);
            }
            if (tRes.ok) {
                const tJson = await tRes.json();
                setTickets(tJson.data || []);
                setAgents(tJson.agents || []);
            }
            if (prRes.ok) {
                const prJson = await prRes.json();
                setProducts(prJson.data || []);
            }
        } catch (err) {
            console.error(err);
            toast.error("Erro ao carregar dados do CRM");
        } finally {
            setLoading(false);
        }
    }, [dealStatusFilter]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    // Atualização silenciosa periódica dos cards (para refletir novas mensagens no WhatsApp sem F5)
    useEffect(() => {
        const refreshDealsSilent = async () => {
            if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
            try {
                const includeArchivedQuery = dealStatusFilter === "ARCHIVED" ? "?includeArchived=true" : "";
                const res = await fetch(`/api/crm/deals${includeArchivedQuery}`);
                if (res.ok) {
                    const json = await res.json();
                    if (Array.isArray(json.data)) {
                        setDeals(json.data);
                    }
                }
            } catch {
                // silencioso
            }
        };
        const interval = setInterval(refreshDealsSilent, 25_000);
        const onFocus = () => refreshDealsSilent();
        window.addEventListener("focus", onFocus);
        return () => {
            clearInterval(interval);
            window.removeEventListener("focus", onFocus);
        };
    }, [dealStatusFilter]);

    const currentPipeline = useMemo(
        () => pipelines.find((p) => p.id === selectedPipelineId) || pipelines[0],
        [pipelines, selectedPipelineId]
    );

    const PRIORITY_RANK: Record<string, number> = {
        URGENT: 4,
        HIGH: 3,
        NORMAL: 2,
        LOW: 1,
    };

    const PRIORITY_META: Record<
        "LOW" | "NORMAL" | "HIGH" | "URGENT",
        { label: string; badgeClass: string; borderClass: string }
    > = {
        URGENT: {
            label: "Urgente",
            badgeClass: "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30",
            borderClass: "border-l-4 border-l-red-500",
        },
        HIGH: {
            label: "Alta",
            badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
            borderClass: "border-l-4 border-l-amber-500",
        },
        NORMAL: {
            label: "Normal",
            badgeClass: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
            borderClass: "",
        },
        LOW: {
            label: "Baixa",
            badgeClass: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20",
            borderClass: "border-l-4 border-l-slate-300 dark:border-l-slate-600",
        },
    };

    const filteredDeals = useMemo(() => {
        const q = dealSearch.trim().toLowerCase();
        const list = deals.filter((d) => {
            if (currentPipeline && d.pipelineId !== currentPipeline.id) return false;
            if (
                sessionFilter !== "ALL" &&
                d.session?.sessionId !== sessionFilter &&
                d.sessionId !== sessionFilter
            ) {
                return false;
            }
            if (dealStatusFilter === "ARCHIVED") {
                if (!d.archivedAt) return false;
            } else {
                if (d.archivedAt) return false;
                if (dealStatusFilter !== "ACTIVE" && d.status !== dealStatusFilter) return false;
            }
            if (dealOwnerFilter === "MINE" && currentUserId && d.assignedUserId !== currentUserId) return false;
            if (dealOwnerFilter === "UNASSIGNED" && d.assignedUserId) return false;
            if (
                dealOwnerFilter !== "ALL" &&
                dealOwnerFilter !== "MINE" &&
                dealOwnerFilter !== "UNASSIGNED" &&
                d.assignedUserId !== dealOwnerFilter
            ) {
                return false;
            }
            if (dealPriorityFilter !== "ALL" && (d.priority || "NORMAL") !== dealPriorityFilter) {
                return false;
            }
            if (radarFilter !== "ALL") {
                if (d.status !== "OPEN" || d.archivedAt) return false;
                const nowMs = Date.now();
                const refMs = new Date(d.lastInteractionAt || d.createdAt).getTime();
                if (radarFilter === "UNREAD" && !(d.unreadCount && d.unreadCount > 0)) return false;
                if (radarFilter === "STALLED" && nowMs - refMs < stalledHours * 3600_000) return false;
                if (radarFilter === "OVERDUE" && (!d.followUpAt || new Date(d.followUpAt).getTime() > nowMs)) return false;
                if (radarFilter === "HOT" && d.priority !== "URGENT" && d.priority !== "HIGH") return false;
            }
            if (!q) return true;
            return (
                d.title.toLowerCase().includes(q) ||
                (d.contactName || "").toLowerCase().includes(q) ||
                (d.contactPhone || "").toLowerCase().includes(q) ||
                d.contactJid.toLowerCase().includes(q)
            );
        });

        return [...list].sort((a, b) => {
            if (dealSort === "FOLLOWUP_ASC") {
                const aTime = a.followUpAt ? new Date(a.followUpAt).getTime() : Number.POSITIVE_INFINITY;
                const bTime = b.followUpAt ? new Date(b.followUpAt).getTime() : Number.POSITIVE_INFINITY;
                if (aTime !== bTime) return aTime - bTime;
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            }
            if (dealSort === "PRIORITY_DESC") {
                const diff = (PRIORITY_RANK[b.priority || "NORMAL"] || 2) - (PRIORITY_RANK[a.priority || "NORMAL"] || 2);
                if (diff !== 0) return diff;
                return new Date(b.lastInteractionAt || b.createdAt).getTime() - new Date(a.lastInteractionAt || a.createdAt).getTime();
            }
            if (dealSort === "VALUE_DESC") {
                if (b.valueCents !== a.valueCents) return b.valueCents - a.valueCents;
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            }
            if (dealSort === "CREATED_DESC") {
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            }
            return new Date(b.lastInteractionAt || b.createdAt).getTime() - new Date(a.lastInteractionAt || a.createdAt).getTime();
        });
    }, [deals, currentPipeline, sessionFilter, dealSearch, dealStatusFilter, dealOwnerFilter, dealPriorityFilter, radarFilter, stalledHours, dealSort, currentUserId]);

    const radarStats = useMemo(() => {
        const nowMs = Date.now();
        const cutoffMs = stalledHours * 3600_000;
        const baseOpen = deals.filter((d) => {
            if (d.archivedAt || d.status !== "OPEN") return false;
            if (currentPipeline && d.pipelineId !== currentPipeline.id) return false;
            if (
                sessionFilter !== "ALL" &&
                d.session?.sessionId !== sessionFilter &&
                d.sessionId !== sessionFilter
            ) {
                return false;
            }
            return true;
        });

        let unreadCount = 0;
        let unreadMsgsTotal = 0;
        let stalledCount = 0;
        let stalledCents = 0;
        let overdueCount = 0;
        let overdueCents = 0;
        let hotCount = 0;
        let hotCents = 0;

        for (const d of baseOpen) {
            if (d.unreadCount && d.unreadCount > 0) {
                unreadCount += 1;
                unreadMsgsTotal += d.unreadCount;
            }
            const refMs = new Date(d.lastInteractionAt || d.createdAt).getTime();
            if (nowMs - refMs >= cutoffMs) {
                stalledCount += 1;
                stalledCents += d.valueCents;
            }
            if (d.followUpAt && new Date(d.followUpAt).getTime() <= nowMs) {
                overdueCount += 1;
                overdueCents += d.valueCents;
            }
            if (d.priority === "URGENT" || d.priority === "HIGH") {
                hotCount += 1;
                hotCents += d.valueCents;
            }
        }
        return { unreadCount, unreadMsgsTotal, stalledCount, stalledCents, overdueCount, overdueCents, hotCount, hotCents };
    }, [deals, currentPipeline, sessionFilter, stalledHours]);

    useEffect(() => {
        const board = boardScrollRef.current;
        const inner = topScrollInnerRef.current;
        if (!board || !inner) return;
        const updateWidth = () => {
            inner.style.width = `${board.scrollWidth}px`;
        };
        updateWidth();
        const observer = new ResizeObserver(updateWidth);
        observer.observe(board);
        return () => observer.disconnect();
    }, [currentPipeline, filteredDeals.length, loading]);

    const handleTopScroll = () => {
        if (isSyncingScrollRef.current) return;
        isSyncingScrollRef.current = true;
        if (boardScrollRef.current && topScrollRef.current) {
            boardScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
        }
        requestAnimationFrame(() => {
            isSyncingScrollRef.current = false;
        });
    };

    const handleBoardScroll = () => {
        if (isSyncingScrollRef.current) return;
        isSyncingScrollRef.current = true;
        if (topScrollRef.current && boardScrollRef.current) {
            topScrollRef.current.scrollLeft = boardScrollRef.current.scrollLeft;
        }
        requestAnimationFrame(() => {
            isSyncingScrollRef.current = false;
        });
    };

    const kpis = useMemo(() => {
        const openDeals = filteredDeals.filter((d) => d.status === "OPEN");
        const wonDeals = filteredDeals.filter((d) => d.status === "WON");
        const totalOpenCents = openDeals.reduce((acc, d) => acc + d.valueCents, 0);
        const totalWonCents = wonDeals.reduce((acc, d) => acc + d.valueCents, 0);
        const closedCount = wonDeals.length + filteredDeals.filter((d) => d.status === "LOST").length;
        const conversionRate = closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : 0;
        return {
            openCount: openDeals.length,
            totalOpenCents,
            totalWonCents,
            conversionRate,
        };
    }, [filteredDeals]);

    const executeMoveDealStage = async (dealId: string, newStageId: string, lostReason?: string) => {
        const targetStage = currentPipeline?.stages.find((s) => s.id === newStageId);
        if (!targetStage) return;

        // Optimistic update
        setDeals((prev) =>
            prev.map((d) =>
                d.id === dealId
                    ? {
                          ...d,
                          stageId: newStageId,
                          stage: targetStage,
                          status: targetStage.isWon ? "WON" : targetStage.isLost ? "LOST" : "OPEN",
                          ...(lostReason !== undefined ? { lostReason } : {}),
                      }
                    : d
            )
        );

        try {
            const res = await fetch(`/api/crm/deals/${dealId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    stageId: newStageId,
                    ...(lostReason !== undefined ? { lostReason: lostReason || null } : {}),
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeals((prev) => prev.map((d) => (d.id === dealId ? json.data : d)));
            if (selectedDeal?.id === dealId) setSelectedDeal(json.data);
            toast.success(`Movido para "${targetStage.name}"`);
        } catch (err: any) {
            toast.error(err.message || "Erro ao mover negócio");
            loadAll();
        }
    };

    const handleMoveDealStage = async (dealId: string, newStageId: string) => {
        const targetStage = currentPipeline?.stages.find((s) => s.id === newStageId);
        if (!targetStage) return;
        const currentDeal = deals.find((d) => d.id === dealId);
        if (currentDeal?.stageId === newStageId) return;

        if (targetStage.isLost && !currentDeal?.lostReason) {
            setLostReasonInput("");
            setLostModal({ dealId, stageId: newStageId, stageName: targetStage.name });
            return;
        }
        await executeMoveDealStage(dealId, newStageId);
    };

    const handleCreateDeal = async (e: React.FormEvent) => {
        e.preventDefault();
        const sessionToUse = newDealForm.sessionId || activeSessionSlug || sessions[0]?.sessionId;
        if (!sessionToUse) {
            toast.error("Nenhuma sessão do WhatsApp disponível");
            return;
        }
        const digits = newDealForm.contactPhone.replace(/\D/g, "");
        if (!digits && !newDealForm.contactName.trim()) {
            toast.error("Informe pelo menos o nome do cliente ou o telefone/WhatsApp.");
            return;
        }
        const jid = !digits
            ? ""
            : newDealForm.contactPhone.includes("@")
            ? newDealForm.contactPhone.trim()
            : `${digits}@s.whatsapp.net`;

        setSavingDeal(true);
        try {
            const res = await fetch("/api/crm/deals", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sessionId: sessionToUse,
                    contactJid: jid,
                    contactName: newDealForm.contactName || null,
                    contactPhone: digits,
                    title: newDealForm.title.trim(),
                    valueCents: parseBRLInputToCents(newDealForm.valueReais),
                    priority: newDealForm.priority,
                    pipelineId: currentPipeline?.id,
                    stageId: newDealForm.stageId || currentPipeline?.stages[0]?.id,
                    assignedUserId: newDealForm.assignedUserId || null,
                    productId: newDealForm.productId || null,
                    pauseFollowUpOnReply: newDealForm.pauseFollowUpOnReply,
                    followUpAt: newDealForm.followUpAt
                        ? new Date(newDealForm.followUpAt).toISOString()
                        : null,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeals((prev) => [json.data, ...prev]);
            setNewDealOpen(false);
            setNewDealForm({
                title: "",
                contactName: "",
                contactPhone: "",
                valueReais: "",
                priority: "NORMAL",
                stageId: "",
                sessionId: "",
                assignedUserId: "",
                productId: "",
                pauseFollowUpOnReply: true,
                followUpAt: "",
            });
            toast.success("Negócio criado!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao criar negócio");
        } finally {
            setSavingDeal(false);
        }
    };

    const openDealDetails = (deal: Deal) => {
        setSelectedDeal(deal);
        setDealModalTab("notes");
        setEditDealForm({
            title: deal.title,
            contactName: deal.contactName || "",
            contactPhone: deal.contactPhone || (deal.contactJid.endsWith("@s.whatsapp.net") ? deal.contactJid.split("@")[0] : ""),
            valueReais: (deal.valueCents / 100).toFixed(2).replace(".", ","),
            priority: (deal.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT") || "NORMAL",
            stageId: deal.stageId,
            assignedUserId: deal.assignedUserId || "",
            productId: deal.productId || "",
            lostReason: deal.lostReason || "",
            pauseFollowUpOnReply: deal.pauseFollowUpOnReply ?? true,
            followUpAt: deal.followUpAt ? deal.followUpAt.slice(0, 16) : "",
        });
        setNewNoteText("");
        // Carrega notas, anexos e auditoria completos sob demanda (mantém a listagem do Kanban ~90% mais leve)
        fetch(`/api/crm/deals/${deal.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
                if (json?.status && json.data) {
                    setSelectedDeal((curr) =>
                        curr && curr.id === deal.id
                            ? { ...curr, ...json.data, unreadCount: curr.unreadCount }
                            : curr
                    );
                }
            })
            .catch(() => undefined);
    };

    const isEditDealDirty = useMemo(() => {
        if (!selectedDeal) return false;
        const origPhone =
            selectedDeal.contactPhone ||
            (selectedDeal.contactJid.endsWith("@s.whatsapp.net") ? selectedDeal.contactJid.split("@")[0] : "");
        const origValue = (selectedDeal.valueCents / 100).toFixed(2).replace(".", ",");
        const origFollowUp = selectedDeal.followUpAt ? selectedDeal.followUpAt.slice(0, 16) : "";
        return (
            editDealForm.title.trim() !== selectedDeal.title.trim() ||
            editDealForm.contactName.trim() !== (selectedDeal.contactName || "").trim() ||
            editDealForm.contactPhone.replace(/\D/g, "") !== origPhone.replace(/\D/g, "") ||
            editDealForm.valueReais.trim() !== origValue ||
            editDealForm.priority !== ((selectedDeal.priority as any) || "NORMAL") ||
            editDealForm.stageId !== selectedDeal.stageId ||
            editDealForm.assignedUserId !== (selectedDeal.assignedUserId || "") ||
            editDealForm.productId !== (selectedDeal.productId || "") ||
            editDealForm.lostReason.trim() !== (selectedDeal.lostReason || "").trim() ||
            editDealForm.pauseFollowUpOnReply !== (selectedDeal.pauseFollowUpOnReply ?? true) ||
            editDealForm.followUpAt !== origFollowUp
        );
    }, [selectedDeal, editDealForm]);

    const requestCloseDealModal = () => {
        if (isEditDealDirty) {
            setUnsavedConfirmOpen(true);
            return;
        }
        setSelectedDeal(null);
    };

    const handleSaveDealDetails = async (closeAfter = false): Promise<boolean> => {
        if (!selectedDeal) return false;
        setSavingDealDetails(true);
        try {
            const res = await fetch(`/api/crm/deals/${selectedDeal.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: editDealForm.title.trim(),
                    contactName: editDealForm.contactName.trim() || null,
                    contactPhone: editDealForm.contactPhone.replace(/\D/g, "") || null,
                    valueCents: parseBRLInputToCents(editDealForm.valueReais),
                    priority: editDealForm.priority,
                    stageId: editDealForm.stageId,
                    assignedUserId: editDealForm.assignedUserId || null,
                    productId: editDealForm.productId || null,
                    lostReason: editDealForm.lostReason.trim() || null,
                    pauseFollowUpOnReply: editDealForm.pauseFollowUpOnReply,
                    followUpAt: editDealForm.followUpAt
                        ? new Date(editDealForm.followUpAt).toISOString()
                        : null,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeals((prev) => prev.map((d) => (d.id === selectedDeal.id ? json.data : d)));
            if (closeAfter) {
                setSelectedDeal(null);
            } else {
                setSelectedDeal(json.data);
            }
            toast.success("Negócio atualizado!");
            return true;
        } catch (err: any) {
            toast.error(err.message || "Erro ao atualizar");
            return false;
        } finally {
            setSavingDealDetails(false);
        }
    };

    const handleArchiveDeal = async (dealId: string) => {
        try {
            const res = await fetch(`/api/crm/deals/${dealId}`, { method: "DELETE" });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao arquivar");
            setDeals((prev) =>
                dealStatusFilter === "ARCHIVED"
                    ? prev.map((d) => (d.id === dealId ? json.data : d))
                    : prev.filter((d) => d.id !== dealId)
            );
            setSelectedDeal(null);
            toast.success("Negócio arquivado com histórico preservado");
        } catch (err: any) {
            toast.error(err.message || "Erro ao arquivar negócio");
        }
    };

    const handleRestoreDeal = async (dealId: string) => {
        try {
            const res = await fetch(`/api/crm/deals/${dealId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ restore: true }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao restaurar");
            setDeals((prev) => prev.map((d) => (d.id === dealId ? json.data : d)));
            if (selectedDeal?.id === dealId) setSelectedDeal(json.data);
            toast.success("Negócio restaurado ao funil!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao restaurar negócio");
        }
    };

    const openPipelineModal = (createNew = false) => {
        if (createNew || !currentPipeline) {
            setPipelineForm({
                name: "",
                autoRenewalEnabled: false,
                autoRenewalAfterDays: 30,
                autoRenewalTargetStageId: "",
                autoRenewalFollowUpDays: 330,
                hideLostFromStaffAfterDays: 0,
                stages: [
                    { name: "Novo Lead", color: "#3B82F6", isWon: false, isLost: false, adminOnly: false, autoMessage: "" },
                    { name: "Em Atendimento", color: "#F59E0B", isWon: false, isLost: false, adminOnly: false, autoMessage: "" },
                    { name: "Proposta Enviada", color: "#8B5CF6", isWon: false, isLost: false, adminOnly: false, autoMessage: "" },
                    { name: "Fechado (Ganho)", color: "#10B981", isWon: true, isLost: false, adminOnly: false, autoMessage: "" },
                    { name: "Perdido", color: "#EF4444", isWon: false, isLost: true, adminOnly: false, autoMessage: "" },
                ],
            });
        } else {
            setPipelineForm({
                id: currentPipeline.id,
                name: currentPipeline.name,
                autoRenewalEnabled: Boolean(currentPipeline.autoRenewalEnabled),
                autoRenewalAfterDays: Number(currentPipeline.autoRenewalAfterDays) || 30,
                autoRenewalTargetStageId: currentPipeline.autoRenewalTargetStageId || "",
                autoRenewalFollowUpDays: Number(currentPipeline.autoRenewalFollowUpDays) || 330,
                hideLostFromStaffAfterDays: Number(currentPipeline.hideLostFromStaffAfterDays) || 0,
                stages: currentPipeline.stages.map((s) => ({
                    id: s.id,
                    name: s.name,
                    color: s.color,
                    isWon: s.isWon,
                    isLost: s.isLost,
                    adminOnly: Boolean(s.adminOnly),
                    autoMessage: s.autoMessage || "",
                })),
            });
        }
        setPipelineModalOpen(true);
    };

    const handleSavePipeline = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!pipelineForm.name.trim() || pipelineForm.stages.length === 0) {
            toast.error("Informe o nome do funil e pelo menos 1 etapa");
            return;
        }
        setSavingPipeline(true);
        try {
            const res = await fetch("/api/crm/pipelines", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: pipelineForm.id,
                    name: pipelineForm.name.trim(),
                    isDefault: pipelineForm.id ? currentPipeline?.isDefault : pipelines.length === 0,
                    autoRenewalEnabled: pipelineForm.autoRenewalEnabled,
                    autoRenewalAfterDays: Math.max(1, Number(pipelineForm.autoRenewalAfterDays) || 30),
                    autoRenewalTargetStageId: pipelineForm.autoRenewalTargetStageId || null,
                    autoRenewalFollowUpDays: Math.max(1, Number(pipelineForm.autoRenewalFollowUpDays) || 330),
                    hideLostFromStaffAfterDays: Math.max(0, Number(pipelineForm.hideLostFromStaffAfterDays) || 0),
                    stages: pipelineForm.stages.map((s, idx) => ({
                        ...(s.id ? { id: s.id } : {}),
                        name: s.name.trim() || `Etapa ${idx + 1}`,
                        color: s.color || "#3B82F6",
                        order: idx,
                        isWon: s.isWon,
                        isLost: s.isLost,
                        adminOnly: Boolean(s.adminOnly),
                        autoMessage: s.autoMessage.trim() || null,
                    })),
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            toast.success(pipelineForm.id ? "Funil atualizado!" : "Funil criado!");
            setPipelineModalOpen(false);
            await loadAll();
            if (json.data?.id) setSelectedPipelineId(json.data.id);
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar funil");
        } finally {
            setSavingPipeline(false);
        }
    };

    const openCrmAutoModal = async () => {
        const sessSlug = activeSessionSlug || sessions[0]?.sessionId;
        if (!sessSlug) {
            toast.error("Nenhuma sessão do WhatsApp disponível");
            return;
        }
        try {
            const res = await fetch(`/api/crm/settings?sessionId=${encodeURIComponent(sessSlug)}`);
            const json = await res.json();
            if (res.ok && json.data) {
                const d = json.data;
                setCrmAutoForm({
                    autoLeadEnabled: Boolean(d.autoLeadEnabled),
                    autoLeadPipelineId: d.autoLeadPipelineId || currentPipeline?.id || "",
                    autoSlaMinutes: Number(d.autoSlaMinutes) || 30,
                    autoSendFollowUpMessage: d.autoSendFollowUpMessage !== false,
                    followUp1: d.followUpTemplates?.[0] || "",
                    followUp2: d.followUpTemplates?.[1] || "",
                    followUp3: d.followUpTemplates?.[2] || "",
                    stalledHours: Number(d.stalledHours) || 48,
                    weeklyReportEnabled: Boolean(d.weeklyReportEnabled),
                    weeklyReportPhone: d.weeklyReportPhone || "",
                    weeklyReportDay: typeof d.weeklyReportDay === "number" ? d.weeklyReportDay : 5,
                    weeklyReportHour: typeof d.weeklyReportHour === "number" ? d.weeklyReportHour : 18,
                    leadRouletteEnabled: Boolean(d.leadRouletteEnabled),
                    leadRouletteAgentIds: Array.isArray(d.leadRouletteAgentIds) ? d.leadRouletteAgentIds : [],
                });
                if (typeof d.stalledHours === "number" && d.stalledHours >= 12) {
                    setStalledHours(d.stalledHours);
                }
            }
            setCrmAutoModalOpen(true);
        } catch {
            toast.error("Erro ao carregar configurações de automação");
        }
    };

    const handleSaveCrmAuto = async (e: React.FormEvent) => {
        e.preventDefault();
        const sessSlug = activeSessionSlug || sessions[0]?.sessionId;
        if (!sessSlug) return;
        setSavingCrmAuto(true);
        try {
            const res = await fetch("/api/crm/settings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sessionId: sessSlug,
                    autoLeadEnabled: crmAutoForm.autoLeadEnabled,
                    autoLeadPipelineId: crmAutoForm.autoLeadPipelineId || null,
                    autoSlaMinutes: Number(crmAutoForm.autoSlaMinutes) || 30,
                    autoSendFollowUpMessage: crmAutoForm.autoSendFollowUpMessage,
                    ...(crmAutoForm.followUp1.trim() && crmAutoForm.followUp2.trim() && crmAutoForm.followUp3.trim()
                        ? {
                              followUpTemplates: [
                                  crmAutoForm.followUp1.trim(),
                                  crmAutoForm.followUp2.trim(),
                                  crmAutoForm.followUp3.trim(),
                              ],
                          }
                        : {}),
                    stalledHours: Number(crmAutoForm.stalledHours) || 48,
                    weeklyReportEnabled: crmAutoForm.weeklyReportEnabled,
                    weeklyReportPhone: crmAutoForm.weeklyReportPhone.trim(),
                    weeklyReportDay: Number(crmAutoForm.weeklyReportDay),
                    weeklyReportHour: Number(crmAutoForm.weeklyReportHour),
                    leadRouletteEnabled: crmAutoForm.leadRouletteEnabled,
                    leadRouletteAgentIds: crmAutoForm.leadRouletteAgentIds,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setStalledHours(Number(crmAutoForm.stalledHours) || 48);
            toast.success("Automações WhatsApp ↔ CRM salvas!");
            setCrmAutoModalOpen(false);
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar automações");
        } finally {
            setSavingCrmAuto(false);
        }
    };

    const handleSendWeeklyReportNow = async () => {
        const sessSlug = activeSessionSlug || sessions[0]?.sessionId;
        if (!sessSlug) {
            toast.error("Nenhuma sessão do WhatsApp disponível");
            return;
        }
        const phone = crmAutoForm.weeklyReportPhone.trim();
        if (!phone) {
            toast.error("Informe o número do WhatsApp do dono (com DDD) para enviar.");
            return;
        }
        setSendingWeeklyReport(true);
        try {
            const res = await fetch("/api/crm/weekly-report/send", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sessionId: sessSlug, phone }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao enviar relatório");
            toast.success(json.message || "Relatório executivo enviado no WhatsApp!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao enviar relatório");
        } finally {
            setSendingWeeklyReport(false);
        }
    };

    const handleAddNote = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedDeal || !newNoteText.trim()) return;
        setAddingNote(true);
        try {
            const res = await fetch(`/api/crm/deals/${selectedDeal.id}/notes`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: newNoteText.trim() }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            const updatedNotes = [json.data, ...(selectedDeal.notes || [])];
            const updatedDeal = { ...selectedDeal, notes: updatedNotes };
            setSelectedDeal(updatedDeal);
            setDeals((prev) => prev.map((d) => (d.id === selectedDeal.id ? updatedDeal : d)));
            setNewNoteText("");
            toast.success("Nota adicionada");
        } catch (err: any) {
            toast.error(err.message || "Erro ao adicionar nota");
        } finally {
            setAddingNote(false);
        }
    };

    const formatFileSize = (bytes: number) => {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !selectedDeal) return;
        setUploadingAttachment(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            fd.append("category", attachmentCategory);
            const res = await fetch(`/api/crm/deals/${selectedDeal.id}/attachments`, {
                method: "POST",
                body: fd,
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao anexar arquivo");
            const updatedAttachments = [json.data, ...(selectedDeal.attachments || [])];
            const updatedDeal = { ...selectedDeal, attachments: updatedAttachments };
            setSelectedDeal(updatedDeal);
            setDeals((prev) => prev.map((d) => (d.id === selectedDeal.id ? updatedDeal : d)));
            toast.success("Arquivo anexado ao card!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao anexar arquivo");
        } finally {
            setUploadingAttachment(false);
        }
    };

    const handleDeleteAttachment = async (attachmentId: string, fileName: string) => {
        if (!selectedDeal) return;
        if (!window.confirm(`Remover o anexo "${fileName}" deste card?`)) return;
        setDeletingAttachmentId(attachmentId);
        try {
            const res = await fetch(`/api/crm/deals/${selectedDeal.id}/attachments/${attachmentId}`, {
                method: "DELETE",
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Falha ao remover anexo");
            const updatedAttachments = (selectedDeal.attachments || []).filter((a) => a.id !== attachmentId);
            const updatedDeal = { ...selectedDeal, attachments: updatedAttachments };
            setSelectedDeal(updatedDeal);
            setDeals((prev) => prev.map((d) => (d.id === selectedDeal.id ? updatedDeal : d)));
            toast.success("Anexo removido");
        } catch (err: any) {
            toast.error(err.message || "Erro ao remover anexo");
        } finally {
            setDeletingAttachmentId(null);
        }
    };

    const handleSendAttachmentWhatsApp = async (attachment: DealAttachment) => {
        if (!selectedDeal) return;
        setSendingAttachmentId(attachment.id);
        try {
            const res = await fetch(
                `/api/crm/deals/${selectedDeal.id}/attachments/${attachment.id}/send`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({}),
                }
            );
            const json = await res.json();
            if (!res.ok) throw new Error(json.message || "Erro ao enviar no WhatsApp");
            toast.success(json.message || "Arquivo enviado no WhatsApp!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao enviar arquivo no WhatsApp");
        } finally {
            setSendingAttachmentId(null);
        }
    };

    // Tickets handlers
    const filteredTickets = useMemo(() => {
        return tickets.filter((t) => {
            if (
                sessionFilter !== "ALL" &&
                t.session?.sessionId !== sessionFilter &&
                t.sessionId !== sessionFilter
            ) {
                return false;
            }
            if (ticketStatusFilter !== "ALL" && t.status !== ticketStatusFilter) return false;
            if (ticketAgentFilter === "MINE" && t.assignedUserId !== currentUserId) return false;
            if (ticketAgentFilter === "UNASSIGNED" && t.assignedUserId !== null) return false;
            if (
                ticketAgentFilter !== "ALL" &&
                ticketAgentFilter !== "MINE" &&
                ticketAgentFilter !== "UNASSIGNED" &&
                t.assignedUserId !== ticketAgentFilter
            ) {
                return false;
            }
            return true;
        });
    }, [tickets, sessionFilter, ticketStatusFilter, ticketAgentFilter, currentUserId]);

    const handleUpdateTicket = async (
        ticketId: string,
        payload: Record<string, unknown>,
        successMsg?: string
    ) => {
        try {
            const res = await fetch("/api/crm/tickets", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: ticketId, ...payload }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setTickets((prev) => prev.map((t) => (t.id === ticketId ? json.data : t)));
            if (successMsg) toast.success(successMsg);
        } catch (err: any) {
            toast.error(err.message || "Erro ao atualizar ticket");
        }
    };

    // Products handlers
    const filteredProducts = useMemo(() => {
        const q = productSearch.trim().toLowerCase();
        if (!q) return products;
        return products.filter(
            (p) =>
                p.name.toLowerCase().includes(q) ||
                (p.category || "").toLowerCase().includes(q) ||
                (p.description || "").toLowerCase().includes(q)
        );
    }, [products, productSearch]);

    const openProductModal = (prod?: Product) => {
        if (prod) {
            setEditingProduct(prod);
            setProductForm({
                name: prod.name,
                category: prod.category || "",
                priceReais: (prod.priceCents / 100).toFixed(2).replace(".", ","),
                stockQty: prod.stockQty !== null && prod.stockQty !== undefined ? String(prod.stockQty) : "",
                imageUrl: prod.imageUrl || "",
                affiliateUrl: prod.affiliateUrl || "",
                pixKey: prod.pixKey || "",
                description: prod.description || "",
                isActive: prod.isActive,
            });
        } else {
            setEditingProduct(null);
            setProductForm({
                name: "",
                category: "",
                priceReais: "",
                stockQty: "",
                imageUrl: "",
                affiliateUrl: "",
                pixKey: "",
                description: "",
                isActive: true,
            });
        }
        setProductModalOpen(true);
    };

    const handleUploadProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingProdPhoto(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/crm/products/upload", { method: "POST", body: fd });
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message);
            setProductForm((prev) => ({ ...prev, imageUrl: json.data.imageUrl }));
            toast.success("Foto do produto enviada!");
        } catch (err: any) {
            toast.error(err.message || "Erro no upload da foto");
        } finally {
            setUploadingProdPhoto(false);
        }
    };

    const handleSaveProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!productForm.name.trim()) {
            toast.error("Nome do produto é obrigatório");
            return;
        }
        setSavingProduct(true);
        try {
            const trimmedStock = productForm.stockQty.trim();
            const stockQty = trimmedStock === "" ? null : Math.max(0, parseInt(trimmedStock, 10) || 0);
            const payload = {
                name: productForm.name.trim(),
                category: productForm.category.trim() || null,
                priceCents: parseBRLInputToCents(productForm.priceReais),
                stockQty,
                imageUrl: productForm.imageUrl.trim() || null,
                affiliateUrl: productForm.affiliateUrl.trim() || null,
                pixKey: productForm.pixKey.trim() || null,
                description: productForm.description.trim() || null,
                isActive: productForm.isActive,
            };

            const url = editingProduct
                ? `/api/crm/products/${editingProduct.id}`
                : "/api/crm/products";
            const method = editingProduct ? "PATCH" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);

            if (editingProduct) {
                setProducts((prev) =>
                    prev.map((p) => (p.id === editingProduct.id ? json.data : p))
                );
                toast.success("Produto atualizado!");
            } else {
                setProducts((prev) => [json.data, ...prev]);
                toast.success("Produto cadastrado!");
            }
            setProductModalOpen(false);
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar produto");
        } finally {
            setSavingProduct(false);
        }
    };

    const handleDeleteProduct = async (id: string) => {
        try {
            const res = await fetch(`/api/crm/products/${id}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Falha ao excluir");
            setProducts((prev) => prev.filter((p) => p.id !== id));
            toast.success("Produto excluído");
        } catch (err: any) {
            toast.error(err.message || "Erro ao excluir produto");
        }
    };

    const openChat = (sessionSlug: string, jid: string) => {
        let normalized = jid.trim();
        if (normalized.endsWith("@s.whatsapp.net")) {
            const digits = normalized.slice(0, -"@s.whatsapp.net".length).replace(/\D/g, "");
            if ((digits.length === 10 || digits.length === 11) && /^[1-9][1-9]/.test(digits)) {
                normalized = `55${digits}@s.whatsapp.net`;
            }
        }
        router.push(
            `/dashboard/chat?sessionId=${encodeURIComponent(sessionSlug)}&jid=${encodeURIComponent(normalized)}`
        );
    };

    const [exporting, setExporting] = useState(false);
    const [syncingCrm, setSyncingCrm] = useState(false);

    const handleSyncCrm = async () => {
        setSyncingCrm(true);
        try {
            const res = await fetch("/api/crm/sync", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sessionId: sessionFilter !== "ALL" ? sessionFilter : "ALL",
                    pipelineId: currentPipeline?.id,
                    createDeals: true,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.status) {
                throw new Error(json?.message || "Erro ao sincronizar conversas.");
            }
            toast.success(json.message || "Conversas sincronizadas!");
            await loadAll();
        } catch (err: any) {
            toast.error(err?.message || "Falha ao sincronizar conversas.");
        } finally {
            setSyncingCrm(false);
        }
    };

    const handleExportReport = async (format: "csv" | "xlsx") => {
        setExporting(true);
        try {
            const dateStamp = new Date().toISOString().slice(0, 10);
            const fmtDate = (iso?: string | null) =>
                iso ? new Date(iso).toLocaleString("pt-BR") : "";

            const statusLabels: Record<string, string> = {
                OPEN: "Em aberto",
                WON: "Ganho",
                LOST: "Perdido",
            };

            let rows: Array<Record<string, string | number>> = [];
            let sheetName = "Negocios";
            let fileBase = `relatorio-crm-negocios-${dateStamp}`;

            if (activeTab === "tickets") {
                if (filteredTickets.length === 0) {
                    toast.error("Nenhum ticket encontrado com os filtros atuais para exportar.");
                    return;
                }
                sheetName = "Tickets";
                fileBase = `relatorio-crm-tickets-${dateStamp}`;
                rows = filteredTickets.map((t) => ({
                    Status: TICKET_STATUS_LABELS[t.status]?.label || t.status,
                    Prioridade: TICKET_PRIORITY_LABELS[t.priority]?.label || t.priority,
                    Cliente: t.contactName || "",
                    Telefone: t.contactJid.split("@")[0] || "",
                    WhatsApp: t.session?.name || t.session?.sessionId || "",
                    Atendente: t.assignedUser?.name || t.assignedUser?.email || "Sem responsável",
                    SLA: fmtDate(t.slaDueAt),
                    "Bot Pausado Até": fmtDate(t.botPausedUntil),
                    "Última Mensagem": fmtDate(t.lastMessageAt),
                }));
            } else {
                if (filteredDeals.length === 0) {
                    toast.error("Nenhum negócio encontrado com os filtros atuais para exportar.");
                    return;
                }
                rows = filteredDeals.map((d) => ({
                    Funil: currentPipeline?.name || "",
                    Etapa: d.stage?.name || "",
                    Status: d.archivedAt ? "Arquivado" : statusLabels[d.status] || d.status,
                    Título: d.title,
                    Cliente: d.contactName || "",
                    Telefone: d.contactPhone || d.contactJid.split("@")[0] || "",
                    WhatsApp: d.session?.name || d.session?.sessionId || "",
                    "Valor (R$)": Number((d.valueCents / 100).toFixed(2)),
                    Produto: d.product?.name || "",
                    Responsável: d.assignedUser?.name || d.assignedUser?.email || "Sem responsável",
                    "Motivo Perda": d.lostReason || "",
                    "Follow-up": fmtDate(d.followUpAt),
                    "Última Interação": fmtDate(d.lastInteractionAt),
                    "Criado em": fmtDate(d.createdAt),
                }));
            }

            if (format === "csv") {
                const headers = Object.keys(rows[0]);
                const escapeCell = (val: string | number) => {
                    const str = String(val ?? "").replace(/\r?\n/g, " ");
                    return /[;"\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
                };
                const csvContent =
                    "\uFEFF" +
                    [
                        headers.map(escapeCell).join(";"),
                        ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(";")),
                    ].join("\r\n");

                const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${fileBase}.csv`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                toast.success(`Relatório CSV exportado (${rows.length} registros)!`);
                return;
            }

            const XLSX = await import("xlsx");
            const wb = XLSX.utils.book_new();
            const ws = XLSX.utils.json_to_sheet(rows);
            XLSX.utils.book_append_sheet(wb, ws, sheetName);

            if (activeTab !== "tickets") {
                const wonCount = filteredDeals.filter((d) => d.status === "WON").length;
                const lostCount = filteredDeals.filter((d) => d.status === "LOST").length;
                const avgTicket = wonCount > 0 ? kpis.totalWonCents / wonCount / 100 : 0;
                const selectedWaLabel =
                    sessionFilter === "ALL"
                        ? "Todos os WhatsApps"
                        : sessions.find((s) => s.sessionId === sessionFilter)?.name || sessionFilter;

                const summaryRows = [
                    { Indicador: "Gerado em", Valor: new Date().toLocaleString("pt-BR") },
                    { Indicador: "Funil", Valor: currentPipeline?.name || "Todos" },
                    { Indicador: "WhatsApp Filtrado", Valor: selectedWaLabel },
                    { Indicador: "Total de Negócios Exportados", Valor: filteredDeals.length },
                    { Indicador: "Em Aberto (Qtd)", Valor: kpis.openCount },
                    { Indicador: "Em Aberto (R$)", Valor: Number((kpis.totalOpenCents / 100).toFixed(2)) },
                    { Indicador: "Ganhos (Qtd)", Valor: wonCount },
                    { Indicador: "Vendas Fechadas (R$)", Valor: Number((kpis.totalWonCents / 100).toFixed(2)) },
                    { Indicador: "Perdidos (Qtd)", Valor: lostCount },
                    { Indicador: "Taxa de Conversão (%)", Valor: kpis.conversionRate },
                    { Indicador: "Ticket Médio Ganho (R$)", Valor: Number(avgTicket.toFixed(2)) },
                ];
                const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
                XLSX.utils.book_append_sheet(wb, wsSummary, "Resumo KPIs");
            }

            XLSX.writeFile(wb, `${fileBase}.xlsx`);
            toast.success(`Relatório Excel (.xlsx) exportado (${rows.length} registros)!`);
        } catch (err) {
            console.error("CRM export error:", err);
            toast.error("Erro ao gerar relatório do CRM.");
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">CRM & Vendas</h2>
                    <p className="text-muted-foreground">
                        Gerencie seu funil de vendas, fila de atendimento multi-atendente e catálogo PIX.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {(activeTab === "kanban" || activeTab === "tickets") && sessions.length > 0 && (
                        <Select value={sessionFilter} onValueChange={setSessionFilter}>
                            <SelectTrigger className="w-[205px] h-9">
                                <div className="flex items-center gap-1.5 truncate">
                                    <Smartphone className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    <SelectValue placeholder="WhatsApp..." />
                                </div>
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Todos os WhatsApps ({sessions.length})</SelectItem>
                                {sessions.map((s) => (
                                    <SelectItem key={s.id} value={s.sessionId}>
                                        {s.name || s.sessionId}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                    {(activeTab === "kanban" || activeTab === "tickets") && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={handleSyncCrm}
                            disabled={syncingCrm}
                            title="Importar conversas recentes do WhatsApp para o CRM"
                        >
                            <RefreshCw className={`h-4 w-4 mr-1.5 ${syncingCrm ? "animate-spin" : ""}`} />
                            {syncingCrm ? "Sincronizando..." : "Sincronizar"}
                        </Button>
                    )}
                    {(activeTab === "kanban" || activeTab === "tickets") && (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="sm" disabled={exporting}>
                                    {exporting ? (
                                        <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                                    ) : (
                                        <Download className="h-4 w-4 mr-1.5" />
                                    )}
                                    Exportar
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-56 p-1.5 space-y-1">
                                <button
                                    type="button"
                                    onClick={() => handleExportReport("xlsx")}
                                    className="w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs hover:bg-muted transition-colors cursor-pointer"
                                >
                                    <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
                                    <div>
                                        <div className="font-medium">Excel (.xlsx)</div>
                                        <div className="text-[11px] text-muted-foreground">
                                            Planilha completa + Resumo KPIs
                                        </div>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleExportReport("csv")}
                                    className="w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs hover:bg-muted transition-colors cursor-pointer"
                                >
                                    <Download className="h-4 w-4 text-blue-600 shrink-0" />
                                    <div>
                                        <div className="font-medium">CSV (.csv)</div>
                                        <div className="text-[11px] text-muted-foreground">
                                            Formato universal (UTF-8)
                                        </div>
                                    </div>
                                </button>
                            </PopoverContent>
                        </Popover>
                    )}
                    {activeTab === "kanban" && (
                        <>
                            {pipelines.length > 0 && (
                                <Select value={selectedPipelineId} onValueChange={setSelectedPipelineId}>
                                    <SelectTrigger className="w-[185px] h-9">
                                        <SelectValue placeholder="Funil..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {pipelines.map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {p.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                            <Button variant="outline" size="sm" onClick={() => openPipelineModal(false)}>
                                <Settings2 className="h-4 w-4 mr-1.5" />
                                Funis & Etapas
                            </Button>
                            <Button variant="outline" size="sm" onClick={openCrmAutoModal}>
                                <Sparkles className="h-4 w-4 mr-1.5" />
                                Automações
                            </Button>
                            <Button
                                onClick={() => {
                                    setNewDealForm((f) => ({
                                        ...f,
                                        stageId: currentPipeline?.stages[0]?.id || "",
                                        sessionId:
                                            sessionFilter !== "ALL"
                                                ? sessionFilter
                                                : activeSessionSlug || sessions[0]?.sessionId || "",
                                    }));
                                    setNewDealOpen(true);
                                }}
                            >
                                <Plus className="h-4 w-4 mr-2" />
                                Novo Negócio
                            </Button>
                        </>
                    )}
                    {activeTab === "catalog" && (
                        <Button onClick={() => openProductModal()}>
                            <Plus className="h-4 w-4 mr-2" />
                            Novo Produto / PIX
                        </Button>
                    )}
                </div>
            </div>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
                <TabsList className="inline-flex h-auto w-fit max-w-full flex-wrap items-center justify-start gap-1.5 p-1.5">
                    <TabsTrigger value="kanban" className="gap-2 whitespace-nowrap px-4 py-2">
                        <Kanban className="h-4 w-4 shrink-0" />
                        Funil Kanban
                    </TabsTrigger>
                    <TabsTrigger value="analytics" className="gap-2 whitespace-nowrap px-4 py-2">
                        <BarChart3 className="h-4 w-4 shrink-0" />
                        Dashboard
                    </TabsTrigger>
                    <TabsTrigger value="forms" className="gap-2 whitespace-nowrap px-4 py-2">
                        <QrCode className="h-4 w-4 shrink-0" />
                        QR Code & Forms
                    </TabsTrigger>
                    <TabsTrigger value="tickets" className="gap-2 whitespace-nowrap px-4 py-2">
                        <Headphones className="h-4 w-4 shrink-0" />
                        Fila de Atendimento (Tickets)
                        {tickets.filter((t) => t.status !== "RESOLVED").length > 0 && (
                            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">
                                {tickets.filter((t) => t.status !== "RESOLVED").length}
                            </Badge>
                        )}
                    </TabsTrigger>
                    <TabsTrigger value="catalog" className="gap-2 whitespace-nowrap px-4 py-2">
                        <QrCode className="h-4 w-4 shrink-0" />
                        Catálogo & PIX
                    </TabsTrigger>
                </TabsList>

                {/* TAB 1: FUNIL KANBAN */}
                <TabsContent value="kanban" className="space-y-4">
                    {/* KPIs */}
                    <div className="grid gap-4 md:grid-cols-4">
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">Em Aberto no Funil</CardTitle>
                                <DollarSign className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{formatBRL(kpis.totalOpenCents)}</div>
                                <p className="text-xs text-muted-foreground">{kpis.openCount} negócios ativos</p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">Vendas Fechadas (Ganho)</CardTitle>
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-emerald-600">{formatBRL(kpis.totalWonCents)}</div>
                                <p className="text-xs text-muted-foreground">Receita convertida</p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">Taxa de Conversão</CardTitle>
                                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{kpis.conversionRate}%</div>
                                <p className="text-xs text-muted-foreground">Ganhos vs. Perdidos</p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">Filtros do Funil</CardTitle>
                                <Search className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent className="space-y-2">
                                <Input
                                    placeholder="Nome, título ou telefone..."
                                    value={dealSearch}
                                    onChange={(e) => setDealSearch(e.target.value)}
                                    className="h-8 text-xs"
                                />
                                <div className="grid grid-cols-2 gap-1.5">
                                    <Select
                                        value={dealStatusFilter}
                                        onValueChange={(v) => setDealStatusFilter(v as any)}
                                    >
                                        <SelectTrigger className="h-7 text-[11px]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ACTIVE">Ativos</SelectItem>
                                            <SelectItem value="OPEN">Em aberto</SelectItem>
                                            <SelectItem value="WON">Ganhos</SelectItem>
                                            <SelectItem value="LOST">Perdidos</SelectItem>
                                            <SelectItem value="ARCHIVED">Arquivados</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Select value={dealOwnerFilter} onValueChange={setDealOwnerFilter}>
                                        <SelectTrigger className="h-7 text-[11px]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ALL">Todos resp.</SelectItem>
                                            {currentUserId && <SelectItem value="MINE">Meus negócios</SelectItem>}
                                            <SelectItem value="UNASSIGNED">Sem resp.</SelectItem>
                                            {agents.map((a) => (
                                                <SelectItem key={a.id} value={a.id}>
                                                    {a.name || a.email}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    <Select value={dealPriorityFilter} onValueChange={setDealPriorityFilter}>
                                        <SelectTrigger className="h-7 text-[11px]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ALL">Todas prior.</SelectItem>
                                            <SelectItem value="URGENT">🔴 Urgente</SelectItem>
                                            <SelectItem value="HIGH">🟠 Alta</SelectItem>
                                            <SelectItem value="NORMAL">🔵 Normal</SelectItem>
                                            <SelectItem value="LOW">⚪ Baixa</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Select value={dealSort} onValueChange={(v) => setDealSort(v as any)}>
                                        <SelectTrigger className="h-7 text-[11px]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="FOLLOWUP_ASC">Data / Renovação</SelectItem>
                                            <SelectItem value="PRIORITY_DESC">Maior prioridade</SelectItem>
                                            <SelectItem value="UPDATED_DESC">Mais recente</SelectItem>
                                            <SelectItem value="CREATED_DESC">Criação recente</SelectItem>
                                            <SelectItem value="VALUE_DESC">Maior valor</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* RADAR DE DINHEIRO PARADO */}
                    <div
                        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-2.5 transition-colors ${
                            radarStats.stalledCount > 0 || radarStats.overdueCount > 0
                                ? "border-amber-500/40 bg-amber-500/10"
                                : "border-border/70 bg-muted/40"
                        }`}
                    >
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                <AlertTriangle
                                    className={`h-4 w-4 ${
                                        radarStats.stalledCount > 0 || radarStats.overdueCount > 0
                                            ? "text-amber-600 dark:text-amber-400"
                                            : "text-emerald-600"
                                    }`}
                                />
                                Radar de Dinheiro Parado:
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant={radarFilter === "UNREAD" ? "default" : "outline"}
                                className={`h-7 gap-1.5 px-2.5 text-xs ${
                                    radarStats.unreadCount > 0 && radarFilter !== "UNREAD"
                                        ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                                        : ""
                                }`}
                                onClick={() => setRadarFilter(radarFilter === "UNREAD" ? "ALL" : "UNREAD")}
                            >
                                <span>💬 Com msg nova</span>
                                <Badge
                                    variant={radarStats.unreadCount > 0 ? "default" : "secondary"}
                                    className={`h-4 px-1.5 text-[10px] ${
                                        radarStats.unreadCount > 0 ? "bg-emerald-600 text-white hover:bg-emerald-600" : ""
                                    }`}
                                >
                                    {radarStats.unreadCount}
                                </Badge>
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={radarFilter === "STALLED" ? "default" : "outline"}
                                className="h-7 gap-1.5 px-2.5 text-xs"
                                onClick={() => setRadarFilter(radarFilter === "STALLED" ? "ALL" : "STALLED")}
                            >
                                <span>❄️ Parados +{stalledHours}h</span>
                                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                    {radarStats.stalledCount} • {formatBRL(radarStats.stalledCents)}
                                </Badge>
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={radarFilter === "OVERDUE" ? "default" : "outline"}
                                className="h-7 gap-1.5 px-2.5 text-xs"
                                onClick={() => setRadarFilter(radarFilter === "OVERDUE" ? "ALL" : "OVERDUE")}
                            >
                                <span>⏰ Follow-ups vencidos</span>
                                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                    {radarStats.overdueCount}
                                </Badge>
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={radarFilter === "HOT" ? "default" : "outline"}
                                className="h-7 gap-1.5 px-2.5 text-xs"
                                onClick={() => setRadarFilter(radarFilter === "HOT" ? "ALL" : "HOT")}
                            >
                                <span>🔥 Quentes / Alta prior.</span>
                                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                    {radarStats.hotCount} • {formatBRL(radarStats.hotCents)}
                                </Badge>
                            </Button>
                            {radarFilter !== "ALL" && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs text-muted-foreground"
                                    onClick={() => setRadarFilter("ALL")}
                                >
                                    Limpar radar
                                </Button>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex items-center rounded-md border bg-background p-0.5">
                                <button
                                    type="button"
                                    onClick={() => setCrmViewMode("kanban")}
                                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                                        crmViewMode === "kanban"
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                    title="Visualização em colunas Kanban"
                                >
                                    <LayoutGrid className="h-3.5 w-3.5" />
                                    Kanban
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCrmViewMode("list")}
                                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                                        crmViewMode === "list"
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                    title="Visualização em Lista (ideal para celular)"
                                >
                                    <List className="h-3.5 w-3.5" />
                                    Lista
                                </button>
                            </div>
                            {!isStaff && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1.5 px-2.5 text-xs"
                                    onClick={openCrmAutoModal}
                                >
                                    <Send className="h-3.5 w-3.5 text-emerald-600" />
                                    Relatório Semanal no WhatsApp
                                </Button>
                            )}
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
                            <Loader2 className="h-5 w-5 animate-spin" />
                            Carregando funil...
                        </div>
                    ) : crmViewMode === "list" ? (
                        <div className="space-y-3">
                            {/* Chips horizontais de etapas para navegação rápida no celular */}
                            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                                <button
                                    type="button"
                                    onClick={() => setMobileStageFilter("ALL")}
                                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                        mobileStageFilter === "ALL"
                                            ? "bg-primary text-primary-foreground border-primary"
                                            : "bg-card text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    Todas ({filteredDeals.length})
                                </button>
                                {(currentPipeline?.stages || []).map((st) => {
                                    const cnt = filteredDeals.filter((d) => d.stageId === st.id).length;
                                    return (
                                        <button
                                            key={st.id}
                                            type="button"
                                            onClick={() => setMobileStageFilter(st.id)}
                                            className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                                mobileStageFilter === st.id
                                                    ? "bg-primary text-primary-foreground border-primary"
                                                    : "bg-card text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            <span
                                                className="h-2 w-2 rounded-full"
                                                style={{ backgroundColor: st.color || "#64748b" }}
                                            />
                                            {st.name} ({cnt})
                                        </button>
                                    );
                                })}
                            </div>

                            {(() => {
                                const listDeals =
                                    mobileStageFilter === "ALL"
                                        ? filteredDeals
                                        : filteredDeals.filter((d) => d.stageId === mobileStageFilter);
                                if (listDeals.length === 0) {
                                    return (
                                        <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
                                            Nenhum negócio encontrado nesta etapa.
                                        </div>
                                    );
                                }
                                return (
                                    <div className="space-y-2.5">
                                        {listDeals.map((deal) => {
                                            const unread = deal.unreadCount || 0;
                                            const attCount = deal._count?.attachments ?? deal.attachments?.length ?? 0;
                                            return (
                                                <div
                                                    key={deal.id}
                                                    className={`rounded-xl border bg-card p-3.5 shadow-sm space-y-2.5 ${
                                                        unread > 0
                                                            ? "ring-1 ring-emerald-500/60 border-emerald-500/60 bg-emerald-500/[0.03]"
                                                            : ""
                                                    }`}
                                                >
                                                    {unread > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setDeals((prev) =>
                                                                    prev.map((item) =>
                                                                        item.id === deal.id ? { ...item, unreadCount: 0 } : item
                                                                    )
                                                                );
                                                                openChat(deal.session.sessionId, deal.contactJid);
                                                            }}
                                                            className="flex w-full items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                                                        >
                                                            <span>💬 {unread === 1 ? "1 nova mensagem" : `${unread} novas mensagens`}</span>
                                                            <span className="underline">Responder</span>
                                                        </button>
                                                    )}
                                                    <div className="cursor-pointer space-y-1" onClick={() => openDealDetails(deal)}>
                                                        <div className="flex items-start justify-between gap-2">
                                                            <p className="font-semibold text-sm leading-snug">{deal.title}</p>
                                                            <span className="shrink-0 text-sm font-bold text-emerald-600">
                                                                {formatBRL(deal.valueCents)}
                                                            </span>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                            {deal.contactName && <span className="font-medium text-foreground/80">{deal.contactName}</span>}
                                                            <span className="font-mono">
                                                                {deal.contactJid.endsWith("@manual") && !deal.contactPhone
                                                                    ? "Sem WhatsApp"
                                                                    : formatPhoneClean(deal.contactJid, deal.contactPhone)}
                                                            </span>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                            <Badge variant="outline" className="text-[10px] gap-1">
                                                                <span
                                                                    className="h-2 w-2 rounded-full"
                                                                    style={{ backgroundColor: deal.stage?.color || "#64748b" }}
                                                                />
                                                                {deal.stage?.name}
                                                            </Badge>
                                                            {deal.assignedUser && (
                                                                <Badge variant="secondary" className="text-[10px]">
                                                                    {deal.assignedUser.name || deal.assignedUser.email}
                                                                </Badge>
                                                            )}
                                                            {attCount > 0 && (
                                                                <Badge variant="outline" className="text-[10px] gap-1 border-blue-500/35 text-blue-700 dark:text-blue-300">
                                                                    <Paperclip className="h-2.5 w-2.5" />
                                                                    {attCount}
                                                                </Badge>
                                                            )}
                                                            {deal.followUpAt && (
                                                                <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/40">
                                                                    ⏰ {new Date(deal.followUpAt).toLocaleDateString("pt-BR")}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2 border-t pt-2.5">
                                                        {!deal.archivedAt ? (
                                                            <Select
                                                                value={deal.stageId}
                                                                onValueChange={(val) => handleMoveDealStage(deal.id, val)}
                                                            >
                                                                <SelectTrigger className="h-8 text-xs flex-1 max-w-[200px]">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    {(currentPipeline?.stages || []).map((s) => (
                                                                        <SelectItem key={s.id} value={s.id} className="text-xs">
                                                                            {s.name}
                                                                        </SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                        ) : (
                                                            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleRestoreDeal(deal.id)}>
                                                                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                                                Restaurar
                                                            </Button>
                                                        )}
                                                        <div className="flex items-center gap-1.5">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-8 text-xs"
                                                                onClick={() => openDealDetails(deal)}
                                                            >
                                                                Detalhes
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                                                                onClick={() => openChat(deal.session.sessionId, deal.contactJid)}
                                                            >
                                                                <MessageSquare className="h-3.5 w-3.5" />
                                                                Chat
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })()}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {/* Barra de rolagem horizontal sincronizada no topo do Kanban */}
                            <div
                                ref={topScrollRef}
                                onScroll={handleTopScroll}
                                className="overflow-x-auto overflow-y-hidden h-3.5 rounded-full bg-muted/40"
                                title="Arraste para rolar o funil lateralmente"
                            >
                                <div ref={topScrollInnerRef} className="h-1" />
                            </div>
                            <div
                                ref={boardScrollRef}
                                onScroll={handleBoardScroll}
                                className="flex gap-4 overflow-x-auto pb-4"
                            >
                            {(currentPipeline?.stages || []).map((stage) => {
                                const stageDeals = filteredDeals.filter((d) => d.stageId === stage.id);
                                // Consultores (STAFF) não enxergam colunas marcadas como "Somente ADM" quando não há cards atribuídos a eles
                                if (isStaff && stage.adminOnly && stageDeals.length === 0) {
                                    return null;
                                }
                                const stageTotal = stageDeals.reduce((sum, d) => sum + d.valueCents, 0);

                                return (
                                    <div
                                        key={stage.id}
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            if (draggedDealId) {
                                                handleMoveDealStage(draggedDealId, stage.id);
                                                setDraggedDealId(null);
                                            }
                                        }}
                                        className="flex w-80 shrink-0 flex-col rounded-xl border bg-muted/30"
                                    >
                                        <div
                                            className="flex items-center justify-between rounded-t-xl border-b bg-card p-3"
                                            style={{ borderTop: `3px solid ${stage.color}` }}
                                        >
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-semibold text-sm">{stage.name}</span>
                                                    <Badge variant="secondary" className="text-xs">
                                                        {stageDeals.length}
                                                    </Badge>
                                                    {stage.adminOnly && (
                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                                                            Somente ADM
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-xs font-medium text-muted-foreground mt-0.5">
                                                    {formatBRL(stageTotal)}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex flex-1 flex-col gap-2.5 p-2.5 min-h-[320px] max-h-[calc(100vh-310px)] overflow-y-auto">
                                            {stageDeals.length === 0 ? (
                                                <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                                                    Arraste um negócio para cá
                                                </div>
                                            ) : (
                                                stageDeals.map((deal) => {
                                                    const prioKey = (deal.priority || "NORMAL") as "LOW" | "NORMAL" | "HIGH" | "URGENT";
                                                    const prioMeta = PRIORITY_META[prioKey] || PRIORITY_META.NORMAL;
                                                    const unread = deal.unreadCount || 0;
                                                    return (
                                                    <div
                                                        key={deal.id}
                                                        draggable
                                                        onDragStart={() => setDraggedDealId(deal.id)}
                                                        onDragEnd={() => setDraggedDealId(null)}
                                                        className={`group cursor-grab active:cursor-grabbing rounded-lg border bg-card p-3 shadow-sm transition hover:border-primary/50 hover:shadow ${prioMeta.borderClass} ${
                                                            unread > 0
                                                                ? "ring-1 ring-emerald-500/50 border-emerald-500/60 bg-emerald-500/[0.04]"
                                                                : ""
                                                        }`}
                                                    >
                                                        {unread > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setDeals((prev) =>
                                                                        prev.map((item) =>
                                                                            item.id === deal.id ? { ...item, unreadCount: 0 } : item
                                                                        )
                                                                    );
                                                                    openChat(deal.session.sessionId, deal.contactJid);
                                                                }}
                                                                className="mb-2 flex w-full items-center justify-between gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300 transition-colors"
                                                                title="Cliente enviou nova mensagem no WhatsApp — clique para abrir a conversa"
                                                            >
                                                                <span className="flex items-center gap-1.5">
                                                                    <span className="relative flex h-2 w-2">
                                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                                                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                                                                    </span>
                                                                    💬 {unread === 1 ? "1 nova mensagem" : `${unread} novas mensagens`}
                                                                </span>
                                                                <span className="text-[10px] underline">Responder</span>
                                                            </button>
                                                        )}
                                                        <div
                                                            className="cursor-pointer space-y-1.5"
                                                            onClick={() => openDealDetails(deal)}
                                                        >
                                                            <div className="flex items-start justify-between gap-2">
                                                                <p className="font-semibold text-sm leading-tight">
                                                                    {deal.title}
                                                                </p>
                                                                <span className="shrink-0 text-xs font-bold text-emerald-600">
                                                                    {formatBRL(deal.valueCents)}
                                                                </span>
                                                            </div>
                                                            <div className="space-y-0.5">
                                                                {deal.contactName && (
                                                                    <p className="text-xs font-medium text-foreground/80 truncate">
                                                                        {deal.contactName}
                                                                    </p>
                                                                )}
                                                                <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate font-mono">
                                                                    <Phone className="h-2.5 w-2.5 shrink-0" />
                                                                    {deal.contactJid.endsWith("@manual") && !deal.contactPhone
                                                                        ? "Sem WhatsApp"
                                                                        : formatPhoneClean(deal.contactJid, deal.contactPhone)}
                                                                </p>
                                                            </div>
                                                            {(prioKey !== "NORMAL" || deal.session || deal.assignedUser || deal.product || deal.lostReason || (deal._count?.attachments ?? deal.attachments?.length ?? 0) > 0) && (
                                                                <div className="flex flex-wrap gap-1 pt-0.5">
                                                                    {prioKey !== "NORMAL" && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className={`text-[10px] px-1.5 py-0 gap-1 ${prioMeta.badgeClass}`}
                                                                        >
                                                                            <Flag className="h-2.5 w-2.5" />
                                                                            {prioMeta.label}
                                                                        </Badge>
                                                                    )}
                                                                    {deal.session && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="text-[10px] px-1.5 py-0 gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                                                        >
                                                                            <Smartphone className="h-2.5 w-2.5" />
                                                                            {deal.session.name || deal.session.sessionId}
                                                                        </Badge>
                                                                    )}
                                                                    {deal.assignedUser && (
                                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                                            {deal.assignedUser.name || deal.assignedUser.email}
                                                                        </Badge>
                                                                    )}
                                                                    {deal.product && (
                                                                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                                                                            <Package className="h-2.5 w-2.5" />
                                                                            {deal.product.name}
                                                                        </Badge>
                                                                    )}
                                                                    {deal.lostReason && (
                                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-red-600 border-red-500/30">
                                                                            {deal.lostReason}
                                                                        </Badge>
                                                                    )}
                                                                    {(deal._count?.attachments ?? deal.attachments?.length ?? 0) > 0 && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="text-[10px] px-1.5 py-0 gap-1 border-blue-500/35 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                                                        >
                                                                            <Paperclip className="h-2.5 w-2.5" />
                                                                            {deal._count?.attachments ?? deal.attachments?.length ?? 0}{" "}
                                                                            {(deal._count?.attachments ?? deal.attachments?.length ?? 0) === 1 ? "anexo" : "anexos"}
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {deal.followUpAt && (
                                                                <div className="flex items-center gap-1 text-[11px] text-amber-600">
                                                                    <Calendar className="h-3 w-3" />
                                                                    Follow-up:{" "}
                                                                    {new Date(deal.followUpAt).toLocaleDateString("pt-BR")}
                                                                </div>
                                                            )}
                                                            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                                                <Clock className="h-2.5 w-2.5 shrink-0" />
                                                                Criado em{" "}
                                                                {new Date(deal.createdAt).toLocaleString("pt-BR", {
                                                                    day: "2-digit",
                                                                    month: "2-digit",
                                                                    hour: "2-digit",
                                                                    minute: "2-digit",
                                                                })}
                                                            </div>
                                                        </div>

                                                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2">
                                                            {deal.archivedAt ? (
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    className="h-7 text-[11px]"
                                                                    onClick={() => handleRestoreDeal(deal.id)}
                                                                >
                                                                    <RotateCcw className="h-3 w-3 mr-1" />
                                                                    Restaurar
                                                                </Button>
                                                            ) : (
                                                                <Select
                                                                    value={deal.stageId}
                                                                    onValueChange={(val) => handleMoveDealStage(deal.id, val)}
                                                                >
                                                                    <SelectTrigger className="h-7 text-[11px] w-[145px]">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        {(currentPipeline?.stages || []).map((s) => (
                                                                            <SelectItem key={s.id} value={s.id} className="text-xs">
                                                                                {s.name}
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            )}

                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className={`relative h-7 w-7 ${unread > 0 ? "text-emerald-600 hover:text-emerald-700" : ""}`}
                                                                title={unread > 0 ? `${unread} mensagem(ns) não lida(s) — Abrir no Chat` : "Abrir no Chat"}
                                                                onClick={() => openChat(deal.session.sessionId, deal.contactJid)}
                                                            >
                                                                <MessageSquare className="h-3.5 w-3.5" />
                                                                {unread > 0 && (
                                                                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[9px] font-bold text-white">
                                                                        {unread > 9 ? "9+" : unread}
                                                                    </span>
                                                                )}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        </div>
                    )}
                </TabsContent>

                {/* TAB 2: FILA DE ATENDIMENTO (TICKETS) */}
                <TabsContent value="tickets" className="space-y-4">
                    <Card>
                        <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                                <CardTitle>Fila de Atendimento Multi-Atendente</CardTitle>
                                <CardDescription>
                                    Acompanhe SLAs, prioridades, pause do robô e atribua conversas para a equipe.
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Select value={ticketStatusFilter} onValueChange={setTicketStatusFilter}>
                                    <SelectTrigger className="w-[170px]">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL">Todos os status</SelectItem>
                                        <SelectItem value="OPEN">Abertos</SelectItem>
                                        <SelectItem value="IN_PROGRESS">Em Atendimento</SelectItem>
                                        <SelectItem value="WAITING_CUSTOMER">Aguardando Cliente</SelectItem>
                                        <SelectItem value="RESOLVED">Resolvidos</SelectItem>
                                    </SelectContent>
                                </Select>
                                <Select value={ticketAgentFilter} onValueChange={setTicketAgentFilter}>
                                    <SelectTrigger className="w-[180px]">
                                        <SelectValue placeholder="Atendente" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL">Todos atendentes</SelectItem>
                                        <SelectItem value="MINE">Meus tickets</SelectItem>
                                        <SelectItem value="UNASSIGNED">Não atribuídos</SelectItem>
                                        {agents.map((a) => (
                                            <SelectItem key={a.id} value={a.id}>
                                                {a.name || a.email}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </CardHeader>
                        <CardContent>
                            {filteredTickets.length === 0 ? (
                                <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                                    Nenhum ticket encontrado com os filtros selecionados.
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {filteredTickets.map((ticket) => {
                                        const st = TICKET_STATUS_LABELS[ticket.status] || TICKET_STATUS_LABELS.OPEN;
                                        const pr = TICKET_PRIORITY_LABELS[ticket.priority] || TICKET_PRIORITY_LABELS.NORMAL;
                                        const isBotPaused =
                                            ticket.botPausedUntil && new Date(ticket.botPausedUntil) > new Date();
                                        const slaExpired =
                                            ticket.slaDueAt &&
                                            ticket.status !== "RESOLVED" &&
                                            new Date(ticket.slaDueAt) < new Date();

                                        return (
                                            <div
                                                key={ticket.id}
                                                className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-lg border p-4 bg-card"
                                            >
                                                <div className="space-y-1.5 min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-semibold">
                                                            {ticket.contactName || formatPhoneClean(ticket.contactJid)}
                                                        </span>
                                                        <Badge variant="outline" className={st.className}>
                                                            {st.label}
                                                        </Badge>
                                                        <Badge variant="outline" className={pr.className}>
                                                            {pr.label}
                                                        </Badge>
                                                        {isBotPaused && (
                                                            <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/30 gap-1">
                                                                <Bot className="h-3 w-3" />
                                                                Robô pausado
                                                            </Badge>
                                                        )}
                                                        {slaExpired && (
                                                            <Badge variant="destructive" className="gap-1">
                                                                <AlertTriangle className="h-3 w-3" />
                                                                SLA vencido
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                                        <span>Sessão: {ticket.session.name}</span>
                                                        <span>Tel: {formatPhoneClean(ticket.contactJid)}</span>
                                                        {ticket.slaDueAt && (
                                                            <span className="flex items-center gap-1">
                                                                <Clock className="h-3 w-3" />
                                                                SLA:{" "}
                                                                {new Date(ticket.slaDueAt).toLocaleString("pt-BR", {
                                                                    day: "2-digit",
                                                                    month: "2-digit",
                                                                    hour: "2-digit",
                                                                    minute: "2-digit",
                                                                })}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Select
                                                        value={ticket.assignedUserId || "UNASSIGNED"}
                                                        onValueChange={(val) =>
                                                            handleUpdateTicket(
                                                                ticket.id,
                                                                { assignedUserId: val === "UNASSIGNED" ? null : val },
                                                                "Atendente atualizado"
                                                            )
                                                        }
                                                    >
                                                        <SelectTrigger className="h-8 w-[160px] text-xs">
                                                            <SelectValue placeholder="Atribuir..." />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="UNASSIGNED">Sem atendente</SelectItem>
                                                            {agents.map((a) => (
                                                                <SelectItem key={a.id} value={a.id}>
                                                                    {a.name || a.email}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>

                                                    {currentUserId && ticket.assignedUserId !== currentUserId && (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() =>
                                                                handleUpdateTicket(
                                                                    ticket.id,
                                                                    {
                                                                        assignedUserId: currentUserId,
                                                                        status: "IN_PROGRESS",
                                                                    },
                                                                    "Ticket assumido por você!"
                                                                )
                                                            }
                                                        >
                                                            <UserCheck className="h-3.5 w-3.5 mr-1.5" />
                                                            Assumir
                                                        </Button>
                                                    )}

                                                    {ticket.status !== "RESOLVED" && (
                                                        <Button
                                                            size="sm"
                                                            variant="default"
                                                            onClick={() =>
                                                                handleUpdateTicket(
                                                                    ticket.id,
                                                                    { status: "RESOLVED", botPausedUntil: null },
                                                                    "Ticket resolvido!"
                                                                )
                                                            }
                                                        >
                                                            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                                            Resolver
                                                        </Button>
                                                    )}

                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        onClick={() => openChat(ticket.session.sessionId, ticket.contactJid)}
                                                    >
                                                        <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
                                                        Abrir Chat
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* TAB 3: CATÁLOGO & PIX */}
                <TabsContent value="catalog" className="space-y-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div className="relative w-full sm:w-80">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Buscar produto, serviço ou categoria..."
                                className="pl-8"
                                value={productSearch}
                                onChange={(e) => setProductSearch(e.target.value)}
                            />
                        </div>
                        <p className="text-sm text-muted-foreground">
                            {filteredProducts.length} item(ns) cadastrado(s)
                        </p>
                    </div>

                    {filteredProducts.length === 0 ? (
                        <Card>
                            <CardContent className="py-12 text-center text-muted-foreground">
                                Nenhum produto cadastrado. Clique em &quot;Novo Produto / PIX&quot; para começar.
                            </CardContent>
                        </Card>
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {filteredProducts.map((product) => (
                                <Card key={product.id} className={!product.isActive ? "opacity-60" : ""}>
                                    <CardHeader className="pb-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <CardTitle className="text-base">{product.name}</CardTitle>
                                                {product.category && (
                                                    <CardDescription className="text-xs mt-0.5">
                                                        {product.category}
                                                    </CardDescription>
                                                )}
                                            </div>
                                            <Badge variant={product.isActive ? "default" : "secondary"}>
                                                {product.isActive ? "Ativo" : "Inativo"}
                                            </Badge>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="space-y-3">
                                        {product.imageUrl && (
                                            <img
                                                src={product.imageUrl}
                                                alt={product.name}
                                                className="h-36 w-full rounded-md object-cover border"
                                            />
                                        )}
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="text-2xl font-bold text-emerald-600">
                                                {formatBRL(product.priceCents)}
                                            </div>
                                            <Badge variant={product.stockQty === 0 ? "destructive" : "outline"} className="text-xs">
                                                {product.stockQty === null || product.stockQty === undefined
                                                    ? "Estoque livre"
                                                    : product.stockQty > 0
                                                      ? `${product.stockQty} em estoque`
                                                      : "Esgotado"}
                                            </Badge>
                                        </div>
                                        {product.description && (
                                            <p className="text-xs text-muted-foreground line-clamp-2">
                                                {product.description}
                                            </p>
                                        )}
                                        {product.pixKey && (
                                            <div className="flex items-center justify-between rounded-md bg-muted px-2.5 py-1.5 text-xs">
                                                <span className="truncate font-mono">PIX: {product.pixKey}</span>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-6 w-6 shrink-0"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(product.pixKey || "");
                                                        toast.success("Chave PIX copiada!");
                                                    }}
                                                >
                                                    <Copy className="h-3 w-3" />
                                                </Button>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-end gap-2 pt-2 border-t">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openProductModal(product)}
                                            >
                                                <Edit className="h-3.5 w-3.5 mr-1" />
                                                Editar
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="text-destructive hover:text-destructive"
                                                onClick={() => handleDeleteProduct(product.id)}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}
                </TabsContent>

                {/* TAB 4: DASHBOARD GERENCIAL DO CRM */}
                <TabsContent value="analytics" className="space-y-4">
                    <CrmAnalyticsDashboard
                        deals={deals}
                        currentPipeline={currentPipeline}
                        agents={agents}
                        sessionFilter={sessionFilter}
                        stalledHours={stalledHours}
                        isStaff={isStaff}
                    />
                </TabsContent>

                {/* TAB 5: FORMULÁRIOS PÚBLICOS & QR CODE */}
                <TabsContent value="forms" className="space-y-4">
                    <CrmPublicFormsTab
                        pipelines={pipelines}
                        sessions={sessions}
                        isStaff={isStaff}
                    />
                </TabsContent>
            </Tabs>

            {/* MODAL: NOVO NEGÓCIO */}
            <Dialog open={newDealOpen} onOpenChange={setNewDealOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Novo Negócio</DialogTitle>
                        <DialogDescription>
                            Adicione uma oportunidade ao seu funil de vendas.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateDeal} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>Título do Negócio *</Label>
                            <Input
                                required
                                placeholder="Ex: Plano Mensal - Clínica Sorriso"
                                value={newDealForm.title}
                                onChange={(e) => setNewDealForm({ ...newDealForm, title: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Nome do Contato</Label>
                                <Input
                                    placeholder="Ex: Maria Silva"
                                    value={newDealForm.contactName}
                                    onChange={(e) => setNewDealForm({ ...newDealForm, contactName: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>WhatsApp (opcional)</Label>
                                <Input
                                    placeholder="5511999998888 (ou deixe em branco)"
                                    value={newDealForm.contactPhone}
                                    onChange={(e) => setNewDealForm({ ...newDealForm, contactPhone: e.target.value })}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            <div className="space-y-1.5">
                                <Label>Valor (R$)</Label>
                                <Input
                                    placeholder="0,00"
                                    value={newDealForm.valueReais}
                                    onChange={(e) => setNewDealForm({ ...newDealForm, valueReais: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Prioridade</Label>
                                <Select
                                    value={newDealForm.priority}
                                    onValueChange={(val) =>
                                        setNewDealForm({ ...newDealForm, priority: val as "LOW" | "NORMAL" | "HIGH" | "URGENT" })
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="LOW">⚪ Baixa</SelectItem>
                                        <SelectItem value="NORMAL">🔵 Normal</SelectItem>
                                        <SelectItem value="HIGH">🟠 Alta</SelectItem>
                                        <SelectItem value="URGENT">🔴 Urgente</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Etapa Inicial</Label>
                                <Select
                                    value={newDealForm.stageId}
                                    onValueChange={(val) => setNewDealForm({ ...newDealForm, stageId: val })}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {(currentPipeline?.stages || []).map((s) => (
                                            <SelectItem key={s.id} value={s.id}>
                                                {s.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Produto do Catálogo (opcional)</Label>
                                <Select
                                    value={newDealForm.productId || "NONE"}
                                    onValueChange={(val) => {
                                        const pid = val === "NONE" ? "" : val;
                                        const prod = products.find((p) => p.id === pid);
                                        setNewDealForm((prev) => ({
                                            ...prev,
                                            productId: pid,
                                            title: !prev.title.trim() && prod ? prod.name : prev.title,
                                            valueReais:
                                                !prev.valueReais.trim() && prod
                                                    ? (prod.priceCents / 100).toFixed(2).replace(".", ",")
                                                    : prev.valueReais,
                                        }));
                                    }}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Nenhum" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="NONE">Nenhum</SelectItem>
                                        {products.filter((p) => p.isActive).map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {p.name} ({formatBRL(p.priceCents)})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Responsável</Label>
                                <Select
                                    value={newDealForm.assignedUserId || "UNASSIGNED"}
                                    onValueChange={(val) =>
                                        setNewDealForm({ ...newDealForm, assignedUserId: val === "UNASSIGNED" ? "" : val })
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Sem responsável" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="UNASSIGNED">Sem responsável</SelectItem>
                                        {agents.map((a) => (
                                            <SelectItem key={a.id} value={a.id}>
                                                {a.name || a.email}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Sessão WhatsApp</Label>
                                <Select
                                    value={newDealForm.sessionId}
                                    onValueChange={(val) => setNewDealForm({ ...newDealForm, sessionId: val })}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {sessions.map((s) => (
                                            <SelectItem key={s.id} value={s.sessionId}>
                                                {s.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Lembrete / Follow-up</Label>
                                <Input
                                    type="datetime-local"
                                    value={newDealForm.followUpAt}
                                    onChange={(e) => setNewDealForm({ ...newDealForm, followUpAt: e.target.value })}
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                            <Label htmlFor="new-pause-reply" className="text-xs cursor-pointer">
                                Pausar follow-up automático se o cliente responder
                            </Label>
                            <Switch
                                id="new-pause-reply"
                                checked={newDealForm.pauseFollowUpOnReply}
                                onCheckedChange={(checked) =>
                                    setNewDealForm({ ...newDealForm, pauseFollowUpOnReply: checked })
                                }
                            />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setNewDealOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={savingDeal}>
                                {savingDeal && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Criar Negócio
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: DETALHES DO NEGÓCIO & NOTAS */}
            <Dialog open={!!selectedDeal} onOpenChange={(open) => !open && requestCloseDealModal()}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    {selectedDeal && (
                        <>
                            <DialogHeader>
                                <DialogTitle className="flex items-center justify-between gap-2 pr-6">
                                    <span>{selectedDeal.title}</span>
                                    <Badge variant="outline">
                                        {selectedDeal.contactName || formatPhoneClean(selectedDeal.contactJid, selectedDeal.contactPhone)}
                                    </Badge>
                                </DialogTitle>
                                <DialogDescription>
                                    Sessão: {selectedDeal.session.name} • Criado em{" "}
                                    {new Date(selectedDeal.createdAt).toLocaleDateString("pt-BR")}
                                </DialogDescription>
                            </DialogHeader>

                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Título</Label>
                                        <Input
                                            value={editDealForm.title}
                                            onChange={(e) => setEditDealForm({ ...editDealForm, title: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Valor (R$)</Label>
                                        <Input
                                            value={editDealForm.valueReais}
                                            onChange={(e) => setEditDealForm({ ...editDealForm, valueReais: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Nome do Cliente</Label>
                                        <Input
                                            placeholder="Ex.: Maria Silva"
                                            value={editDealForm.contactName}
                                            onChange={(e) => setEditDealForm({ ...editDealForm, contactName: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Telefone / WhatsApp</Label>
                                        <Input
                                            placeholder="Ex.: 5511999999999 (opcional)"
                                            value={editDealForm.contactPhone}
                                            onChange={(e) => setEditDealForm({ ...editDealForm, contactPhone: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Etapa do Funil</Label>
                                        <Select
                                            value={editDealForm.stageId}
                                            onValueChange={(val) => setEditDealForm({ ...editDealForm, stageId: val })}
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(currentPipeline?.stages || []).map((s) => (
                                                    <SelectItem key={s.id} value={s.id}>
                                                        {s.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Follow-up Automático</Label>
                                        <Input
                                            type="datetime-local"
                                            value={editDealForm.followUpAt}
                                            onChange={(e) => setEditDealForm({ ...editDealForm, followUpAt: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Prioridade</Label>
                                        <Select
                                            value={editDealForm.priority}
                                            onValueChange={(val) =>
                                                setEditDealForm({
                                                    ...editDealForm,
                                                    priority: val as "LOW" | "NORMAL" | "HIGH" | "URGENT",
                                                })
                                            }
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="LOW">⚪ Baixa</SelectItem>
                                                <SelectItem value="NORMAL">🔵 Normal</SelectItem>
                                                <SelectItem value="HIGH">🟠 Alta</SelectItem>
                                                <SelectItem value="URGENT">🔴 Urgente</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Produto Vinculado</Label>
                                        <Select
                                            value={editDealForm.productId || "NONE"}
                                            onValueChange={(val) =>
                                                setEditDealForm({ ...editDealForm, productId: val === "NONE" ? "" : val })
                                            }
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="NONE">Nenhum</SelectItem>
                                                {products.map((p) => (
                                                    <SelectItem key={p.id} value={p.id}>
                                                        {p.name} ({formatBRL(p.priceCents)})
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3 items-end">
                                    <div className="space-y-1.5">
                                        <Label>Motivo da Perda (se perdido)</Label>
                                        <Input
                                            placeholder="Ex: Preço, prazo, concorrência..."
                                            value={editDealForm.lostReason}
                                            onChange={(e) => setEditDealForm({ ...editDealForm, lostReason: e.target.value })}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between rounded-lg border px-3 py-2 h-10">
                                        <Label htmlFor="edit-pause-reply" className="text-xs cursor-pointer">
                                            Pausar follow-up ao responder
                                        </Label>
                                        <Switch
                                            id="edit-pause-reply"
                                            checked={editDealForm.pauseFollowUpOnReply}
                                            onCheckedChange={(checked) =>
                                                setEditDealForm({ ...editDealForm, pauseFollowUpOnReply: checked })
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label>Responsável / Atendente</Label>
                                    <Select
                                        value={editDealForm.assignedUserId || "UNASSIGNED"}
                                        onValueChange={(val) =>
                                            setEditDealForm({
                                                ...editDealForm,
                                                assignedUserId: val === "UNASSIGNED" ? "" : val,
                                            })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="UNASSIGNED">Sem responsável</SelectItem>
                                            {agents.map((a) => (
                                                <SelectItem key={a.id} value={a.id}>
                                                    {a.name || a.email}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-between gap-2 border-t bg-background/95 px-1 pt-3 pb-1 backdrop-blur">
                                    <div className="flex gap-2">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => openChat(selectedDeal.session.sessionId, selectedDeal.contactJid)}
                                        >
                                            <MessageSquare className="h-4 w-4 mr-1.5" />
                                            Abrir no Chat
                                        </Button>
                                        {selectedDeal.archivedAt ? (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => handleRestoreDeal(selectedDeal.id)}
                                            >
                                                <RotateCcw className="h-4 w-4 mr-1.5" />
                                                Restaurar
                                            </Button>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="text-destructive hover:text-destructive"
                                                onClick={() => handleArchiveDeal(selectedDeal.id)}
                                            >
                                                <Archive className="h-4 w-4 mr-1.5" />
                                                Arquivar
                                            </Button>
                                        )}
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={savingDealDetails}
                                        onClick={() => handleSaveDealDetails(false)}
                                        className="gap-1.5"
                                    >
                                        {savingDealDetails && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                        {isEditDealDirty && !savingDealDetails && (
                                            <span className="h-2 w-2 rounded-full bg-amber-300" />
                                        )}
                                        Salvar Alterações
                                    </Button>
                                </div>

                                <div className="border-t pt-4 space-y-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={dealModalTab === "attachments" ? "default" : "outline"}
                                            onClick={() => setDealModalTab("attachments")}
                                            className="h-7 text-xs gap-1.5"
                                        >
                                            <Paperclip className="h-3.5 w-3.5" />
                                            Propostas & Anexos ({selectedDeal.attachments?.length || 0})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={dealModalTab === "notes" ? "default" : "outline"}
                                            onClick={() => setDealModalTab("notes")}
                                            className="h-7 text-xs gap-1.5"
                                        >
                                            <StickyNote className="h-3.5 w-3.5" />
                                            Notas ({selectedDeal.notes?.length || 0})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={dealModalTab === "audit" ? "default" : "outline"}
                                            onClick={() => setDealModalTab("audit")}
                                            className="h-7 text-xs gap-1.5"
                                        >
                                            <History className="h-3.5 w-3.5" />
                                            Auditoria ({selectedDeal.audits?.length || 0})
                                        </Button>
                                    </div>

                                    {dealModalTab === "attachments" ? (
                                        <div className="space-y-3">
                                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-primary/40 bg-muted/30 p-2.5">
                                                <Select
                                                    value={attachmentCategory}
                                                    onValueChange={(v) => setAttachmentCategory(v as any)}
                                                >
                                                    <SelectTrigger className="h-8 w-[140px] text-xs bg-background">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="PROPOSTA">Proposta</SelectItem>
                                                        <SelectItem value="CONTRATO">Contrato</SelectItem>
                                                        <SelectItem value="DOCUMENTO">Documento</SelectItem>
                                                        <SelectItem value="OUTRO">Outro</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                                <input
                                                    ref={attachmentInputRef}
                                                    type="file"
                                                    className="hidden"
                                                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.txt,.csv,.xml,.json,.zip,.rar,.7z,.jpg,.jpeg,.png,.webp"
                                                    onChange={handleUploadAttachment}
                                                />
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-8 text-xs gap-1.5"
                                                    disabled={uploadingAttachment}
                                                    onClick={() => attachmentInputRef.current?.click()}
                                                >
                                                    {uploadingAttachment ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <Upload className="h-3.5 w-3.5" />
                                                    )}
                                                    {uploadingAttachment ? "Enviando..." : "Anexar arquivo (até 25 MB)"}
                                                </Button>
                                                <span className="text-[11px] text-muted-foreground">
                                                    PDF, Word, Excel, imagens, ZIP...
                                                </span>
                                            </div>

                                            <div className="space-y-2 max-h-56 overflow-y-auto">
                                                {(selectedDeal.attachments || []).length === 0 ? (
                                                    <p className="text-xs text-muted-foreground">
                                                        Nenhuma proposta ou arquivo anexado neste card ainda.
                                                    </p>
                                                ) : (
                                                    selectedDeal.attachments!.map((att) => (
                                                        <div
                                                            key={att.id}
                                                            className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 p-2.5 text-xs"
                                                        >
                                                            <div className="min-w-0 flex-1 space-y-0.5">
                                                                <div className="flex items-center gap-1.5">
                                                                    <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                                                                    <span className="font-medium truncate" title={att.fileName}>
                                                                        {att.fileName}
                                                                    </span>
                                                                    <Badge variant="secondary" className="text-[10px] py-0 px-1.5 shrink-0">
                                                                        {att.category}
                                                                    </Badge>
                                                                </div>
                                                                <p className="text-[11px] text-muted-foreground truncate">
                                                                    {formatFileSize(att.sizeBytes)} · {att.uploadedByName || "Equipe"} ·{" "}
                                                                    {new Date(att.createdAt).toLocaleString("pt-BR")}
                                                                </p>
                                                            </div>
                                                            <div className="flex items-center gap-1 shrink-0">
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-7 w-7"
                                                                    title="Visualizar / Abrir arquivo"
                                                                    onClick={() =>
                                                                        window.open(
                                                                            `/api/crm/deals/${selectedDeal.id}/attachments/${att.id}`,
                                                                            "_blank"
                                                                        )
                                                                    }
                                                                >
                                                                    <ExternalLink className="h-3.5 w-3.5" />
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-7 w-7"
                                                                    title="Baixar arquivo"
                                                                    onClick={() =>
                                                                        window.open(
                                                                            `/api/crm/deals/${selectedDeal.id}/attachments/${att.id}?download=1`,
                                                                            "_blank"
                                                                        )
                                                                    }
                                                                >
                                                                    <Download className="h-3.5 w-3.5" />
                                                                </Button>
                                                                {!selectedDeal.contactJid.endsWith("@manual") && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        className="h-7 px-2 text-[11px] gap-1 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                                                                        disabled={sendingAttachmentId === att.id}
                                                                        title="Enviar este arquivo no WhatsApp do cliente"
                                                                        onClick={() => handleSendAttachmentWhatsApp(att)}
                                                                    >
                                                                        {sendingAttachmentId === att.id ? (
                                                                            <Loader2 className="h-3 w-3 animate-spin" />
                                                                        ) : (
                                                                            <Send className="h-3 w-3" />
                                                                        )}
                                                                        WhatsApp
                                                                    </Button>
                                                                )}
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-7 w-7 text-red-500 hover:text-red-600"
                                                                    disabled={deletingAttachmentId === att.id}
                                                                    title="Remover anexo"
                                                                    onClick={() => handleDeleteAttachment(att.id, att.fileName)}
                                                                >
                                                                    {deletingAttachmentId === att.id ? (
                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                    ) : (
                                                                        <Trash2 className="h-3.5 w-3.5" />
                                                                    )}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    ) : dealModalTab === "notes" ? (
                                        <>
                                            <form onSubmit={handleAddNote} className="flex gap-2">
                                                <Input
                                                    placeholder="Adicionar observação sobre este cliente..."
                                                    value={newNoteText}
                                                    onChange={(e) => setNewNoteText(e.target.value)}
                                                />
                                                <Button type="submit" size="sm" disabled={addingNote || !newNoteText.trim()}>
                                                    {addingNote ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                                </Button>
                                            </form>
                                            <div className="space-y-2 max-h-52 overflow-y-auto">
                                                {(selectedDeal.notes || []).length === 0 ? (
                                                    <p className="text-xs text-muted-foreground">Nenhuma nota registrada ainda.</p>
                                                ) : (
                                                    (selectedDeal.notes || []).map((n) => (
                                                        <div key={n.id} className="rounded-lg bg-muted/50 p-2.5 text-xs space-y-1">
                                                            <div className="flex items-center justify-between text-muted-foreground">
                                                                <span className="font-medium text-foreground">
                                                                    {n.authorName || "Equipe"}
                                                                </span>
                                                                <span>
                                                                    {new Date(n.createdAt).toLocaleString("pt-BR")}
                                                                </span>
                                                            </div>
                                                            <p className="whitespace-pre-wrap">{n.content}</p>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </>
                                    ) : (
                                        <div className="space-y-2 max-h-60 overflow-y-auto">
                                            {(selectedDeal.audits || []).length === 0 ? (
                                                <p className="text-xs text-muted-foreground">Sem registros de auditoria ainda.</p>
                                            ) : (
                                                selectedDeal.audits!.map((a) => (
                                                    <div key={a.id} className="rounded-lg border bg-muted/20 p-2.5 text-xs space-y-1">
                                                        <div className="flex items-center justify-between text-muted-foreground">
                                                            <span className="font-semibold text-foreground">{a.actorName}</span>
                                                            <span>{new Date(a.createdAt).toLocaleString("pt-BR")}</span>
                                                        </div>
                                                        <p>{a.summary}</p>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            {/* MODAL: CONFIRMAÇÃO DE ALTERAÇÕES NÃO SALVAS */}
            <Dialog open={unsavedConfirmOpen} onOpenChange={setUnsavedConfirmOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-500" />
                            Alterações não salvas
                        </DialogTitle>
                        <DialogDescription>
                            Você alterou informações deste card sem salvar. Deseja salvar antes de sair?
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setUnsavedConfirmOpen(false)}
                        >
                            Continuar editando
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={() => {
                                setUnsavedConfirmOpen(false);
                                setSelectedDeal(null);
                            }}
                        >
                            Descartar
                        </Button>
                        <Button
                            type="button"
                            disabled={savingDealDetails}
                            onClick={async () => {
                                const ok = await handleSaveDealDetails(true);
                                if (ok) setUnsavedConfirmOpen(false);
                            }}
                        >
                            {savingDealDetails && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                            Salvar e sair
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* MODAL: PRODUTO / PIX */}
            <Dialog open={productModalOpen} onOpenChange={setProductModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {editingProduct ? "Editar Produto / PIX" : "Novo Produto / PIX"}
                        </DialogTitle>
                        <DialogDescription>
                            Cadastre itens para enviar cobranças rápidas com chave PIX direto no WhatsApp.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSaveProduct} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>Nome do Produto ou Serviço *</Label>
                            <Input
                                required
                                placeholder="Ex: Consulta de Avaliação / Combo Premium"
                                value={productForm.name}
                                onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            <div className="space-y-1.5">
                                <Label>Preço (R$) *</Label>
                                <Input
                                    required
                                    placeholder="197,00"
                                    value={productForm.priceReais}
                                    onChange={(e) => setProductForm({ ...productForm, priceReais: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Estoque (un.)</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    placeholder="Livre"
                                    value={productForm.stockQty}
                                    onChange={(e) => setProductForm({ ...productForm, stockQty: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Categoria</Label>
                                <Input
                                    placeholder="Ex: Serviços, Perfumes"
                                    value={productForm.category}
                                    onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                                />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Foto do Produto (opcional)</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    placeholder="URL da foto ou envie uma imagem ->"
                                    value={productForm.imageUrl}
                                    onChange={(e) => setProductForm({ ...productForm, imageUrl: e.target.value })}
                                />
                                <label className="inline-flex cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-xs font-medium hover:bg-muted shrink-0">
                                    {uploadingProdPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enviar Foto"}
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        className="hidden"
                                        onChange={handleUploadProductPhoto}
                                    />
                                </label>
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Link de Compra / Afiliado (opcional)</Label>
                            <Input
                                placeholder="https://seu-link-afiliado-ou-loja..."
                                value={productForm.affiliateUrl}
                                onChange={(e) => setProductForm({ ...productForm, affiliateUrl: e.target.value })}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Chave PIX (CPF, CNPJ, E-mail, Telefone ou Aleatória)</Label>
                            <Input
                                placeholder="pix@suaempresa.com.br"
                                value={productForm.pixKey}
                                onChange={(e) => setProductForm({ ...productForm, pixKey: e.target.value })}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Descrição (enviada na mensagem)</Label>
                            <Textarea
                                rows={3}
                                placeholder="Detalhes do produto/serviço..."
                                value={productForm.description}
                                onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                            />
                        </div>
                        <div className="flex items-center justify-between">
                            <Label htmlFor="prod-active">Produto ativo no catálogo</Label>
                            <Switch
                                id="prod-active"
                                checked={productForm.isActive}
                                onCheckedChange={(checked) => setProductForm({ ...productForm, isActive: checked })}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setProductModalOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={savingProduct}>
                                {savingProduct && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Salvar Produto
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: GERENCIAR FUNIS & ETAPAS + GATILHOS WHATSAPP */}
            <Dialog open={pipelineModalOpen} onOpenChange={setPipelineModalOpen}>
                <DialogContent className="sm:max-w-4xl w-[95vw] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center justify-between pr-6">
                            <span>{pipelineForm.id ? "Editar Funil & Etapas" : "Novo Funil de Vendas"}</span>
                            {pipelineForm.id && (
                                <Button type="button" size="sm" variant="outline" onClick={() => openPipelineModal(true)}>
                                    <Plus className="h-3.5 w-3.5 mr-1" />
                                    Criar Novo Funil
                                </Button>
                            )}
                        </DialogTitle>
                        <DialogDescription>
                            Personalize colunas, cores e mensagens automáticas no WhatsApp ao mover um card para cada etapa (use {"{nome}"}, {"{titulo}"}, {"{valor}"}, {"{etapa}"}).
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSavePipeline} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>Nome do Funil *</Label>
                            <Input
                                required
                                value={pipelineForm.name}
                                onChange={(e) => setPipelineForm({ ...pipelineForm, name: e.target.value })}
                                placeholder="Ex: Funil de Vendas / Pós-venda"
                            />
                        </div>
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <Label>Etapas do Funil</Label>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                        setPipelineForm((p) => ({
                                            ...p,
                                            stages: [
                                                ...p.stages,
                                                { name: "", color: "#3B82F6", isWon: false, isLost: false, adminOnly: false, autoMessage: "" },
                                            ],
                                        }))
                                    }
                                >
                                    <Plus className="h-3.5 w-3.5 mr-1" /> Adicionar Etapa
                                </Button>
                            </div>
                            {pipelineForm.stages.map((st, idx) => (
                                <div key={st.id || idx} className="rounded-lg border p-3 space-y-2.5 bg-muted/20">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input
                                            type="color"
                                            value={st.color}
                                            onChange={(e) => {
                                                const copy = [...pipelineForm.stages];
                                                copy[idx] = { ...copy[idx], color: e.target.value };
                                                setPipelineForm({ ...pipelineForm, stages: copy });
                                            }}
                                            className="h-8 w-10 rounded border cursor-pointer bg-transparent"
                                        />
                                        <Input
                                            required
                                            placeholder={`Nome da etapa ${idx + 1}`}
                                            value={st.name}
                                            onChange={(e) => {
                                                const copy = [...pipelineForm.stages];
                                                copy[idx] = { ...copy[idx], name: e.target.value };
                                                setPipelineForm({ ...pipelineForm, stages: copy });
                                            }}
                                            className="flex-1 min-w-[160px] h-8"
                                        />
                                        <label className="flex items-center gap-1.5 text-xs">
                                            <input
                                                type="checkbox"
                                                checked={st.isWon}
                                                onChange={(e) => {
                                                    const copy = [...pipelineForm.stages];
                                                    copy[idx] = { ...copy[idx], isWon: e.target.checked, isLost: e.target.checked ? false : copy[idx].isLost };
                                                    setPipelineForm({ ...pipelineForm, stages: copy });
                                                }}
                                            />
                                            Ganho
                                        </label>
                                        <label className="flex items-center gap-1.5 text-xs">
                                            <input
                                                type="checkbox"
                                                checked={st.isLost}
                                                onChange={(e) => {
                                                    const copy = [...pipelineForm.stages];
                                                    copy[idx] = { ...copy[idx], isLost: e.target.checked, isWon: e.target.checked ? false : copy[idx].isWon };
                                                    setPipelineForm({ ...pipelineForm, stages: copy });
                                                }}
                                            />
                                            Perdido
                                        </label>
                                        <label
                                            className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"
                                            title="Consultores (STAFF) só enxergam os cards desta coluna após o ADM atribuir um responsável"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={st.adminOnly}
                                                onChange={(e) => {
                                                    const copy = [...pipelineForm.stages];
                                                    copy[idx] = { ...copy[idx], adminOnly: e.target.checked };
                                                    setPipelineForm({ ...pipelineForm, stages: copy });
                                                }}
                                            />
                                            Somente ADM
                                        </label>
                                        {pipelineForm.stages.length > 1 && (
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-8 w-8 text-destructive"
                                                onClick={() => {
                                                    const copy = pipelineForm.stages.filter((_, i) => i !== idx);
                                                    setPipelineForm({ ...pipelineForm, stages: copy });
                                                }}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                    </div>
                                    <Textarea
                                        rows={2}
                                        placeholder="Mensagem automática no WhatsApp ao mover card para esta etapa (opcional)..."
                                        value={st.autoMessage}
                                        onChange={(e) => {
                                            const copy = [...pipelineForm.stages];
                                            copy[idx] = { ...copy[idx], autoMessage: e.target.value };
                                            setPipelineForm({ ...pipelineForm, stages: copy });
                                        }}
                                        className="text-xs"
                                    />
                                </div>
                            ))}
                        </div>

                        {/* Regras Automáticas de Pós-Venda, Renovação & Carteira */}
                        <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <p className="text-sm font-semibold">🔄 Regras Automáticas de Pós-Venda, Renovação & Carteira</p>
                                    <p className="text-xs text-muted-foreground">
                                        Mova vendas ganhas automaticamente para a coluna de Renovação/Retorno e controle por quanto tempo consultores visualizam cards Perdidos.
                                    </p>
                                </div>
                                <Switch
                                    checked={pipelineForm.autoRenewalEnabled}
                                    onCheckedChange={(checked) =>
                                        setPipelineForm({ ...pipelineForm, autoRenewalEnabled: checked })
                                    }
                                />
                            </div>

                            {pipelineForm.autoRenewalEnabled && (
                                <div className="grid gap-3 sm:grid-cols-3 pt-1">
                                    <div className="space-y-1">
                                        <Label className="text-xs">Mover ganho após (dias)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={730}
                                            className="h-8 text-xs bg-background"
                                            value={pipelineForm.autoRenewalAfterDays}
                                            onChange={(e) =>
                                                setPipelineForm({
                                                    ...pipelineForm,
                                                    autoRenewalAfterDays: Number(e.target.value) || 30,
                                                })
                                            }
                                        />
                                        <p className="text-[10px] text-muted-foreground">Ex.: 30 dias após fechar</p>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Coluna de destino</Label>
                                        <Select
                                            value={pipelineForm.autoRenewalTargetStageId || "NONE"}
                                            onValueChange={(v) =>
                                                setPipelineForm({
                                                    ...pipelineForm,
                                                    autoRenewalTargetStageId: v === "NONE" ? "" : v,
                                                })
                                            }
                                        >
                                            <SelectTrigger className="h-8 text-xs bg-background">
                                                <SelectValue placeholder="Selecione a coluna..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="NONE">Selecione a etapa...</SelectItem>
                                                {pipelineForm.stages
                                                    .filter((s) => Boolean(s.id))
                                                    .map((s) => (
                                                        <SelectItem key={s.id} value={s.id!}>
                                                            {s.name}
                                                        </SelectItem>
                                                    ))}
                                            </SelectContent>
                                        </Select>
                                        <p className="text-[10px] text-muted-foreground">Ex.: RENOVAÇÕES</p>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Follow-up em (dias após venda)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={1095}
                                            className="h-8 text-xs bg-background"
                                            value={pipelineForm.autoRenewalFollowUpDays}
                                            onChange={(e) =>
                                                setPipelineForm({
                                                    ...pipelineForm,
                                                    autoRenewalFollowUpDays: Number(e.target.value) || 330,
                                                })
                                            }
                                        />
                                        <div className="flex flex-wrap gap-1 pt-0.5">
                                            {[
                                                { label: "20d", days: 20 },
                                                { label: "180d", days: 180 },
                                                { label: "330d (11m)", days: 330 },
                                            ].map((chip) => (
                                                <button
                                                    key={chip.days}
                                                    type="button"
                                                    onClick={() =>
                                                        setPipelineForm({ ...pipelineForm, autoRenewalFollowUpDays: chip.days })
                                                    }
                                                    className="rounded border px-1.5 py-0 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground"
                                                >
                                                    {chip.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="border-t border-indigo-500/20 pt-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <p className="text-xs font-medium">Visibilidade de cards Perdidos para Consultores</p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Após X dias como Perdido, o card sai da visão do consultor e fica visível apenas para a Área Central / Gestão (0 = sempre visível).
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <Input
                                        type="number"
                                        min={0}
                                        max={365}
                                        className="h-8 w-20 text-xs bg-background text-center"
                                        value={pipelineForm.hideLostFromStaffAfterDays}
                                        onChange={(e) =>
                                            setPipelineForm({
                                                ...pipelineForm,
                                                hideLostFromStaffAfterDays: Math.max(0, Number(e.target.value) || 0),
                                            })
                                        }
                                    />
                                    <span className="text-xs text-muted-foreground">dias</span>
                                </div>
                            </div>
                        </div>

                        <DialogFooter className="border-t pt-3">
                            <Button type="button" variant="outline" onClick={() => setPipelineModalOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={savingPipeline}>
                                {savingPipeline && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Salvar Funil
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: AUTOMAÇÕES WHATSAPP ↔ CRM */}
            <Dialog open={crmAutoModalOpen} onOpenChange={setCrmAutoModalOpen}>
                <DialogContent className="sm:max-w-5xl w-[95vw] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Automações WhatsApp ↔ CRM</DialogTitle>
                        <DialogDescription>
                            Configure a entrada automática de novos leads do WhatsApp, SLA de tickets, follow-up, roleta de consultores e relatório semanal.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSaveCrmAuto} className="space-y-4">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                        <div className="space-y-4">
                        <div className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                                <p className="text-sm font-medium">Capturar novos contatos do WhatsApp no Kanban</p>
                                <p className="text-xs text-muted-foreground">
                                    Quando um contato enviar mensagem e ainda não tiver negócio aberto, cria um card automático na 1ª etapa.
                                </p>
                            </div>
                            <Switch
                                checked={crmAutoForm.autoLeadEnabled}
                                onCheckedChange={(checked) => setCrmAutoForm({ ...crmAutoForm, autoLeadEnabled: checked })}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Funil para novos leads</Label>
                                <Select
                                    value={crmAutoForm.autoLeadPipelineId || "DEFAULT"}
                                    onValueChange={(val) =>
                                        setCrmAutoForm({ ...crmAutoForm, autoLeadPipelineId: val === "DEFAULT" ? "" : val })
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="DEFAULT">Funil padrão</SelectItem>
                                        {pipelines.map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {p.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>SLA inicial do ticket (minutos)</Label>
                                <Input
                                    type="number"
                                    min={5}
                                    max={1440}
                                    value={crmAutoForm.autoSlaMinutes}
                                    onChange={(e) => setCrmAutoForm({ ...crmAutoForm, autoSlaMinutes: Number(e.target.value) || 30 })}
                                />
                            </div>
                        </div>
                        <div className="space-y-2.5 rounded-lg border p-3">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <p className="text-sm font-medium">Enviar mensagem automática no WhatsApp no horário do Follow-up</p>
                                    <p className="text-xs text-muted-foreground">
                                        {crmAutoForm.autoSendFollowUpMessage
                                            ? "Ligado: o sistema envia a mensagem automática abaixo no WhatsApp do cliente e avisa na tela."
                                            : "Desligado (Somente Alerta na Tela): nenhuma mensagem automática é enviada ao cliente — apenas um alerta/pop-up aparece para o consultor mandar uma mensagem manual personalizada."}
                                    </p>
                                </div>
                                <Switch
                                    checked={crmAutoForm.autoSendFollowUpMessage}
                                    onCheckedChange={(checked) =>
                                        setCrmAutoForm({ ...crmAutoForm, autoSendFollowUpMessage: checked })
                                    }
                                />
                            </div>
                            {crmAutoForm.autoSendFollowUpMessage ? (
                                <div className="space-y-2 pt-1">
                                    <Label>Mensagens de Follow-up Automático (use {"{nome}"}, {"{titulo}"}, {"{valor}"})</Label>
                                    <Textarea
                                        rows={2}
                                        value={crmAutoForm.followUp1}
                                        onChange={(e) => setCrmAutoForm({ ...crmAutoForm, followUp1: e.target.value })}
                                        placeholder="Follow-up #1"
                                        className="text-xs"
                                    />
                                    <Textarea
                                        rows={2}
                                        value={crmAutoForm.followUp2}
                                        onChange={(e) => setCrmAutoForm({ ...crmAutoForm, followUp2: e.target.value })}
                                        placeholder="Follow-up #2 (48h depois)"
                                        className="text-xs"
                                    />
                                    <Textarea
                                        rows={2}
                                        value={crmAutoForm.followUp3}
                                        onChange={(e) => setCrmAutoForm({ ...crmAutoForm, followUp3: e.target.value })}
                                        placeholder="Follow-up #3 (72h depois)"
                                        className="text-xs"
                                    />
                                </div>
                            ) : (
                                <div className="rounded-md bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                                    🔔 <strong>Modo Somente Alerta na Tela ativo:</strong> quando chegar a data/hora agendada no card, o consultor receberá o aviso na tela do sistema para enviar a mensagem manualmente, sem disparar nada automático para o cliente.
                                </div>
                            )}
                        </div>
                        </div>

                        <div className="space-y-4">
                        <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <p className="text-sm font-semibold">⚡ Roleta Automática de Leads (Opcional)</p>
                                    <p className="text-xs text-muted-foreground">
                                        Quando ativada, cada novo lead capturado é atribuído em rodízio justo entre os consultores marcados abaixo (desmarque quem estiver de folga ou férias).
                                    </p>
                                </div>
                                <Switch
                                    checked={crmAutoForm.leadRouletteEnabled}
                                    onCheckedChange={(checked) =>
                                        setCrmAutoForm({ ...crmAutoForm, leadRouletteEnabled: checked })
                                    }
                                />
                            </div>
                            {crmAutoForm.leadRouletteEnabled && (
                                <div className="space-y-2 pt-1">
                                    {agents.length === 0 ? (
                                        <p className="text-xs text-muted-foreground">
                                            Nenhum consultor cadastrado ainda em Equipe & Atendentes.
                                        </p>
                                    ) : (
                                        <div className="grid gap-1.5 sm:grid-cols-2">
                                            {agents.map((ag) => {
                                                const active = crmAutoForm.leadRouletteAgentIds.includes(ag.id);
                                                return (
                                                    <label
                                                        key={ag.id}
                                                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                                                            active
                                                                ? "border-indigo-500/50 bg-indigo-500/10"
                                                                : "bg-background opacity-75"
                                                        }`}
                                                    >
                                                        <span className="truncate font-medium">
                                                            {ag.name || ag.email}
                                                        </span>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <span className="text-[10px] text-muted-foreground">
                                                                {active ? "Ativo" : "Pausado"}
                                                            </span>
                                                            <Switch
                                                                checked={active}
                                                                onCheckedChange={(checked) => {
                                                                    setCrmAutoForm((prev) => ({
                                                                        ...prev,
                                                                        leadRouletteAgentIds: checked
                                                                            ? [...prev.leadRouletteAgentIds, ag.id]
                                                                            : prev.leadRouletteAgentIds.filter((id) => id !== ag.id),
                                                                    }));
                                                                }}
                                                            />
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {crmAutoForm.leadRouletteAgentIds.length === 0 && agents.length > 0 && (
                                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                                            ⚠️ Ative pelo menos 1 consultor para a roleta distribuir novos leads.
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <p className="text-sm font-semibold">📊 Relatório Executivo Semanal no WhatsApp (Modo Dono)</p>
                                    <p className="text-xs text-muted-foreground">
                                        Envia automaticamente toda semana um resumo com leads, vendas fechadas, dinheiro parado e ranking da equipe.
                                    </p>
                                </div>
                                <Switch
                                    checked={crmAutoForm.weeklyReportEnabled}
                                    onCheckedChange={(checked) =>
                                        setCrmAutoForm({ ...crmAutoForm, weeklyReportEnabled: checked })
                                    }
                                />
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label>WhatsApp do Dono (com DDD)</Label>
                                    <Input
                                        placeholder="Ex.: 11999998888"
                                        value={crmAutoForm.weeklyReportPhone}
                                        onChange={(e) =>
                                            setCrmAutoForm({ ...crmAutoForm, weeklyReportPhone: e.target.value })
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Considerar negócio parado após (horas)</Label>
                                    <Input
                                        type="number"
                                        min={12}
                                        max={720}
                                        value={crmAutoForm.stalledHours}
                                        onChange={(e) =>
                                            setCrmAutoForm({
                                                ...crmAutoForm,
                                                stalledHours: Math.max(12, Number(e.target.value) || 48),
                                            })
                                        }
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label>Dia da semana do envio</Label>
                                    <Select
                                        value={String(crmAutoForm.weeklyReportDay)}
                                        onValueChange={(val) =>
                                            setCrmAutoForm({ ...crmAutoForm, weeklyReportDay: Number(val) })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="1">Segunda-feira</SelectItem>
                                            <SelectItem value="2">Terça-feira</SelectItem>
                                            <SelectItem value="3">Quarta-feira</SelectItem>
                                            <SelectItem value="4">Quinta-feira</SelectItem>
                                            <SelectItem value="5">Sexta-feira</SelectItem>
                                            <SelectItem value="6">Sábado</SelectItem>
                                            <SelectItem value="0">Domingo</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Horário do envio</Label>
                                    <Select
                                        value={String(crmAutoForm.weeklyReportHour)}
                                        onValueChange={(val) =>
                                            setCrmAutoForm({ ...crmAutoForm, weeklyReportHour: Number(val) })
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {[7, 8, 9, 10, 12, 14, 16, 17, 18, 19, 20].map((h) => (
                                                <SelectItem key={h} value={String(h)}>
                                                    {String(h).padStart(2, "0")}:00
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="flex justify-end">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={sendingWeeklyReport || !crmAutoForm.weeklyReportPhone.trim()}
                                    onClick={handleSendWeeklyReportNow}
                                    className="gap-1.5"
                                >
                                    {sendingWeeklyReport ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Send className="h-3.5 w-3.5 text-emerald-600" />
                                    )}
                                    Enviar relatório agora (teste)
                                </Button>
                            </div>
                        </div>
                        </div>
                        </div>

                        <DialogFooter className="border-t pt-3">
                            <Button type="button" variant="outline" onClick={() => setCrmAutoModalOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={savingCrmAuto}>
                                {savingCrmAuto && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                Salvar Automações
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL: MOTIVO DE PERDA */}
            <Dialog open={!!lostModal} onOpenChange={(open) => !open && setLostModal(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Registrar Motivo da Perda</DialogTitle>
                        <DialogDescription>
                            Informe opcionalmente por que este negócio foi movido para &quot;{lostModal?.stageName}&quot;.
                        </DialogDescription>
                    </DialogHeader>
                    <Input
                        placeholder="Ex: Achou caro, fechou com concorrente, sem resposta..."
                        value={lostReasonInput}
                        onChange={(e) => setLostReasonInput(e.target.value)}
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setLostModal(null)}>
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={async () => {
                                if (!lostModal) return;
                                const { dealId, stageId } = lostModal;
                                const reason = lostReasonInput.trim();
                                setLostModal(null);
                                await executeMoveDealStage(dealId, stageId, reason);
                            }}
                        >
                            Confirmar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
