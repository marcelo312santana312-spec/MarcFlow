"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import SwaggerUI from "swagger-ui-react";
import "swagger-ui-react/swagger-ui.css";
import { ShieldAlert, Loader2 } from "lucide-react";
import { MarcFlowLogo } from "@/components/brand/marcflow-logo";

export default function ApiDocsPage() {
    const { data: session, status } = useSession();
    // @ts-ignore
    const isSuperAdmin = session?.user?.role === "SUPERADMIN";

    useEffect(() => {
        const originalWarn = console.warn;
        console.warn = (...args) => {
            if (
                typeof args[0] === "string" &&
                args[0].includes("UNSAFE_componentWillReceiveProps") &&
                args[0].includes("ModelCollapse")
            ) {
                return;
            }
            originalWarn(...args);
        };
        return () => {
            console.warn = originalWarn;
        };
    }, []);

    if (status === "loading") {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Verificando permissões...
            </div>
        );
    }

    if (!isSuperAdmin) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
                <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center space-y-4 shadow-2xl">
                    <div className="flex justify-center">
                        <MarcFlowLogo className="h-12 w-12" />
                    </div>
                    <ShieldAlert className="h-10 w-10 text-rose-400 mx-auto" />
                    <h1 className="text-xl font-bold">Acesso restrito ao Administrador</h1>
                    <p className="text-sm text-slate-400">
                        A documentação interativa da API (Swagger) exige autenticação como SuperAdmin no painel.
                    </p>
                    <div className="pt-2 flex justify-center gap-3">
                        <Link
                            href="/auth/login?callbackUrl=/swagger"
                            className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors"
                        >
                            Fazer Login
                        </Link>
                        <Link
                            href="/dashboard"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                        >
                            Voltar ao Painel
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-white">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-4 shadow-lg">
                <div className="container mx-auto flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-bold">Documentação da API do MarcFlow</h1>
                        <p className="text-blue-100 text-sm mt-1">
                            Documentação interativa da API do MarcFlow
                        </p>
                    </div>
                    <Link
                        href="/dashboard"
                        className="bg-white/20 hover:bg-white/30 px-4 py-2 rounded-lg transition-colors text-sm font-medium"
                    >
                        Voltar ao Painel
                    </Link>
                </div>
            </div>

            <div className="container mx-auto py-6">
                <SwaggerUI url="/api/docs" />
            </div>
        </div>
    );
}
