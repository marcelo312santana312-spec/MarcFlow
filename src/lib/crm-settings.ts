export interface CrmAutomationSettings {
    autoLeadEnabled: boolean;
    autoLeadPipelineId: string | null;
    autoSlaMinutes: number;
    autoSendFollowUpMessage: boolean;
    followUpTemplates: [string, string, string];
    stalledHours: number;
    weeklyReportEnabled: boolean;
    weeklyReportPhone: string;
    weeklyReportDay: number; // 0=Dom ... 5=Sex, 6=Sáb
    weeklyReportHour: number; // 0..23
    weeklyReportLastSentWeek: string | null;
    leadRouletteEnabled: boolean;
    leadRouletteAgentIds: string[];
    leadRouletteLastIndex: number;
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

    const stalledHours =
        typeof src.stalledHours === "number" && src.stalledHours >= 12 && src.stalledHours <= 720
            ? Math.round(src.stalledHours)
            : 48;
    const weeklyReportDay =
        typeof src.weeklyReportDay === "number" && src.weeklyReportDay >= 0 && src.weeklyReportDay <= 6
            ? Math.round(src.weeklyReportDay)
            : 5;
    const weeklyReportHour =
        typeof src.weeklyReportHour === "number" && src.weeklyReportHour >= 0 && src.weeklyReportHour <= 23
            ? Math.round(src.weeklyReportHour)
            : 18;

    return {
        autoLeadEnabled: Boolean(src.autoLeadEnabled),
        autoLeadPipelineId: typeof src.autoLeadPipelineId === "string" && src.autoLeadPipelineId ? src.autoLeadPipelineId : null,
        autoSlaMinutes: typeof src.autoSlaMinutes === "number" && src.autoSlaMinutes >= 5 ? src.autoSlaMinutes : 30,
        autoSendFollowUpMessage: src.autoSendFollowUpMessage !== false,
        followUpTemplates: templates,
        stalledHours,
        weeklyReportEnabled: Boolean(src.weeklyReportEnabled),
        weeklyReportPhone: typeof src.weeklyReportPhone === "string" ? src.weeklyReportPhone.trim() : "",
        weeklyReportDay,
        weeklyReportHour,
        weeklyReportLastSentWeek:
            typeof src.weeklyReportLastSentWeek === "string" && src.weeklyReportLastSentWeek
                ? src.weeklyReportLastSentWeek
                : null,
        leadRouletteEnabled: Boolean(src.leadRouletteEnabled),
        leadRouletteAgentIds: Array.isArray(src.leadRouletteAgentIds)
            ? src.leadRouletteAgentIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
            : [],
        leadRouletteLastIndex:
            typeof src.leadRouletteLastIndex === "number" && Number.isFinite(src.leadRouletteLastIndex)
                ? Math.floor(src.leadRouletteLastIndex)
                : -1,
    };
}
