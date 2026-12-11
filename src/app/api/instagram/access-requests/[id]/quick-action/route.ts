import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
    decideInstagramAccessRequest,
    verifyInstagramApprovalToken,
} from "@/modules/instagram/whatsapp-approval";

export const dynamic = "force-dynamic";

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderHtmlPage(params: {
    title: string;
    subtitle: string;
    badgeText: string;
    badgeTone: "green" | "red" | "amber" | "slate";
    formActionUrl?: string;
    confirmLabel?: string;
    confirmTone?: "green" | "red";
}): NextResponse {
    const toneColors = {
        green: { bg: "#ecfdf5", fg: "#047857", border: "#a7f3d0", btn: "#059669" },
        red: { bg: "#fef2f2", fg: "#b91c1c", border: "#fecaca", btn: "#dc2626" },
        amber: { bg: "#fffbeb", fg: "#b45309", border: "#fde68a", btn: "#d97706" },
        slate: { bg: "#f8fafc", fg: "#334155", border: "#cbd5e1", btn: "#334155" },
    }[params.badgeTone];

    const btnColor = params.confirmTone === "red" ? "#dc2626" : "#059669";

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)} — MarcFlow</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; }
    .card { width: 100%; max-width: 420px; background: #1e293b; border: 1px solid #334155; border-radius: 18px; padding: 28px 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.35); text-align: center; }
    .badge { display: inline-block; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: ${toneColors.bg}; color: ${toneColors.fg}; border: 1px solid ${toneColors.border}; margin-bottom: 16px; }
    h1 { margin: 0 0 10px; font-size: 21px; line-height: 1.3; }
    p { margin: 0 0 22px; font-size: 14px; line-height: 1.55; color: #cbd5e1; }
    button, .link-btn { display: block; width: 100%; border: 0; border-radius: 12px; padding: 14px 18px; font-size: 15px; font-weight: 700; cursor: pointer; text-decoration: none; box-sizing: border-box; }
    .primary { background: ${btnColor}; color: #ffffff; margin-bottom: 10px; }
    .secondary { background: transparent; border: 1px solid #475569; color: #cbd5e1; font-size: 13px; padding: 11px 16px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">${escapeHtml(params.badgeText)}</span>
    <h1>${escapeHtml(params.title)}</h1>
    <p>${escapeHtml(params.subtitle)}</p>
    ${
        params.formActionUrl && params.confirmLabel
            ? `<form method="POST" action="${escapeHtml(params.formActionUrl)}">
                 <button type="submit" class="primary">${escapeHtml(params.confirmLabel)}</button>
               </form>`
            : ""
    }
    <a href="/dashboard/admin?tab=instagram" class="link-btn secondary">Abrir Painel Administrativo</a>
  </div>
</body>
</html>`;

    return new NextResponse(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
    });
}

/**
 * GET: Exibe página segura de confirmação em 1 toque (impede que o robô de preview de link do WhatsApp aprove sozinho).
 */
export async function GET(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const { id } = await context.params;
    const actionParam = request.nextUrl.searchParams.get("action");
    const token = request.nextUrl.searchParams.get("token") || "";

    if (actionParam !== "approve" && actionParam !== "reject") {
        return renderHtmlPage({
            title: "Ação inválida",
            subtitle: "O link utilizado está incompleto.",
            badgeText: "Erro",
            badgeTone: "red",
        });
    }

    const check = verifyInstagramApprovalToken({
        token,
        requestId: id,
        action: actionParam,
    });
    if (!check.valid) {
        return renderHtmlPage({
            title: "Link inválido ou expirado",
            subtitle: check.reason || "Não foi possível validar a assinatura deste link.",
            badgeText: "Segurança",
            badgeTone: "amber",
        });
    }

    const reqItem = await prisma.instagramAccessRequest.findUnique({
        where: { id },
        include: { user: { select: { name: true, email: true } } },
    });

    if (!reqItem) {
        return renderHtmlPage({
            title: "Solicitação não encontrada",
            subtitle: "Este pedido já foi removido do sistema.",
            badgeText: "Não encontrado",
            badgeTone: "slate",
        });
    }

    const requester = reqItem.user?.name
        ? `${reqItem.user.name} (${reqItem.user.email})`
        : reqItem.user?.email || "Usuário";

    if (reqItem.status !== "PENDING") {
        const statusLabel =
            reqItem.status === "APPROVED"
                ? "Já aprovada"
                : reqItem.status === "COMPLETED"
                ? "Já conectada"
                : "Já recusada";
        return renderHtmlPage({
            title: `@${reqItem.igUsername}`,
            subtitle: `Esta solicitação de ${requester} já está com status "${statusLabel}".`,
            badgeText: statusLabel,
            badgeTone: reqItem.status === "REJECTED" ? "red" : "green",
        });
    }

    const isApprove = actionParam === "approve";
    const postUrl = `/api/instagram/access-requests/${encodeURIComponent(id)}/quick-action?action=${actionParam}&token=${encodeURIComponent(token)}`;

    return renderHtmlPage({
        title: isApprove ? `Liberar @${reqItem.igUsername}?` : `Recusar @${reqItem.igUsername}?`,
        subtitle: `Solicitante: ${requester}. Toque no botão abaixo para confirmar imediatamente e avisar o cliente no painel.`,
        badgeText: isApprove ? "Aprovação Rápida WhatsApp" : "Recusa Rápida WhatsApp",
        badgeTone: isApprove ? "green" : "red",
        formActionUrl: postUrl,
        confirmLabel: isApprove
            ? `Confirmar Aprovação de @${reqItem.igUsername}`
            : `Confirmar Recusa de @${reqItem.igUsername}`,
        confirmTone: isApprove ? "green" : "red",
    });
}

/**
 * POST: Executa de fato a aprovação/recusa após o toque humano no botão de confirmação.
 */
export async function POST(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const { id } = await context.params;
    const actionParam = request.nextUrl.searchParams.get("action");
    const token = request.nextUrl.searchParams.get("token") || "";

    if (actionParam !== "approve" && actionParam !== "reject") {
        return renderHtmlPage({
            title: "Ação inválida",
            subtitle: "Parâmetro de ação não reconhecido.",
            badgeText: "Erro",
            badgeTone: "red",
        });
    }

    const check = verifyInstagramApprovalToken({
        token,
        requestId: id,
        action: actionParam,
    });
    if (!check.valid) {
        return renderHtmlPage({
            title: "Link inválido ou expirado",
            subtitle: check.reason || "Assinatura inválida.",
            badgeText: "Segurança",
            badgeTone: "amber",
        });
    }

    const existingReq = await prisma.instagramAccessRequest.findUnique({
        where: { id },
        select: { id: true, status: true, igUsername: true },
    });
    if (!existingReq) {
        return renderHtmlPage({
            title: "Solicitação não encontrada",
            subtitle: "Não foi possível localizar o registro no banco de dados.",
            badgeText: "Erro",
            badgeTone: "red",
        });
    }
    if (existingReq.status !== "PENDING") {
        return renderHtmlPage({
            title: `Solicitação de @${existingReq.igUsername} já processada`,
            subtitle: "Este link de ação rápida já foi utilizado anteriormente.",
            badgeText: existingReq.status === "APPROVED" ? "Aprovado" : "Encerrado",
            badgeTone: existingReq.status === "APPROVED" ? "green" : "amber",
        });
    }

    const superAdmin = await prisma.user.findFirst({
        where: { role: "SUPERADMIN" },
        select: { id: true },
    });

    const nextStatus = actionParam === "approve" ? "APPROVED" : "REJECTED";
    const updated = await decideInstagramAccessRequest({
        requestId: id,
        status: nextStatus,
        approvedById: superAdmin?.id || null,
    });

    if (!updated) {
        return renderHtmlPage({
            title: "Solicitação não encontrada",
            subtitle: "Não foi possível localizar o registro no banco de dados.",
            badgeText: "Erro",
            badgeTone: "red",
        });
    }

    return renderHtmlPage({
        title:
            nextStatus === "APPROVED"
                ? `@${updated.igUsername} aprovado!`
                : `@${updated.igUsername} recusado`,
        subtitle:
            nextStatus === "APPROVED"
                ? "O cliente já recebeu a notificação de liberação em tempo real no MarcFlow."
                : "O cliente foi notificado sobre a recusa no painel.",
        badgeText: nextStatus === "APPROVED" ? "Concluído" : "Recusado",
        badgeTone: nextStatus === "APPROVED" ? "green" : "red",
    });
}
