import { NextRequest, NextResponse } from "next/server";
import { recordShortLinkClick } from "@/modules/affiliate/click-tracker";

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ code: string }> }
) {
    try {
        const { code } = await context.params;
        const cleanCode = String(code || "").trim();
        if (!cleanCode || cleanCode.length > 32) {
            return NextResponse.json({ error: "Link inválido" }, { status: 404 });
        }

        const ua = request.headers.get("user-agent") || "";
        const targetUrl = await recordShortLinkClick(cleanCode, ua);
        if (!targetUrl) {
            return NextResponse.json({ error: "Oferta não encontrada ou expirada" }, { status: 404 });
        }

        const res = NextResponse.redirect(targetUrl, { status: 302 });
        res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
        return res;
    } catch {
        return NextResponse.json({ error: "Erro ao redirecionar oferta" }, { status: 500 });
    }
}
