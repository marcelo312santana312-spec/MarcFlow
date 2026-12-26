export type KbCategory =
    | "primeiros-passos"
    | "chat"
    | "crm"
    | "fluxos"
    | "agenda"
    | "formularios-qr"
    | "afiliados"
    | "problemas";

export interface KbArticle {
    id: string;
    category: KbCategory;
    title: string;
    summary: string;
    badge?: string;
    readMinutes: number;
    keywords: string[];
    steps: string[];
    practicalExample: {
        title: string;
        scenario: string;
        result: string;
    };
    tip?: string;
    actionHref?: string;
    actionLabel?: string;
}

export const KB_CATEGORIES: Array<{ id: "all" | KbCategory; label: string }> = [
    { id: "all", label: "Todos os guias" },
    { id: "primeiros-passos", label: "Primeiros Passos" },
    { id: "chat", label: "Chat & Arquivos" },
    { id: "crm", label: "CRM & Dashboard" },
    { id: "fluxos", label: "Fluxos & IA" },
    { id: "agenda", label: "Agenda & Férias" },
    { id: "formularios-qr", label: "QR Code & Forms" },
    { id: "afiliados", label: "Afiliados & Ofertas" },
    { id: "problemas", label: "Solução de Problemas" },
];

export const KB_ARTICLES: KbArticle[] = [
    {
        id: "conectar-whatsapp",
        category: "primeiros-passos",
        title: "Como conectar seu WhatsApp e trocar QR Code sem perder dados",
        summary: "Aprenda a criar uma sessão, escanear o QR Code e a diferença entre Desconectar e Excluir.",
        badge: "Essencial",
        readMinutes: 2,
        keywords: ["whatsapp", "qr code", "sessao", "conectar", "desconectar", "excluir", "trocar"],
        steps: [
            "Acesse o menu Sessões no painel lateral e clique em Nova Sessão.",
            "Dê um nome claro (ex.: Comercial Principal ou Portaria) e aguarde o QR Code aparecer.",
            "No celular, abra o WhatsApp → Aparelhos Conectados → Conectar um aparelho e escaneie o código.",
            "Se algum dia precisar renovar o QR Code, clique sempre em 'Desconectar (trocar QR Code)' — NUNCA em Excluir, pois desconectar preserva 100% dos seus cards do CRM e conversas.",
        ],
        practicalExample: {
            title: "Exemplo: Empresa com 2 números (Vendas e Pós-venda)",
            scenario: "Você conecta o número de Vendas e o de Suporte na mesma conta. No topo do sistema, alterna entre os dois números em 1 clique — e no CRM pode filtrar por número ou ver tudo consolidado.",
            result: "A equipe inteira atende pelo computador sem dividir celular físico e sem perder o histórico se um vendedor sair.",
        },
        tip: "Se aparecer o banner amarelo 'Recebimento travado — Trocar QR Code', basta clicar em Trocar QR Code e escanear novamente (leva 30 segundos e mantém todos os cards).",
        actionHref: "/dashboard/sessions",
        actionLabel: "Ir para Sessões",
    },
    {
        id: "equipe-e-marca",
        category: "primeiros-passos",
        title: "Cadastrar equipe, permissões e colocar sua logo/cores (White-Label)",
        summary: "Adicione consultores/vendedores com acesso controlado e deixe o sistema com a identidade visual da sua empresa.",
        badge: "Personalização",
        readMinutes: 2,
        keywords: ["equipe", "atendente", "consultor", "vendedor", "logo", "cor", "marca", "white-label", "branding"],
        steps: [
            "Em Equipe & Atendentes, cadastre cada consultor com e-mail e senha individuais.",
            "Em Acesso às Sessões, defina quais números de WhatsApp cada atendente pode visualizar.",
            "Em Identidade Visual, envie a logo da sua empresa e escolha a cor principal e a cor do menu lateral.",
            "Sua logo e cor passam a aparecer no painel e também nos seus Formulários Públicos de QR Code!",
        ],
        practicalExample: {
            title: "Exemplo: Corretora com 4 consultores",
            scenario: "O dono configura a coluna 'Novos Leads' como 'Somente ADM'. Assim, só o administrador enxerga os leads recém-chegados e distribui manualmente para cada consultor.",
            result: "Acaba a disputa por leads na fila: cada consultor enxerga apenas os clientes atribuídos a ele.",
        },
        actionHref: "/dashboard/branding",
        actionLabel: "Personalizar Identidade Visual",
    },
    {
        id: "chat-arquivos-e-contatos",
        category: "chat",
        title: "Enviar PDF, Word, Excel, ZIP e salvar nome do contato no Chat",
        summary: "Envie documentos de até 25 MB com visualização inline de PDF e salve o nome real do cliente direto da conversa.",
        badge: "Dia a dia",
        readMinutes: 2,
        keywords: ["pdf", "word", "excel", "xlsx", "docx", "zip", "arquivo", "documento", "contato", "salvar nome", "chat"],
        steps: [
            "No Chat, clique no ícone de clipe (Anexar) ao lado da caixa de mensagem e escolha Arquivo / Doc.",
            "Selecione qualquer formato até 25 MB: PDF, Word (.doc/.docx), Excel (.xls/.xlsx/.csv), PowerPoint, ZIP/RAR, XML, TXT ou DWG.",
            "PDFs recebidos ou enviados podem ser abertos direto dentro da conversa clicando no card do arquivo.",
            "Para salvar ou corrigir o nome de um contato, clique no nome/número no topo da conversa e use o campo 'Salvar nome do contato'.",
        ],
        practicalExample: {
            title: "Exemplo: Loja de Material de Construção enviando orçamento",
            scenario: "O vendedor monta a planilha de orçamento no Excel ou gera o PDF, anexa direto no Chat e o cliente recebe na hora com nome e extensão certinhos.",
            result: "Tudo fica registrado no histórico da conversa e vinculado ao card do CRM.",
        },
        tip: "Quando você responde manualmente um cliente no Chat, o bot pausa automaticamente por 30 minutos para aquela conversa para não atrapalhar seu atendimento humano.",
        actionHref: "/dashboard/chat",
        actionLabel: "Abrir Chat",
    },
    {
        id: "crm-radar-dashboard-relatorio",
        category: "crm",
        title: "Usar o CRM Kanban, Radar de Dinheiro Parado, Dashboard e Modo Dono",
        summary: "Controle orçamentos, descubra quanto dinheiro está esfriando no funil e receba o resumo semanal no WhatsApp.",
        badge: "Gera Receita",
        readMinutes: 3,
        keywords: ["crm", "kanban", "radar", "dinheiro parado", "dashboard", "grafico", "relatorio semanal", "modo dono", "follow-up"],
        steps: [
            "Na aba Funil Kanban, arraste cards entre etapas e defina valor, prioridade (Urgente/Alta/Normal/Baixa) e data de Follow-up.",
            "Observe a barra 'Radar de Dinheiro Parado' no topo do Kanban: clique em 'Parados +48h' ou 'Follow-ups vencidos' para filtrar na hora quem precisa de cobrança.",
            "Clique na aba Dashboard para ver 6 KPIs executivos, evolução de vendas, gargalos por etapa, desempenho por WhatsApp e ranking de vendedores.",
            "Clique em Automações WhatsApp ↔ CRM para ativar o 'Relatório Executivo Semanal no WhatsApp (Modo Dono)' com dia, horário e botão de teste imediato.",
        ],
        practicalExample: {
            title: "Exemplo: Recuperando R$ 12.000 parados em orçamentos",
            scenario: "Toda quarta-feira, o gerente clica em 'Parados +48h' no Radar, vê 6 orçamentos sem resposta e envia um follow-up rápido. Na sexta às 18h, recebe no próprio WhatsApp o resumo completo da semana.",
            result: "Nenhum orçamento caro fica esquecido e o dono acompanha o comercial mesmo fora do escritório.",
        },
        actionHref: "/dashboard/crm",
        actionLabel: "Abrir CRM",
    },
    {
        id: "fluxos-templates-gatilhos",
        category: "fluxos",
        title: "Criar fluxos em 1 clique com Templates e configurar o Gatilho Inicial",
        summary: "Use um dos 20 templates prontos, escolha o gatilho certo em 1 clique e permita voltar ao menu com 0 ou MENU.",
        badge: "Essencial",
        readMinutes: 3,
        keywords: ["fluxo", "template", "gatilho", "primeira mensagem", "qualquer mensagem", "palavra-chave", "voltar", "menu", "publicar"],
        steps: [
            "Acesse Fluxos e clique em Templates Prontos: filtre por objetivo (Vender, Agendar, Recorrência, Recuperação) ou segmento e clique em 'Usar este template'.",
            "Edite os textos com o nome da sua empresa, preços e endereço.",
            "Clique em Gatilhos no topo e escolha 1 dos 3 cartões rápidos: 'Atender todo cliente novo' (Recomendado), 'Responder qualquer msg (Menu 24h)' ou 'Por palavra-chave'.",
            "Clique em Publicar no topo para ativar. Em qualquer etapa, se o cliente errar a opção, basta digitar 0, MENU ou VOLTAR para retornar ao menu principal!",
        ],
        practicalExample: {
            title: "Exemplo: Condomínio atendendo moradores 24h",
            scenario: "A síndica ativa o template 'Condomínio & Portaria', edita o horário da recepção para retirada de encomendas e escolhe o gatilho 'Responder qualquer msg (Menu 24h)'.",
            result: "80% das perguntas repetitivas (horário de encomenda, obra, mudança e silêncio) são respondidas na hora sem sobrecarregar a portaria.",
        },
        tip: "Sempre clique em Publicar após editar um fluxo. Use o botão Diagnóstico no topo do editor para conferir se está tudo verde.",
        actionHref: "/dashboard/flows",
        actionLabel: "Abrir Fluxos",
    },
    {
        id: "agenda-automatica-ferias",
        category: "agenda",
        title: "Agendamento Automático no WhatsApp + Bloqueio de Férias e Recesso",
        summary: "Deixe o cliente escolher o dia, veja só os horários livres e trave automaticamente na agenda respeitando suas férias.",
        badge: "Novo",
        readMinutes: 3,
        keywords: ["agenda", "agendamento", "barbearia", "manicure", "clinica", "ferias", "recesso", "feriado", "bloquear", "horario"],
        steps: [
            "Acesse Agenda e clique no botão 'Expediente & Férias' no topo.",
            "Na aba Horário de Funcionamento, marque os dias de atendimento (ex.: Ter a Sáb), horário de abertura/fechamento, almoço, duração (ex.: 45 min) e quantos atendimentos simultâneos aceita (ex.: 2 barbeiros).",
            "Na aba Férias & Bloqueios, cadastre feriados ou recessos (ex.: 24/12 a 02/01 — 'Recesso de Fim de Ano') por dia inteiro ou faixa de horário.",
            "No Editor de Fluxos, adicione a ação 'Agendamento Automático na Agenda' (já vem pronta no template Barbearia!).",
        ],
        practicalExample: {
            title: "Exemplo: Cliente agendando corte na Barbearia às 23h",
            scenario: "O cliente manda 'oi' à noite, escolhe Corte + Barba e digita 'amanhã'. O bot checa sua agenda real, vê que 14h já está ocupado e envia só os horários livres (1. 09:00, 2. 10:30, 3. 15:30). Ele responde '2', o sistema trava 10:30 na Agenda como Confirmado e programa lembretes 24h e 2h antes.",
            result: "Se o cliente pedir dia 25/12, o bot avisa automaticamente: 'Estamos fechados em 25/12 (Recesso de Fim de Ano). Escolha outra data!'",
        },
        actionHref: "/dashboard/agenda",
        actionLabel: "Configurar Agenda & Férias",
    },
    {
        id: "formularios-publicos-qrcode",
        category: "formularios-qr",
        title: "Criar Formulários Públicos com QR Code para Imprimir integrados ao CRM",
        summary: "Cole QR Codes em áreas comuns, balcões ou Instagram — cada envio vira um card no Kanban e confirma no WhatsApp.",
        badge: "Novo",
        readMinutes: 3,
        keywords: ["formulario", "forms", "qr code", "cartaz", "imprimir", "condominio", "elevador", "reclamacao", "solicitacao", "orcamento"],
        steps: [
            "Vá em CRM → aba 'QR Code & Forms' e clique em 'Novo Formulário QR Code'.",
            "Use um modelo pronto (Condomínio ou Orçamento) ou personalize título, local (ex.: Elevador Torre A), funil/etapa de destino e categorias em chips.",
            "Monte quantos campos personalizados quiser (Texto curto, Texto longo, Número, Data ou Lista de opções) e acompanhe o preview ao vivo no celular à direita.",
            "Salve e clique em 'Baixar Cartaz QR' para imprimir e colar no local. Se precisar alterar campos depois, clique no ícone de lápis (Editar) — o mesmo QR Code já impresso continua funcionando!",
        ],
        practicalExample: {
            title: "Exemplo: Síndica coletando manutenção no elevador",
            scenario: "O morador aponta a câmera do celular pro cartaz no elevador, seleciona 'Manutenção', informa Torre B Apto 42 e relata uma lâmpada queimada.",
            result: "Na hora nasce o card '[Manutenção] Torre B Apto 42 — João' no Kanban da administração e o morador recebe o protocolo REQ-XXXXX no WhatsApp!",
        },
        actionHref: "/dashboard/crm",
        actionLabel: "Ir para QR Code & Forms",
    },
    {
        id: "fluxo-nao-disparou-teste",
        category: "problemas",
        title: "Meu fluxo não disparou quando testei no meu celular — como resolver?",
        summary: "As 4 causas mais comuns quando você testa um fluxo no próprio número e como destravar em 10 segundos.",
        badge: "Solução Rápida",
        readMinutes: 2,
        keywords: ["nao disparou", "nao funcionou", "teste", "diagnostico", "resetar", "pausado", "primeira mensagem", "erro"],
        steps: [
            "Abra o fluxo no Editor e clique no botão 'Diagnóstico' no topo: ele mostra um checklist verde/vermelho dizendo exatamente o que falta.",
            "Verifique se clicou em Publicar e se o status do fluxo está como Ativo (verde).",
            "Se o gatilho for 'Primeira mensagem', ele não dispara de novo para um número que já conversou antes — clique em Diagnóstico → 'Resetar contato para teste' e informe seu número.",
            "Se você enviou uma mensagem manual recentemente para esse número, o atendimento humano pausa o bot por 30 min (o Reset de teste também limpa essa pausa!).",
        ],
        practicalExample: {
            title: "Exemplo: Testando 3 vezes seguidas no próprio WhatsApp",
            scenario: "Você ajusta um texto do fluxo, clica em Publicar, abre Diagnóstico → Resetar contato para teste com seu número e manda 'oi' novamente.",
            result: "O fluxo dispara na hora como se fosse um cliente novo, sem precisar usar outro chip.",
        },
        actionHref: "/dashboard/flows",
        actionLabel: "Abrir Diagnóstico nos Fluxos",
    },
    {
        id: "sincronismo-sessao-qr",
        category: "problemas",
        title: "Mensagens não estão chegando ou apareceu 'Trocar QR Code' — o que fazer?",
        summary: "Entenda quando basta aguardar e quando renovar o pareamento do WhatsApp sem perder histórico.",
        badge: "Solução Rápida",
        readMinutes: 2,
        keywords: ["sincronismo", "nao chega", "travado", "qr code", "desconectar", "reiniciar", "banimento", "disparo"],
        steps: [
            "Se uma sessão consegue ENVIAR mensagens, mas parou de RECEBER respostas dos clientes, a chave de pareamento do WhatsApp ficou desalinhada.",
            "Atenção: clicar apenas em 'Reiniciar' reaproveita a chave antiga e não destrava esse caso.",
            "Vá em Sessões → Gerenciar na sessão afetada → clique em 'Desconectar (trocar QR Code)' (nunca em Excluir).",
            "No celular, vá em WhatsApp → Aparelhos Conectados, remova o aparelho antigo se ainda aparecer e escaneie o novo QR Code.",
        ],
        practicalExample: {
            title: "Exemplo: Renovando QR em 30 segundos sem perder CRM",
            scenario: "A atendente desconecta e escaneia o novo QR na mesma sessão. Todos os cards do CRM, notas, responsáveis e conversas antigas permanecem intactos.",
            result: "O recebimento e os fluxos automáticos voltam a funcionar instantaneamente.",
        },
        tip: "Para disparos em massa (ex.: final de ano), envie em lotes seguros de 200–300 contatos/dia por chip aquecido com intervalo de 30–60s e frase 'responda SAIR' para evitar bloqueios do WhatsApp.",
        actionHref: "/dashboard/sessions",
        actionLabel: "Verificar Sessões",
    },
    {
        id: "afiliados-buscadores-shopee-ml",
        category: "afiliados",
        title: "Buscador Automático de Ofertas Shopee e Mercado Livre (Piloto Automático)",
        summary: "Deixe o MarcFlow buscar descontos reais por categoria direto nas APIs oficiais da Shopee e do Mercado Livre e postar nos seus grupos sem precisar de grupo de origem.",
        badge: "Afiliados",
        readMinutes: 3,
        keywords: ["afiliado", "shopee", "mercado livre", "ofertas", "buscador", "client id", "client secret", "categoria", "farmacia", "promocoes"],
        steps: [
            "Abra Recursos Extras → Links de Afiliados e expanda 'Credenciais Shopee & Mercado Livre' para salvar seu App ID/Secret da Shopee e seu Cookie/Token do Mercado Livre.",
            "Para buscar ofertas no Mercado Livre automaticamente, expanda 'Buscador Automático de Ofertas Mercado Livre' e cole também o Client ID e Client Secret do seu app criado no Mercado Livre Developers.",
            "Escolha uma ou mais categorias (ex.: Farmácia & Beleza, Casa, Pet, Eletrônicos ou Todas), defina o desconto mínimo, os horários do dia e o(s) grupo(s) de destino.",
            "Ative o botão 'Ligado' e clique em 'Buscar oferta de teste' ou 'Postar 1 oferta agora' para ver o cartão clicável chegando no seu grupo.",
        ],
        practicalExample: {
            title: "Exemplo: Grupo de ofertas de Farmácia & Beleza",
            scenario: "Você seleciona apenas a categoria 'Farmácia & Beleza' com desconto mínimo de 20% e horários das 08:30 às 21:00.",
            result: "O MarcFlow busca automaticamente ofertas reais da categoria, converte para o seu link de afiliado e posta como cartão de pré-visualização clicável — ao tocar na foto, o cliente abre direto o seu link.",
        },
        tip: "Use a opção 'Filtro de Qualidade Real' (nota mínima ≥ 4.5⭐ e vendas mínimas na Shopee, ou Só Frete Grátis no Mercado Livre) para postar apenas produtos confiáveis.",
        actionHref: "/dashboard/affiliates",
        actionLabel: "Abrir Links de Afiliados",
    },
    {
        id: "afiliados-captador-grupos-e-copy-ia",
        category: "afiliados",
        title: "Captador de Ofertas de Grupos, Cartão Clicável e Copy com IA",
        summary: "Espelhe ofertas de grupos de origem já trocando o link pelo seu de afiliado, com reescrita persuasiva por IA e pré-visualização clicável no WhatsApp.",
        badge: "Conversão",
        readMinutes: 3,
        keywords: ["captador", "espelho", "grupo de origem", "copy com ia", "inteligencia artificial", "pre-visualizacao", "imagem clicavel", "meli.la"],
        steps: [
            "Em Links de Afiliados, expanda 'Captador Automático de Ofertas de Grupos'.",
            "Selecione o(s) grupo(s) de Origem (onde chegam promoções) e o(s) seu(s) grupo(s) de Destino.",
            "Defina o limite diário (ex.: 10 ofertas/dia), intervalo mínimo entre postagens (ex.: 30 min) e, se quiser, filtre por categoria ou palavras bloqueadas.",
            "Marque 'Copy com IA' para transformar títulos técnicos em chamadas curtas e persuasivas usando a IA configurada na sua sessão (Groq, Gemini ou OpenRouter).",
        ],
        practicalExample: {
            title: "Exemplo: Oferta chega no grupo de origem e vai pro seu grupo com sua comissão",
            scenario: "Uma promoção com link meli.la ou s.shopee.com.br cai no grupo de origem. O MarcFlow valida o produto, troca o link pelo seu, melhora o texto com IA e posta como cartão clicável.",
            result: "A foto já aparece pronta sem precisar clicar em baixar, e quando o membro toca na imagem abre direto o seu link de afiliado.",
        },
        tip: "O sistema possui proteção anti-loop (nunca reposta do grupo de destino) e anti-duplicadas de 24h por produto.",
        actionHref: "/dashboard/affiliates",
        actionLabel: "Configurar Captador de Grupos",
    },
    {
        id: "afiliados-cliques-vitrine-status-enquete",
        category: "afiliados",
        title: "Ranking de Cliques (/go/...), Vitrine Pública (Bio), Enquete Semanal e Status",
        summary: "Meça cliques reais por oferta e melhor horário, publique a Vitrine Automática na bio do Instagram e engaje seu grupo com Enquetes e Status.",
        badge: "Novo",
        readMinutes: 3,
        keywords: ["cliques", "go", "ranking", "melhor horario", "vitrine", "ofertas", "link na bio", "instagram", "enquete", "status", "oferta campea"],
        steps: [
            "Mantenha marcada a opção 'Rastrear cliques (/go/...)' nos Buscadores ou no Captador — o link redireciona instantaneamente para Shopee/ML mantendo 100% da sua comissão.",
            "Abra 'Ranking de Cliques & Melhor Horário' para ver quais ofertas mais geraram cliques reais (robôs de prévia são ignorados) e qual horário do dia dá mais resultado.",
            "Para liberar sua Vitrine Pública (/ofertas/seu-slug), salve seu slug em 'Site Público de Conversão de Links' e copie o link pronto na seção 'Engajamento, Status & Vitrine Pública'.",
            "Na mesma seção, ligue a 'Enquete Automática Semanal' (para perguntar ao grupo qual categoria querem ver) e a 'Oferta Campeã do Dia no Status' (para postar a melhor oferta no seu Status do WhatsApp).",
        ],
        practicalExample: {
            title: "Exemplo: Bio do Instagram + Status + Grupo trabalhando juntos",
            scenario: "Todo achado que o robô posta no grupo aparece na hora na sua Vitrine /ofertas/sua-loja e às 18:30 a oferta de maior desconto vai pro seu Status do WhatsApp.",
            result: "Você vende tanto para quem está no grupo quanto para seguidores do Instagram e contatos salvos no celular — tudo no piloto automático.",
        },
        actionHref: "/dashboard/affiliates",
        actionLabel: "Abrir Engajamento & Cliques",
    },
];
