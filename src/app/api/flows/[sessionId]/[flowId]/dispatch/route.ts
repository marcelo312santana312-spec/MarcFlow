import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, resolveFlow } from "@/lib/flow-api";
import { isLidJid } from "@/lib/jid-utils";
import { validateGraph, type FlowGraph } from "@/modules/flows/types";
import { dispatchFlowToContacts } from "@/modules/flows/engine";
import { waManager } from "@/modules/whatsapp/manager";
import { logger } from "@/lib/logger";

type P = { params: Promise<{ sessionId: string; flowId: string }> };

const ACTIVE_STATUSES = ["RUNNING", "WAITING_INPUT", "WAITING_DELAY"] as const;

const dispatchBodySchema = z.object({
    contactJids: z.array(z.string()).optional(),
    labelIds: z.array(z.string()).optional(),
    phones: z.array(z.string()).optional(),
    delaySeconds: z.number().min(1.5).max(30).optional(),
    skipActive: z.boolean().optional(),
    skipCompleted: z.boolean().optional(),
    useDraft: z.boolean().optional(),
});

function isDirectUserJid(jid: string): boolean {
    if (!jid) return false;
    if (jid === "status@broadcast") return false;
    if (jid.endsWith("@g.us") || jid.endsWith("@broadcast") || jid.endsWith("@newsletter")) return false;
    return jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid") || jid.endsWith("@c.us");
}

function phoneFromJid(jid: string, alt?: string | null): string {
    const candidate = isLidJid(jid) && alt && !isLidJid(alt) ? alt : jid;
    return candidate.split("@")[0].split(":")[0] || "";
}

/**
 * Lista contatos elegíveis e etiquetas para seleção no disparo do fluxo.
 */
export async function GET(request: NextRequest, { params }: P) {
    const { sessionId, flowId } = await params;
    const r = await resolveFlow(request, sessionId, flowId);
    if (r instanceof NextResponse) return r;

    const [contacts, labels, chatLabels, activeRuns, flowRuns, optOuts] = await Promise.all([
        prisma.contact.findMany({
            where: { sessionId: r.session.id },
            select: { jid: true, remoteJidAlt: true, name: true, notify: true, verifiedName: true },
            orderBy: [{ name: "asc" }, { notify: "asc" }],
        }),
        prisma.label.findMany({
            where: { sessionId },
            select: { id: true, name: true, colorHex: true },
            orderBy: { name: "asc" },
        }),
        prisma.chatLabel.findMany({
            where: { label: { sessionId } },
            select: { chatJid: true, labelId: true },
        }),
        prisma.flowRun.findMany({
            where: { sessionId: r.session.id, status: { in: [...ACTIVE_STATUSES] } },
            select: { contactJid: true },
        }),
        prisma.flowRun.findMany({
            where: { flowId, isTest: false },
            select: { contactJid: true, status: true },
        }),
        prisma.broadcastOptOut.findMany({
            where: { sessionId },
            select: { jid: true },
        }),
    ]);

    const labelsByJid = new Map<string, string[]>();
    for (const cl of chatLabels) {
        const list = labelsByJid.get(cl.chatJid) || [];
        list.push(cl.labelId);
        labelsByJid.set(cl.chatJid, list);
    }

    const activeSet = new Set(activeRuns.map((x) => x.contactJid));
    const completedSet = new Set(flowRuns.filter((x) => x.status === "COMPLETED").map((x) => x.contactJid));
    const startedSet = new Set(flowRuns.map((x) => x.contactJid));
    const optOutSet = new Set(optOuts.map((x) => x.jid));

    const seenPhones = new Set<string>();
    const items: {
        jid: string;
        phone: string;
        name: string;
        labelIds: string[];
        hasActiveRun: boolean;
        alreadyCompleted: boolean;
        alreadyStarted: boolean;
        optedOut: boolean;
    }[] = [];

    for (const c of contacts) {
        if (!c.jid || !isDirectUserJid(c.jid)) continue;
        const preferredJid = isLidJid(c.jid) && c.remoteJidAlt && !isLidJid(c.remoteJidAlt) ? c.remoteJidAlt : c.jid;
        const phone = phoneFromJid(preferredJid, c.remoteJidAlt);
        if (!phone) continue;

        const dedupKey = phone.replace(/\D/g, "") || preferredJid;
        if (seenPhones.has(dedupKey)) continue;
        seenPhones.add(dedupKey);

        const mergedLabels = Array.from(
            new Set([...(labelsByJid.get(c.jid) || []), ...(c.remoteJidAlt ? labelsByJid.get(c.remoteJidAlt) || [] : [])])
        );

        items.push({
            jid: preferredJid,
            phone,
            name: (c.name || c.notify || c.verifiedName || phone).trim(),
            labelIds: mergedLabels,
            hasActiveRun: activeSet.has(c.jid) || activeSet.has(preferredJid),
            alreadyCompleted: completedSet.has(c.jid) || completedSet.has(preferredJid),
            alreadyStarted: startedSet.has(c.jid) || startedSet.has(preferredJid),
            optedOut: optOutSet.has(c.jid) || optOutSet.has(preferredJid),
        });
    }

    return ok({ contacts: items, labels });
}

/**
 * Dispara o fluxo para os contatos/etiquetas/telefones selecionados.
 */
export async function POST(request: NextRequest, { params }: P) {
    const { sessionId, flowId } = await params;
    const r = await resolveFlow(request, sessionId, flowId);
    if (r instanceof NextResponse) return r;

    const rawBody = await request.json().catch(() => ({}));
    const parsed = dispatchBodySchema.safeParse(rawBody);
    if (!parsed.success) {
        return fail("Dados inválidos para disparo do fluxo");
    }

    const {
        contactJids = [],
        labelIds = [],
        phones = [],
        delaySeconds = 4,
        skipActive = true,
        skipCompleted = true,
        useDraft = false,
    } = parsed.data;

    const graphCandidate = (useDraft || !r.flow.publishedGraph ? r.flow.draftGraph : r.flow.publishedGraph) as unknown as FlowGraph;
    const issues = validateGraph(graphCandidate);
    if (issues.some((i) => i.level === "error")) {
        return fail("Corrija os erros do fluxo antes de disparar", 422, { issues });
    }

    const inst = waManager.getInstance(sessionId);
    if (!inst?.socket || inst.status !== "CONNECTED") {
        return fail("A sessão do WhatsApp não está conectada", 409);
    }

    const rawTargets = new Set<string>();
    for (const jid of contactJids) {
        if (jid && isDirectUserJid(jid)) rawTargets.add(jid.trim());
    }

    if (labelIds.length > 0) {
        const labeled = await prisma.chatLabel.findMany({
            where: { labelId: { in: labelIds }, label: { sessionId } },
            select: { chatJid: true },
        });
        for (const item of labeled) {
            if (item.chatJid && isDirectUserJid(item.chatJid)) {
                rawTargets.add(item.chatJid);
            }
        }
    }

    for (const rawPhone of phones) {
        const digits = rawPhone.replace(/\D/g, "");
        if (digits.length >= 10 && digits.length <= 15) {
            rawTargets.add(`${digits}@s.whatsapp.net`);
        }
    }

    if (rawTargets.size === 0) {
        return fail("Selecione ao menos um contato, etiqueta ou número válido");
    }

    const targetList = Array.from(rawTargets);
    const [optOuts, activeRuns, completedRuns] = await Promise.all([
        prisma.broadcastOptOut.findMany({ where: { sessionId, jid: { in: targetList } }, select: { jid: true } }),
        skipActive
            ? prisma.flowRun.findMany({
                  where: { sessionId: r.session.id, contactJid: { in: targetList }, status: { in: [...ACTIVE_STATUSES] } },
                  select: { contactJid: true },
              })
            : Promise.resolve([]),
        skipCompleted
            ? prisma.flowRun.findMany({
                  where: { flowId, contactJid: { in: targetList }, status: "COMPLETED", isTest: false },
                  select: { contactJid: true },
              })
            : Promise.resolve([]),
    ]);

    const optOutSet = new Set(optOuts.map((o) => o.jid));
    const activeSet = new Set(activeRuns.map((a) => a.contactJid));
    const completedSet = new Set(completedRuns.map((c) => c.contactJid));

    const queueTargets: string[] = [];
    let skippedOptOut = 0;
    let skippedActive = 0;
    let skippedCompleted = 0;

    for (const jid of targetList) {
        if (optOutSet.has(jid)) {
            skippedOptOut++;
            continue;
        }
        if (skipActive && activeSet.has(jid)) {
            skippedActive++;
            continue;
        }
        if (skipCompleted && completedSet.has(jid)) {
            skippedCompleted++;
            continue;
        }
        queueTargets.push(jid);
    }

    if (queueTargets.length === 0) {
        return fail(
            `Nenhum contato elegível para envio (${skippedActive} em execução, ${skippedCompleted} já concluídos, ${skippedOptOut} opt-out).`,
            409
        );
    }

    dispatchFlowToContacts({
        flowId,
        graph: graphCandidate,
        dbSessionId: r.session.id,
        sessionId,
        targets: queueTargets,
        delayMs: Math.round(delaySeconds * 1000),
        replaceActive: !skipActive,
    }).catch((err) => logger.error("Flow", "Falha no disparo em lote do fluxo", err));

    return ok(
        {
            queued: queueTargets.length,
            totalSelected: targetList.length,
            skippedActive,
            skippedCompleted,
            skippedOptOut,
        },
        `Disparo iniciado para ${queueTargets.length} contato(s)`
    );
}
