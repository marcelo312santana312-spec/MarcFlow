import type { BlueprintStep, FlowBlueprint } from "./ai-builder";

export interface ParseSurveyOptions {
    flowName?: string;
    mode?: "poll" | "number" | "list";
    welcomeMessage?: string;
    closingMessage?: string;
    buttonText?: string;
    multiIndices?: number[];
}

export interface ParsedSurveyPreview {
    blueprint: FlowBlueprint;
    warnings: string[];
}

const OPTION_PREFIX_RE =
    /^(?:[-*•○●▪▫▫️]+|\(\s*[xX ]?\s*\)|\[\s*[xX ]?\s*\]|[a-zA-Z]\)|[a-zA-Z]\.(?=\s+\S))\s+/;

const QUESTION_PREFIX_RE =
    /^(?:(?:#{1,6}\s*)?(?:pergunta|quest[aã]o|etapa|q)\s*\d*\s*[:.)-]\s*|\d+\s*[.)\-–—]\s+)/i;

function stripMarkdownWrapper(line: string): string {
    return line
        .replace(/^#{1,6}\s*/, "")
        .replace(/^\*\*(.+)\*\*$/, "$1")
        .replace(/^__(.+)__$/, "$1")
        .trim();
}

function isOptionLine(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const match = trimmed.match(OPTION_PREFIX_RE);
    if (!match) return null;
    return trimmed.slice(match[0].length).replace(/^\*\*(.+)\*\*$/, "$1").trim();
}

function parseQuestionHeader(raw: string, hasCurrentQuestion: boolean): string | null {
    const trimmed = stripMarkdownWrapper(raw);
    if (!trimmed) return null;

    // Se já estamos dentro de uma pergunta e a linha começa com checkbox/letra/bullet, é opção.
    if (hasCurrentQuestion && OPTION_PREFIX_RE.test(trimmed)) {
        return null;
    }

    const qMatch = trimmed.match(QUESTION_PREFIX_RE);
    if (qMatch) {
        const cleaned = stripMarkdownWrapper(trimmed.slice(qMatch[0].length));
        return cleaned || null;
    }

    if (trimmed.endsWith("?")) {
        return trimmed;
    }

    return null;
}

function buildShortBlockName(question: string, index: number): string {
    const clean = question.replace(/[?!.:]+$/g, "").trim();
    if (!clean) return `Pergunta ${index}`;
    return clean.length > 42 ? `${clean.slice(0, 39).trim()}...` : clean;
}

function buildFieldKey(question: string, index: number): string {
    const slug = question
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32);
    return slug || `pergunta-${index}`;
}

/**
 * Converte texto livre com perguntas e opções (ex.: "( ) Opção", "1. Pergunta?")
 * em um FlowBlueprint estruturado pronto para compilar em blocos do MarcFlow.
 */
export function parseSurveyTextToBlueprint(
    rawText: string,
    opts: ParseSurveyOptions = {}
): ParsedSurveyPreview {
    const mode = opts.mode === "number" || opts.mode === "list" || opts.mode === "poll" ? opts.mode : "poll";
    const lines = rawText.split(/\r?\n/);

    const items: { question: string; options: string[] }[] = [];
    const introLines: string[] = [];
    let current: { question: string; options: string[] } | null = null;

    for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;

        const optionText = isOptionLine(trimmed);
        if (optionText !== null && current) {
            if (optionText) current.options.push(optionText);
            continue;
        }

        const headerText = parseQuestionHeader(trimmed, current !== null);
        if (headerText) {
            if (current) items.push(current);
            current = { question: headerText, options: [] };
            continue;
        }

        // Linha sem prefixo dentro de uma pergunta que já tem opções pode ser outra pergunta se terminar em ":", senão texto livre
        if (!current) {
            introLines.push(stripMarkdownWrapper(trimmed));
        } else if (trimmed.endsWith(":")) {
            items.push(current);
            current = { question: stripMarkdownWrapper(trimmed), options: [] };
        } else if (current.options.length === 0) {
            // Continuação da frase da pergunta em múltiplas linhas
            current.question = `${current.question} ${stripMarkdownWrapper(trimmed)}`.trim();
        }
    }

    if (current) items.push(current);

    const warnings: string[] = [];
    const steps: BlueprintStep[] = items.map((item, idx) => {
        const index = idx + 1;
        const blockName = buildShortBlockName(item.question, index);

        if (item.options.length >= 2) {
            const maxOpts = mode === "list" ? 10 : 12;
            if (item.options.length > maxOpts) {
                warnings.push(
                    `Pergunta ${index} tinha ${item.options.length} opções e foi limitada a ${maxOpts} pelo formato escolhido.`
                );
            }
            const autoMulti = /m[uú]ltipla\s+escolha|mais\s+de\s+um|quantas\s+quiser|v[aá]rias\s+op[cç][oõ]es/i.test(
                item.question
            );
            const allowMultiple =
                mode !== "list" && (opts.multiIndices ? opts.multiIndices.includes(idx) : autoMulti);
            return {
                kind: "menu",
                blockName,
                mode,
                ...(allowMultiple ? { allowMultiple: true } : {}),
                ...(mode === "list" && opts.buttonText ? { buttonText: opts.buttonText } : {}),
                question: item.question,
                options: item.options,
            };
        }

        if (item.options.length === 1) {
            warnings.push(`Pergunta ${index} tinha apenas 1 opção e foi convertida em pergunta aberta.`);
        }

        return {
            kind: "input",
            blockName,
            question: item.question,
            fieldKey: buildFieldKey(item.question, index),
            fieldLabel: blockName,
            answerType: "text",
        };
    });

    const welcomeMessage =
        opts.welcomeMessage?.trim() ||
        (introLines.length > 0
            ? introLines.join("\n")
            : "Oi, {primeiro-nome}! 👋 Preparamos algumas perguntas rápidas para você. Leva menos de 1 minuto:");

    const closingMessage =
        opts.closingMessage?.trim() ||
        "Muito obrigado pelas suas respostas, {primeiro-nome}! 🙌 Sua opinião é muito importante para nós.";

    const flowName =
        opts.flowName?.trim() ||
        (items[0] ? `Pesquisa: ${buildShortBlockName(items[0].question, 1)}`.slice(0, 80) : "Fluxo importado de texto");

    return {
        blueprint: {
            flowName,
            welcomeMessage,
            steps,
            closingMessage,
        },
        warnings,
    };
}
