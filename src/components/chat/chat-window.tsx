"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Send, Paperclip, ArrowLeft, FileText, Image as ImageIcon, Music, Video, Download, ArrowDown, CornerUpLeft, Copy, Trash2, Info, X, Search, MoreVertical, Smile, Mic, Check, CheckCheck, Clock, UserRound, RefreshCw, MailOpen, Zap, Briefcase, QrCode, Bot, Loader2, Plus, StickyNote, Eye, ExternalLink, Lock, Sparkles, ArrowRightLeft } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { BotPausedBanner } from "./bot-paused-banner";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getChatMessages, markChatRead, sendChatMessage, sendMediaMessage, sendVoiceMessage, subscribePresence } from "@/app/dashboard/chat/actions";
import { AudioPlayer } from "./audio-player";
import { QuickReplyPanel, useQuickReplyProgress } from "./quick-replies";
import { useSocket } from "./socket-context";
import { useRouter } from "next/navigation";

interface Message {
    id: string;
    keyId: string;
    content: string;
    fromMe: boolean;
    timestamp: string;
    type: string;
    status: string;
    pushName?: string;
    senderJid?: string | null;
    mediaUrl?: string;
    remoteJid?: string;
    quoteId?: string | null;
    quoted?: {
        keyId: string;
        content: string | null;
        fromMe: boolean;
        senderJid: string | null;
        pushName: string | null;
    } | null;
}

interface ChatWindowProps {
    sessionId: string;
    jid: string;
    name?: string;
    onBack?: () => void;
    /** Screen this chat was opened from; shows a back button that returns there with its filters intact. */
    returnTo?: string;
}

const PAGE_LIMIT = 50;

// ─── Lazy media (unchanged) ────────
function LazyMedia({ src, alt }: { src: string; alt: string }) {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    const [loaded, setLoaded] = useState(false);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { rootMargin: "200px" });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);
    return (
        <div ref={ref} className="mb-1.5 overflow-hidden rounded-xl">
            {visible ? <img src={src} alt={alt} className={`max-w-full max-h-60 object-cover rounded-xl transition-opacity ${loaded ? 'opacity-100' : 'opacity-0'}`} onLoad={() => setLoaded(true)} loading="lazy" />
                : <div className="h-40 bg-muted/30 rounded-xl animate-pulse" />}
        </div>
    );
}
function LazyVideo({ src }: { src: string }) {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { rootMargin: "200px" });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);
    return (
        <div ref={ref} className="mb-1.5 overflow-hidden rounded-xl">
            {visible ? <video src={src} controls className="max-w-full max-h-60 rounded-xl" preload="none" />
                : <div className="h-32 bg-muted/30 rounded-xl animate-pulse flex items-center justify-center"><Video className="h-6 w-6 text-muted-foreground/50" /></div>}
        </div>
    );
}

function useDateLabel() {
    const cache = useRef(new Map<string, string>());
    return (timestamp: string): string => {
        const cached = cache.current.get(timestamp);
        if (cached) return cached;
        const date = new Date(timestamp);
        const now = new Date();
        const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
        let label: string;
        if (diffDays === 0) label = "Hoje";
        else if (diffDays === 1) label = "Ontem";
        else label = date.toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
        cache.current.set(timestamp, label);
        return label;
    };
}

function handleDownload(url: string, fileName: string) {
    toast.info("Baixando...");
    fetch(url).then(res => { if (!res.ok) throw new Error(); return res.blob(); }).then(blob => {
        const dlUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = dlUrl; link.download = fileName;
        document.body.appendChild(link);
        link.click(); link.remove();
        window.URL.revokeObjectURL(dlUrl);
    }).catch(() => toast.error("Falha no download!"));
}

// ─── Context Menu ──────────────────
interface ContextMenuState {
    x: number;
    y: number;
    msg: Message;
}
function ContextMenu({ state, onClose, onReply, onDelete }: { state: ContextMenuState; onClose: () => void; onReply: (msg: Message) => void; onDelete: (msg: Message) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) onClose();
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [onClose]);

    const items = [
        { label: "Responder", icon: CornerUpLeft, action: () => { onReply(state.msg); onClose(); } },
        { label: "Copiar", icon: Copy, action: () => { navigator.clipboard.writeText(state.msg.content || "").then(() => toast.success("Copiado!")).catch(() => {}); onClose(); } },
        { label: "Excluir", icon: Trash2, action: () => { onDelete(state.msg); onClose(); }, dangerous: true },
        { label: "Informações", icon: Info, action: () => { toast.info(`ID: ${state.msg.keyId}\nStatus: ${state.msg.status}\nHorário: ${new Date(state.msg.timestamp).toLocaleString()}`); onClose(); } },
    ];

    // Adjust position to not overflow viewport
    const style: React.CSSProperties = { position: "fixed", top: state.y, left: state.x, zIndex: 9999 };
    if (state.x > window.innerWidth - 180) style.left = state.x - 180;
    if (state.y > window.innerHeight - 200) style.top = state.y - 180;

    return (
        <div ref={ref} style={style} className="w-44 rounded-xl bg-popover border shadow-xl py-1 animate-in fade-in zoom-in-95 origin-top-left">
            {items.map((item, i) => (
                <button key={i} onClick={item.action} className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors cursor-pointer",
                    item.dangerous ? "text-red-500 hover:bg-red-500/10" : "text-foreground hover:bg-muted"
                )}>
                    <item.icon className="h-3.5 w-3.5 shrink-0" />
                    {item.label}
                </button>
            ))}
        </div>
    );
}

// ─── Main Component ─────────────────
export function ChatWindow({ sessionId, jid, name, onBack, returnTo }: ChatWindowProps) {
    const router = useRouter();
    const goBack = () => (window.history.length > 1 ? router.back() : router.push(returnTo || "/dashboard/chat"));

    // Groups locked to admins (or left) can't receive our messages: say why instead of failing on send
    const [sendBlocked, setSendBlocked] = useState<string | null>(null);
    const [groupSubject, setGroupSubject] = useState<string | null>(null);
    useEffect(() => {
        if (!jid.endsWith("@g.us")) return;
        let alive = true;
        fetch(`/api/groups/${sessionId}/${encodeURIComponent(jid)}`)
            .then(async r => {
                const j = await r.json().catch(() => ({}));
                if (!alive) return;
                if (r.ok && j.subject) setGroupSubject(j.subject);
                if (r.status === 404) setSendBlocked("Você não participa mais deste grupo, então não é possível enviar mensagens.");
                else if (r.ok && j.announce && !j.meAdmin) setSendBlocked("Somente administradores podem enviar mensagens neste grupo.");
            })
            .catch(() => undefined);
        return () => { alive = false; };
    }, [sessionId, jid]);
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState("");
    const scrollRef = useRef<HTMLDivElement>(null);
    const bottomRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const [uploadType, setUploadType] = useState<string>("image");
    const [isDragging, setIsDragging] = useState(false);
    const [loading, setLoading] = useState(true);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [oldestTimestamp, setOldestTimestamp] = useState<string | null>(null);
    const [autoScroll, setAutoScroll] = useState(true);
    const [newMsgBadge, setNewMsgBadge] = useState(false);

    // Delete confirmation
    const [deleteConfirmMsg, setDeleteConfirmMsg] = useState<Message | null>(null);

    // Inline PDF viewer modal
    const [pdfPreview, setPdfPreview] = useState<{ url: string; title: string } | null>(null);

    // Reply state
    const [replyingTo, setReplyingTo] = useState<Message | null>(null);

    // Context menu state
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

    // Presence ("Online", "digitando...") and in-chat search
    const [presence, setPresence] = useState<{ state: string; lastSeen?: number } | null>(null);
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [serverSearchResults, setServerSearchResults] = useState<Array<{ id: string; keyId: string; content: string; timestamp: string; fromMe: boolean; pushName?: string }> | null>(null);
    const [searchingServer, setSearchingServer] = useState(false);
    const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Upgrades de produtividade da equipe: Nota Interna, Atalho /, Transcrição de Áudio, Transferência
    const [noteMode, setNoteMode] = useState(false);
    const [quickRepliesList, setQuickRepliesList] = useState<Array<{ id: string; title: string; actions: Array<{ type: string; text?: string; caption?: string }> }>>([]);
    const [slashIdx, setSlashIdx] = useState(0);
    const [transcribingIds, setTranscribingIds] = useState<Record<string, boolean>>({});
    const [transferOpen, setTransferOpen] = useState(false);
    const [transferAgents, setTransferAgents] = useState<Array<{ id: string; name: string | null; email: string }>>([]);
    const [transferTargetId, setTransferTargetId] = useState("");
    const [transferNote, setTransferNote] = useState("");
    const [transferring, setTransferring] = useState(false);

    useEffect(() => {
        fetch(`/api/quick-replies/${encodeURIComponent(sessionId)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
                if (Array.isArray(j?.data)) setQuickRepliesList(j.data);
            })
            .catch(() => undefined);
    }, [sessionId]);

    const slashQuery = !noteMode && input.startsWith("/") ? input.slice(1).trim().toLowerCase() : null;
    const filteredSlashReplies =
        slashQuery !== null
            ? quickRepliesList
                  .filter((qr) => {
                      if (!slashQuery) return true;
                      const firstText = qr.actions?.find((a) => a.text)?.text || "";
                      return (
                          qr.title.toLowerCase().includes(slashQuery) ||
                          firstText.toLowerCase().includes(slashQuery)
                      );
                  })
                  .slice(0, 8)
            : [];

    const applySlashReply = async (qr: { id: string; title: string; actions: Array<{ type: string; text?: string; caption?: string }> }) => {
        const actions = qr.actions || [];
        const isSingleText = actions.length === 1 && actions[0].type === "text" && typeof actions[0].text === "string";
        if (isSingleText) {
            const firstName = (displayName || "").trim().split(/\s+/)[0] || "";
            const resolved = (actions[0].text || "").replace(/\{nome\}/gi, firstName);
            setInput(resolved);
            setSlashIdx(0);
            setTimeout(() => {
                if (inputRef.current) {
                    inputRef.current.focus();
                    inputRef.current.style.height = "auto";
                    inputRef.current.style.height = Math.min(inputRef.current.scrollHeight, 140) + "px";
                }
            }, 0);
        } else {
            // Resposta composta (com mídia/áudio): dispara pelo endpoint oficial de quick-replies
            setInput("");
            setSlashIdx(0);
            try {
                const res = await fetch(`/api/quick-replies/${encodeURIComponent(sessionId)}/send`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: qr.id, jid }),
                });
                if (!res.ok) throw new Error("Falha ao disparar resposta rápida");
                toast.success(`Resposta rápida "${qr.title}" enviada!`);
            } catch (err: any) {
                toast.error(err.message || "Erro ao enviar resposta rápida");
            }
        }
    };

    const handleTranscribeAudio = async (msg: Message) => {
        const key = msg.id || msg.keyId;
        if (!key || transcribingIds[key]) return;
        setTranscribingIds((prev) => ({ ...prev, [key]: true }));
        try {
            const res = await fetch(
                `/api/messages/${encodeURIComponent(sessionId)}/${encodeURIComponent(jid)}/${encodeURIComponent(key)}/transcribe`,
                { method: "POST" }
            );
            const json = await res.json();
            if (!res.ok || !json.status) {
                throw new Error(json.message || "Falha ao transcrever áudio");
            }
            const transcript = json.data?.transcript || "";
            setMessages((prev) =>
                prev.map((m) => (m.id === msg.id || m.keyId === msg.keyId ? { ...m, content: transcript } : m))
            );
            toast.success("Áudio transcrito!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao transcrever áudio");
        } finally {
            setTranscribingIds((prev) => ({ ...prev, [key]: false }));
        }
    };

    const openTransferDialog = async () => {
        setTransferOpen(true);
        setTransferNote("");
        if (transferAgents.length === 0) {
            try {
                const res = await fetch("/api/crm/tickets");
                const json = await res.json();
                if (res.ok && Array.isArray(json.agents)) {
                    setTransferAgents(json.agents);
                }
            } catch {
                // silencioso
            }
        }
    };

    const handleConfirmTransfer = async () => {
        if (!transferTargetId) {
            toast.error("Selecione o atendente de destino");
            return;
        }
        setTransferring(true);
        try {
            const res = await fetch(
                `/api/messages/${encodeURIComponent(sessionId)}/${encodeURIComponent(jid)}/transfer`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ targetUserId: transferTargetId, note: transferNote }),
                }
            );
            const json = await res.json();
            if (!res.ok || !json.status) throw new Error(json.message || "Erro ao transferir");
            toast.success(json.message || "Conversa transferida!");
            setTransferOpen(false);
            setTransferTargetId("");
            setTransferNote("");
            if (json.data?.noteMessage) {
                setMessages((prev) =>
                    prev.some((m) => m.keyId === json.data.noteMessage.keyId)
                        ? prev
                        : [...prev, json.data.noteMessage]
                );
            }
        } catch (err: any) {
            toast.error(err.message || "Erro ao transferir conversa");
        } finally {
            setTransferring(false);
        }
    };

    const handleSearchServerHistory = async () => {
        const term = searchQuery.trim();
        if (!term) return;
        setSearchingServer(true);
        try {
            const res = await fetch(
                `/api/messages/${encodeURIComponent(sessionId)}/search?jid=${encodeURIComponent(jid)}&q=${encodeURIComponent(term)}&limit=50`
            );
            const json = await res.json();
            const list = json?.data?.messages || json?.data || [];
            setServerSearchResults(Array.isArray(list) ? list : []);
        } catch {
            toast.error("Erro ao buscar no histórico completo");
        } finally {
            setSearchingServer(false);
        }
    };

    // Own profile picture (shown on voice notes we sent)
    const [myPic, setMyPic] = useState<string | undefined>();
    useEffect(() => {
        fetch(`/api/profile/${sessionId}`).then(r => r.json()).then(j => setMyPic(j?.data?.pictureUrl || undefined)).catch(() => undefined);
    }, [sessionId]);

    // Voice recording
    const [recSecs, setRecSecs] = useState<number | null>(null);
    const [sendingVoice, setSendingVoice] = useState(false);
    const recorder = useRef<MediaRecorder | null>(null);
    const recStream = useRef<MediaStream | null>(null);
    const recChunks = useRef<Blob[]>([]);
    const recCancel = useRef(false);
    const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
    const recStart = useRef(0);

    const { getSocket, joinSession } = useSocket();
    const [qrOpen, setQrOpen] = useState(false);
    const [crmOpen, setCrmOpen] = useState(false);
    const [composerMenuOpen, setComposerMenuOpen] = useState(false);
    const [composerSubPanel, setComposerSubPanel] = useState<"main" | "attach" | "emoji">("main");
    const qrProgress = useQuickReplyProgress(getSocket, jid);
    const getDateLabel = useDateLabel();

    const scrollToBottom = useCallback((smooth = true) => {
        bottomRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "end" });
    }, []);

    const fetchMessages = useCallback(async (before?: string) => {
        try {
            if (!before) setLoading(true);
            else setLoadingMore(true);
            const data: any = await getChatMessages(sessionId, jid, PAGE_LIMIT, before);
            if (!before) { setMessages(data.messages || []); setAutoScroll(true); }
            else if (data.messages?.length > 0) setMessages(prev => [...(data.messages || []), ...prev]);
            setHasMore(data.hasMore);
            if (data.messages?.length > 0) setOldestTimestamp(data.messages[0].timestamp);
        } catch (e) { console.error("Failed to load messages", e); }
        finally { setLoading(false); setLoadingMore(false); }
    }, [sessionId, jid]);

    useEffect(() => { setMessages([]); setOldestTimestamp(null); setHasMore(false); fetchMessages(); }, [fetchMessages]);

    // Opening the chat marks it read and asks WhatsApp for online/typing updates
    useEffect(() => {
        markChatRead(sessionId, jid).catch(() => undefined);
        subscribePresence(sessionId, jid).catch(() => undefined);
        return () => { if (readTimer.current) clearTimeout(readTimer.current); };
    }, [sessionId, jid]);

    // Auto focus input when chat changes and finished loading
    useEffect(() => {
        if (!loading && inputRef.current) {
            // A tiny delay ensures React has fully flushed the DOM for the new chat
            setTimeout(() => {
                inputRef.current?.focus();
            }, 10);
        }
    }, [jid, loading]);

    // Socket real-time
    useEffect(() => {
        const socket = getSocket();
        if (!socket) return;
        const onConnect = () => joinSession(sessionId);
        if (socket.connected) joinSession(sessionId);
        socket.on("connect", onConnect);
        const normalizedJid = jid.endsWith("@c.us") ? jid.replace("@c.us", "@s.whatsapp.net") : jid;
        const handler = (newMessages: Message[]) => {
            setMessages(prev => {
                const relevant = newMessages.filter(m => m.remoteJid === normalizedJid || prev.some(p => p.remoteJid === m.remoteJid));
                if (relevant.length === 0) return prev;
                if (relevant.some(m => !m.fromMe)) {
                    if (readTimer.current) clearTimeout(readTimer.current);
                    readTimer.current = setTimeout(() => { markChatRead(sessionId, jid).catch(() => undefined); }, 800);
                }
                // Drop optimistic temp messages that match newly echoed fromMe messages
                const filteredPrev = prev.filter(p => {
                    if (!p.keyId.startsWith("temp-")) return true;
                    const pTs = new Date(p.timestamp).getTime();
                    return !relevant.some(r =>
                        r.fromMe &&
                        (r.content || "").trim() === (p.content || "").trim() &&
                        Math.abs(new Date(r.timestamp).getTime() - pTs) < 20000
                    );
                });
                const combined = [...filteredPrev, ...relevant];
                const unique = Array.from(new Map(combined.map(m => [m.keyId, m])).values());
                return unique.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
            });
        };
        const onPresence = ({ id, presences }: { id: string; presences: Record<string, { lastKnownPresence: string; lastSeen?: number }> }) => {
            if (id !== normalizedJid) return;
            const p = Object.values(presences || {})[0];
            if (p) setPresence({ state: p.lastKnownPresence, lastSeen: p.lastSeen });
        };
        socket.on("message.update", handler);
        socket.on("presence.update", onPresence);
        return () => { socket.off("connect", onConnect); socket.off("message.update", handler); socket.off("presence.update", onPresence); };
    }, [sessionId, jid, getSocket, joinSession]);

    useEffect(() => { if (autoScroll) scrollToBottom(false); }, [messages, autoScroll, scrollToBottom]);

    const handleScroll = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        setAutoScroll(atBottom);
        if (atBottom) setNewMsgBadge(false);
        if (el.scrollTop < 100 && hasMore && !loadingMore && oldestTimestamp) {
            const prevHeight = el.scrollHeight;
            fetchMessages(oldestTimestamp).then(() => {
                requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight - prevHeight; });
            });
        }
    }, [hasMore, loadingMore, oldestTimestamp, fetchMessages]);

    const stopStream = () => {
        if (recTimer.current) clearInterval(recTimer.current);
        recTimer.current = null;
        recStream.current?.getTracks().forEach(t => t.stop());
        recStream.current = null;
    };
    useEffect(() => () => { recCancel.current = true; if (recorder.current?.state === "recording") recorder.current.stop(); stopStream(); }, []);

    const startRecording = async () => {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast.error("Este navegador não permite gravar áudio"); return; }
        let stream: MediaStream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
        catch { toast.error("Permita o acesso ao microfone para gravar áudio"); return; }
        const mimeType = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm"].find(t => MediaRecorder.isTypeSupported(t));
        const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recStream.current = stream;
        recorder.current = mr;
        recChunks.current = [];
        recCancel.current = false;
        mr.ondataavailable = e => { if (e.data.size) recChunks.current.push(e.data); };
        mr.onstop = async () => {
            const secs = (Date.now() - recStart.current) / 1000;
            stopStream();
            setRecSecs(null);
            if (recCancel.current) return;
            if (secs < 1) { toast.info("Áudio muito curto"); return; }
            const blob = new Blob(recChunks.current, { type: mr.mimeType || "audio/webm" });
            const fd = new FormData();
            fd.append("file", new File([blob], mr.mimeType.includes("ogg") ? "voz.ogg" : "voz.webm", { type: blob.type }));
            fd.append("sessionId", sessionId);
            fd.append("jid", jid);
            setSendingVoice(true);
            try {
                const res = await sendVoiceMessage(fd);
                if (!res?.success) throw new Error(res?.error || "Falha ao enviar o áudio");
                setTimeout(() => fetchMessages(), 1000);
            } catch (e) { toast.error((e as Error).message || "Falha ao enviar o áudio"); }
            finally { setSendingVoice(false); }
        };
        recStart.current = Date.now();
        mr.start(250);
        setRecSecs(0);
        recTimer.current = setInterval(() => setRecSecs(Math.floor((Date.now() - recStart.current) / 1000)), 250);
    };

    const stopRecording = (send: boolean) => {
        recCancel.current = !send;
        if (recorder.current?.state === "recording") recorder.current.stop();
    };

    const handleSend = async () => {
        const text = input.trim();
        if (!text) return;

        // Modo Nota Interna amarela (só a equipe vê — nunca envia ao WhatsApp)
        if (noteMode) {
            setInput("");
            if (inputRef.current) {
                inputRef.current.style.height = "44px";
                inputRef.current.focus();
            }
            try {
                const res = await fetch(
                    `/api/messages/${encodeURIComponent(sessionId)}/${encodeURIComponent(jid)}/internal-note`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ text }),
                    }
                );
                const json = await res.json();
                if (!res.ok || !json.status) throw new Error(json.message || "Falha ao salvar nota interna");
                if (json.data) {
                    setAutoScroll(true);
                    setMessages((prev) =>
                        prev.some((m) => m.keyId === json.data.keyId) ? prev : [...prev, json.data]
                    );
                }
            } catch (e: any) {
                toast.error(e.message || "Erro ao salvar nota interna");
            }
            return;
        }

        const reply = replyingTo;
        const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const normalizedJid = jid.endsWith("@c.us") ? jid.replace("@c.us", "@s.whatsapp.net") : jid;

        const optimisticMsg: Message = {
            id: tempId,
            keyId: tempId,
            content: text,
            fromMe: true,
            timestamp: new Date().toISOString(),
            type: "TEXT",
            status: "PENDING",
            remoteJid: normalizedJid,
            quoteId: reply?.keyId || null,
            quoted: reply
                ? {
                      keyId: reply.keyId,
                      content: reply.content || null,
                      fromMe: reply.fromMe,
                      senderJid: reply.senderJid || null,
                      pushName: reply.pushName || null,
                  }
                : null,
        };

        // Instant UI feedback
        setInput("");
        setReplyingTo(null);
        if (inputRef.current) {
            inputRef.current.style.height = "44px";
            inputRef.current.focus();
        }
        setAutoScroll(true);
        setMessages((prev) => [...prev, optimisticMsg]);

        try {
            const res = await sendChatMessage(sessionId, jid, text, reply?.keyId);
            if (!res?.success) {
                throw new Error(res?.error || "Falha ao enviar mensagem");
            }
            const realKeyId = res?.keyId;
            setMessages((prev) => {
                if (realKeyId && prev.some((m) => m.keyId === realKeyId)) {
                    return prev.filter((m) => m.keyId !== tempId);
                }
                return prev.map((m) =>
                    m.keyId === tempId
                        ? { ...m, id: realKeyId || m.id, keyId: realKeyId || m.keyId, status: "SENT" }
                        : m
                );
            });
        } catch (e: any) {
            setMessages((prev) =>
                prev.map((m) => (m.keyId === tempId ? { ...m, status: "FAILED" } : m))
            );
            toast.error(e.message || "Falha ao enviar");
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (slashQuery !== null && filteredSlashReplies.length > 0) {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                setSlashIdx((i) => (i + 1) % filteredSlashReplies.length);
                return;
            }
            if (e.key === "ArrowUp") {
                e.preventDefault();
                setSlashIdx((i) => (i - 1 + filteredSlashReplies.length) % filteredSlashReplies.length);
                return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                applySlashReply(filteredSlashReplies[slashIdx] || filteredSlashReplies[0]);
                return;
            }
            if (e.key === "Escape") {
                e.preventDefault();
                setInput("");
                return;
            }
        }
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
    };

    // Focus input when replying
    useEffect(() => {
        if (replyingTo && inputRef.current) {
            inputRef.current.focus();
        }
    }, [replyingTo]);

    // Global keyboard shortcuts
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            // Escape: cancel reply
            if (e.key === "Escape" && replyingTo) {
                e.preventDefault();
                setReplyingTo(null);
                return;
            }
            // ? : show shortcuts
            if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.shiftKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
                toast.success("Atalhos", {
                    description: "Enter: Enviar\nShift+Enter: Nova linha\nEsc: Cancelar resposta\n?: Mostrar esta ajuda"
                });
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [replyingTo]);

    const processFileUpload = async (file: File, explicitType?: string) => {
        const formData = new FormData();
        formData.append("file", file);
        let type = explicitType;
        if (!type || type === '*') {
            if (file.type.startsWith('image/')) type = 'image';
            else if (file.type.startsWith('video/')) type = 'video';
            else if (file.type.startsWith('audio/')) type = 'audio';
            else type = 'document';
        }
        formData.append("type", type);
        formData.append("sessionId", sessionId);
        formData.append("jid", jid);
        try {
            toast.info(`Enviando ${file.name}...`);
            const res = await sendMediaMessage(formData);
            if (!res?.success) throw new Error(res?.error || "Falha ao enviar a mídia");
            toast.success("Enviado!");
            setTimeout(() => fetchMessages(), 800);
        } catch (error: any) { toast.error(error.message || "Falha ao enviar a mídia"); }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        await processFileUpload(file, uploadType);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const triggerUpload = (type: string) => {
        setUploadType(type);
        if (fileInputRef.current) {
            fileInputRef.current.accept = type === 'image' ? "image/*" : type === 'video' ? "video/*" : type === 'audio' ? "audio/*" : "*/*";
            fileInputRef.current.click();
        }
    };

    // Right-click handler
    const handleContextMenu = useCallback((e: React.MouseEvent, msg: Message) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, msg });
    }, []);


    const [contactPopoverOpen, setContactPopoverOpen] = useState(false);
    const [savedContactName, setSavedContactName] = useState<string | null>(null);
    const [contactNameInput, setContactNameInput] = useState("");
    const [savingContactName, setSavingContactName] = useState(false);

    useEffect(() => {
        setSavedContactName(null);
        setContactNameInput(name || "");
    }, [jid, name]);

    const handleSaveContactName = async (e?: React.FormEvent) => {
        e?.preventDefault();
        const trimmed = contactNameInput.trim();
        if (!trimmed) {
            toast.error("Digite o nome do contato.");
            return;
        }
        setSavingContactName(true);
        try {
            const res = await fetch(`/api/contacts/${encodeURIComponent(sessionId)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jid, name: trimmed }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.message || "Falha ao salvar contato");
            setSavedContactName(trimmed);
            setContactPopoverOpen(false);
            toast.success("Contato salvo no Chat e CRM!");
        } catch (err: any) {
            toast.error(err.message || "Erro ao salvar contato");
        } finally {
            setSavingContactName(false);
        }
    };

    const displayName = savedContactName || name || groupSubject || jid.split('@')[0];
    const isGroup = jid.endsWith("@g.us");
    const phone = jid.split("@")[0];
    const avatarSrc = `/api/chat/${sessionId}/${encodeURIComponent(jid)}/avatar`;
    const q = searchQuery.trim().toLowerCase();
    const visibleMessages = q ? messages.filter(m => (m.content || "").toLowerCase().includes(q)) : messages;

    const insertAtCursor = (text: string) => {
        const el = inputRef.current;
        const start = el?.selectionStart ?? input.length;
        const end = el?.selectionEnd ?? input.length;
        setInput(input.slice(0, start) + text + input.slice(end));
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + text.length, start + text.length); });
    };

    return (
        <div className="relative flex flex-1 min-w-0 min-h-0">
        <div
            className="flex-1 flex flex-col min-w-0 min-h-0 relative bg-[#EFEAE2] dark:bg-[#0B141A]"
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
                e.preventDefault(); setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) processFileUpload(f);
            }}
        >
            {contextMenu && (
                <ContextMenu
                    state={contextMenu}
                    onClose={() => setContextMenu(null)}
                    onReply={(msg) => { setReplyingTo(msg); scrollToBottom(true); }}
                    onDelete={(msg) => setDeleteConfirmMsg(msg)}
                />
            )}

            {isDragging && (
                <div className="absolute inset-0 z-50 bg-background/80 backdrop-blur-sm border-2 border-dashed border-primary flex items-center justify-center flex-col gap-3 rounded-lg m-2">
                    <Paperclip className="h-8 w-8 text-primary" />
                    <p className="text-lg font-semibold text-primary">Solte os arquivos aqui</p>
                </div>
            )}

            <AlertDialog open={!!deleteConfirmMsg} onOpenChange={(open) => { if (!open) setDeleteConfirmMsg(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Excluir mensagem?</AlertDialogTitle>
                        <AlertDialogDescription>A mensagem será excluída para todos. Esta ação não pode ser desfeita.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => {
                                const msg = deleteConfirmMsg;
                                if (!msg) return;
                                fetch(`/api/messages/${sessionId}/${jid}/${msg.keyId}`, { method: "DELETE" })
                                    .then(() => { setMessages(p => p.filter(m => m.keyId !== msg.keyId)); toast.success("Excluída"); })
                                    .catch(() => toast.error("Falha ao excluir"));
                                setDeleteConfirmMsg(null);
                            }}
                        >Excluir</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={!!pdfPreview} onOpenChange={(open) => { if (!open) setPdfPreview(null); }}>
                <DialogContent className="max-w-4xl w-[95vw] h-[88vh] flex flex-col p-0 overflow-hidden gap-0">
                    <DialogHeader className="px-4 py-3 border-b flex flex-row items-center justify-between gap-2 space-y-0 pr-12">
                        <DialogTitle className="flex items-center gap-2 text-sm font-semibold truncate">
                            <FileText className="h-4 w-4 text-red-500 shrink-0" />
                            <span className="truncate">{pdfPreview?.title || "Documento PDF"}</span>
                        </DialogTitle>
                        {pdfPreview && (
                            <div className="flex items-center gap-1.5 shrink-0">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs gap-1"
                                    onClick={() => window.open(pdfPreview.url, "_blank", "noopener,noreferrer")}
                                >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    Nova aba
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="default"
                                    className="h-7 text-xs gap-1"
                                    onClick={() =>
                                        handleDownload(
                                            pdfPreview.url,
                                            pdfPreview.title.toLowerCase().endsWith(".pdf")
                                                ? pdfPreview.title
                                                : `${pdfPreview.title}.pdf`
                                        )
                                    }
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Baixar
                                </Button>
                            </div>
                        )}
                    </DialogHeader>
                    <div className="flex-1 min-h-0 bg-muted/30">
                        {pdfPreview && (
                            <iframe
                                src={pdfPreview.url}
                                title={pdfPreview.title}
                                className="w-full h-full border-0 bg-white"
                            />
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Header */}
            <div className="shrink-0 z-10 flex items-center gap-2 border-b border-border/40 bg-background px-2 py-2 sm:gap-3.5 sm:px-5 sm:py-3">
                {returnTo && (
                    <Button variant="ghost" size="sm" className="h-9 shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground" onClick={goBack} title="Voltar para Grupos">
                        <ArrowLeft className="h-5 w-5" /><span className="hidden sm:inline">Grupos</span>
                    </Button>
                )}
                {onBack && !returnTo && (
                    <Button variant="ghost" size="icon" className="h-9 w-9 md:hidden shrink-0 text-muted-foreground hover:text-foreground" onClick={onBack}>
                        <ArrowLeft className="h-5 w-5" />
                    </Button>
                )}
                <Avatar className="h-9 w-9 sm:h-12 sm:w-12 shrink-0">
                    <AvatarImage src={avatarSrc} alt="" className="object-cover" />
                    <AvatarFallback className="text-xs sm:text-sm font-semibold bg-gradient-to-br from-primary/20 to-blue-500/20 text-primary">
                        {displayName.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 sm:gap-2">
                        <h3 className="truncate text-[15px] sm:text-lg font-semibold leading-tight text-foreground">{displayName}</h3>
                        <Popover open={contactPopoverOpen} onOpenChange={(open) => {
                            setContactPopoverOpen(open);
                            if (open) setContactNameInput(savedContactName || name || "");
                        }}>
                            <PopoverTrigger asChild>
                                <button type="button" title="Dados do contato" className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><UserRound className="h-3.5 w-3.5 sm:h-4 sm:w-4" /></button>
                            </PopoverTrigger>
                            <PopoverContent align="start" className="w-76 space-y-3">
                                <div className="flex items-center gap-3">
                                    <Avatar className="h-14 w-14"><AvatarImage src={avatarSrc} alt="" className="object-cover" /><AvatarFallback>{displayName.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                                    <div className="min-w-0"><p className="truncate font-semibold">{displayName}</p><p className="text-xs text-muted-foreground">{isGroup ? "Grupo" : formatPhone(phone)}</p></div>
                                </div>
                                {!isGroup && (
                                    <form onSubmit={handleSaveContactName} className="space-y-1.5">
                                        <label className="text-[11px] font-medium text-muted-foreground">
                                            Salvar nome do contato
                                        </label>
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={contactNameInput}
                                                onChange={(e) => setContactNameInput(e.target.value)}
                                                placeholder="Ex.: Maria Silva"
                                                className="h-8 flex-1 rounded-md border border-input bg-background px-2.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                            />
                                            <Button
                                                type="submit"
                                                size="sm"
                                                disabled={savingContactName || !contactNameInput.trim()}
                                                className="h-8 px-2.5 text-xs shrink-0"
                                            >
                                                {savingContactName ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Salvar"}
                                            </Button>
                                        </div>
                                    </form>
                                )}
                                <div className="rounded-lg bg-muted/50 p-2 font-mono text-[11px] break-all">{jid}</div>
                                <Button variant="outline" size="sm" className="w-full gap-1.5" onClick={() => navigator.clipboard.writeText(isGroup ? jid : phone).then(() => toast.success("Copiado!"))}>
                                    <Copy className="h-3.5 w-3.5" />{isGroup ? "Copiar ID do grupo" : "Copiar número"}
                                </Button>
                            </PopoverContent>
                        </Popover>
                    </div>
                    <StatusLine presence={presence} isGroup={isGroup} phone={phone} />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    <Button
                        type="button"
                        variant={crmOpen ? "default" : "outline"}
                        size="sm"
                        className="hidden md:inline-flex h-8 gap-1.5 px-2.5 text-xs font-medium"
                        onClick={() => {
                            setCrmOpen(o => !o);
                            setQrOpen(false);
                        }}
                        title="Abrir painel CRM / Funil"
                    >
                        <Briefcase className="h-3.5 w-3.5" />
                        <span>CRM / Funil</span>
                    </Button>
                    {!isGroup && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="hidden md:inline-flex h-8 gap-1.5 text-xs px-2.5"
                            onClick={openTransferDialog}
                            title="Transferir esta conversa para outro atendente/consultor"
                        >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            <span>Transferir</span>
                        </Button>
                    )}
                    <div className="hidden md:flex">
                        <HeaderBtn title="Buscar na conversa" active={searchOpen} onClick={() => { setSearchOpen(o => !o); setSearchQuery(""); setServerSearchResults(null); }}><Search className="h-5 w-5" /></HeaderBtn>
                    </div>
                    <Popover>
                        <PopoverTrigger asChild>
                            <button type="button" title="Mais opções" className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><MoreVertical className="h-5 w-5" /></button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-56 p-1">
                            <div className="md:hidden">
                                <MenuItem icon={Briefcase} onClick={() => { setCrmOpen(o => !o); setQrOpen(false); }}>
                                    {crmOpen ? "Fechar painel CRM" : "Abrir CRM / Funil"}
                                </MenuItem>
                                {!isGroup && (
                                    <MenuItem icon={ArrowRightLeft} onClick={openTransferDialog}>
                                        Transferir conversa
                                    </MenuItem>
                                )}
                                <MenuItem icon={Search} onClick={() => { setSearchOpen(o => !o); setSearchQuery(""); setServerSearchResults(null); }}>
                                    Buscar na conversa
                                </MenuItem>
                                <div className="my-1 border-t border-border/50" />
                            </div>
                            <MenuItem icon={MailOpen} onClick={() => markChatRead(sessionId, jid).then(() => toast.success("Marcada como lida")).catch(() => toast.error("Falha ao marcar como lida"))}>Marcar como lida</MenuItem>
                            <MenuItem icon={RefreshCw} onClick={() => fetchMessages()}>Atualizar mensagens</MenuItem>
                            <MenuItem icon={Copy} onClick={() => navigator.clipboard.writeText(isGroup ? jid : phone).then(() => toast.success("Copiado!"))}>{isGroup ? "Copiar ID do grupo" : "Copiar número"}</MenuItem>
                        </PopoverContent>
                    </Popover>
                </div>
            </div>

            {searchOpen && (
                <div className="shrink-0 z-10 border-b border-border/40 bg-background">
                    <div className="flex items-center gap-2 px-4 py-2">
                        <Search className="h-4 w-4 text-muted-foreground" />
                        <input
                            autoFocus
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setServerSearchResults(null);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && searchQuery.trim()) {
                                    e.preventDefault();
                                    handleSearchServerHistory();
                                }
                            }}
                            placeholder="Buscar nas mensagens da conversa (Enter busca no histórico antigo)..."
                            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                        />
                        {q && <span className="text-xs text-muted-foreground">{visibleMessages.length} na tela</span>}
                        {q && (
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2 text-xs gap-1"
                                disabled={searchingServer}
                                onClick={handleSearchServerHistory}
                            >
                                {searchingServer ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                                Histórico completo
                            </Button>
                        )}
                        <button type="button" onClick={() => { setSearchOpen(false); setSearchQuery(""); setServerSearchResults(null); }} className="rounded p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
                    </div>
                    {serverSearchResults !== null && (
                        <div className="max-h-48 overflow-y-auto border-t bg-muted/30 px-4 py-2 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                <span>{serverSearchResults.length} resultado(s) encontrado(s) no histórico completo</span>
                                <button type="button" onClick={() => setServerSearchResults(null)} className="underline">Fechar resultados</button>
                            </div>
                            {serverSearchResults.length === 0 ? (
                                <p className="text-xs text-muted-foreground py-1">Nenhuma mensagem encontrada para "{searchQuery}".</p>
                            ) : (
                                serverSearchResults.map((hit) => (
                                    <div key={hit.id || hit.keyId} className="rounded-md border bg-background px-2.5 py-1.5 text-xs">
                                        <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-0.5">
                                            <span className="font-semibold text-foreground">{hit.fromMe ? "Equipe" : (hit.pushName || displayName)}</span>
                                            <span>{new Date(hit.timestamp).toLocaleString("pt-BR")}</span>
                                        </div>
                                        <p className="line-clamp-2 break-words">{hit.content}</p>
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>
            )}

            {loadingMore && (
                <div className="absolute top-24 left-1/2 -translate-x-1/2 z-40 bg-background/90 backdrop-blur-sm px-3 py-1 rounded-full shadow-sm border text-xs flex items-center gap-2">
                    <div className="h-3 w-3 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                    Carregando mensagens anteriores...
                </div>
            )}

            {/* Messages over a wallpaper */}
            <div className="relative flex-1 min-h-0">
                <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.045] dark:opacity-[0.04] dark:invert" style={{ backgroundImage: WALLPAPER, backgroundSize: "220px 220px" }} />
                <div ref={scrollRef} className="absolute inset-0 overflow-y-auto px-2.5 pt-3 pb-5 sm:px-8 sm:py-4 styled-scrollbar" onScroll={handleScroll}>
                    <div className="flex flex-col max-w-4xl mx-auto">
                        {loading && messages.length === 0 && (
                            <div className="flex-1 flex items-center justify-center py-32">
                                <div className="h-6 w-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                            </div>
                        )}
                        {!hasMore && messages.length > 0 && !q && (
                            <div className="text-center py-3"><span className="rounded-lg bg-background/90 px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-sm">Início da conversa</span></div>
                        )}
                        {messages.length === 0 && !loading && (
                            <div className="flex-1 flex items-center justify-center py-16"><span className="rounded-lg bg-background/90 px-4 py-2 text-sm text-muted-foreground shadow-sm">Nenhuma mensagem ainda</span></div>
                        )}
                        {q && visibleMessages.length === 0 && (
                            <div className="flex justify-center py-10"><span className="rounded-lg bg-background/90 px-4 py-2 text-sm text-muted-foreground shadow-sm">Nada encontrado para &quot;{searchQuery}&quot;</span></div>
                        )}
                        {visibleMessages.map((msg, idx) => {
                            const prev = visibleMessages[idx - 1];
                            const showDate = !prev || getDateLabel(msg.timestamp) !== getDateLabel(prev.timestamp);
                            const sameSender = !!prev && !showDate && prev.fromMe === msg.fromMe && (!isGroup || prev.pushName === msg.pushName);
                            const showAvatar = !msg.fromMe && !sameSender;
                            return (
                                <div key={msg.keyId} id={`msg-${msg.keyId}`} className={cn("rounded-xl transition-colors", sameSender ? "mt-1" : "mt-4")}>
                                    {showDate && (
                                        <div className="flex justify-center my-3">
                                            <span className="rounded-lg bg-background/95 px-4 py-1.5 text-[13px] font-medium text-foreground/80 shadow-sm dark:bg-[#182229]">{getDateLabel(msg.timestamp)}</span>
                                        </div>
                                    )}
                                    <div className={cn("flex items-end gap-2 group", msg.fromMe ? "justify-end" : "justify-start")}>
                                        {!msg.fromMe && (
                                            showAvatar ? (
                                                <Avatar className="h-9 w-9 shrink-0 self-start">
                                                    {!isGroup && <AvatarImage src={avatarSrc} alt="" className="object-cover" />}
                                                    <AvatarFallback className="text-[10px] font-semibold bg-gradient-to-br from-primary/20 to-blue-500/20 text-primary">
                                                        {(isGroup ? msg.pushName || "?" : displayName).slice(0, 2).toUpperCase()}
                                                    </AvatarFallback>
                                                </Avatar>
                                            ) : <span className="w-9 shrink-0" />
                                        )}
                                        {msg.fromMe && (
                                            <button onClick={() => { setReplyingTo(msg); scrollToBottom(true); }} title="Responder"
                                                className="self-center p-1.5 text-muted-foreground/60 hover:text-foreground hover:bg-background/70 rounded-lg transition-all opacity-0 group-hover:opacity-100 shrink-0">
                                                <CornerUpLeft className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                        <div className={cn(
                                            "flex max-w-[88%] flex-col overflow-hidden rounded-2xl px-3 py-1.5 shadow-[0_1px_1px_rgba(0,0,0,0.08)] sm:max-w-[65%] sm:px-3.5 sm:py-2 cursor-context-menu",
                                            msg.type === 'AUDIO' && "sm:max-w-[85%]",
                                            msg.keyId?.startsWith("internal_note_")
                                                ? "rounded-xl border border-amber-400/70 bg-amber-100 text-amber-950 dark:border-amber-600/60 dark:bg-amber-950/70 dark:text-amber-100"
                                                : msg.fromMe
                                                    ? "rounded-tr-md bg-[#D9FDD3] text-[#111B21] dark:bg-[#005C4B] dark:text-[#E9EDEF]"
                                                    : "rounded-tl-md bg-white text-[#111B21] dark:bg-[#202C33] dark:text-[#E9EDEF]"
                                        )} onContextMenu={(e) => handleContextMenu(e, msg)}>
                                            {msg.keyId?.startsWith("internal_note_") && (
                                                <span className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                                    <Lock className="h-3 w-3" />
                                                    Nota interna (só equipe) · {msg.pushName || "Equipe"}
                                                </span>
                                            )}
                                            {!msg.fromMe && isGroup && (msg.pushName || msg.senderJid) && !sameSender && (
                                                <span className="mb-0.5 block text-[12px] font-semibold text-primary">{msg.pushName || formatPhone(msg.senderJid!.split("@")[0].split(":")[0])}</span>
                                            )}
                                            {msg.quoted && (
                                                <div className="mb-1.5 cursor-pointer select-none rounded-lg border-l-4 border-primary bg-black/5 px-2 py-1 text-left text-xs hover:bg-black/10 dark:bg-white/10"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const target = document.getElementById(`msg-${msg.quoted?.keyId}`);
                                                        if (target) {
                                                            target.scrollIntoView({ behavior: "smooth", block: "center" });
                                                            target.classList.add("bg-primary/10");
                                                            setTimeout(() => target.classList.remove("bg-primary/10"), 1500);
                                                        } else toast.info("A mensagem original não está carregada na tela");
                                                    }}>
                                                    <span className="block text-[11px] font-semibold text-primary">
                                                        {msg.quoted.fromMe ? "Você" : (msg.quoted.pushName || msg.quoted.senderJid?.split('@')[0] || "Contato")}
                                                    </span>
                                                    <span className="line-clamp-2 block break-words opacity-80">{msg.quoted.content || "Mídia"}</span>
                                                </div>
                                            )}
                                            {msg.type === 'IMAGE' && msg.mediaUrl && (
                                                <div className="relative group/media">
                                                    <LazyMedia src={msg.mediaUrl} alt="Imagem" />
                                                    <Button size="icon" variant="secondary" className="absolute top-2 right-2 h-8 w-8 rounded-full opacity-0 group-hover/media:opacity-100 transition-opacity bg-background/80 backdrop-blur-sm"
                                                        onClick={() => handleDownload(msg.mediaUrl!, `IMAGE-${msg.keyId}.jpg`)}><Download className="h-4 w-4" /></Button>
                                                </div>
                                            )}
                                            {msg.type === 'VIDEO' && msg.mediaUrl && (
                                                <div className="relative group/media">
                                                    <LazyVideo src={msg.mediaUrl} />
                                                    <Button size="icon" variant="secondary" className="absolute top-2 right-2 h-8 w-8 rounded-full opacity-0 group-hover/media:opacity-100 transition-opacity bg-background/80 backdrop-blur-sm z-10"
                                                        onClick={() => handleDownload(msg.mediaUrl!, `VIDEO-${msg.keyId}.mp4`)}><Download className="h-4 w-4" /></Button>
                                                </div>
                                            )}
                                            {msg.type === 'AUDIO' && !msg.mediaUrl && (
                                                <div className="flex items-center gap-1.5 text-xs italic opacity-75 py-1">
                                                    <Music className="h-3.5 w-3.5 shrink-0" />
                                                    <span>Áudio recebido (mídia não disponível)</span>
                                                </div>
                                            )}
                                            {msg.type === 'AUDIO' && msg.mediaUrl && (
                                                <div className="space-y-1.5">
                                                    <AudioPlayer src={msg.mediaUrl} fromMe={msg.fromMe}
                                                        avatarSrc={msg.fromMe ? myPic : isGroup ? undefined : avatarSrc}
                                                        fallback={(msg.fromMe ? "Eu" : isGroup ? msg.pushName || "?" : displayName).slice(0, 2).toUpperCase()}
                                                        meta={<>{new Date(msg.timestamp).toLocaleTimeString("pt-BR", { hour: '2-digit', minute: '2-digit' })}{msg.fromMe && <StatusTicks status={msg.status} />}</>} />
                                                    {msg.content && msg.content.trim() ? (
                                                        <div className="rounded-lg bg-black/5 dark:bg-white/10 px-2.5 py-1.5 text-xs leading-relaxed">
                                                            <span className="block text-[10px] font-semibold opacity-70 mb-0.5">🎙️ Transcrição (IA):</span>
                                                            <span className="whitespace-pre-wrap break-words">{msg.content}</span>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            disabled={Boolean(transcribingIds[msg.id || msg.keyId])}
                                                            onClick={() => handleTranscribeAudio(msg)}
                                                            className="inline-flex items-center gap-1 rounded-md bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15 px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50"
                                                        >
                                                            {transcribingIds[msg.id || msg.keyId] ? (
                                                                <Loader2 className="h-3 w-3 animate-spin" />
                                                            ) : (
                                                                <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                                            )}
                                                            {transcribingIds[msg.id || msg.keyId] ? "Transcrevendo..." : "Transcrever áudio"}
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                            {msg.type === 'STICKER' && msg.mediaUrl && (
                                                <div className="relative group/media mb-1">
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img src={msg.mediaUrl} alt="Figurinha" className="max-h-32 object-contain rounded-lg" loading="lazy" />
                                                </div>
                                            )}
                                            {msg.type !== 'TEXT' && msg.type !== 'IMAGE' && msg.type !== 'STICKER' && msg.type !== 'VIDEO' && msg.type !== 'AUDIO' && (() => {
                                                const extFromName = msg.content?.trim().match(/\.([a-zA-Z0-9]{1,8})$/)?.[1]?.toLowerCase();
                                                const extFromUrl = msg.mediaUrl?.match(/\.([a-zA-Z0-9]{1,8})(?:\?|$)/)?.[1]?.toLowerCase();
                                                const docExt = (extFromName || (extFromUrl && extFromUrl !== "bin" ? extFromUrl : "")) || "";
                                                const isPdf = msg.type === "DOCUMENT" && !!msg.mediaUrl && docExt === "pdf";
                                                const docLabel = msg.type === "DOCUMENT"
                                                    ? (msg.content?.trim() || (isPdf ? "Documento.pdf" : docExt ? `Arquivo.${docExt}` : "Documento"))
                                                    : msg.type === "LOCATION"
                                                        ? "Localização"
                                                        : msg.type === "CONTACT"
                                                            ? "Contato"
                                                            : "Mensagem";
                                                const dlFileName = msg.type === "DOCUMENT" && msg.content?.trim()
                                                    ? (msg.content.includes(".") ? msg.content.trim() : `${msg.content.trim()}.${docExt || (isPdf ? "pdf" : "bin")}`)
                                                    : `${msg.type}-${msg.keyId}${docExt ? `.${docExt}` : ""}`;

                                                const extTone =
                                                    docExt === "pdf"
                                                        ? "bg-red-500/15 text-red-600 dark:text-red-400"
                                                        : ["xls", "xlsx", "csv", "ods"].includes(docExt)
                                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                                        : ["doc", "docx", "odt", "rtf"].includes(docExt)
                                                        ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                                                        : ["ppt", "pptx", "odp"].includes(docExt)
                                                        ? "bg-orange-500/15 text-orange-600 dark:text-orange-400"
                                                        : ["zip", "rar", "7z", "tar", "gz"].includes(docExt)
                                                        ? "bg-purple-500/15 text-purple-600 dark:text-purple-400"
                                                        : "bg-primary/10 text-primary";

                                                return (
                                                    <div
                                                        className={cn(
                                                            "mb-1 flex items-center justify-between gap-2 rounded-lg bg-black/5 px-2.5 py-2 dark:bg-white/10",
                                                            isPdf && "cursor-pointer hover:bg-black/10 dark:hover:bg-white/15 transition-colors"
                                                        )}
                                                        onClick={isPdf ? () => setPdfPreview({ url: msg.mediaUrl!, title: docLabel }) : undefined}
                                                    >
                                                        <div className="flex min-w-0 items-center gap-2.5">
                                                            <div className={cn(
                                                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                                                                extTone
                                                            )}>
                                                                {docExt && msg.type === "DOCUMENT" ? (
                                                                    <span className="text-[10px] font-bold uppercase tracking-tight">{docExt.slice(0, 4)}</span>
                                                                ) : (
                                                                    <FileText className="h-4 w-4" />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="truncate text-xs font-semibold">{docLabel}</p>
                                                                {isPdf ? (
                                                                    <p className="text-[10px] text-muted-foreground">PDF • Clique para abrir na conversa</p>
                                                                ) : msg.type === "DOCUMENT" && docExt ? (
                                                                    <p className="text-[10px] text-muted-foreground uppercase">{docExt} • Clique em baixar para abrir</p>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                        {msg.mediaUrl && (
                                                            <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                                                {isPdf && (
                                                                    <Button
                                                                        size="icon"
                                                                        variant="ghost"
                                                                        title="Visualizar PDF"
                                                                        className="h-7 w-7 rounded-full"
                                                                        onClick={() => setPdfPreview({ url: msg.mediaUrl!, title: docLabel })}
                                                                    >
                                                                        <Eye className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                )}
                                                                {msg.type === "DOCUMENT" && (
                                                                    <Button
                                                                        size="icon"
                                                                        variant="ghost"
                                                                        title="Abrir em nova aba"
                                                                        className="h-7 w-7 rounded-full"
                                                                        onClick={() => window.open(msg.mediaUrl!, "_blank", "noopener,noreferrer")}
                                                                    >
                                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                )}
                                                                <Button
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    title="Baixar"
                                                                    className="h-7 w-7 rounded-full"
                                                                    onClick={() => handleDownload(msg.mediaUrl!, dlFileName)}
                                                                >
                                                                    <Download className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                            {!(msg.type === 'AUDIO' && msg.mediaUrl) && <div className="flex items-end gap-3">
                                                {msg.content && <span className="flex-1 whitespace-pre-wrap break-words text-[15px] leading-snug"><Highlight text={msg.content} q={q} /></span>}
                                                <span className="ml-auto flex shrink-0 translate-y-1 items-center gap-1 text-[11px] leading-none text-[#667781] dark:text-[#8696A0]">
                                                    {new Date(msg.timestamp).toLocaleTimeString("pt-BR", { hour: '2-digit', minute: '2-digit' })}
                                                    {msg.fromMe && <StatusTicks status={msg.status} />}
                                                </span>
                                            </div>}
                                        </div>
                                        {!msg.fromMe && (
                                            <button onClick={() => { setReplyingTo(msg); scrollToBottom(true); }} title="Responder"
                                                className="self-center p-1.5 text-muted-foreground/60 hover:text-foreground hover:bg-background/70 rounded-lg transition-all opacity-0 group-hover:opacity-100 shrink-0">
                                                <CornerUpLeft className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        <div ref={bottomRef} className="h-2" />
                    </div>
                </div>
            </div>

            {newMsgBadge && (
                <button onClick={() => { scrollToBottom(true); setNewMsgBadge(false); }}
                    className="absolute bottom-[100px] right-6 z-20 flex items-center gap-2 rounded-full bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 transition-all animate-bounce">
                    <ArrowDown className="h-4 w-4" /> Novas mensagens
                </button>
            )}

            {/* Composer */}
            <div className="shrink-0 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4 sm:pt-2">
                <div className="mx-auto max-w-4xl">
                    {replyingTo && (
                        <div className="mb-2 flex items-start gap-2 overflow-hidden rounded-xl border-l-4 border-primary bg-background px-3 py-2 text-xs shadow-sm animate-in slide-in-from-bottom-1">
                            <div className="min-w-0 flex-1">
                                <span className="block text-[11px] font-semibold text-primary">Respondendo a {replyingTo.fromMe ? "você" : (replyingTo.pushName || displayName)}</span>
                                <span className="block truncate text-muted-foreground">{replyingTo.content || "Mídia"}</span>
                            </div>
                            <button onClick={() => setReplyingTo(null)} className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                        </div>
                    )}
                    {!isGroup && <BotPausedBanner sessionId={sessionId} jid={jid.endsWith("@c.us") ? jid.replace("@c.us", "@s.whatsapp.net") : jid} />}
                    {qrProgress && (
                        <div className="mb-2 flex items-center gap-3 rounded-2xl bg-background/95 px-4 py-2 text-xs shadow-sm">
                            <Zap className="h-4 w-4 shrink-0 text-primary" />
                            <span className="min-w-0 flex-1 truncate">Enviando &quot;{qrProgress.title}&quot; — ação {qrProgress.step} de {qrProgress.total}</span>
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${(qrProgress.step / qrProgress.total) * 100}%` }} /></div>
                        </div>
                    )}
                    {sendBlocked ? (
                        <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-border/50 bg-background px-4 py-3 text-center text-sm text-muted-foreground shadow-sm">
                            <Info className="h-4 w-4 shrink-0" />{sendBlocked}
                        </div>
                    ) : recSecs !== null || sendingVoice ? (
                        <div className="flex items-center gap-3 rounded-[28px] border border-border/50 bg-background px-3 py-2 shadow-sm">
                            <button type="button" title="Cancelar gravação" disabled={sendingVoice} onClick={() => stopRecording(false)}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"><Trash2 className="h-5 w-5" /></button>
                            <span className="relative flex h-3 w-3">
                                {!sendingVoice && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60" />}
                                <span className={cn("relative inline-flex h-3 w-3 rounded-full", sendingVoice ? "bg-muted-foreground" : "bg-red-500")} />
                            </span>
                            <span className="flex-1 text-[15px] tabular-nums text-foreground">
                                {sendingVoice ? "Enviando áudio…" : `Gravando… ${Math.floor((recSecs || 0) / 60)}:${String((recSecs || 0) % 60).padStart(2, "0")}`}
                            </span>
                            <button type="button" title="Enviar áudio" disabled={sendingVoice} onClick={() => stopRecording(true)}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition hover:brightness-105 disabled:opacity-50">
                                {sendingVoice ? <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Send className="h-5 w-5" />}
                            </button>
                        </div>
                    ) : (
                    <div className="relative">
                    {slashQuery !== null && (
                        <div className="mb-2 rounded-xl border bg-background shadow-lg overflow-hidden">
                            <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
                                <span className="font-semibold flex items-center gap-1">
                                    <Zap className="h-3 w-3 text-primary" />
                                    Respostas rápidas (atalho /)
                                </span>
                                <span>↑↓ navegar · Enter selecionar · Esc fechar</span>
                            </div>
                            {filteredSlashReplies.length === 0 ? (
                                <div className="px-3 py-2.5 text-xs text-muted-foreground">
                                    Nenhuma resposta rápida encontrada para "/{slashQuery}".
                                </div>
                            ) : (
                                <div className="max-h-52 overflow-y-auto divide-y">
                                    {filteredSlashReplies.map((qr, idx) => {
                                        const preview = qr.actions?.find((a) => a.text)?.text || `${qr.actions?.length || 0} ação(ões)`;
                                        return (
                                            <button
                                                key={qr.id}
                                                type="button"
                                                onClick={() => applySlashReply(qr)}
                                                className={cn(
                                                    "flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
                                                    idx === slashIdx ? "bg-primary/10 text-foreground" : "hover:bg-muted/50"
                                                )}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <p className="font-semibold truncate">/{qr.title}</p>
                                                    <p className="text-[11px] text-muted-foreground truncate">{preview}</p>
                                                </div>
                                                <span className="shrink-0 text-[10px] text-primary font-medium">Usar</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                    {noteMode && (
                        <div className="mb-1.5 flex items-center justify-between rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200">
                            <span className="flex items-center gap-1.5 font-medium">
                                <Lock className="h-3.5 w-3.5 shrink-0" />
                                Recado interno ativo (só a equipe vê — não vai para o cliente)
                            </span>
                            <button
                                type="button"
                                onClick={() => setNoteMode(false)}
                                className="ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold hover:bg-amber-200/60 dark:hover:bg-amber-900/60 cursor-pointer"
                            >
                                Sair
                            </button>
                        </div>
                    )}
                    <div className={cn(
                        "flex items-end gap-1 rounded-[24px] border px-1.5 py-1 shadow-sm transition-colors sm:gap-1.5 sm:rounded-[28px] sm:px-2 sm:py-2",
                        noteMode
                            ? "border-amber-400/80 bg-amber-50/90 dark:border-amber-600/70 dark:bg-amber-950/40"
                            : "border-border/50 bg-background"
                    )}>
                        <input type="file" ref={fileInputRef} className="hidden" onChange={handleFileUpload} />
                        <Popover
                            open={composerMenuOpen}
                            onOpenChange={(open) => {
                                setComposerMenuOpen(open);
                                if (!open) setComposerSubPanel("main");
                            }}
                        >
                            <PopoverTrigger asChild>
                                <button
                                    type="button"
                                    title="Mais ações (Anexar, Emojis, Recado interno, Gravar áudio, Respostas rápidas)"
                                    className={cn(
                                        "flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer",
                                        composerMenuOpen
                                            ? "bg-primary/10 text-primary"
                                            : noteMode
                                                ? "text-amber-700 hover:bg-amber-200/60 dark:text-amber-300 dark:hover:bg-amber-900/50"
                                                : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                    )}
                                >
                                    <MoreVertical className="h-5 w-5" />
                                </button>
                            </PopoverTrigger>
                            <PopoverContent
                                className={cn("p-1.5", composerSubPanel === "emoji" ? "w-72" : "w-60")}
                                side="top"
                                align="start"
                            >
                                {composerSubPanel === "main" && (
                                    <div className="flex flex-col gap-0.5">
                                        {!noteMode && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="justify-start gap-2.5 h-9 text-sm"
                                                onClick={() => setComposerSubPanel("attach")}
                                            >
                                                <Paperclip className="h-4 w-4 text-blue-500 shrink-0" />
                                                Anexar mídia / arquivo
                                            </Button>
                                        )}
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="justify-start gap-2.5 h-9 text-sm"
                                            onClick={() => setComposerSubPanel("emoji")}
                                        >
                                            <Smile className="h-4 w-4 text-amber-500 shrink-0" />
                                            Emojis e figurinhas
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className={cn(
                                                "justify-start gap-2.5 h-9 text-sm",
                                                noteMode && "bg-amber-100/80 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                                            )}
                                            onClick={() => {
                                                setNoteMode((v) => !v);
                                                setComposerMenuOpen(false);
                                            }}
                                        >
                                            <StickyNote className="h-4 w-4 text-amber-600 shrink-0" />
                                            {noteMode ? "Voltar para msg ao cliente" : "Escrever recado interno"}
                                        </Button>
                                        {!noteMode && (
                                            <>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="justify-start gap-2.5 h-9 text-sm"
                                                    onClick={() => {
                                                        setComposerMenuOpen(false);
                                                        startRecording();
                                                    }}
                                                >
                                                    <Mic className="h-4 w-4 text-rose-500 shrink-0" />
                                                    Gravar áudio
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="justify-start gap-2.5 h-9 text-sm"
                                                    onClick={() => {
                                                        setComposerMenuOpen(false);
                                                        setQrOpen((o) => !o);
                                                        setCrmOpen(false);
                                                    }}
                                                >
                                                    <Zap className="h-4 w-4 text-primary shrink-0" />
                                                    Respostas rápidas (/)
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                )}

                                {composerSubPanel === "attach" && (
                                    <div className="flex flex-col gap-0.5">
                                        <button
                                            type="button"
                                            onClick={() => setComposerSubPanel("main")}
                                            className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                                        >
                                            <ArrowLeft className="h-3.5 w-3.5" />
                                            Anexar mídia / arquivo
                                        </button>
                                        <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-sm" onClick={() => { setComposerMenuOpen(false); triggerUpload('image'); }}>
                                            <ImageIcon className="h-4 w-4 text-blue-500" /> Imagem
                                        </Button>
                                        <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-sm" onClick={() => { setComposerMenuOpen(false); triggerUpload('video'); }}>
                                            <Video className="h-4 w-4 text-purple-500" /> Vídeo
                                        </Button>
                                        <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-sm" onClick={() => { setComposerMenuOpen(false); triggerUpload('audio'); }}>
                                            <Music className="h-4 w-4 text-orange-500" /> Áudio
                                        </Button>
                                        <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-sm" title="PDF, Word, Excel, PowerPoint, ZIP, RAR, XML, CSV, TXT e outros" onClick={() => { setComposerMenuOpen(false); triggerUpload('document'); }}>
                                            <FileText className="h-4 w-4 text-emerald-500" /> Arquivo / Doc
                                        </Button>
                                    </div>
                                )}

                                {composerSubPanel === "emoji" && (
                                    <div className="space-y-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setComposerSubPanel("main")}
                                            className="flex items-center gap-1.5 px-1.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                                        >
                                            <ArrowLeft className="h-3.5 w-3.5" />
                                            Emojis
                                        </button>
                                        <div className="grid grid-cols-8 gap-1">
                                            {EMOJIS.map(e => (
                                                <button key={e} type="button" onClick={() => insertAtCursor(e)} className="flex h-8 w-8 items-center justify-center rounded-md text-xl hover:bg-muted cursor-pointer">{e}</button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </PopoverContent>
                        </Popover>
                        <textarea ref={inputRef} value={input}
                            onChange={(e) => { setInput(e.target.value); setSlashIdx(0); const el = e.target; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 140) + "px"; }}
                            onKeyDown={handleKeyDown}
                            placeholder={noteMode ? "🔒 Recado interno (só equipe)..." : "Digite uma mensagem..."}
                            rows={1} style={{ minHeight: "38px", maxHeight: "140px" }}
                            className={cn(
                                "flex-1 resize-none rounded-[20px] px-3 py-2 text-sm leading-snug text-foreground placeholder:text-muted-foreground focus:outline-none sm:rounded-[22px] sm:px-4 sm:py-2.5 sm:text-[15px] sm:leading-normal",
                                noteMode ? "bg-amber-100/80 dark:bg-amber-900/30" : "bg-muted/50"
                            )} />
                        <button type="button" onClick={handleSend} disabled={!input.trim()} title={noteMode ? "Salvar nota interna (Enter)" : "Enviar (Enter)"}
                            className={cn(
                                "flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full text-white shadow-md transition hover:brightness-105 disabled:opacity-50",
                                noteMode ? "bg-amber-500" : "bg-primary text-primary-foreground"
                            )}>
                            {noteMode ? <Lock className="h-4 w-4 sm:h-5 sm:w-5" /> : <Send className="h-4 w-4 sm:h-5 sm:w-5" />}
                        </button>
                    </div>
                    </div>
                    )}
                </div>
            </div>
        </div>
        {qrOpen && <QuickReplyPanel sessionId={sessionId} jid={jid} onClose={() => setQrOpen(false)} />}
        <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ArrowRightLeft className="h-4 w-4 text-primary" />
                        Transferir conversa
                    </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <label className="text-xs font-medium">Atendente / Consultor de destino</label>
                        <Select value={transferTargetId} onValueChange={setTransferTargetId}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecione quem vai assumir..." />
                            </SelectTrigger>
                            <SelectContent>
                                {transferAgents.map((a) => (
                                    <SelectItem key={a.id} value={a.id}>
                                        {a.name || a.email}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-medium">Recado interno (opcional — só a equipe vê)</label>
                        <textarea
                            rows={3}
                            value={transferNote}
                            onChange={(e) => setTransferNote(e.target.value)}
                            placeholder="Ex.: Cliente pediu cotação de seguro frota, já enviou os documentos..."
                            className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                            Cancelar
                        </Button>
                        <Button type="button" disabled={transferring || !transferTargetId} onClick={handleConfirmTransfer}>
                            {transferring && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                            Transferir agora
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
        {crmOpen && (
            <CrmSidePanel
                sessionId={sessionId}
                jid={jid}
                contactName={displayName}
                onClose={() => setCrmOpen(false)}
                onSendPixMessage={async (text) => {
                    await sendChatMessage(sessionId, jid, text);
                    setTimeout(() => fetchMessages(), 800);
                }}
            />
        )}
        </div>
    );
}

// ─── Small pieces ───────────────────
const EMOJIS = ["😀", "😂", "😊", "😍", "🥰", "😘", "😉", "😎", "🤩", "🤔", "😅", "😢", "😭", "😡", "😱", "🙏", "👍", "👎", "👏", "🙌", "💪", "🤝", "👋", "✌️", "❤️", "🧡", "💛", "💚", "💙", "💜", "🔥", "✨", "🎉", "✅", "❌", "⚠️", "📌", "📍", "💰", "🛒", "📦", "🚚", "⏰", "📅", "📞", "💬", "👀", "🚀"];

// Original doodle tile (simple outline icons); not WhatsApp's wallpaper.
const WALLPAPER = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M24 30h34a7 7 0 0 1 7 7v16a7 7 0 0 1-7 7H40l-9 8v-8h-7a7 7 0 0 1-7-7V37a7 7 0 0 1 7-7z'/><path d='M150 44c-4-7-16-5-16 4 0 8 16 17 16 17s16-9 16-17c0-9-12-11-16-4z'/><path d='M70 112l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z'/><circle cx='168' cy='128' r='14'/><path d='M162 132c3 4 9 4 12 0'/><path d='M163 123h.5M173 123h.5'/><path d='M30 170v-22l18-4v22'/><circle cx='26' cy='172' r='5'/><circle cx='44' cy='168' r='5'/><rect x='110' y='168' width='34' height='24' rx='5'/><circle cx='127' cy='180' r='6'/><path d='M118 168l3-5h12l3 5'/><path d='M196 196l8-8M200 186l4 2'/><path d='M100 30l6 6-6 6'/></svg>`)}")`;

function formatPhone(digits: string) {
    if (!/^\d+$/.test(digits)) return digits;
    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
        const ddd = digits.slice(2, 4), rest = digits.slice(4);
        return `+55 (${ddd}) ${rest.slice(0, rest.length - 4)}-${rest.slice(-4)}`;
    }
    return `+${digits}`;
}

function StatusLine({ presence, isGroup, phone }: { presence: { state: string; lastSeen?: number } | null; isGroup: boolean; phone: string }) {
    if (presence?.state === "composing") return <p className="text-[13px] font-medium text-primary">digitando…</p>;
    if (presence?.state === "recording") return <p className="text-[13px] font-medium text-primary">gravando áudio…</p>;
    if (presence?.state === "available") return <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><span className="h-2 w-2 rounded-full bg-primary" />Online</p>;
    if (presence?.lastSeen) {
        const d = new Date(presence.lastSeen * 1000);
        const today = new Date().toDateString() === d.toDateString();
        return <p className="text-[13px] text-muted-foreground">visto por último {today ? "hoje" : d.toLocaleDateString("pt-BR")} às {d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p>;
    }
    return <p className="truncate text-[13px] text-muted-foreground">{isGroup ? "Grupo" : formatPhone(phone)}</p>;
}

function StatusTicks({ status }: { status: string }) {
    if (status === "READ") return <CheckCheck className="h-4 w-4 text-[#53BDEB]" />;
    if (status === "DELIVERED") return <CheckCheck className="h-4 w-4" />;
    if (status === "FAILED") return <X className="h-3.5 w-3.5 text-destructive" />;
    if (status === "PENDING") return <Clock className="h-3 w-3" />;
    return <Check className="h-4 w-4" />;
}

const URL_REGEX = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+\.[a-z]{2,}[^\s<>"']*)/gi;

function HighlightSegment({ text, q }: { text: string; q: string }) {
    if (!q) return <>{text}</>;
    const i = text.toLowerCase().indexOf(q);
    if (i < 0) return <>{text}</>;
    return (
        <>
            {text.slice(0, i)}
            <mark className="rounded bg-yellow-300/70 px-0.5 text-inherit">{text.slice(i, i + q.length)}</mark>
            {text.slice(i + q.length)}
        </>
    );
}

function Highlight({ text, q }: { text: string; q: string }) {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    const urlRegex = new RegExp(URL_REGEX.source, "gi");
    let match: RegExpExecArray | null;

    while ((match = urlRegex.exec(text)) !== null) {
        const start = match.index;
        let rawUrl = match[0];
        let trailing = "";
        while (/[.,;:!?)\]]$/.test(rawUrl)) {
            trailing = rawUrl.slice(-1) + trailing;
            rawUrl = rawUrl.slice(0, -1);
        }

        if (start > lastIndex) {
            parts.push(<HighlightSegment key={`t-${lastIndex}`} text={text.slice(lastIndex, start)} q={q} />);
        }

        const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
        parts.push(
            <a
                key={`u-${start}`}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="underline decoration-current/60 hover:decoration-current text-blue-700 dark:text-sky-300 break-all"
            >
                <HighlightSegment text={rawUrl} q={q} />
            </a>
        );

        if (trailing) {
            parts.push(<HighlightSegment key={`p-${start}`} text={trailing} q={q} />);
        }

        lastIndex = start + match[0].length;
    }

    if (lastIndex === 0) {
        return <HighlightSegment text={text} q={q} />;
    }
    if (lastIndex < text.length) {
        parts.push(<HighlightSegment key={`t-${lastIndex}`} text={text.slice(lastIndex)} q={q} />);
    }
    return <>{parts}</>;
}

function HeaderBtn({ children, active, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
    return (
        <button type="button" {...p}
            className={cn("flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
                active && "bg-muted text-foreground")}>
            {children}
        </button>
    );
}

function MenuItem({ icon: Icon, children, onClick }: { icon: typeof Info; children: React.ReactNode; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm hover:bg-muted">
            <Icon className="h-4 w-4 text-muted-foreground" />{children}
        </button>
    );
}

interface CrmStage {
    id: string;
    name: string;
    color: string;
    isWon: boolean;
    isLost: boolean;
}
interface CrmDealNote {
    id: string;
    authorName: string | null;
    content: string;
    createdAt: string;
}
interface CrmDeal {
    id: string;
    pipelineId: string;
    stageId: string;
    title: string;
    valueCents: number;
    status: string;
    stage: CrmStage;
    notes: CrmDealNote[];
}
interface CrmAgent {
    id: string;
    name: string | null;
    email: string;
}
interface CrmTicket {
    id: string;
    assignedUserId: string | null;
    status: string;
    priority: string;
    botPausedUntil: string | null;
}
interface CrmProduct {
    id: string;
    name: string;
    description: string | null;
    priceCents: number;
    pixKey: string | null;
}

function CrmSidePanel({
    sessionId,
    jid,
    contactName,
    onClose,
    onSendPixMessage,
}: {
    sessionId: string;
    jid: string;
    contactName: string;
    onClose: () => void;
    onSendPixMessage: (text: string) => Promise<void>;
}) {
    const [loading, setLoading] = useState(true);
    const [stages, setStages] = useState<CrmStage[]>([]);
    const [pipelineId, setPipelineId] = useState<string>("");
    const [deal, setDeal] = useState<CrmDeal | null>(null);
    const [newDealTitle, setNewDealTitle] = useState(`Negócio - ${contactName}`);
    const [valueReais, setValueReais] = useState("0,00");
    const [noteText, setNoteText] = useState("");
    const [savingNote, setSavingNote] = useState(false);

    const [ticket, setTicket] = useState<CrmTicket | null>(null);
    const [agents, setAgents] = useState<CrmAgent[]>([]);

    const [products, setProducts] = useState<CrmProduct[]>([]);
    const [selectedProductId, setSelectedProductId] = useState<string>("");
    const [sendingPix, setSendingPix] = useState(false);

    const loadCrmData = useCallback(async () => {
        setLoading(true);
        try {
            const [pRes, dRes, tRes, prRes] = await Promise.all([
                fetch("/api/crm/pipelines"),
                fetch(`/api/crm/deals?sessionId=${encodeURIComponent(sessionId)}&contactJid=${encodeURIComponent(jid)}`),
                fetch(`/api/crm/tickets?sessionId=${encodeURIComponent(sessionId)}&contactJid=${encodeURIComponent(jid)}`),
                fetch("/api/crm/products?activeOnly=true"),
            ]);

            if (pRes.ok) {
                const pj = await pRes.json();
                const firstPipeline = pj.data?.[0];
                if (firstPipeline) {
                    setPipelineId(firstPipeline.id);
                    setStages(firstPipeline.stages || []);
                }
            }
            if (dRes.ok) {
                const dj = await dRes.json();
                const foundDeal = dj.data?.[0] || null;
                setDeal(foundDeal);
                if (foundDeal) {
                    setValueReais((foundDeal.valueCents / 100).toFixed(2).replace(".", ","));
                }
            }
            if (tRes.ok) {
                const tj = await tRes.json();
                setTicket(tj.data?.[0] || null);
                setAgents(tj.agents || []);
            }
            if (prRes.ok) {
                const prj = await prRes.json();
                const list: CrmProduct[] = prj.data || [];
                setProducts(list);
                if (list.length > 0) setSelectedProductId(list[0].id);
            }
        } catch {
            toast.error("Falha ao carregar dados do CRM");
        } finally {
            setLoading(false);
        }
    }, [sessionId, jid]);

    useEffect(() => {
        loadCrmData();
    }, [loadCrmData]);

    const parseReaisToCents = (val: string) => {
        const num = parseFloat(val.replace(/[^\d.,]/g, "").replace(",", "."));
        return isNaN(num) || num < 0 ? 0 : Math.round(num * 100);
    };

    const handleCreateDeal = async () => {
        try {
            const res = await fetch("/api/crm/deals", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sessionId,
                    contactJid: jid,
                    contactName,
                    title: newDealTitle.trim() || `Negócio - ${contactName}`,
                    valueCents: parseReaisToCents(valueReais),
                    pipelineId: pipelineId || undefined,
                    stageId: stages[0]?.id || undefined,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeal(json.data);
            toast.success("Negócio criado!");
        } catch (e: any) {
            toast.error(e.message || "Erro ao criar negócio");
        }
    };

    const handleStageClick = async (stageId: string) => {
        if (!deal) return;
        try {
            const res = await fetch(`/api/crm/deals/${deal.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ stageId }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeal(json.data);
            toast.success(`Etapa alterada para "${json.data.stage.name}"`);
        } catch (e: any) {
            toast.error(e.message || "Erro ao alterar etapa");
        }
    };

    const handleSaveValue = async () => {
        if (!deal) return;
        try {
            const res = await fetch(`/api/crm/deals/${deal.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ valueCents: parseReaisToCents(valueReais) }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeal(json.data);
            toast.success("Valor atualizado!");
        } catch (e: any) {
            toast.error(e.message || "Erro ao salvar valor");
        }
    };

    const handleAddNote = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!deal || !noteText.trim()) return;
        setSavingNote(true);
        try {
            const res = await fetch(`/api/crm/deals/${deal.id}/notes`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: noteText.trim() }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setDeal((prev) => prev ? { ...prev, notes: [json.data, ...(prev.notes || [])] } : prev);
            setNoteText("");
            toast.success("Nota adicionada");
        } catch (e: any) {
            toast.error(e.message || "Erro ao adicionar nota");
        } finally {
            setSavingNote(false);
        }
    };

    const upsertTicket = async (payload: Record<string, unknown>, msg?: string) => {
        try {
            const res = await fetch("/api/crm/tickets", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...(ticket?.id ? { id: ticket.id } : {}),
                    sessionId,
                    contactJid: jid,
                    contactName,
                    ...payload,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.message);
            setTicket(json.data);
            if (msg) toast.success(msg);
        } catch (e: any) {
            toast.error(e.message || "Erro ao atualizar atendimento");
        }
    };

    const isBotPaused = Boolean(ticket?.botPausedUntil && new Date(ticket.botPausedUntil) > new Date());

    const handleSendProductPix = async () => {
        const prod = products.find((p) => p.id === selectedProductId);
        if (!prod) return;
        setSendingPix(true);
        try {
            const formattedPrice = (prod.priceCents / 100).toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
            });
            const lines = [
                `*${prod.name}*`,
                prod.description ? prod.description : null,
                `Valor: *${formattedPrice}*`,
                prod.pixKey ? `\nChave PIX: \`${prod.pixKey}\`` : null,
            ].filter(Boolean);

            await onSendPixMessage(lines.join("\n"));
            toast.success("Produto / PIX enviado no WhatsApp!");
        } catch (e: any) {
            toast.error(e.message || "Falha ao enviar produto");
        } finally {
            setSendingPix(false);
        }
    };

    return (
        <aside className="w-80 sm:w-96 shrink-0 border-l border-border/60 bg-background flex flex-col min-h-0">
            <div className="flex items-center justify-between border-b px-4 py-3 shrink-0">
                <div className="flex items-center gap-2 font-semibold text-sm">
                    <Briefcase className="h-4 w-4 text-primary" />
                    CRM & Atendimento
                </div>
                <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted">
                    <X className="h-4 w-4" />
                </button>
            </div>

            {loading ? (
                <div className="flex-1 flex items-center justify-center text-muted-foreground gap-2 text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando CRM...
                </div>
            ) : (
                <div className="flex-1 overflow-y-auto p-4 space-y-5 styled-scrollbar text-sm">
                    {/* 1. Negócio & Funil */}
                    <section className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Funil de Vendas
                            </span>
                            {deal && (
                                <Badge variant="outline" style={{ borderColor: deal.stage.color, color: deal.stage.color }}>
                                    {deal.stage.name}
                                </Badge>
                            )}
                        </div>

                        {!deal ? (
                            <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
                                <p className="text-xs text-muted-foreground">Nenhum negócio aberto para este contato.</p>
                                <input
                                    className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                    placeholder="Título do negócio"
                                    value={newDealTitle}
                                    onChange={(e) => setNewDealTitle(e.target.value)}
                                />
                                <div className="flex gap-2">
                                    <input
                                        className="w-28 rounded-md border bg-background px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                                        placeholder="R$ 0,00"
                                        value={valueReais}
                                        onChange={(e) => setValueReais(e.target.value)}
                                    />
                                    <Button size="sm" className="flex-1 h-8 text-xs" onClick={handleCreateDeal}>
                                        <Plus className="h-3.5 w-3.5 mr-1" /> Criar Negócio
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                                <p className="font-medium text-sm">{deal.title}</p>

                                {/* 1-clique etapa */}
                                <div className="space-y-1">
                                    <span className="text-[11px] text-muted-foreground">Mover etapa (1 clique):</span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {stages.map((s) => {
                                            const active = s.id === deal.stageId;
                                            return (
                                                <button
                                                    key={s.id}
                                                    type="button"
                                                    onClick={() => handleStageClick(s.id)}
                                                    className={cn(
                                                        "rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition",
                                                        active ? "text-white shadow-sm" : "bg-background text-muted-foreground hover:text-foreground"
                                                    )}
                                                    style={active ? { backgroundColor: s.color, borderColor: s.color } : undefined}
                                                >
                                                    {s.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Valor */}
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground shrink-0">Valor (R$):</span>
                                    <input
                                        className="w-24 rounded-md border bg-background px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-primary"
                                        value={valueReais}
                                        onChange={(e) => setValueReais(e.target.value)}
                                    />
                                    <Button size="sm" variant="outline" className="h-7 text-xs px-2" onClick={handleSaveValue}>
                                        Salvar
                                    </Button>
                                </div>

                                {/* Notas rápidas */}
                                <div className="space-y-2 border-t pt-2.5">
                                    <div className="flex items-center gap-1.5 text-xs font-medium">
                                        <StickyNote className="h-3.5 w-3.5 text-primary" />
                                        Notas ({deal.notes?.length || 0})
                                    </div>
                                    <form onSubmit={handleAddNote} className="flex gap-1.5">
                                        <input
                                            className="flex-1 rounded-md border bg-background px-2.5 py-1 text-xs outline-none focus:ring-1 focus:ring-primary"
                                            placeholder="Adicionar nota..."
                                            value={noteText}
                                            onChange={(e) => setNoteText(e.target.value)}
                                        />
                                        <Button type="submit" size="sm" className="h-7 px-2.5 text-xs" disabled={savingNote || !noteText.trim()}>
                                            {savingNote ? <Loader2 className="h-3 w-3 animate-spin" /> : "Add"}
                                        </Button>
                                    </form>
                                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                                        {(deal.notes || []).map((n) => (
                                            <div key={n.id} className="rounded bg-background border p-2 text-[11px]">
                                                <div className="flex justify-between text-muted-foreground mb-0.5">
                                                    <span className="font-medium text-foreground">{n.authorName || "Equipe"}</span>
                                                    <span>{new Date(n.createdAt).toLocaleDateString("pt-BR")}</span>
                                                </div>
                                                <p className="whitespace-pre-wrap">{n.content}</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}
                    </section>

                    {/* 2. Ticket & Pausa do Robô */}
                    <section className="space-y-2.5 border-t pt-4">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Atendimento & Robô
                        </span>

                        <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                            <div className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">Atendente Responsável</span>
                                <Select
                                    value={ticket?.assignedUserId || "UNASSIGNED"}
                                    onValueChange={(val) =>
                                        upsertTicket(
                                            { assignedUserId: val === "UNASSIGNED" ? null : val, status: val === "UNASSIGNED" ? "OPEN" : "IN_PROGRESS" },
                                            "Atendente atualizado"
                                        )
                                    }
                                >
                                    <SelectTrigger className="h-8 text-xs">
                                        <SelectValue placeholder="Selecionar atendente" />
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
                            </div>

                            <div className="space-y-1">
                                <span className="text-[11px] text-muted-foreground">Status do Ticket</span>
                                <Select
                                    value={ticket?.status || "OPEN"}
                                    onValueChange={(val) => upsertTicket({ status: val }, "Status atualizado")}
                                >
                                    <SelectTrigger className="h-8 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="OPEN">Aberto</SelectItem>
                                        <SelectItem value="IN_PROGRESS">Em Atendimento</SelectItem>
                                        <SelectItem value="WAITING_CUSTOMER">Aguardando Cliente</SelectItem>
                                        <SelectItem value="RESOLVED">Resolvido</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t">
                                <div className="flex items-center gap-2">
                                    <Bot className="h-4 w-4 text-amber-600" />
                                    <div>
                                        <p className="text-xs font-medium">Pausar Robô (60 min)</p>
                                        <p className="text-[10px] text-muted-foreground">
                                            {isBotPaused ? "Pausado para atendimento humano" : "Robô/IA ativo"}
                                        </p>
                                    </div>
                                </div>
                                <Switch
                                    checked={isBotPaused}
                                    onCheckedChange={(checked) => {
                                        const until = checked ? new Date(Date.now() + 60 * 60 * 1000).toISOString() : null;
                                        upsertTicket(
                                            { botPausedUntil: until },
                                            checked ? "Robô pausado por 60 min" : "Robô reativado"
                                        );
                                    }}
                                />
                            </div>
                        </div>
                    </section>

                    {/* 3. Enviar Produto / PIX */}
                    <section className="space-y-2.5 border-t pt-4">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <QrCode className="h-3.5 w-3.5 text-emerald-600" />
                            Enviar Produto / PIX
                        </span>

                        {products.length === 0 ? (
                            <p className="text-xs text-muted-foreground rounded-lg border border-dashed p-3">
                                Nenhum produto ativo. Cadastre em CRM &gt; Catálogo & PIX.
                            </p>
                        ) : (
                            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                                <Select value={selectedProductId} onValueChange={setSelectedProductId}>
                                    <SelectTrigger className="h-8 text-xs">
                                        <SelectValue placeholder="Escolha um produto" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {products.map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {p.name} — {(p.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="w-full h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                    disabled={sendingPix || !selectedProductId}
                                    onClick={handleSendProductPix}
                                >
                                    {sendingPix ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Send className="h-3.5 w-3.5 mr-1.5" />}
                                    Enviar Cobrança PIX no Chat
                                </Button>
                            </div>
                        )}
                    </section>
                </div>
            )}
        </aside>
    );
}
