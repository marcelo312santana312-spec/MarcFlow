"use client";

import { useEffect } from "react";

interface BrandThemeSyncProps {
    primaryColor?: string | null;
    primaryForeground?: string | null;
}

export function applyBrandThemeVars(
    primaryColor?: string | null,
    primaryForeground?: string | null
) {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (primaryColor) {
        root.style.setProperty("--primary", primaryColor);
        root.style.setProperty("--ring", primaryColor);
        root.style.setProperty("--sidebar-primary", primaryColor);
    } else {
        root.style.removeProperty("--primary");
        root.style.removeProperty("--ring");
        root.style.removeProperty("--sidebar-primary");
    }

    if (primaryForeground) {
        root.style.setProperty("--primary-foreground", primaryForeground);
        root.style.setProperty("--sidebar-primary-foreground", primaryForeground);
    } else {
        root.style.removeProperty("--primary-foreground");
        root.style.removeProperty("--sidebar-primary-foreground");
    }
}

export function BrandThemeSync({ primaryColor, primaryForeground }: BrandThemeSyncProps) {
    useEffect(() => {
        applyBrandThemeVars(primaryColor, primaryForeground);
        return () => {
            applyBrandThemeVars(null, null);
        };
    }, [primaryColor, primaryForeground]);

    return null;
}
