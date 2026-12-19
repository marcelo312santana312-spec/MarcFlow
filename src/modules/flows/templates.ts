import type { FlowGraph } from "./types";
import { GROWTH_FLOW_TEMPLATES } from "./templates-growth";

export type FlowTemplateGoal = "vendas" | "agendamento" | "recorrencia" | "recuperacao";

export type FlowTemplateSegment =
    | "Beleza & Estética"
    | "Saúde"
    | "Automotivo"
    | "Serviços"
    | "Comércio"
    | "Todos os Nichos";

export interface FlowTemplate {
    id: string;
    name: string;
    niche: string;
    segment: FlowTemplateSegment;
    goal: FlowTemplateGoal;
    description: string;
    revenueHighlight: string;
    badge: string;
    trigger: {
        type: "FIRST_MESSAGE" | "KEYWORD" | "ANY_MESSAGE";
        keyword?: string;
        matchType?: "EXACT" | "CONTAINS";
    };
    graph: FlowGraph;
}

const CORE_FLOW_TEMPLATES: FlowTemplate[] = [
    {
        id: "clinica-estetica",
        name: "Clínica & Estética — Triagem e Agendamento",
        niche: "Clínica & Estética",
        segment: "Beleza & Estética",
        goal: "agendamento",
        badge: "Alta conversão",
        revenueHighlight: "Preenche horários vagos e qualifica procedimentos de maior ticket com IA.",
        description: "Recepciona o paciente, identifica o procedimento desejado, coleta horário preferido, qualifica com IA e avisa a recepção.",
        trigger: { type: "FIRST_MESSAGE" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "boas_vindas",
                    type: "content",
                    position: { x: 320, y: 140 },
                    data: {
                        name: "Boas-vindas",
                        items: [
                            {
                                id: "c1",
                                kind: "text",
                                text: "Olá, {primeiro-nome}! Seja bem-vindo(a) à nossa clínica ✨\nSerá um prazer cuidar de você.",
                            },
                            { id: "c2", kind: "delay", seconds: 2, typing: true },
                        ],
                    },
                },
                {
                    id: "menu_proc",
                    type: "menu",
                    position: { x: 660, y: 100 },
                    data: {
                        name: "Procedimento",
                        mode: "number",
                        question: "Qual procedimento você gostaria de saber mais ou agendar?",
                        invalidText: "Por favor, responda apenas com o número da opção desejada (1 a 4).",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_limpeza", text: "Limpeza de Pele & Facial" },
                            { id: "opt_harm", text: "Harmonização / Botox" },
                            { id: "opt_depil", text: "Depilação a Laser" },
                            { id: "opt_aval", text: "Avaliação Personalizada" },
                        ],
                    },
                },
                {
                    id: "coleta_horario",
                    type: "content",
                    position: { x: 1040, y: 120 },
                    data: {
                        name: "Coleta de preferência",
                        items: [
                            {
                                id: "in_turno",
                                kind: "input",
                                question: "Perfeito! Para agilizar seu agendamento, qual dia da semana e período (manhã ou tarde) você prefere?",
                                answerType: "text",
                                fieldKey: "preferencia-agendamento",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Por favor, me diga o dia e período de sua preferência.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "ia_qualifica",
                    type: "action",
                    position: { x: 1400, y: 120 },
                    data: {
                        name: "Qualificação IA & Aviso",
                        actions: [
                            {
                                id: "a_ia",
                                type: "ai_qualifier",
                                provider: "auto",
                                systemPrompt:
                                    "Você é a consultora virtual de uma clínica de estética. Analise a conversa com {nome-completo} ({telefone}) e a preferência informada ({preferencia-agendamento}). Gere um resumo objetivo em 2 linhas com: procedimento de interesse, urgência (Alta/Média/Baixa) e melhor horário sugerido.",
                                saveFieldKey: "resumo-qualificacao-ia",
                                saveFieldScope: "CONTACT",
                                replyToContact: false,
                            },
                            {
                                id: "a_pause",
                                type: "pauseAutomation",
                                forever: false,
                                value: 30,
                                unit: "minutes",
                            },
                        ],
                    },
                },
                {
                    id: "confirmacao",
                    type: "content",
                    position: { x: 1740, y: 120 },
                    data: {
                        name: "Confirmação",
                        items: [
                            {
                                id: "c_fim",
                                kind: "text",
                                text: "Anotado, {primeiro-nome}! 💚 Nossa equipe de atendimento já recebeu sua preferência ({preferencia-agendamento}) e vai confirmar os horários disponíveis com você em instantes.",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "e1", source: "start", sourceHandle: "next", target: "boas_vindas" },
                { id: "e2", source: "boas_vindas", sourceHandle: "next", target: "menu_proc" },
                { id: "e3", source: "menu_proc", sourceHandle: "option:opt_limpeza", target: "coleta_horario" },
                { id: "e4", source: "menu_proc", sourceHandle: "option:opt_harm", target: "coleta_horario" },
                { id: "e5", source: "menu_proc", sourceHandle: "option:opt_depil", target: "coleta_horario" },
                { id: "e6", source: "menu_proc", sourceHandle: "option:opt_aval", target: "coleta_horario" },
                { id: "e7", source: "coleta_horario", sourceHandle: "input:in_turno:valid", target: "ia_qualifica" },
                { id: "e8", source: "coleta_horario", sourceHandle: "next", target: "ia_qualifica" },
                { id: "e9", source: "ia_qualifica", sourceHandle: "next", target: "confirmacao" },
            ],
        },
    },
    {
        id: "loja-delivery",
        name: "Loja & Delivery — Pedido Rápido + ERP",
        niche: "Loja & Delivery",
        segment: "Comércio",
        goal: "vendas",
        badge: "Venda direta",
        revenueHighlight: "Atende pedidos no pico sem fila e aumenta conversão no delivery.",
        description: "Apresenta o menu de atendimento, coleta o pedido e endereço, envia para webhook/ERP via HTTP e confirma o pagamento.",
        trigger: { type: "KEYWORD", keyword: "pedido", matchType: "CONTAINS" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "menu_loja",
                    type: "menu",
                    position: { x: 340, y: 120 },
                    data: {
                        name: "Menu Principal",
                        mode: "number",
                        question: "Olá, {primeiro-nome}! 🛍️ Bem-vindo à nossa loja! Como posso te ajudar hoje?",
                        invalidText: "Responda com o número da opção (1, 2 ou 3).",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_pedir", text: "Fazer um pedido agora" },
                            { id: "opt_rastrear", text: "Status do meu pedido" },
                            { id: "opt_atendente", text: "Falar com atendente" },
                        ],
                    },
                },
                {
                    id: "coleta_pedido",
                    type: "content",
                    position: { x: 720, y: 40 },
                    data: {
                        name: "Dados do Pedido",
                        items: [
                            {
                                id: "in_itens",
                                kind: "input",
                                question: "Ótimo! Escreva os itens que deseja pedir (ex: 2x Combo X, 1x Refrigerante):",
                                answerType: "text",
                                fieldKey: "itens-pedido",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Envie os itens em texto para continuarmos.",
                                maxAttempts: 2,
                            },
                            {
                                id: "in_end",
                                kind: "input",
                                question: "Agora informe seu endereço completo para entrega (ou escreva RETIRADA):",
                                answerType: "text",
                                fieldKey: "endereco-entrega",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Informe o endereço completo.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "webhook_erp",
                    type: "action",
                    position: { x: 1100, y: 40 },
                    data: {
                        name: "Enviar Pedido ERP",
                        actions: [
                            {
                                id: "a_http",
                                type: "http_request",
                                method: "POST",
                                url: "https://api.seuerp.com.br/webhooks/pedidos",
                                headersJson: '{"Content-Type": "application/json"}',
                                bodyJson: '{"cliente": "{nome-completo}", "telefone": "{telefone}", "itens": "{itens-pedido}", "endereco": "{endereco-entrega}"}',
                                saveFieldKey: "retorno-erp",
                                saveFieldScope: "CONTACT",
                            },
                            {
                                id: "a_pause_loja",
                                type: "pauseAutomation",
                                forever: false,
                                value: 20,
                                unit: "minutes",
                            },
                        ],
                    },
                },
                {
                    id: "msg_final_pedido",
                    type: "content",
                    position: { x: 1440, y: 40 },
                    data: {
                        name: "Confirmação do Pedido",
                        items: [
                            {
                                id: "c_ok",
                                kind: "text",
                                text: "Pedido recebido, {primeiro-nome}! 🚀\n\n📦 Itens: {itens-pedido}\n📍 Entrega: {endereco-entrega}\n\nEm breve enviamos o link/chave PIX e o prazo estimado!",
                            },
                        ],
                    },
                },
                {
                    id: "msg_humano",
                    type: "content",
                    position: { x: 720, y: 320 },
                    data: {
                        name: "Transferência Atendente",
                        items: [
                            {
                                id: "c_hum",
                                kind: "text",
                                text: "Sem problemas, {primeiro-nome}! Já chamei um atendente para te ajudar por aqui.",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "e1", source: "start", sourceHandle: "next", target: "menu_loja" },
                { id: "e2", source: "menu_loja", sourceHandle: "option:opt_pedir", target: "coleta_pedido" },
                { id: "e3", source: "menu_loja", sourceHandle: "option:opt_rastrear", target: "msg_humano" },
                { id: "e4", source: "menu_loja", sourceHandle: "option:opt_atendente", target: "msg_humano" },
                { id: "e5", source: "coleta_pedido", sourceHandle: "input:in_end:valid", target: "webhook_erp" },
                { id: "e6", source: "coleta_pedido", sourceHandle: "next", target: "webhook_erp" },
                { id: "e7", source: "webhook_erp", sourceHandle: "next", target: "msg_final_pedido" },
            ],
        },
    },
    {
        id: "imobiliaria",
        name: "Imobiliária — Qualificação de Lead com IA",
        niche: "Imobiliária",
        segment: "Serviços",
        goal: "vendas",
        badge: "Qualificação IA",
        revenueHighlight: "Entrega ao corretor só leads com região e faixa de valor já filtrados.",
        description: "Segmenta compra ou locação, captura bairro/orçamento e usa IA para gerar o perfil do comprador para o corretor.",
        trigger: { type: "FIRST_MESSAGE" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "menu_imob",
                    type: "menu",
                    position: { x: 340, y: 120 },
                    data: {
                        name: "Interesse",
                        mode: "number",
                        question: "Olá, {primeiro-nome}! 🏡 Que tipo de negócio você procura hoje?",
                        invalidText: "Por favor, escolha 1 para Comprar ou 2 para Alugar.",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_comprar", text: "Comprar imóvel" },
                            { id: "opt_alugar", text: "Alugar imóvel" },
                        ],
                    },
                },
                {
                    id: "coleta_imob",
                    type: "content",
                    position: { x: 700, y: 120 },
                    data: {
                        name: "Perfil do Imóvel",
                        items: [
                            {
                                id: "in_regiao",
                                kind: "input",
                                question: "Qual bairro ou região você tem preferência e quantos quartos precisa?",
                                answerType: "text",
                                fieldKey: "imovel-regiao",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Me conte a região ou quantidade de quartos.",
                                maxAttempts: 2,
                            },
                            {
                                id: "in_faixa",
                                kind: "input",
                                question: "Qual a faixa de valor aproximada que você está buscando?",
                                answerType: "text",
                                fieldKey: "imovel-orcamento",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Informe um valor aproximado.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "ia_corretor",
                    type: "action",
                    position: { x: 1080, y: 120 },
                    data: {
                        name: "Resumo IA + Corretor",
                        actions: [
                            {
                                id: "a_ia_imob",
                                type: "ai_qualifier",
                                provider: "auto",
                                systemPrompt:
                                    "Você é um assistente de pré-atendimento imobiliário. Gere um briefing curto para o corretor com base nos dados de {nome-completo} ({telefone}): Região/Quartos = {imovel-regiao}, Orçamento = {imovel-orcamento}. Classifique o lead (Quente/Morno/Frio) e sugira 1 pergunta de fechamento.",
                                saveFieldKey: "resumo-qualificacao-ia",
                                saveFieldScope: "CONTACT",
                                replyToContact: true,
                            },
                            {
                                id: "a_pause_imob",
                                type: "pauseAutomation",
                                forever: false,
                                value: 30,
                                unit: "minutes",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "e1", source: "start", sourceHandle: "next", target: "menu_imob" },
                { id: "e2", source: "menu_imob", sourceHandle: "option:opt_comprar", target: "coleta_imob" },
                { id: "e3", source: "menu_imob", sourceHandle: "option:opt_alugar", target: "coleta_imob" },
                { id: "e4", source: "coleta_imob", sourceHandle: "input:in_faixa:valid", target: "ia_corretor" },
                { id: "e5", source: "coleta_imob", sourceHandle: "next", target: "ia_corretor" },
            ],
        },
    },
    {
        id: "pos-venda-pix",
        name: "Pós-Venda & Cobrança PIX",
        niche: "Pós-Venda & Financeiro",
        segment: "Todos os Nichos",
        goal: "recuperacao",
        badge: "Recuperação",
        revenueHighlight: "Acelera o recebimento via PIX copia-e-cola e reduz inadimplência.",
        description: "Confirma recebimento ou envia segunda via / chave PIX copia e cola, com registro automático em webhook.",
        trigger: { type: "KEYWORD", keyword: "pix", matchType: "CONTAINS" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "menu_pix",
                    type: "menu",
                    position: { x: 340, y: 120 },
                    data: {
                        name: "Atendimento Financeiro",
                        mode: "number",
                        question: "Olá, {primeiro-nome}! Como posso te ajudar com seu pedido ou pagamento?",
                        invalidText: "Responda com 1, 2 ou 3.",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_pagar", text: "Receber Chave PIX para pagamento" },
                            { id: "opt_comprovante", text: "Já paguei / Enviar comprovante" },
                            { id: "opt_suporte", text: "Dúvida ou suporte pós-venda" },
                        ],
                    },
                },
                {
                    id: "envia_pix",
                    type: "content",
                    position: { x: 720, y: 20 },
                    data: {
                        name: "Chave PIX",
                        items: [
                            {
                                id: "c_pix1",
                                kind: "text",
                                text: "Perfeito, {primeiro-nome}! Segue nossa chave PIX oficial:\n\n🔑 *Chave PIX (CNPJ/E-mail):* financeiro@suaempresa.com.br\n\nAssim que realizar o pagamento, responda aqui com o comprovante para liberarmos seu pedido imediatamente!",
                            },
                        ],
                    },
                },
                {
                    id: "recebe_comp",
                    type: "content",
                    position: { x: 720, y: 200 },
                    data: {
                        name: "Receber Comprovante",
                        items: [
                            {
                                id: "in_comp",
                                kind: "input",
                                question: "Pode enviar a imagem ou PDF do comprovante aqui mesmo, ou digitar o código da transação:",
                                answerType: "text",
                                fieldKey: "comprovante-pix",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Envie o texto ou comprovante.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "http_baixa",
                    type: "action",
                    position: { x: 1080, y: 200 },
                    data: {
                        name: "Registrar Baixa ERP",
                        actions: [
                            {
                                id: "a_http_pix",
                                type: "http_request",
                                method: "POST",
                                url: "https://api.seuerp.com.br/webhooks/pix-comprovante",
                                headersJson: '{"Content-Type": "application/json"}',
                                bodyJson: '{"cliente": "{nome-completo}", "telefone": "{telefone}", "comprovante": "{comprovante-pix}"}',
                            },
                        ],
                    },
                },
                {
                    id: "suporte_pos",
                    type: "content",
                    position: { x: 720, y: 380 },
                    data: {
                        name: "Pós-Venda",
                        items: [
                            {
                                id: "c_sup",
                                kind: "text",
                                text: "Certo, {primeiro-nome}! Me conte qual foi o problema ou dúvida com o seu pedido que nossa equipe já vai assumir o atendimento.",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "e1", source: "start", sourceHandle: "next", target: "menu_pix" },
                { id: "e2", source: "menu_pix", sourceHandle: "option:opt_pagar", target: "envia_pix" },
                { id: "e3", source: "menu_pix", sourceHandle: "option:opt_comprovante", target: "recebe_comp" },
                { id: "e4", source: "menu_pix", sourceHandle: "option:opt_suporte", target: "suporte_pos" },
                { id: "e5", source: "recebe_comp", sourceHandle: "input:in_comp:valid", target: "http_baixa" },
                { id: "e6", source: "recebe_comp", sourceHandle: "next", target: "http_baixa" },
            ],
        },
    },
    {
        id: "pesquisa-gelinho-sabores",
        name: "Pesquisa de Sabores & Formatos (Ex.: Gelinho)",
        niche: "Pesquisa & Lançamento",
        segment: "Todos os Nichos",
        goal: "recorrencia",
        badge: "Pesquisa ativa",
        revenueHighlight: "Descobre o que o cliente quer comprar antes de lançar novos produtos/ofertas.",
        description: "Pergunta quais sabores e formatos seus clientes preferem, registra sugestões extras e agradece — pronto para disparar para contatos escolhidos e analisar respostas.",
        trigger: { type: "KEYWORD", keyword: "pesquisa", matchType: "CONTAINS" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 200 }, data: {} },
                {
                    id: "boas_vindas_pesquisa",
                    type: "content",
                    position: { x: 320, y: 170 },
                    data: {
                        name: "Convite Pesquisa",
                        items: [
                            {
                                id: "c_pesq_1",
                                kind: "text",
                                text: "Oi, {primeiro-nome}! 👋 Estamos preparando uma novidade especial: vamos começar a fabricar *gelinhos artesanais* e queremos sua opinião rápida (leva menos de 1 minuto)!",
                            },
                            { id: "c_pesq_2", kind: "delay", seconds: 2, typing: true },
                        ],
                    },
                },
                {
                    id: "menu_sabor",
                    type: "menu",
                    position: { x: 660, y: 140 },
                    data: {
                        name: "Sabor Preferido",
                        mode: "poll",
                        question: "Qual linha de sabores de gelinho você mais compraria?",
                        invalidText: "Responda escolhendo uma das opções da enquete ou digitando o número.",
                        maxErrors: 3,
                        expireValue: 2,
                        expireUnit: "days",
                        options: [
                            { id: "sab_ninho_nutella", text: "Ninho com Nutella / Chocolate" },
                            { id: "sab_morango", text: "Morango com Leite Condensado" },
                            { id: "sab_maracuja", text: "Maracujá / Frutas Tropicais" },
                            { id: "sab_coco", text: "Coco Cremoso / Amendoin" },
                            { id: "sab_zero", text: "Opções Zero Açúcar / Fit" },
                        ],
                    },
                },
                {
                    id: "menu_formato",
                    type: "menu",
                    position: { x: 1020, y: 140 },
                    data: {
                        name: "Formato Preferido",
                        mode: "poll",
                        question: "E qual tamanho/formato de gelinho você prefere?",
                        invalidText: "Escolha uma das opções acima para continuar.",
                        maxErrors: 3,
                        expireValue: 2,
                        expireUnit: "days",
                        options: [
                            { id: "fmt_tradicional", text: "Saquinho Tradicional (100ml)" },
                            { id: "fmt_gourmet_grande", text: "Gourmet Grande (150ml)" },
                            { id: "fmt_mini", text: "Mini para Festas / Eventos" },
                            { id: "fmt_kit", text: "Caixa / Kit Misto para Casa" },
                        ],
                    },
                },
                {
                    id: "coleta_sugestao",
                    type: "content",
                    position: { x: 1380, y: 150 },
                    data: {
                        name: "Sugestão Extra",
                        items: [
                            {
                                id: "in_sugestao_sabor",
                                kind: "input",
                                question: "Tem algum outro sabor específico que você gostaria de ver no cardápio? Pode digitar aqui (ou escreva \"nenhum\"):",
                                answerType: "text",
                                fieldKey: "sugestao-sabor",
                                fieldScope: "CONTACT",
                                expireValue: 2,
                                expireUnit: "days",
                                errorMessage: "Digite sua sugestão em texto ou \"nenhum\".",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "agradecimento",
                    type: "content",
                    position: { x: 1740, y: 160 },
                    data: {
                        name: "Agradecimento",
                        items: [
                            {
                                id: "c_obrigado",
                                kind: "text",
                                text: "Muito obrigado pela sua ajuda, {primeiro-nome}! 🙌 Assim que lançarmos os primeiros lotes vamos te avisar com uma condição especial.",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "pg_e1", source: "start", sourceHandle: "next", target: "boas_vindas_pesquisa" },
                { id: "pg_e2", source: "boas_vindas_pesquisa", sourceHandle: "next", target: "menu_sabor" },
                { id: "pg_e3", source: "menu_sabor", sourceHandle: "option:sab_ninho_nutella", target: "menu_formato" },
                { id: "pg_e4", source: "menu_sabor", sourceHandle: "option:sab_morango", target: "menu_formato" },
                { id: "pg_e5", source: "menu_sabor", sourceHandle: "option:sab_maracuja", target: "menu_formato" },
                { id: "pg_e6", source: "menu_sabor", sourceHandle: "option:sab_coco", target: "menu_formato" },
                { id: "pg_e7", source: "menu_sabor", sourceHandle: "option:sab_zero", target: "menu_formato" },
                { id: "pg_e8", source: "menu_formato", sourceHandle: "option:fmt_tradicional", target: "coleta_sugestao" },
                { id: "pg_e9", source: "menu_formato", sourceHandle: "option:fmt_gourmet_grande", target: "coleta_sugestao" },
                { id: "pg_e10", source: "menu_formato", sourceHandle: "option:fmt_mini", target: "coleta_sugestao" },
                { id: "pg_e11", source: "menu_formato", sourceHandle: "option:fmt_kit", target: "coleta_sugestao" },
                { id: "pg_e12", source: "coleta_sugestao", sourceHandle: "input:in_sugestao_sabor:valid", target: "agradecimento" },
                { id: "pg_e13", source: "coleta_sugestao", sourceHandle: "next", target: "agradecimento" },
            ],
        },
    },
    {
        id: "barbearia-agendamento",
        name: "Barbearia — Agendamento & Tabela de Cortes",
        niche: "Barbearia",
        segment: "Beleza & Estética",
        goal: "agendamento",
        badge: "Pronto p/ usar",
        revenueHighlight: "Agenda cortes 24h por dia e incentiva combos (Corte + Barba + Sobrancelha).",
        description: "Recepciona o cliente, mostra serviços (Corte, Barba, Combo), coleta barbeiro e horário preferido, qualifica com IA e avisa a equipe.",
        trigger: { type: "KEYWORD", keyword: "agendar", matchType: "CONTAINS" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "barb_menu",
                    type: "menu",
                    position: { x: 320, y: 120 },
                    data: {
                        name: "Menu Barbearia",
                        mode: "number",
                        question: "Fala, {primeiro-nome}! 💈 Bem-vindo à nossa Barbearia!\nComo posso te ajudar hoje?",
                        invalidText: "Responda apenas com o número da opção (1 a 4).",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_agendar", text: "Agendar Corte / Barba" },
                            { id: "opt_valores", text: "Ver Tabela de Valores" },
                            { id: "opt_endereco", text: "Endereço e Horário de Funcionamento" },
                            { id: "opt_humano", text: "Falar com um Barbeiro" },
                        ],
                    },
                },
                {
                    id: "barb_servico",
                    type: "menu",
                    position: { x: 700, y: 20 },
                    data: {
                        name: "Escolha do Serviço",
                        mode: "number",
                        question: "Show! Qual serviço você deseja agendar?",
                        invalidText: "Escolha uma opção de 1 a 4.",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "srv_corte", text: "Corte Masculino" },
                            { id: "srv_barba", text: "Barba Completa" },
                            { id: "srv_combo", text: "Combo Corte + Barba" },
                            { id: "srv_sobrancelha", text: "Corte + Barba + Sobrancelha" },
                        ],
                    },
                },
                {
                    id: "barb_coleta",
                    type: "content",
                    position: { x: 1080, y: 20 },
                    data: {
                        name: "Dia, Horário e Barbeiro",
                        items: [
                            {
                                id: "in_barb_horario",
                                kind: "input",
                                question: "Qual dia e horário você prefere? (Se tiver preferência de barbeiro, já pode colocar aqui também!)",
                                answerType: "text",
                                fieldKey: "agendamento-barbearia",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Informe o dia e horário desejados em texto.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "barb_ia",
                    type: "action",
                    position: { x: 1440, y: 20 },
                    data: {
                        name: "Resumo IA & Pausa",
                        actions: [
                            {
                                id: "a_barb_ia",
                                type: "ai_qualifier",
                                provider: "auto",
                                systemPrompt:
                                    "Você é o recepcionista de uma barbearia. Resuma em 2 linhas o pedido de agendamento de {nome-completo} ({telefone}) com base na preferência: {agendamento-barbearia}.",
                                saveFieldKey: "resumo-barbearia-ia",
                                saveFieldScope: "CONTACT",
                                replyToContact: false,
                            },
                            {
                                id: "a_barb_pause",
                                type: "pauseAutomation",
                                forever: false,
                                value: 30,
                                unit: "minutes",
                            },
                        ],
                    },
                },
                {
                    id: "barb_ok",
                    type: "content",
                    position: { x: 1780, y: 20 },
                    data: {
                        name: "Confirmação",
                        items: [
                            {
                                id: "c_barb_ok",
                                kind: "text",
                                text: "Anotado, {primeiro-nome}! 💈✂️\n\n📅 Preferência: {agendamento-barbearia}\n\nJá estamos conferindo a agenda e confirmamos seu horário em instantes!",
                            },
                        ],
                    },
                },
                {
                    id: "barb_valores",
                    type: "content",
                    position: { x: 700, y: 260 },
                    data: {
                        name: "Tabela de Valores",
                        items: [
                            {
                                id: "c_barb_val",
                                kind: "text",
                                text: "💈 *Tabela de Valores*\n\n• Corte Masculino: R$ 45,00\n• Barba Completa: R$ 35,00\n• Combo Corte + Barba: R$ 70,00\n• Sobrancelha: R$ 15,00\n\n_(Edite estes valores no editor de fluxos)_\n\nSe quiser agendar agora, basta responder *AGENDAR*!",
                            },
                        ],
                    },
                },
                {
                    id: "barb_end",
                    type: "content",
                    position: { x: 700, y: 420 },
                    data: {
                        name: "Endereço e Horários",
                        items: [
                            {
                                id: "c_barb_end",
                                kind: "text",
                                text: "📍 *Nosso Endereço:* Rua Exemplo, 123 - Centro\n⏰ *Horários:* Terça a Sábado, das 09h às 20h\n\nSe quiser reservar seu horário, digite *AGENDAR*!",
                            },
                        ],
                    },
                },
                {
                    id: "barb_humano",
                    type: "content",
                    position: { x: 700, y: 580 },
                    data: {
                        name: "Atendimento Humano",
                        items: [
                            {
                                id: "c_barb_hum",
                                kind: "text",
                                text: "Beleza, {primeiro-nome}! Já chamei um barbeiro/atendente para falar com você por aqui. 👍",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "b_e1", source: "start", sourceHandle: "next", target: "barb_menu" },
                { id: "b_e2", source: "barb_menu", sourceHandle: "option:opt_agendar", target: "barb_servico" },
                { id: "b_e3", source: "barb_menu", sourceHandle: "option:opt_valores", target: "barb_valores" },
                { id: "b_e4", source: "barb_menu", sourceHandle: "option:opt_endereco", target: "barb_end" },
                { id: "b_e5", source: "barb_menu", sourceHandle: "option:opt_humano", target: "barb_humano" },
                { id: "b_e6", source: "barb_servico", sourceHandle: "option:srv_corte", target: "barb_coleta" },
                { id: "b_e7", source: "barb_servico", sourceHandle: "option:srv_barba", target: "barb_coleta" },
                { id: "b_e8", source: "barb_servico", sourceHandle: "option:srv_combo", target: "barb_coleta" },
                { id: "b_e9", source: "barb_servico", sourceHandle: "option:srv_sobrancelha", target: "barb_coleta" },
                { id: "b_e10", source: "barb_coleta", sourceHandle: "input:in_barb_horario:valid", target: "barb_ia" },
                { id: "b_e11", source: "barb_coleta", sourceHandle: "next", target: "barb_ia" },
                { id: "b_e12", source: "barb_ia", sourceHandle: "next", target: "barb_ok" },
            ],
        },
    },
    {
        id: "manicure-nail-designer",
        name: "Manicure & Nail Designer — Agendamento de Unhas",
        niche: "Manicure & Salão",
        segment: "Beleza & Estética",
        goal: "agendamento",
        badge: "Pronto p/ usar",
        revenueHighlight: "Organiza agenda de alongamento e manutenção sem interromper o atendimento.",
        description: "Apresenta técnicas (Gel, Fibra, Tradicional, Manutenção), verifica se precisa remoção, coleta dia/horário e confirma com a profissional.",
        trigger: { type: "KEYWORD", keyword: "unha", matchType: "CONTAINS" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "man_menu",
                    type: "menu",
                    position: { x: 320, y: 120 },
                    data: {
                        name: "Menu Studio de Unhas",
                        mode: "number",
                        question: "Olá, {primeiro-nome}! 💅 Seja bem-vinda ao nosso Studio!\nQual serviço você gostaria de agendar ou saber valores?",
                        invalidText: "Por favor, responda com o número da opção (1 a 4).",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_along", text: "Alongamento (Fibra / Gel / Molde F1)" },
                            { id: "opt_manut", text: "Manutenção de Alongamento" },
                            { id: "opt_trad", text: "Manicure & Pedicure Tradicional / Blindagem" },
                            { id: "opt_val", text: "Tabela de Valores e Endereço" },
                        ],
                    },
                },
                {
                    id: "man_coleta",
                    type: "content",
                    position: { x: 720, y: 60 },
                    data: {
                        name: "Preferência de Horário",
                        items: [
                            {
                                id: "in_man_hora",
                                kind: "input",
                                question: "Perfeito! Qual dia da semana e período (manhã, tarde ou noite) você prefere? E precisa de remoção de outro procedimento?",
                                answerType: "text",
                                fieldKey: "agendamento-manicure",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Me conte o dia/período preferido em texto.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "man_ia",
                    type: "action",
                    position: { x: 1080, y: 60 },
                    data: {
                        name: "Qualificação IA & Pausa",
                        actions: [
                            {
                                id: "a_man_ia",
                                type: "ai_qualifier",
                                provider: "auto",
                                systemPrompt:
                                    "Você é a assistente de um studio de manicure e nail design. Resuma em 2 linhas o pedido de {nome-completo} ({telefone}) com preferência: {agendamento-manicure}.",
                                saveFieldKey: "resumo-manicure-ia",
                                saveFieldScope: "CONTACT",
                                replyToContact: false,
                            },
                            {
                                id: "a_man_pause",
                                type: "pauseAutomation",
                                forever: false,
                                value: 30,
                                unit: "minutes",
                            },
                        ],
                    },
                },
                {
                    id: "man_ok",
                    type: "content",
                    position: { x: 1440, y: 60 },
                    data: {
                        name: "Confirmação",
                        items: [
                            {
                                id: "c_man_ok",
                                kind: "text",
                                text: "Anotadinho, {primeiro-nome}! 💅✨\n\nRecebemos sua preferência ({agendamento-manicure}) e já vamos te mandar os horários disponíveis para confirmar!",
                            },
                        ],
                    },
                },
                {
                    id: "man_valores",
                    type: "content",
                    position: { x: 720, y: 300 },
                    data: {
                        name: "Valores e Endereço",
                        items: [
                            {
                                id: "c_man_val",
                                kind: "text",
                                text: "💅 *Tabela de Serviços*\n\n• Pé e Mão Tradicional: R$ 65,00\n• Esmaltação em Gel / Blindagem: R$ 90,00\n• Alongamento Fibra / Gel: R$ 180,00\n• Manutenção: R$ 120,00\n\n📍 Endereço: Rua Exemplo, 123\n_(Personalize estes valores no editor)_\n\nPara agendar, basta responder *UNHA*!",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "m_e1", source: "start", sourceHandle: "next", target: "man_menu" },
                { id: "m_e2", source: "man_menu", sourceHandle: "option:opt_along", target: "man_coleta" },
                { id: "m_e3", source: "man_menu", sourceHandle: "option:opt_manut", target: "man_coleta" },
                { id: "m_e4", source: "man_menu", sourceHandle: "option:opt_trad", target: "man_coleta" },
                { id: "m_e5", source: "man_menu", sourceHandle: "option:opt_val", target: "man_valores" },
                { id: "m_e6", source: "man_coleta", sourceHandle: "input:in_man_hora:valid", target: "man_ia" },
                { id: "m_e7", source: "man_coleta", sourceHandle: "next", target: "man_ia" },
                { id: "m_e8", source: "man_ia", sourceHandle: "next", target: "man_ok" },
            ],
        },
    },
    {
        id: "seguradora-protecao-veicular",
        name: "Seguradora & Proteção Veicular — Cotação e Renovação",
        niche: "Seguradora & Proteção",
        segment: "Automotivo",
        goal: "vendas",
        badge: "Alta conversão",
        revenueHighlight: "Qualifica cotações de veículos e renovações em segundos para o consultor fechar.",
        description: "Qualifica leads de seguro/proteção veicular coletando modelo, ano, placa e CEP/cidade, gera resumo IA para o consultor e atende renovações e sinistros.",
        trigger: { type: "KEYWORD", keyword: "cotação", matchType: "CONTAINS" },
        graph: {
            nodes: [
                { id: "start", type: "start", position: { x: 60, y: 180 }, data: {} },
                {
                    id: "seg_menu",
                    type: "menu",
                    position: { x: 320, y: 120 },
                    data: {
                        name: "Menu Seguradora",
                        mode: "number",
                        question: "Olá, {primeiro-nome}! 🛡️ Bem-vindo à nossa Central de Proteção & Seguros.\nComo podemos ajudar você hoje?",
                        invalidText: "Responda apenas com o número da opção desejada (1 a 4).",
                        maxErrors: 3,
                        expireValue: 1,
                        expireUnit: "days",
                        options: [
                            { id: "opt_cotacao", text: "Fazer Cotação (Carro / Moto / Caminhão)" },
                            { id: "opt_renov", text: "Renovar meu Seguro / Proteção" },
                            { id: "opt_assist", text: "Assistência 24h / Boleto / Suporte" },
                            { id: "opt_consultor", text: "Falar direto com um Consultor" },
                        ],
                    },
                },
                {
                    id: "seg_coleta",
                    type: "content",
                    position: { x: 720, y: 20 },
                    data: {
                        name: "Dados do Veículo",
                        items: [
                            {
                                id: "in_veiculo",
                                kind: "input",
                                question: "Ótimo! Para montarmos sua cotação rapidinho, informe o *Modelo e Ano* do veículo (ex: Onix LT 2022 ou Caminhão FH 540 2021):",
                                answerType: "text",
                                fieldKey: "modelo-veiculo",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Informe o modelo e ano do veículo em texto.",
                                maxAttempts: 2,
                            },
                            {
                                id: "in_placa_cep",
                                kind: "input",
                                question: "Agora informe a *Placa* (ou escreva 0KM) e a *Cidade / CEP* onde o veículo circula:",
                                answerType: "text",
                                fieldKey: "placa-cep",
                                fieldScope: "CONTACT",
                                expireValue: 1,
                                expireUnit: "days",
                                errorMessage: "Informe a placa e a cidade/CEP para continuarmos.",
                                maxAttempts: 2,
                            },
                        ],
                    },
                },
                {
                    id: "seg_ia",
                    type: "action",
                    position: { x: 1120, y: 20 },
                    data: {
                        name: "Qualificação IA & Encaminhamento",
                        actions: [
                            {
                                id: "a_seg_ia",
                                type: "ai_qualifier",
                                provider: "auto",
                                systemPrompt:
                                    "Você é um assistente comercial de proteção veicular e seguros. Monte um briefing curto para o consultor sobre o lead {nome-completo} ({telefone}): Veículo={modelo-veiculo}, Placa/CEP={placa-cep}. Indique categoria (Passeio/Moto/Pesado) e prioridade.",
                                saveFieldKey: "resumo-cotacao-ia",
                                saveFieldScope: "CONTACT",
                                replyToContact: false,
                            },
                            {
                                id: "a_seg_pause",
                                type: "pauseAutomation",
                                forever: false,
                                value: 45,
                                unit: "minutes",
                            },
                        ],
                    },
                },
                {
                    id: "seg_ok",
                    type: "content",
                    position: { x: 1480, y: 20 },
                    data: {
                        name: "Confirmação da Cotação",
                        items: [
                            {
                                id: "c_seg_ok",
                                kind: "text",
                                text: "Perfeito, {primeiro-nome}! ✅\n\n🚗 Veículo: {modelo-veiculo}\n📍 Placa / Região: {placa-cep}\n\nUm de nossos consultores já está calculando a melhor proposta e te envia aqui no WhatsApp em instantes!",
                            },
                        ],
                    },
                },
                {
                    id: "seg_assist",
                    type: "content",
                    position: { x: 720, y: 300 },
                    data: {
                        name: "Assistência 24h / Suporte",
                        items: [
                            {
                                id: "c_seg_ass",
                                kind: "text",
                                text: "🆘 *Central de Assistência 24h:* 0800-000-0000\n_(Edite para o número real da sua central)_\n\nPara 2ª via de boleto ou suporte administrativo, aguarde um instante que nossa equipe já vai te atender por aqui!",
                            },
                        ],
                    },
                },
            ],
            edges: [
                { id: "s_e1", source: "start", sourceHandle: "next", target: "seg_menu" },
                { id: "s_e2", source: "seg_menu", sourceHandle: "option:opt_cotacao", target: "seg_coleta" },
                { id: "s_e3", source: "seg_menu", sourceHandle: "option:opt_renov", target: "seg_coleta" },
                { id: "s_e4", source: "seg_menu", sourceHandle: "option:opt_assist", target: "seg_assist" },
                { id: "s_e5", source: "seg_menu", sourceHandle: "option:opt_consultor", target: "seg_assist" },
                { id: "s_e6", source: "seg_coleta", sourceHandle: "input:in_placa_cep:valid", target: "seg_ia" },
                { id: "s_e7", source: "seg_coleta", sourceHandle: "next", target: "seg_ia" },
                { id: "s_e8", source: "seg_ia", sourceHandle: "next", target: "seg_ok" },
            ],
        },
    },
];

function enrichTemplatesWithBackHint(templates: FlowTemplate[]): FlowTemplate[] {
    const BACK_HINT = "\n\n_(Escolheu a opção errada? Digite *0* ou *MENU* para voltar ao menu principal.)_";
    const SUBMENU_HINT = "\n\n_(Digite *0* para voltar ao menu principal.)_";

    return templates.map((tpl) => {
        const menuNodes = tpl.graph.nodes.filter((n) => n.type === "menu");
        if (menuNodes.length === 0) return tpl;
        const primaryMenuId = menuNodes[0].id;

        const nodes = tpl.graph.nodes.map((node) => {
            if (node.type === "content") {
                const data = node.data as any;
                if (!Array.isArray(data.items)) return node;
                let changed = false;
                const items = data.items.map((item: any) => {
                    if (item.kind === "input" && typeof item.question === "string" && !/menu principal/i.test(item.question)) {
                        changed = true;
                        return { ...item, question: `${item.question}${BACK_HINT}` };
                    }
                    return item;
                });
                return changed ? { ...node, data: { ...data, items } } : node;
            }

            if (node.type === "menu") {
                const data = node.data as any;
                const isSubmenu = node.id !== primaryMenuId;
                const nextQuestion =
                    isSubmenu && typeof data.question === "string" && !/menu principal/i.test(data.question)
                        ? `${data.question}${SUBMENU_HINT}`
                        : data.question;
                const nextInvalid =
                    typeof data.invalidText === "string" && !/0|menu/i.test(data.invalidText)
                        ? `${data.invalidText} Ou digite *0* para ver o menu principal novamente.`
                        : data.invalidText;
                return { ...node, data: { ...data, question: nextQuestion, invalidText: nextInvalid } };
            }

            return node;
        });

        return {
            ...tpl,
            graph: {
                ...tpl.graph,
                nodes,
            },
        };
    });
}

export const FLOW_TEMPLATES: FlowTemplate[] = enrichTemplatesWithBackHint([
    ...CORE_FLOW_TEMPLATES,
    ...GROWTH_FLOW_TEMPLATES,
]);
