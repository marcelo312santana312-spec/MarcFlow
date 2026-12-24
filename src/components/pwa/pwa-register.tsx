"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaRegister() {
    const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const [dismissed, setDismissed] = useState(true);

    useEffect(() => {
        if (typeof window === "undefined") return;

        // Register Service Worker
        if ("serviceWorker" in navigator) {
            navigator.serviceWorker.register("/sw.js").catch(() => undefined);
        }

        // Check if already installed or user dismissed recently
        const isStandalone =
            window.matchMedia?.("(display-mode: standalone)").matches ||
            (window.navigator as any).standalone === true;
        if (isStandalone) return;

        try {
            const dismissedAt = Number(localStorage.getItem("marcflow_pwa_dismissed") || "0");
            if (Date.now() - dismissedAt < 7 * 24 * 3600_000) return;
        } catch {}

        const onBeforeInstall = (e: Event) => {
            e.preventDefault();
            setDeferredPrompt(e as BeforeInstallPromptEvent);
            setDismissed(false);
        };

        window.addEventListener("beforeinstallprompt", onBeforeInstall);
        return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    }, []);

    if (dismissed || !deferredPrompt) return null;

    const handleInstall = async () => {
        try {
            await deferredPrompt.prompt();
            await deferredPrompt.userChoice;
        } catch {
            // ignore
        } finally {
            setDeferredPrompt(null);
            setDismissed(true);
        }
    };

    const handleDismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem("marcflow_pwa_dismissed", String(Date.now()));
        } catch {}
    };

    return (
        <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-2xl border border-emerald-500/40 bg-card/95 p-3 shadow-xl backdrop-blur-md md:left-auto md:right-5 md:w-80">
            <div className="flex items-center gap-3">
                <img src="/marcflow-logo.png" alt="MarcFlow" className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground">Instalar MarcFlow no celular</p>
                    <p className="text-[11px] text-muted-foreground">Acesso rápido em tela cheia direto da tela inicial.</p>
                </div>
                <button
                    type="button"
                    onClick={handleDismiss}
                    className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                    title="Fechar"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>
            <div className="mt-2.5 flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={handleDismiss}>
                    Agora não
                </Button>
                <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={handleInstall}
                >
                    <Download className="h-3.5 w-3.5" />
                    Instalar App
                </Button>
            </div>
        </div>
    );
}
