export interface CrmAutomationSettings {
    autoLeadEnabled: boolean;
    autoLeadPipelineId: string | null;
    autoSlaMinutes: number;
    followUpTemplates: [string, string, string];
}

export const DEFAULT_FOLLOWUP_TEMPLATES: [string, string, string] = [
    "Olá{nome}! Passando para saber se ficou alguma dúvida sobre *{titulo}* 😊 Posso te ajudar a finalizar ou ajustar algo?",
    "Oi{nome}, tudo bem? Ainda temos condições especiais para *{titulo}*. Se quiser retomar de onde paramos, é só responder por aqui!",
    "Olá{nome}! Último lembrete amigável sobre *{titulo}*. Caso prefira falar em outro momento, sem problemas — seguimos à disposição!",
];

export function redactCrmSettings(raw?: Record<string, unknown> | null): CrmAutomationSettings {
    const src = raw || {};
    const templates = Array.isArray(src.followUpTemplates) && src.followUpTemplates.length === 3
        ? (src.followUpTemplates.map((t, i) => (typeof t === "string" && t.trim() ? t : DEFAULT_FOLLOWUP_TEMPLATES[i])) as [string, string, string])
        : DEFAULT_FOLLOWUP_TEMPLATES;

    return {
        autoLeadEnabled: Boolean(src.autoLeadEnabled),
        autoLeadPipelineId: typeof src.autoLeadPipelineId === "string" && src.autoLeadPipelineId ? src.autoLeadPipelineId : null,
        autoSlaMinutes: typeof src.autoSlaMinutes === "number" && src.autoSlaMinutes >= 5 ? src.autoSlaMinutes : 30,
        followUpTemplates: templates,
    };
}
