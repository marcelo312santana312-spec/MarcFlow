import { auth } from "@/lib/auth";
import { Navbar } from "@/components/dashboard/navbar";
import { SessionProvider } from "@/components/dashboard/session-provider";
import { SidebarProvider } from "@/components/dashboard/sidebar-context";
import { SidebarShell } from "@/components/dashboard/sidebar-shell";
import { UpdateChecker } from "@/components/dashboard/update-checker";
import { RegistrationWarning } from "@/components/dashboard/registration-warning";
import { FeedbackWidget } from "@/components/dashboard/feedback-widget";
import { SessionSyncBanner } from "@/components/dashboard/session-sync-banner";
import { BrandThemeSync } from "@/components/dashboard/brand-theme-sync";
import { getWorkspaceBranding } from "@/lib/branding";
import { prisma } from "@/lib/prisma";
import { Toaster } from "sonner";
import pkg from "../../../package.json";


export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await auth();
    // @ts-ignore
    const systemConfig = await prisma.systemConfig.findUnique({ where: { id: "default" } });
    const defaultAppName = systemConfig?.appName || "MarcFlow";
    const registrationEnabled = systemConfig?.enableRegistration ?? true;
    const branding = await getWorkspaceBranding(session?.user?.id, defaultAppName);
    const appName = branding.effectiveAppName;

    return (
        <SessionProvider>
            <SidebarProvider>
                <BrandThemeSync
                    primaryColor={branding.brandPrimaryColor}
                    primaryForeground={branding.primaryForeground}
                />
                {session?.user?.role === "SUPERADMIN" && <UpdateChecker />}
                <RegistrationWarning
                    role={session?.user?.role as string}
                    registrationEnabled={registrationEnabled}
                />
                <div className="flex h-screen bg-background relative overflow-hidden" suppressHydrationWarning={true}>
                    {/* Sidebar */}
                    <SidebarShell
                        appName={appName}
                        logoUrl={branding.brandLogoUrl}
                        sidebarColor={branding.brandSidebarColor}
                        userName={session?.user?.name}
                        userEmail={session?.user?.email}
                        userRole={session?.user?.role as string | undefined}
                        version={pkg.version}
                    />

                    {/* Main Content */}
                    <div className="flex-1 flex flex-col overflow-hidden min-w-0 relative z-10" suppressHydrationWarning={true}>
                        <Navbar appName={appName} logoUrl={branding.brandLogoUrl} />
                        <SessionSyncBanner />
                        <main className="flex-1 overflow-auto p-3 sm:p-4 lg:p-6 styled-scrollbar">
                            {children}
                        </main>
                    </div>
                    <Toaster />
                    <FeedbackWidget />
                </div>
            </SidebarProvider>
        </SessionProvider>
    );
}
