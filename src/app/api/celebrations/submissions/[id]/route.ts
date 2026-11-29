import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, hasRole, isAdmin } from "@/lib/api-auth";
import { getTeamOwnerId } from "@/app/api/crm/_helpers";
import { analyzeSubmissionWithStock, type CelebrationQuestion } from "@/modules/celebration/ai";
import { generateCouponCode } from "@/modules/celebration/dates";
import { dispatchCelebrationForSubmission } from "@/modules/celebration/scheduler";
import { markCelebrationSaleConverted } from "@/modules/celebration/crm-sync";

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { id } = await params;
        const submission = await prisma.celebrationSubmission.findUnique({
            where: { id },
            include: { form: true },
        });
        if (!submission) {
            return NextResponse.json({ status: false, message: "Cadastro não encontrado" }, { status: 404 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        if (submission.form.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const body = await req.json().catch(() => ({}));
        const action = body?.action;

        if (action === "send_test") {
            const res = await dispatchCelebrationForSubmission({
                submissionId: submission.id,
                isTest: true,
            });
            return NextResponse.json(
                { status: res.ok, message: res.message, data: res },
                { status: res.ok ? 200 : 400 }
            );
        }

        if (action === "mark_sale") {
            const result = await markCelebrationSaleConverted({
                submissionId: submission.id,
                productId: body?.productId || null,
                ownerId: submission.form.userId,
            });
            const prodMsg = result.product
                ? ` Estoque atualizado: ${result.product.name}${
                      result.product.stockQty !== null
                          ? ` (${result.product.stockQty} un. restantes)`
                          : ""
                  }.`
                : "";
            return NextResponse.json({
                status: true,
                message: `Venda registrada com sucesso!${prodMsg}`,
                data: result,
            });
        }

        const couponCode =
            submission.couponCode ||
            generateCouponCode(
                submission.customerName,
                submission.form.couponPrefix,
                submission.form.discountPercent
            );
        const productCategories = Array.isArray(submission.form.productCategories)
            ? (submission.form.productCategories as string[])
            : null;
        const questions = Array.isArray(submission.form.questions)
            ? (submission.form.questions as unknown as CelebrationQuestion[])
            : [];
        const answers =
            submission.answers && typeof submission.answers === "object"
                ? (submission.answers as Record<string, string | string[]>)
                : {};

        const analysis = await analyzeSubmissionWithStock({
            ownerId: submission.form.userId,
            whatsappSessionId: submission.form.whatsappSessionId,
            customerName: submission.customerName,
            occasionLabel: submission.occasionLabel,
            eventDay: submission.eventDay,
            eventMonth: submission.eventMonth,
            eventYear: submission.eventYear,
            daysBefore: submission.form.daysBefore,
            maxProducts: submission.form.maxProducts,
            aiEnabled: submission.form.aiEnabled,
            aiPromptHint: submission.form.aiPromptHint,
            messageTemplate: submission.form.messageTemplate,
            discountPercent: submission.form.discountPercent,
            couponCode,
            productCategories,
            questions,
            answers,
        });

        const updated = await prisma.celebrationSubmission.update({
            where: { id: submission.id },
            data: {
                ...(couponCode ? { couponCode } : {}),
                aiSummary: analysis.aiSummary,
                recommendedProductIds: analysis.recommendedProductIds,
                aiMessagePreview: analysis.introMessage,
                aiAnalyzedAt: new Date(),
            },
        });

        return NextResponse.json({
            status: true,
            message: analysis.usedAi
                ? "Análise com IA e estoque atualizada!"
                : "Análise automática com estoque atualizada!",
            data: { submission: updated, analysis },
        });
    } catch (error) {
        console.error("POST /api/celebrations/submissions/[id] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao processar solicitação" }, { status: 500 });
    }
}

export async function DELETE(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ status: false, message: "Não autorizado" }, { status: 401 });
        }
        if (!hasRole(user.role, "OWNER")) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        const { id } = await params;
        const submission = await prisma.celebrationSubmission.findUnique({
            where: { id },
            include: { form: true },
        });
        if (!submission) {
            return NextResponse.json({ status: false, message: "Cadastro não encontrado" }, { status: 404 });
        }

        const ownerId = await getTeamOwnerId(user.id);
        if (submission.form.userId !== ownerId && !isAdmin(user.role)) {
            return NextResponse.json({ status: false, message: "Sem permissão" }, { status: 403 });
        }

        await prisma.celebrationSubmission.delete({ where: { id } });
        return NextResponse.json({ status: true, message: "Cadastro excluído" });
    } catch (error) {
        console.error("DELETE /api/celebrations/submissions/[id] error:", error);
        return NextResponse.json({ status: false, message: "Erro ao excluir cadastro" }, { status: 500 });
    }
}
