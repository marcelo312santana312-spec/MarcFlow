"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Workflow, ChevronDown, Search, X, Pin } from "lucide-react";
import {
    LayoutDashboard,
    MessageSquare,
    Users,
    Settings,
    QrCode,
    ImageIcon,
    Webhook,
    CalendarClock,
    Bot,
    Bell,
    FileText,
    Code,
    Send,
    UserCheck,
    Megaphone,
    HardDrive,
    Activity,
    BookOpen,
    UserCircle,
    Tag,
    MessageCircleReply,
    Contact,
    UserPlus,
    DatabaseBackup,
    ShoppingBag,
    Sparkles,
    Kanban,
    CalendarDays,
    CreditCard,
    Instagram,
    Crown,
    Rocket,
    Cake,
    MessageSquareHeart,
    Palette,
    Headphones,
    ShieldCheck
} from "lucide-react";
import { useSidebar } from "./sidebar-context";
import { getSupportWhatsAppUrl } from "@/lib/support-config";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";

interface NavGroup {
    label: string;
    items: NavItem[];
}

interface NavItem {
    href: string;
    label: string;
    icon: React.ElementType;
    external?: boolean;
    superadminOnly?: boolean;
    allowedRoles?: string[];
}

export const navGroups: NavGroup[] = [
    {
        label: "Principal",
        items: [
            { href: "/dashboard", label: "Painel", icon: LayoutDashboard },
            { href: "/dashboard/chat", label: "Conversas", icon: MessageSquare },
            { href: "/dashboard/crm", label: "CRM & Funil", icon: Kanban },
            { href: "/dashboard/agenda", label: "Agenda", icon: CalendarDays },
            { href: "/dashboard/contacts", label: "Contatos", icon: UserCheck },
        ],
    },
    {
        label: "WhatsApp & Automação",
        items: [
            { href: "/dashboard/sessions", label: "Conexões WhatsApp", icon: QrCode, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/flows", label: "Fluxos de Conversa", icon: Workflow, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/autoreply", label: "Resposta Automática", icon: MessageCircleReply, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/bot-settings", label: "Configurações do Bot & IA", icon: Bot, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/broadcast", label: "Disparos em Massa", icon: Megaphone, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/scheduler", label: "Agendador", icon: CalendarClock, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/labels", label: "Etiquetas", icon: Tag, allowedRoles: ["OWNER", "SUPERADMIN"] },
        ],
    },
    {
        label: "Empresa & Suporte",
        items: [
            { href: "/dashboard/team", label: "Equipe & Atendentes", icon: Users, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/branding", label: "Identidade Visual", icon: Palette, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/plans", label: "Planos & Assinatura", icon: CreditCard, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/sessions/access", label: "Acesso às Sessões", icon: UserPlus, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/audit", label: "Auditoria & Lixeira", icon: ShieldCheck, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/help", label: "Central de Ajuda", icon: BookOpen },
            {
                href: getSupportWhatsAppUrl("Olá! Preciso de suporte no MarcFlow."),
                label: "Suporte WhatsApp",
                icon: Headphones,
                external: true,
            },
            { href: "/dashboard/changelog", label: "Novidades & Notas", icon: Sparkles },
            { href: "/dashboard/settings", label: "Configurações", icon: Settings, superadminOnly: true },
        ],
    },
    {
        label: "Recursos Extras",
        items: [
            { href: "/dashboard/ai-studio", label: "Estúdio IA", icon: Sparkles, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/groups", label: "Grupos", icon: Users, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/archive", label: "Exportar Conversas", icon: DatabaseBackup, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/media", label: "Gerenciador de Mídia", icon: HardDrive, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/profile", label: "Perfil do WhatsApp", icon: UserCircle, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/instagram", label: "Instagram (Posts & Stories)", icon: Instagram, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/autopilot", label: "Máquina de Vendas (Auto-Post)", icon: Rocket, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/celebrations", label: "Aniversários & Forms IA", icon: Cake, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/affiliates", label: "Links de Afiliados", icon: ShoppingBag, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/dashboard/webhooks", label: "Webhooks & API", icon: Webhook, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/docs", label: "Documentação da API", icon: FileText, allowedRoles: ["OWNER", "SUPERADMIN"] },
            { href: "/swagger", label: "Swagger UI", icon: Code, external: true, allowedRoles: ["OWNER", "SUPERADMIN"] },
        ],
    },
    {
        label: "Administração SaaS",
        items: [
            { href: "/dashboard/admin", label: "Gestão SaaS (Clientes)", icon: Crown, superadminOnly: true },
            { href: "/dashboard/feedback", label: "Dúvidas & Sugestões", icon: MessageSquareHeart, superadminOnly: true },
            { href: "/dashboard/users", label: "Usuários do Sistema", icon: Users, superadminOnly: true },
            { href: "/dashboard/system-monitor", label: "Monitor do Sistema", icon: Activity, superadminOnly: true },
            { href: "/dashboard/notifications", label: "Notificações", icon: Bell, superadminOnly: true },
        ],
    },
];

const PINNED_MENU_KEY = "marcflow_pinned_menu_items";
const PINNED_MENU_EVENT = "marcflow:pinned-menu-changed";

export function usePinnedMenu() {
    const [pinnedHrefs, setPinnedHrefs] = useState<string[]>([]);

    useEffect(() => {
        const read = () => {
            try {
                const raw = localStorage.getItem(PINNED_MENU_KEY);
                const parsed = raw ? JSON.parse(raw) : [];
                setPinnedHrefs(Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : []);
            } catch {
                setPinnedHrefs([]);
            }
        };
        read();
        window.addEventListener(PINNED_MENU_EVENT, read);
        window.addEventListener("storage", read);
        return () => {
            window.removeEventListener(PINNED_MENU_EVENT, read);
            window.removeEventListener("storage", read);
        };
    }, []);

    const togglePin = (href: string) => {
        setPinnedHrefs((prev) => {
            const exists = prev.includes(href);
            const next = exists ? prev.filter((h) => h !== href) : [...prev, href];
            try {
                localStorage.setItem(PINNED_MENU_KEY, JSON.stringify(next));
                window.dispatchEvent(new Event(PINNED_MENU_EVENT));
            } catch {}
            return next;
        });
    };

    return { pinnedHrefs, togglePin };
}

function normalizeMenuSearch(str: string): string {
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

export function SidebarNav() {
    const pathname = usePathname();
    const { data: session } = useSession();
    const { isCollapsed, toggleCollapse } = useSidebar();
    // @ts-ignore
    const userRole = session?.user?.role;

    const [menuSearch, setMenuSearch] = useState("");
    const searchInputRef = useRef<HTMLInputElement>(null);
    const pendingFocusRef = useRef(false);
    const { pinnedHrefs, togglePin } = usePinnedMenu();

    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({
        "Recursos Extras": true,
    });
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        if (!isCollapsed && pendingFocusRef.current) {
            pendingFocusRef.current = false;
            setTimeout(() => searchInputRef.current?.focus(), 60);
        }
    }, [isCollapsed]);

    const normalizedQuery = normalizeMenuSearch(menuSearch.trim());

    useEffect(() => {
        setMounted(true);
        try {
            const saved = localStorage.getItem("marcflow_collapsed_groups");
            if (saved) {
                setCollapsedGroups({ "Recursos Extras": true, ...JSON.parse(saved) });
            }
        } catch {}
    }, []);

    const toggleGroup = (label: string) => {
        setCollapsedGroups((prev) => {
            const next = { ...prev, [label]: !prev[label] };
            try {
                localStorage.setItem("marcflow_collapsed_groups", JSON.stringify(next));
            } catch {}
            return next;
        });
    };

    const nonPrincipalGroups = navGroups.filter((g) => g.label !== "Principal");
    const allCollapsed =
        nonPrincipalGroups.length > 0 &&
        nonPrincipalGroups.every((g) => Boolean(collapsedGroups[g.label]));

    const toggleAll = () => {
        const shouldCollapse = !allCollapsed;
        const next: Record<string, boolean> = {};
        nonPrincipalGroups.forEach((g) => {
            next[g.label] = shouldCollapse;
        });
        setCollapsedGroups(next);
        try {
            localStorage.setItem("marcflow_collapsed_groups", JSON.stringify(next));
        } catch {}
    };

    const isActive = (href: string) => {
        if (href === "/dashboard") return pathname === "/dashboard";
        return pathname.startsWith(href);
    };

    const allVisibleItemsMap = new Map<string, NavItem>();
    for (const group of navGroups) {
        for (const item of group.items) {
            if (item.superadminOnly && userRole !== "SUPERADMIN") continue;
            if (item.allowedRoles && (!userRole || !item.allowedRoles.includes(userRole))) continue;
            allVisibleItemsMap.set(item.href, item);
        }
    }

    const pinnedItems = pinnedHrefs
        .map((href) => allVisibleItemsMap.get(href))
        .filter((item): item is NavItem => {
            if (!item) return false;
            if (normalizedQuery) {
                return normalizeMenuSearch(item.label).includes(normalizedQuery);
            }
            return true;
        });

    return (
        <TooltipProvider delayDuration={0}>
            <nav className="flex-1 px-4 pb-4 overflow-y-auto overflow-x-hidden space-y-0.5 sidebar-scrollbar">
                {/* Lupa / Busca rápida no menu lateral */}
                {isCollapsed ? (
                    <div className="flex justify-center pt-1 pb-2 mb-1 border-b border-white/[0.05]">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    onClick={() => {
                                        pendingFocusRef.current = true;
                                        toggleCollapse();
                                    }}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#AEB8B4] hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                                    aria-label="Buscar menu"
                                >
                                    <Search size={18} />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={8}>
                                <p className="text-xs font-medium">Buscar menu</p>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                ) : (
                    <div className="pt-1 pb-2 mb-1 space-y-2 border-b border-white/[0.05]">
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-[#8A9591] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                ref={searchInputRef}
                                type="text"
                                value={menuSearch}
                                onChange={(e) => setMenuSearch(e.target.value)}
                                placeholder="Buscar menu..."
                                className="w-full h-8 pl-8 pr-7 rounded-lg bg-white/[0.06] border border-white/[0.08] text-xs text-white placeholder:text-[#7C8783] focus:outline-none focus:border-[#3BE38C]/50 focus:bg-white/[0.09] transition-colors"
                            />
                            {menuSearch && (
                                <button
                                    type="button"
                                    onClick={() => setMenuSearch("")}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A9591] hover:text-white cursor-pointer"
                                    aria-label="Limpar busca"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                        <div className="flex items-center justify-between px-1 text-[10px] text-[#7C8783] uppercase tracking-wider">
                            <span>Opções</span>
                            <button
                                type="button"
                                onClick={toggleAll}
                                className="text-[10px] text-[#8E9894] hover:text-white transition-colors px-2 py-0.5 rounded hover:bg-white/[0.06] flex items-center gap-1 cursor-pointer"
                                title={allCollapsed ? "Expandir todos os grupos" : "Recolher todos os grupos"}
                            >
                                {allCollapsed ? "Expandir tudo" : "Recolher tudo"}
                            </button>
                        </div>
                    </div>
                )}

                {pinnedItems.length > 0 && (
                    <div className="mb-2 pb-2 border-b border-white/[0.06]">
                        {!isCollapsed && (
                            <div className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#3BE38C]">
                                <Pin size={11} className="fill-current" />
                                <span>Fixados</span>
                            </div>
                        )}
                        <div className="space-y-0.5">
                            {pinnedItems.map((item) => (
                                <NavLink
                                    key={`pinned-${item.href}`}
                                    item={item}
                                    active={isActive(item.href)}
                                    isCollapsed={isCollapsed}
                                    isPinned={true}
                                    onTogglePin={togglePin}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {navGroups.map((group) => {
                    const visibleItems = group.items.filter((item) => {
                        if (item.superadminOnly && userRole !== "SUPERADMIN") return false;
                        if (item.allowedRoles && (!userRole || !item.allowedRoles.includes(userRole))) return false;
                        if (normalizedQuery) {
                            const matchLabel = normalizeMenuSearch(item.label).includes(normalizedQuery);
                            const matchGroup = normalizeMenuSearch(group.label).includes(normalizedQuery);
                            if (!matchLabel && !matchGroup) return false;
                        }
                        return true;
                    });
                    if (visibleItems.length === 0) return null;

                    // Grupo "Principal" doesn't show a collapsible header
                    if (group.label === "Principal") {
                        return (
                            <div key={group.label} className="mb-1">
                                {visibleItems.map((item) => (
                                    <NavLink
                                        key={item.href}
                                        item={item}
                                        active={isActive(item.href)}
                                        isCollapsed={isCollapsed}
                                        isPinned={pinnedHrefs.includes(item.href)}
                                        onTogglePin={togglePin}
                                    />
                                ))}
                            </div>
                        );
                    }

                    const isGroupActive = visibleItems.some((item) => isActive(item.href));
                    // Permite recolher se o usuário escolheu fechar. Quando há busca ativa, expande automaticamente.
                    const isGroupCollapsed = normalizedQuery ? false : (mounted && Boolean(collapsedGroups[group.label]));

                    return (
                        <div key={group.label} className="mb-1">
                            {/* Group header — clicável para recolher/expandir */}
                            {!isCollapsed && (
                                <button
                                    type="button"
                                    onClick={() => toggleGroup(group.label)}
                                    className="w-full flex items-center justify-between px-3 py-2 mt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A9591] hover:text-white hover:bg-white/[0.04] rounded-md transition-all group cursor-pointer"
                                    title={isGroupCollapsed ? `Expandir ${group.label}` : `Recolher ${group.label}`}
                                >
                                    <span className="flex items-center gap-1.5 truncate">
                                        {group.label}
                                        {isGroupActive && (
                                            <span className="h-1.5 w-1.5 rounded-full bg-[#3BE38C]" title="Página ativa neste grupo" />
                                        )}
                                    </span>
                                    <ChevronDown
                                        size={14}
                                        className={`transition-transform duration-200 text-[#7C8783] group-hover:text-white ${
                                            isGroupCollapsed ? "-rotate-90" : "rotate-0"
                                        }`}
                                    />
                                </button>
                            )}

                            {/* Collapsed sidebar: show a thin divider between groups */}
                            {isCollapsed && (
                                <div className="mx-3 my-3 border-t border-white/[0.07]" />
                            )}

                            {/* Se não estiver recolhido (ou se a sidebar inteira estiver colapsada em ícones) */}
                            {(!isGroupCollapsed || isCollapsed) && (
                                <div className="space-y-0.5 mt-0.5 animate-in fade-in duration-150">
                                    {visibleItems.map((item) => (
                                        <NavLink
                                            key={item.href}
                                            item={item}
                                            active={isActive(item.href)}
                                            isCollapsed={isCollapsed}
                                            isPinned={pinnedHrefs.includes(item.href)}
                                            onTogglePin={togglePin}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </nav>
        </TooltipProvider>
    );
}

function NavLink({
    item,
    active,
    isCollapsed,
    isPinned,
    onTogglePin,
}: {
    item: NavItem;
    active: boolean;
    isCollapsed: boolean;
    isPinned: boolean;
    onTogglePin: (href: string) => void;
}) {
    const Icon = item.icon;

    const linkContent = (
        <div className="group/nav relative flex items-center">
            <Link
                href={item.href}
                target={item.external ? "_blank" : undefined}
                className={`
                    flex-1 min-w-0 flex items-center rounded-lg text-[15px]
                    transition-all duration-200 group relative
                    ${isCollapsed ? "justify-center px-2 py-2.5" : "gap-4 pl-4 pr-9 py-2.5"}
                    ${active
                        ? "bg-[#14452E] text-white font-medium"
                        : "text-[#C9D1CE] hover:bg-white/[0.06] hover:text-white"
                    }
                `}
            >
                <Icon
                    size={isCollapsed ? 21 : 20}
                    strokeWidth={1.6}
                    className={`flex-shrink-0 transition-colors duration-200 ${active ? "text-[#3BE38C]" : "text-[#AEB8B4] group-hover:text-white"}`}
                />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
            </Link>
            {!isCollapsed && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onTogglePin(item.href);
                    }}
                    title={isPinned ? "Desfixar do topo do menu" : "Fixar no topo do menu"}
                    aria-label={isPinned ? `Desfixar ${item.label}` : `Fixar ${item.label}`}
                    className={`absolute right-2 p-1 rounded-md transition-all cursor-pointer ${
                        isPinned
                            ? "text-[#3BE38C] opacity-90 hover:bg-white/10"
                            : "text-[#7C8783] opacity-0 group-hover/nav:opacity-100 hover:text-white hover:bg-white/10"
                    }`}
                >
                    <Pin size={13} className={isPinned ? "fill-current" : ""} />
                </button>
            )}
        </div>
    );

    if (isCollapsed) {
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    {linkContent}
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={8}>
                    <p className="text-xs font-medium">{item.label}</p>
                </TooltipContent>
            </Tooltip>
        );
    }

    return linkContent;
}
