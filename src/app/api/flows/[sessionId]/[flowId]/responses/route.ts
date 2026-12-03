import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, resolveFlow } from "@/lib/flow-api";
import type { ContentItem, FlowGraph, FlowNode, MenuData } from "@/modules/flows/types";

type P = { params: Promise<{ sessionId: string; flowId: string }> };

interface QuestionColumn {
    id: string;
    nodeId: string;
    itemId?: string;
    fieldKey?: string;
    kind: "menu" | "input";
    label: string;
    question: string;
    options?: string[];
}

function orderNodesFromStart(graph: FlowGraph): FlowNode[] {
    const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph?.edges) ? graph.edges : [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const adj = new Map<string, string[]>();
    for (const e of edges) {
        const list = adj.get(e.source) || [];
        list.push(e.target);
        adj.set(e.source, list);
    }

    const ordered: FlowNode[] = [];
    const seen = new Set<string>();
    const start = nodes.find((n) => n.type === "start");
    const queue: string[] = start ? [start.id] : [];

    while (queue.length > 0) {
        const id = queue.shift()!;
        if (seen.has(id)) continue;
        seen.add(id);
        const node = byId.get(id);
        if (node) ordered.push(node);
        for (const nextId of adj.get(id) || []) {
            if (!seen.has(nextId)) queue.push(nextId);
        }
    }

    const remaining = nodes
        .filter((n) => !seen.has(n.id))
        .sort((a, b) => (a.position?.x ?? 0) - (b.position?.x ?? 0) || (a.position?.y ?? 0) - (b.position?.y ?? 0));

    return [...ordered, ...remaining];
}

function extractColumnsFromGraph(
    graph: FlowGraph,
    fieldLabels: Map<string, string>,
    existing: Map<string, QuestionColumn>
) {
    for (const node of orderNodesFromStart(graph)) {
        if (node.type === "menu") {
            const d = node.data as unknown as MenuData & { name?: string };
            const colId = `node:${node.id}`;
            if (!existing.has(colId)) {
                existing.set(colId, {
                    id: colId,
                    nodeId: node.id,
                    kind: "menu",
                    label: (d.name || d.question || "Escolha").trim().slice(0, 60),
                    question: (d.question || "").trim(),
                    options: Array.isArray(d.options) ? d.options.map((o) => o.text) : [],
                });
            }
        } else if (node.type === "content") {
            const d = node.data as unknown as { name?: string; items?: ContentItem[] };
            const items = Array.isArray(d?.items) ? d.items : [];
            for (const it of items) {
                if (it.kind !== "input") continue;
                const colId = it.fieldKey ? `field:${it.fieldKey}` : `input:${node.id}:${it.id}`;
                if (!existing.has(colId)) {
                    const customLabel = it.fieldKey ? fieldLabels.get(it.fieldKey) : undefined;
                    existing.set(colId, {
                        id: colId,
                        nodeId: node.id,
                        itemId: it.id,
                        fieldKey: it.fieldKey,
                        kind: "input",
                        label: (customLabel || d?.name || it.fieldKey || it.question || "Resposta").trim().slice(0, 60),
                        question: (it.question || "").trim(),
                    });
                }
            }
        }
    }
}

function csvEscape(value: string): string {
    const clean = value.replace(/\r?\n/g, " ");
    return `"${clean.replace(/"/g, '""')}"`;
}

/**
 * Retorna respostas consolidadas, ranking por pergunta e CSV do fluxo.
 */
export async function GET(request: NextRequest, { params }: P) {
    const { sessionId, flowId } = await params;
    const r = await resolveFlow(request, sessionId, flowId);
    if (r instanceof NextResponse) return r;

    const { searchParams } = new URL(request.url);
    const includeTests = searchParams.get("includeTests") === "true";
    const format = searchParams.get("format");

    const [fieldDefs, runs] = await Promise.all([
        prisma.fieldDefinition.findMany({
            where: { sessionId: r.session.id, scope: "CONTACT" },
            select: { key: true, label: true },
        }),
        prisma.flowRun.findMany({
            where: {
                flowId,
                ...(includeTests ? {} : { isTest: false }),
            },
            include: {
                logs: {
                    where: { event: "INPUT" },
                    orderBy: { createdAt: "asc" },
                },
            },
            orderBy: { startedAt: "desc" },
            take: 500,
        }),
    ]);

    const fieldLabels = new Map(fieldDefs.map((f) => [f.key, f.label]));
    const columnsMap = new Map<string, QuestionColumn>();

    const primaryGraph = (r.flow.publishedGraph || r.flow.draftGraph) as unknown as FlowGraph;
    extractColumnsFromGraph(primaryGraph, fieldLabels, columnsMap);

    // Garante colunas mesmo se runs antigos tiverem perguntas de revisões anteriores
    for (const run of runs) {
        if (run.graph && typeof run.graph === "object") {
            extractColumnsFromGraph(run.graph as unknown as FlowGraph, fieldLabels, columnsMap);
        }
    }

    const columns = Array.from(columnsMap.values());
    const colByNodeId = new Map<string, QuestionColumn[]>();
    const colByFieldKey = new Map<string, QuestionColumn>();
    const colByItemId = new Map<string, QuestionColumn>();

    for (const col of columns) {
        const list = colByNodeId.get(col.nodeId) || [];
        list.push(col);
        colByNodeId.set(col.nodeId, list);
        if (col.fieldKey) colByFieldKey.set(col.fieldKey, col);
        if (col.itemId) colByItemId.set(`${col.nodeId}:${col.itemId}`, col);
    }

    const jids = [...new Set(runs.map((run) => run.contactJid))];
    const [contacts, contactFlowData] = jids.length
        ? await Promise.all([
              prisma.contact.findMany({
                  where: { sessionId: r.session.id, jid: { in: jids } },
                  select: { jid: true, name: true, notify: true, verifiedName: true, remoteJidAlt: true },
              }),
              prisma.contactFlowData.findMany({
                  where: { sessionId: r.session.id, contactJid: { in: jids } },
                  select: { contactJid: true, fields: true },
              }),
          ])
        : [[], []];

    const contactMap = new Map(contacts.map((c) => [c.jid, c]));
    const flowDataMap = new Map(contactFlowData.map((d) => [d.contactJid, (d.fields as Record<string, string>) || {}]));

    const rows = runs.map((run) => {
        const answers: Record<string, string> = {};
        const multiAnswers: Record<string, string[]> = {};

        for (const l of run.logs) {
            const d = (l.detail as Record<string, unknown> | null) || {};
            if (Array.isArray(d.texts) && l.nodeId) {
                const col = columnsMap.get(`node:${l.nodeId}`);
                if (col) {
                    const list = d.texts.map((x) => String(x)).filter(Boolean);
                    multiAnswers[col.id] = list;
                    answers[col.id] = list.join(", ");
                }
            } else if (d.text !== undefined && l.nodeId) {
                const col = columnsMap.get(`node:${l.nodeId}`);
                if (col) {
                    const textVal = String(d.text);
                    answers[col.id] = textVal;
                    multiAnswers[col.id] = [textVal];
                }
            } else if (d.value !== undefined) {
                const fieldKey = d.field ? String(d.field) : "";
                const itemId = d.itemId ? String(d.itemId) : "";
                const byField = fieldKey ? colByFieldKey.get(fieldKey) : undefined;
                const byItem = l.nodeId && itemId ? colByItemId.get(`${l.nodeId}:${itemId}`) : undefined;
                const fallbackNodeCols = l.nodeId ? colByNodeId.get(l.nodeId)?.filter((c) => c.kind === "input") : undefined;
                const targetCol = byItem || byField || fallbackNodeCols?.find((c) => !answers[c.id]) || fallbackNodeCols?.[0];
                if (targetCol) {
                    const val = String(d.value);
                    answers[targetCol.id] = val;
                    multiAnswers[targetCol.id] = [val];
                }
            }
        }

        // Fallback para campos já salvos no ContactFlowData quando o run não tiver INPUT registrado
        const savedFields = flowDataMap.get(run.contactJid) || {};
        for (const col of columns) {
            if (!answers[col.id] && col.fieldKey && savedFields[col.fieldKey]) {
                const val = String(savedFields[col.fieldKey]);
                answers[col.id] = val;
                multiAnswers[col.id] = [val];
            }
        }

        const c = contactMap.get(run.contactJid);
        const phoneSource = c?.remoteJidAlt && !c.remoteJidAlt.endsWith("@lid") ? c.remoteJidAlt : run.contactJid;
        const phone = phoneSource.split("@")[0].split(":")[0] || run.contactJid;
        const contactName = (c?.name || c?.notify || c?.verifiedName || phone).trim();

        return {
            runId: run.id,
            contactJid: run.contactJid,
            phone,
            contactName,
            status: run.status,
            isTest: run.isTest,
            startedAt: run.startedAt.toISOString(),
            updatedAt: run.updatedAt.toISOString(),
            answers,
            _multiAnswers: multiAnswers,
        };
    });

    const respondedRuns = rows.filter((row) => Object.keys(row.answers).length > 0).length;
    const completedRuns = rows.filter((row) => row.status === "COMPLETED").length;
    const waitingRuns = rows.filter((row) => ["RUNNING", "WAITING_INPUT", "WAITING_DELAY"].includes(row.status)).length;
    const expiredRuns = rows.filter((row) => row.status === "EXPIRED").length;

    const questions = columns.map((col) => {
        const counts = new Map<string, { label: string; count: number }>();

        if (col.options) {
            for (const opt of col.options) {
                counts.set(opt.toLowerCase(), { label: opt, count: 0 });
            }
        }

        let totalSelections = 0;
        let totalRespondents = 0;
        for (const row of rows) {
            const values = row._multiAnswers[col.id] || [];
            const cleaned = values.map((v) => v.trim()).filter(Boolean);
            if (cleaned.length === 0) continue;
            totalRespondents++;
            for (const raw of cleaned) {
                totalSelections++;
                const norm = raw.toLowerCase();
                const existing = counts.get(norm);
                if (existing) {
                    existing.count += 1;
                } else {
                    counts.set(norm, { label: raw, count: 1 });
                }
            }
        }

        const breakdown = Array.from(counts.values())
            .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"))
            .map((entry) => ({
                label: entry.label,
                count: entry.count,
                percentage: totalRespondents > 0 ? Math.round((entry.count / totalRespondents) * 100) : 0,
            }));

        return {
            ...col,
            totalAnswers: totalRespondents,
            totalSelections,
            breakdown,
        };
    });

    const publicRows = rows.map(({ _multiAnswers: _, ...rest }) => rest);

    if (format === "csv") {
        const header = ["Contato", "Telefone", "Status", "Teste", "Iniciado em", ...columns.map((c) => c.label)];
        const csvLines = [
            header.map(csvEscape).join(";"),
            ...rows.map((row) =>
                [
                    row.contactName,
                    row.phone,
                    row.status,
                    row.isTest ? "Sim" : "Não",
                    new Date(row.startedAt).toLocaleString("pt-BR"),
                    ...columns.map((c) => row.answers[c.id] || ""),
                ]
                    .map((v) => csvEscape(String(v)))
                    .join(";")
            ),
        ];
        const csv = "\uFEFF" + csvLines.join("\r\n");
        return new NextResponse(csv, {
            status: 200,
            headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": `attachment; filename="respostas-fluxo-${flowId}.csv"`,
            },
        });
    }

    return ok({
        metrics: {
            totalRuns: rows.length,
            respondedRuns,
            completedRuns,
            waitingRuns,
            expiredRuns,
            responseRate: rows.length > 0 ? Math.round((respondedRuns / rows.length) * 100) : 0,
        },
        columns,
        questions,
        rows: publicRows,
    });
}
