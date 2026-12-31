"use client";

import { MarcFlowLogo } from "@/components/brand/marcflow-logo";

import { useState } from "react";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu, ChevronDown, LogOut, Search, X, Pin } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { navGroups, usePinnedMenu } from "./sidebar-nav";
import pkg from "../../../package.json";

function normalizeMenuSearch(str: string): string {
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

export function MobileNav({ appName = "MarcFlow", logoUrl }: { appName?: string; logoUrl?: string | null }) {
    const [open, setOpen] = useState(false);
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
    const [menuSearch, setMenuSearch] = useState("");
    const { pinnedHrefs, togglePin } = usePinnedMenu();
    const pathname = usePathname();
    const { data: session } = useSession();
    // @ts-ignore
    const userRole = session?.user?.role;

    const normalizedQuery = normalizeMenuSearch(menuSearch.trim());

    const toggleGroup = (label: string) => {
        setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
    };

    const isActive = (href: string) => {
        if (href === "/dashboard") return pathname === "/dashboard";
        if (href.startsWith("http")) return false;
        return pathname.startsWith(href);
    };

    const allVisibleMap = new Map<string, (typeof navGroups)[number]["items"][number]>();
    for (const group of navGroups) {
        for (const item of group.items) {
            if (item.superadminOnly && userRole !== "SUPERADMIN") continue;
            if (item.allowedRoles && (!userRole || !item.allowedRoles.includes(userRole))) continue;
            allVisibleMap.set(item.href, item);
        }
    }
    const pinnedItems = pinnedHrefs
        .map((href) => allVisibleMap.get(href))
        .filter((item): item is NonNullable<typeof item> => {
            if (!item) return false;
            if (normalizedQuery) {
                return normalizeMenuSearch(item.label).includes(normalizedQuery);
            }
            return true;
        });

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

                <div className="px-3 pt-3 pb-1">
                    <div className="relative">
                        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={menuSearch}
                            onChange={(e) => setMenuSearch(e.target.value)}
                            placeholder="Buscar menu..."
                            className="w-full h-9 pl-9 pr-8 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                        {menuSearch && (
                            <button
                                type="button"
                                onClick={() => setMenuSearch("")}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label="Limpar busca"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                <nav className="flex-1 px-3 py-2 overflow-y-auto space-y-1">
                    {pinnedItems.length > 0 && (
                        <div className="mb-2 pb-2 border-b border-slate-100">
                            <div className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-600">
                                <Pin size={12} className="fill-current" />
                                <span>Fixados</span>
                            </div>
                            <div className="space-y-0.5">
                                {pinnedItems.map(({ href, label, icon: Icon, external }) => (
                                    <div key={`m-pinned-${href}`} className="relative flex items-center">
                                        <Link
                                            href={href}
                                            target={external ? "_blank" : undefined}
                                            rel={external ? "noopener noreferrer" : undefined}
                                            onClick={() => setOpen(false)}
                                            className={`
                                                flex-1 min-w-0 flex items-center rounded-lg text-sm font-medium
                                                transition-all duration-200 group relative
                                                gap-3 pl-3 pr-9 py-2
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
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                togglePin(href);
                                            }}
                                            aria-label={`Desfixar ${label}`}
                                            className="absolute right-2 p-1.5 rounded-md text-emerald-600 hover:bg-slate-100"
                                        >
                                            <Pin size={13} className="fill-current" />
                                        </button>
                                    </div>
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

                        const isGroupCollapsed = normalizedQuery ? false : Boolean(collapsedGroups[group.label]);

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
                                        {visibleItems.map(({ href, label, icon: Icon, external }) => {
                                            const pinned = pinnedHrefs.includes(href);
                                            return (
                                                <div key={href} className="relative flex items-center">
                                                    <Link
                                                        href={href}
                                                        target={external ? "_blank" : undefined}
                                                        rel={external ? "noopener noreferrer" : undefined}
                                                        onClick={() => setOpen(false)}
                                                        className={`
                                                            flex-1 min-w-0 flex items-center rounded-lg text-sm font-medium
                                                            transition-all duration-200 group relative
                                                            gap-3 pl-3 pr-9 py-2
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
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            togglePin(href);
                                                        }}
                                                        aria-label={pinned ? `Desfixar ${label}` : `Fixar ${label}`}
                                                        className={`absolute right-2 p-1.5 rounded-md transition-colors ${
                                                            pinned
                                                                ? "text-emerald-600"
                                                                : "text-slate-300 hover:text-slate-600"
                                                        }`}
                                                    >
                                                        <Pin size={13} className={pinned ? "fill-current" : ""} />
                                                    </button>
                                                </div>
                                            );
                                        })}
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
