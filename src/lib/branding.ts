import path from "path";
import { prisma } from "@/lib/prisma";

export const BRANDING_LOGO_DIR = path.join(process.cwd(), "data", "branding");

export interface WorkspaceBranding {
    ownerId: string;
    brandName: string | null;
    brandLogoUrl: string | null;
    brandPrimaryColor: string | null;
    brandSidebarColor: string | null;
    effectiveAppName: string;
    primaryForeground: string | null;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(val: unknown): val is string {
    return typeof val === "string" && HEX_COLOR_RE.test(val.trim());
}

export function normalizeHexColor(val: unknown): string | null {
    if (val === null || val === undefined || val === "") return null;
    const s = String(val).trim();
    if (!HEX_COLOR_RE.test(s)) return null;
    return s.toUpperCase();
}

/**
 * Returns crisp white or dark slate foreground color based on relative luminance of a #RRGGBB color.
 */
export function getContrastForeground(hex: string | null): string | null {
    if (!hex || !HEX_COLOR_RE.test(hex)) return null;
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    return luminance > 0.45 ? "#0F172A" : "#FFFFFF";
}

export async function resolveBrandingOwnerId(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, ownerId: true },
    });
    if (!user) return userId;
    return user.role === "STAFF" && user.ownerId ? user.ownerId : user.id;
}

export async function getWorkspaceBranding(
    userId: string | undefined,
    fallbackAppName = "MarcFlow"
): Promise<WorkspaceBranding> {
    if (!userId) {
        return {
            ownerId: "",
            brandName: null,
            brandLogoUrl: null,
            brandPrimaryColor: null,
            brandSidebarColor: null,
            effectiveAppName: fallbackAppName,
            primaryForeground: null,
        };
    }

    const ownerId = await resolveBrandingOwnerId(userId);
    const owner = await prisma.user.findUnique({
        where: { id: ownerId },
        select: {
            brandName: true,
            brandLogoUrl: true,
            brandPrimaryColor: true,
            brandSidebarColor: true,
        },
    });

    const primary = normalizeHexColor(owner?.brandPrimaryColor);
    const sidebar = normalizeHexColor(owner?.brandSidebarColor);
    const brandName = owner?.brandName?.trim() || null;

    return {
        ownerId,
        brandName,
        brandLogoUrl: owner?.brandLogoUrl || null,
        brandPrimaryColor: primary,
        brandSidebarColor: sidebar,
        effectiveAppName: brandName || fallbackAppName,
        primaryForeground: getContrastForeground(primary),
    };
}
