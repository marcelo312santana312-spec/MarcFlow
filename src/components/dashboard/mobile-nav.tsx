"use client";

import { MarcFlowLogo } from "@/components/brand/marcflow-logo";

import { useState } from "react";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Workflow, Menu, ChevronDown } from "lucide-react";
import Link from "next/link";
import {
    LayoutDashboard,
    MessageSquare,
    Users,
    Settings,
    LogOut,
    QrCode,
    ImageIcon,
    Webhook,
    CalendarClock,
    Bot,
    Bell,
    FileText,
    Code,
    UserCheck,
    Megaphone,
    HardDrive,
    Activity,
    UserCircle,
    Tag,
    MessageCircleReply,
    UserPlus,
    DatabaseBackup,
    ShoppingBag,
    Sparkles,
    Instagram,
    Crown,
    Rocket,
    Cake,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import pkg from "../../../package.json";

interface NavGroup {
    label: string;
    items: { href: string; label: string; icon: React.ElementType; external?: boolean; superadminOnly?: boolean }[];
}

// Keep in sync with sidebar-nav.tsx
const navGroups: NavGroup[] = [
    {
        label: "Principal",
        items: [
            { href: "/dashboard", label: "Painel", icon: LayoutDashboard },
            { href: "/dashboard/sessions", label: "Sessões / QR", icon: QrCode },
        ],
    },
    {
        label: "Mensagens",
        items: [
            { href: "/dashboard/chat", label: "Conversas", icon: MessageSquare },
            { href: "/dashboard/instagram", label: "Instagram (Posts & Stories)", icon: Instagram },
            { href: "/dashboard/autopilot", label: "Máquina de Vendas (Auto-Post)", icon: Rocket },
            { href: "/dashboard/celebrations", label: "Aniversários & Forms IA", icon: Cake },
            { href: "/dashboard/broadcast", label: "Transmissão", icon: Megaphone },
            { href: "/dashboard/sticker", label: "Criador de figurinhas", icon: ImageIcon },
            { href: "/dashboard/archive", label: "Exportar conversas", icon: DatabaseBackup },
        ],
    },
    {
        label: "Contatos",
        items: [
            { href: "/dashboard/contacts", label: "Contatos", icon: UserCheck },
            { href: "/dashboard/groups", label: "Grupos", icon: Users },
            { href: "/dashboard/labels", label: "Etiquetas", icon: Tag },
        ],
    },
    {
        label: "Automação",
        items: [
            { href: "/dashboard/ai-studio", label: "Estúdio IA (Flow)", icon: Sparkles },
            { href: "/dashboard/flows", label: "Fluxos de conversa", icon: Workflow },
            { href: "/dashboard/bot-settings", label: "Configurações do bot", icon: Bot },
            { href: "/dashboard/autoreply", label: "Resposta automática", icon: MessageCircleReply },
            { href: "/dashboard/affiliates", label: "Links de afiliados", icon: ShoppingBag },
            { href: "/dashboard/profile", label: "Perfil do bot", icon: UserCircle },
            { href: "/dashboard/scheduler", label: "Agendador", icon: CalendarClock },
            { href: "/dashboard/webhooks", label: "Webhooks & API", icon: Webhook },
        ],
    },
    {
        label: "Desenvolvedor",
        items: [
            { href: "/docs", label: "Documentação da API", icon: FileText },
            { href: "/swagger", label: "Swagger UI", icon: Code, external: true },
        ],
    },
    {
        label: "Administração",
        items: [
            { href: "/dashboard/admin", label: "Gestão SaaS (Clientes)", icon: Crown, superadminOnly: true },
            { href: "/dashboard/media", label: "Gerenciador de Mídia", icon: HardDrive },
            { href: "/dashboard/sessions/access", label: "Acesso às sessões", icon: UserPlus },
            { href: "/dashboard/users", label: "Usuários", icon: Users },
            { href: "/dashboard/settings", label: "Configurações", icon: Settings, superadminOnly: true },
            { href: "/dashboard/system-monitor", label: "Monitor do sistema", icon: Activity, superadminOnly: true },
            { href: "/dashboard/notifications", label: "Notificações", icon: Bell, superadminOnly: true },
        ],
    },
];

export function MobileNav({ appName = "MarcFlow", logoUrl }: { appName?: string; logoUrl?: string | null }) {
    const [open, setOpen] = useState(false);
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
    const pathname = usePathname();
    const { data: session } = useSession();
    // @ts-ignore
    const userRole = session?.user?.role;

    const toggleGroup = (label: string) => {
        setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
    };

    const isActive = (href: string) => {
        if (href === "/dashboard") return pathname === "/dashboard";
        return pathname.startsWith(href);
    };

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden">
                    <Menu className="h-5 w-5" />
                </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[85vw] sm:w-[320px] p-0 flex flex-col">
                <SheetHeader className="flex-row items-center gap-3 px-5 py-4 text-left border-b border-slate-100">
                    {logoUrl ? (
                        <img
                            src={logoUrl}
                            alt={appName}
                            className="h-10 w-10 shrink-0 rounded-lg object-contain bg-slate-100 p-1"
                        />
                    ) : (
                        <MarcFlowLogo className="h-10 w-10 shrink-0" />
                    )}
                    <div>
                        <SheetTitle className="text-xl font-bold text-slate-800">{appName}</SheetTitle>
                        <SheetDescription className="sr-only">Menu de navegação</SheetDescription>
                    </div>
                </SheetHeader>

                <nav className="flex-1 px-3 py-3 overflow-y-auto space-y-1">
                    {navGroups.map((group) => {
                        const visibleItems = group.items.filter(
                            (item) => !item.superadminOnly || userRole === "SUPERADMIN"
                        );
                        if (visibleItems.length === 0) return null;

                        const isGroupCollapsed = Boolean(collapsedGroups[group.label]);

                        return (
                            <div key={group.label} className="mb-1">
                                {group.label !== "Principal" && (
                                    <button
                                        type="button"
                                        onClick={() => toggleGroup(group.label)}
                                        className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 rounded transition-colors"
                                    >
                                        <span>{group.label}</span>
                                        <ChevronDown
                                            size={14}
                                            className={`transition-transform duration-200 ${
                                                isGroupCollapsed ? "-rotate-90" : "rotate-0"
                                            }`}
                                        />
                                    </button>
                                )}
                                {!isGroupCollapsed && (
                                    <div className="space-y-0.5">
                                        {visibleItems.map(({ href, label, icon: Icon, external }) => (
                                            <Link
                                                key={href}
                                                href={href}
                                                target={external ? "_blank" : undefined}
                                                onClick={() => setOpen(false)}
                                                className={`
                                                    flex items-center rounded-lg text-sm font-medium
                                                    transition-all duration-200 group relative
                                                    gap-3 px-3 py-2
                                                    ${isActive(href)
                                                        ? "text-primary bg-primary/10 shadow-sm"
                                                        : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                                                    }
                                                `}
                                            >
                                                {isActive(href) && (
                                                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 bg-primary rounded-r-full" />
                                                )}
                                                <Icon
                                                    size={17}
                                                    className={`flex-shrink-0 transition-colors duration-200 ${isActive(href) ? "text-primary" : "text-muted-foreground/70 group-hover:text-foreground"}`}
                                                />
                                                <span className="truncate">{label}</span>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>

                <div className="p-4 border-t border-slate-100 bg-slate-50/50">
                    <div className="flex items-center gap-3 mb-3">
                        <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-semibold text-slate-600">
                            {session?.user?.name?.charAt(0)?.toUpperCase() || "U"}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-slate-700 truncate">{session?.user?.name || "Usuário"}</p>
                            <p className="text-[11px] text-slate-400 truncate">{session?.user?.email}</p>
                        </div>
                    </div>
                    <Button
                        variant="outline"
                        size="sm"
                        className="w-full flex items-center justify-center gap-2 text-xs h-8"
                        onClick={async () => {
                            setOpen(false);
                            await signOut({ callbackUrl: "/auth/login" });
                        }}
                    >
                        <LogOut size={14} /> Sair
                    </Button>
                    <p className="text-[10px] text-slate-300 text-center mt-2 font-mono">v{pkg.version}</p>
                </div>
            </SheetContent>
        </Sheet>
    );
}
