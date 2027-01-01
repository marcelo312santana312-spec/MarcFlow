export type ChangelogCategory = "feature" | "improvement" | "fix" | "security";

export interface ChangelogItem {
    category: ChangelogCategory;
    title: string;
    description: string;
}

export interface ChangelogRelease {
    version: string;
    date: string; // YYYY-MM-DD
    title: string;
    summary: string;
    items: ChangelogItem[];
}

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
    {
        version: "v2.23.2",
        date: "2027-01-01",
        title: "Vitrine de Ofertas: Botão e Banner Personalizáveis para Entrar no Grupo VIP",
        summary: "Cada cliente agora pode cadastrar o link do seu Grupo VIP (WhatsApp, Telegram ou Comunidade) e personalizar o texto do botão na configuração do Site Público, exibindo um botão no topo e um banner chamativo na Vitrine de Ofertas (/ofertas/...) para atrair novos membros.",
        items: [
            {
                category: "feature",
                title: "Botão e Banner de Grupo VIP personalizáveis na Vitrine Pública",
                description: "Adicionados os campos 'Link do Grupo VIP' e 'Texto do botão do grupo' em Afiliados → Site Público. Quando preenchido, a Vitrine exibe automaticamente o botão no cabeçalho fixo e o banner promocional para levar visitantes direto para o grupo do cliente.",
            },
        ],
    },
    {
        version: "v2.23.1",
        date: "2027-01-01",
        title: "Estúdio IA: Extração Completa de Produto ML/Shopee (API Oficial + Preço, Descrição e Fotos HD)",
        summary: "Corrigido o botão 'Puxar Foto & Dados' no Estúdio IA: bloqueados títulos de login como 'Mercado Libre', integrada consulta à API oficial do Mercado Livre (OAuth + Cookie afiliado) e Shopee GraphQL, extraindo título, preço, desconto, descrição/ficha técnica e até 4 fotos HD automaticamente.",
        items: [
            {
                category: "fix",
                title: "Fim do título 'Mercado Libre' e importação automática de preço, desconto e descrição",
                description: "O importador agora lê o ID do anúncio (incluindo wid= no link), consulta a API oficial do Mercado Livre/Shopee e JSON-LD com fallback inteligente pelo slug da URL, preenchendo nome, preço, desconto, descrição e até 4 fotos.",
            },
        ],
    },
    {
        version: "v2.23.0",
        date: "2027-01-01",
        title: "Estúdio IA: Novo Modo 'Antes vs Depois Dark Pro' (Carrossel 3D, Timer Circular, Avatar Falando e CTA Direct)",
        summary: "Novo 3º formato oficial para vídeos virais 9:16 inspirado em vídeos de altíssima retenção: fundo dark com grade 3D em perspectiva dourada, cronômetro circular regressivo, barra segmentada, cards 3D comparativos ANTES (vermelho) × DEPOIS (verde neon), avatar pixel-art falando sincronizado com a voz e CTA com raios dourados + simulação de comentário e Direct.",
        items: [
            {
                category: "feature",
                title: "Novo formato 'Antes vs Depois Pro' com carrossel 3D e timer de retenção",
                description: "Cada cena contrasta visualmente ANTES (vermelho com carimbo de impacto) × DEPOIS (verde neon com gráficos subindo, barras comparativas, cursor clicando e popups +1) com transições em carrossel horizontal 3D a 30 fps.",
            },
            {
                category: "improvement",
                title: "'Antes vs Depois Pro' definido como formato padrão + Cena 1 dinâmica para produtos",
                description: "O modo Antes vs Depois Dark Pro agora é o primeiro card (padrão) ao abrir Vídeos Virais, e o card ANTES da Cena 1 se adapta automaticamente a produtos físicos e serviços com alerta visual limpo.",
            },
            {
                category: "feature",
                title: "Avatar Pixel-Art 2D articulado falando sincronizado com o áudio",
                description: "O avatar no canto inferior esquerdo (sem caixinha) movimenta a boca no ritmo exato das palavras narradas e pisca naturalmente, acompanhado por legendas limpas branco + amarelo elétrico (#facc15).",
            },
        ],
    },
    {
        version: "v2.22.6",
        date: "2027-01-01",
        title: "Estúdio IA: Apresentador Integrado Sem Caixinha (Gancho & CTA), Padrão Limpo e Legendas Folgadas",
        summary: "Removida a moldura quadrada do apresentador no canto: agora o padrão é 100% limpo ('Só Produto') e, quando ativado, o personagem 2D/3D entra recortado sem fundo branco apenas no Gancho e no CTA final. Ajustado também o espaçamento das legendas em destaque.",
        items: [
            {
                category: "improvement",
                title: "Apresentador 2D/3D recortado integrado apenas no Gancho e no CTA",
                description: "Eliminado o card estático no canto: o padrão agora é 'Só Produto' (palco 100% limpo) e, ao escolher um apresentador, ele entra sem caixa branca com recorte suave apenas na abertura e no clique do CTA.",
            },
            {
                category: "fix",
                title: "Espaçamento corrigido em palavras longas das legendas sincronizadas",
                description: "Aumentado o espaçamento horizontal entre palavras e suavizado o zoom elástico para evitar que palavras longas encostem nas vizinhas.",
            },
        ],
    },
    {
        version: "v2.22.5",
        date: "2027-01-01",
        title: "Estúdio IA: Barras/Cilindros de Progresso 100% Preenchidos + Contador Animado",
        summary: "Corrigido o preenchimento visual dos cilindros de destaque nos vídeos virais (agora carregam suavemente de 0% a 100% sem fresta branca no topo, com contador animado sincronizado e barra superior fechando em 100%).",
        items: [
            {
                category: "fix",
                title: "Cilindros carregando 100% sem fresta branca + contador 0% → 100%",
                description: "Os 3 cilindros da cena comparativa agora preenchem completamente o tubo (100%) com gradiente e brilho suave, acompanhados pelo contador subindo em sincronia até 100% com micro-pop ao concluir.",
            },
        ],
    },
    {
        version: "v2.22.4",
        date: "2027-01-01",
        title: "Estúdio IA: Biblioteca Oficial de Cenários (6 Ambientes) e Apresentadores 2D & 3D",
        summary: "Nova base visual embutida em WebP ultraleve (0,37 MB) com 6 cenários de estúdio 9:16 com detecção automática por nicho do produto, 3 apresentadores animados (Lucas 3D, Clara 3D e Marc 2D) com 3 poses dinâmicas sincronizadas às cenas e suporte a upload do próprio cenário ou mascote.",
        items: [
            {
                category: "feature",
                title: "6 cenários 9:16 de estúdio com seleção automática pela IA",
                description: "Casa & Cozinha, Setup Tech, Beleza & Skincare, Fitness & Esporte, Pódio 3D Comercial e Auto & Oficina — com parallax lento cinematográfico e contraste preservado para os cards e legendas.",
            },
            {
                category: "feature",
                title: "Apresentadores 2D e 3D com 3 poses dinâmicas (Hook → Destaque → Oferta)",
                description: "Escolha entre Lucas 3D (estilo Pixar), Clara 3D, Marc 2D Neo-Brutalista, modo Só Produto ou suba seu próprio mascote/avatar e cenário personalizado.",
            },
        ],
    },
    {
        version: "v2.22.3",
        date: "2027-01-01",
        title: "Estúdio IA: Mixagem DSP 48kHz Estéreo (Whoosh, Pop, Chime, Click + Bed) e Normalizador PT-BR",
        summary: "Integrada a arquitetura de áudio e legendas do pipeline Infinite Canvas diretamente no motor nativo do MarcFlow: efeitos sonoros sintetizados em 48kHz estéreo sincronizados com cada animação, bed ambiente sutil, respiro inicial de 0.35s e normalização inteligente de tokens PT-BR.",
        items: [
            {
                category: "improvement",
                title: "Mixagem de Áudio DSP 48kHz Estéreo com SFX sincronizados por cena",
                description: "Adicionado sintetizador nativo de Whoosh (trocas de cena), Pop ascendente (cards e pílulas), Chime musical arpejado no preço da oferta, Click harmônico + Chime de vitória no botão CTA e Bed ambiente suave com fade-in/out e limiter de pico 0.95.",
            },
            {
                category: "improvement",
                title: "Normalização inteligente de legendas PT-BR e quebra por pausa natural",
                description: "Tokens separados pelo Whisper como 'R' + '$' + '57' + ',97', '26' + '%', '60' + 'watts' e 'Mercado' + 'Pago' agora são unidos em um único destaque limpo ('R$ 57,97', '26%', '60W', 'Mercado Pago'), com shift exato de +0.35s e quebra automática em pausas maiores que 0.34s.",
            },
        ],
    },
    {
        version: "v2.22.2",
        date: "2027-01-01",
        title: "Estúdio IA: Engine de Motion Design Profissional (Curvas de Velocidade After Effects a 30 fps)",
        summary: "Animações dos Vídeos Virais completamente refinadas com solver real de curvas Cubic-Bezier e física de mola amortecida (Speed Graphs #01 a #17), 30 fps padrão em 720p/1080p, transições Whip-In/Whip-Out, cursor em trajetória curva orgânica e double-ripple.",
        items: [
            {
                category: "improvement",
                title: "Curvas de velocidade profissionais (After Effects Speed Graphs) a 30 fps",
                description: "Implementado solver Cubic-Bezier + física de mola amortecida (#17 Spring Settle), Fast-In Smooth-Out (#04 AE Pull), Late Whip (#03), Overshoot (#11), Gentle Sine (#06) no scanner e fundo com deriva contínua, além de cursor em trajetória parabólica orgânica com double-ripple (#13) e pop elástico nas palavras ativas das legendas.",
            },
        ],
    },
    {
        version: "v2.22.1",
        date: "2027-01-01",
        title: "Estúdio IA: Streaming de Vídeo 206 no Palco + Memória Automática das Opções",
        summary: "Corrigida a reprodução do vídeo no Palco de Visualização (leitura de data/ai-studio com suporte a HTTP 206 Range para streaming instantâneo) e adicionada memória automática das últimas opções escolhidas.",
        items: [
            {
                category: "fix",
                title: "Correção definitiva da tela preta no Palco de Visualização (HTTP 206 Range)",
                description: "A rota de mídia do Estúdio IA agora lê corretamente do volume persistente data/ai-studio com suporte a Accept-Ranges / HTTP 206 Partial Content, permitindo assistir e avançar os vídeos MP4 imediatamente no navegador.",
            },
            {
                category: "improvement",
                title: "Persistência automática das preferências em Vídeos Virais",
                description: "Ao voltar à tela Vídeos Virais, sua última configuração de duração, qualidade, voz, estilo/modelo clonado e biblioteca já vem pré-selecionada.",
            },
        ],
    },
    {
        version: "v2.22.0",
        date: "2027-01-01",
        title: "Estúdio IA: Visual Neo-Brutalista Fiel ao Gemini, Voz Neural Humana Grátis e Preview + Drive Corrigidos",
        summary: "Upgrade completo no motor de Vídeos Virais: novo visual Neo-Brutalista fiel ao modelo Gemini (scan-beam, offer-card gigante, cursor + ripple, legendas mudando de cor por cena), voz neural brasileira nativa grátis (Antonio/Thalita/Francisca Neural) e correção do player/envio WhatsApp com status claro do Google Drive.",
        items: [
            {
                category: "feature",
                title: "Voz Neural Brasileira Nativa 100% Gratuita (Antonio, Thalita e Francisca Neural)",
                description: "Substituído o fallback robótico pelo Microsoft Edge Neural TTS nativo no servidor (@andresaya/edge-tts), entregando narração humana, expressiva e ágil em PT-BR sem depender de créditos pagos do Gemini.",
            },
            {
                category: "feature",
                title: "Novo Visual Infinite Canvas Neo-Brutalista (padrão exato do Gemini)",
                description: "Bordas e sombras duras #0f172a, barra arco-íris no topo, 3 pain-cards de gancho, foto grande com feixe scanner azul (scan-beam), Offer Card de 108px com selo OFF, CTA com cursor + anel ripple + confirmação e legendas que mudam de cor conforme a cena ativa.",
            },
            {
                category: "fix",
                title: "Player no sistema, envio no WhatsApp e Status claro do Google Drive",
                description: "Os vídeos enviados ao Google Drive agora mantêm uma cópia temporária de 24h no servidor para reprodução imediata no Palco de Visualização, envio direto para contatos/grupos do WhatsApp e Máquina de Vendas — exibindo o status 'Enviado ao Google Drive ✓' com link direto.",
            },
        ],
    },
    {
        version: "v2.21.3",
        date: "2027-01-01",
        title: "Correção: Leitura das Chaves de IA (Groq/Gemini/OpenRouter) na Aba Vídeos Virais",
        summary: "Corrigida a consulta Prisma no endpoint de Vídeos Virais para ler corretamente as chaves configuradas em aiProviders da sessão (resolvendo o erro 'unexpected end of JSON input' ao clicar em Gerar).",
        items: [
            {
                category: "fix",
                title: "Correção do erro Prisma ao gerar Vídeos Virais e carregar status do Google Drive",
                description: "As chaves Groq, Gemini e OpenRouter agora são lidas corretamente da configuração aiProviders da sessão, eliminando o erro de validação Prisma e ativando imediatamente a exibição do Google Drive conectado e a geração de vídeos.",
            },
        ],
    },
    {
        version: "v2.21.2",
        date: "2027-01-01",
        title: "Estúdio IA: Salvar Vídeos Direto no Google Drive do Cliente + Auto-Limpeza 24h",
        summary: "Cada cliente agora pode conectar seu próprio Google Drive e colar o link da pasta para receber os vídeos virais automaticamente lá (sem ocupar espaço no servidor), além de limpeza automática de 24h para arquivos temporários.",
        items: [
            {
                category: "feature",
                title: "Upload automático para o Google Drive do cliente (escopo seguro drive.file)",
                description: "Conecte o Google Drive na aba Vídeos Virais e cole o link da pasta desejada: ao terminar o render, o MP4 e o arquivo .txt com link/legenda são enviados direto para o Drive do cliente e removidos imediatamente do servidor.",
            },
            {
                category: "improvement",
                title: "Volume persistente (/app/data/ai-studio) + retenção automática de 24h",
                description: "Mídias geradas sem Google Drive conectado ficam em volume persistente por 24 horas para download ou envio à Máquina de Vendas e são removidas automaticamente após esse prazo para proteger o disco.",
            },
        ],
    },
    {
        version: "v2.21.1",
        date: "2027-01-01",
        title: "Estúdio IA: Copiar / Clonar Modelo de Vídeo de Referência (Visual + Narração + Expressões)",
        summary: "Envie qualquer vídeo que você gostou (Reels, TikTok ou Status) para o MarcFlow extrair automaticamente a paleta de cores, estilo de legenda, ritmo da fala, tom e expressões — salvando como um modelo reutilizável na hora de gerar seus próximos vídeos.",
        items: [
            {
                category: "feature",
                title: "Clonador de Estilo de Vídeo (FFmpeg + Groq Whisper + Vision IA)",
                description: "Clique em 'Copiar Modelo de Vídeo' na aba Vídeos Virais, suba um MP4/MOV de referência e o sistema analisa 6 quadros visuais + transcrição do áudio para salvar um estilo reutilizável com cores, padrão de fundo, estilo de legenda, ritmo (palavras/min), tom da narração e expressões características.",
            },
        ],
    },
    {
        version: "v2.21.0",
        date: "2027-01-01",
        title: "Estúdio IA: Skill Vídeos Virais 9:16 (Infinite Canvas & World-Pan) com Marca Personalizável",
        summary: "Nova engine de produção de vídeos verticais virais (35s/60s) direto dentro do Estúdio IA — com roteiro de 6 cenas gerado por IA, narração PT-BR, legendas palavra por palavra via Groq Whisper, SFX no FFmpeg, personalização de marca por cliente e envio em 1 clique para a Máquina de Vendas.",
        items: [
            {
                category: "feature",
                title: "Modos Infinite Canvas e World-Pan Dark (custo ~R$ 0 por vídeo)",
                description: "Crie vídeos verticais 9:16 (720p HD rápido ou 1080p Full HD) com animações estilo Infinite Canvas (palco claro quadriculado, cabos, zoom contínuo, cilindros/radar/cursor) ou World-Pan (dark tech com parallax, boneco SVG articulado e cabines 1-2-3).",
            },
            {
                category: "feature",
                title: "Importar Produto ML/Shopee por Link + 1 Clique para Máquina de Vendas",
                description: "Cole um link do Mercado Livre ou Shopee para puxar foto, nome e preço automaticamente, gere o vídeo com preço falado na narração e envie o MP4 + link + legenda direto para sua biblioteca da Máquina de Vendas.",
            },
            {
                category: "feature",
                title: "Marca Personalizável por Cliente (Selo, Tag, Cor e CTA)",
                description: "Cada cliente pode configurar suas próprias iniciais no selo do topo (ex.: MS), tag (ex.: IA • BRASIL), cor de destaque e botão CTA, salvo automaticamente por sessão.",
            },
        ],
    },
    {
        version: "v2.20.4",
        date: "2027-01-01",
        title: "Groq Whisper Padrão, Graceful Shutdown em Deploys e Logs Mais Limpos",
        summary: "Groq Whisper (whisper-large-v3-turbo) agora é o provedor principal de transcrição de áudios, e o servidor passa a executar Graceful Shutdown seguro em deploys para proteger as sessões do WhatsApp.",
        items: [
            {
                category: "improvement",
                title: "Graceful Shutdown (SIGTERM) para deploys sem corromper sessões WhatsApp",
                description: "Antes de encerrar o container durante atualizações, o servidor agora fecha todos os WebSockets do WhatsApp de forma limpa, preserva credenciais/status e aguarda finalizar gravações pendentes no banco (AuthState), reduzindo o risco de Bad MAC ou desconexões em restarts.",
            },
            {
                category: "improvement",
                title: "Groq Whisper definido como padrão nº 1 para transcrição de áudios",
                description: "Os áudios recebidos agora vão direto para o Groq Whisper (rápido e gratuito), usando Gemini e OpenRouter apenas como fallback (com interrupção imediata em caso de HTTP 402).",
            },
            {
                category: "improvement",
                title: "Redução de ruído nos logs de eventos de grupo (stub=32)",
                description: "Apenas erros reais de descriptografia (stub=2 / Bad MAC) são registrados como WARN nos logs do servidor.",
            },
        ],
    },
    {
        version: "v2.20.3",
        date: "2026-12-31",
        title: "Menu Inteligente: Fixar Telas Favoritas no Topo do Menu",
        summary: "Agora você pode fixar suas telas mais usadas (ex.: Links de Afiliados, Máquina de Vendas, Conversas) no topo do menu lateral e do menu mobile em 1 clique.",
        items: [
            {
                category: "feature",
                title: "Seção 'Fixados' no topo do menu (Desktop e Mobile)",
                description: "Passe o mouse sobre qualquer tela no menu lateral (ou toque no alfinete no celular) para fixá-la na seção 'Fixados' logo abaixo da busca rápida, mantendo seus atalhos sempre à mão.",
            },
        ],
    },
    {
        version: "v2.20.2",
        date: "2026-12-31",
        title: "Auto-Healer 24/7: Watchdog Automático de Recuperação de Sessões WhatsApp",
        summary: "Novo monitor automático que verifica a cada 5 minutos todas as sessões ativas e executa recuperação silenciosa (soft-reconnect) caso detecte WebSocket morto, sessão ausente na memória ou recebimento travado.",
        items: [
            {
                category: "feature",
                title: "Auto-Healer 24/7 para sessões WhatsApp (verificação a cada 5 minutos)",
                description: "Monitora continuamente sessões CONNECTED/DISCONNECTED com credenciais válidas: reabre sessões que tenham caído da memória, detecta WebSockets fechados silenciosamente e executa soft-reconnect com cooldown inteligente (45 min, máx. 3x/6h) se detectar recebimento travado — mantendo robôs e links de afiliado operando 24/7 sem intervenção manual.",
            },
        ],
    },
    {
        version: "v2.20.1",
        date: "2026-12-31",
        title: "Estabilidade 24/7: Correção Definitiva de Travamento de Mensagens e Queda a cada 50 min",
        summary: "Corrigido o bug do protocolo Baileys v7 que não confirmava (ACK) eventos de Status recebidos do WhatsApp — causa do erro 'Stream Errored (ack)' a cada 50 minutos e do travamento silencioso do recebimento de novas mensagens.",
        items: [
            {
                category: "fix",
                title: "Handler oficial de ACK para nós <status> no Baileys (fim do Stream Errored ack)",
                description: "O protocolo agora confirma imediatamente todos os nós top-level <status> (online e offline) enviados pelos servidores do WhatsApp, impedindo que a fila de entrega de mensagens trave e eliminando as quedas de 50 em 50 minutos em todas as sessões.",
            },
            {
                category: "improvement",
                title: "Reconexão resiliente 24/7 com backoff progressivo",
                description: "Sessões com quedas transitórias de rede agora tentam reconectar até 12 vezes com backoff progressivo (3s → 5s → 10s → 20s → 30s → 60s), mantendo a automação ativa 24/7 sem parar por oscilações breves.",
            },
        ],
    },
    {
        version: "v2.20.0",
        date: "2026-12-31",
        title: "Máquina de Vendas: Editar Link & Descrição com IA nos Vídeos + Cliques /go/ no Status",
        summary: "Agora você pode colar o link do Mercado Livre ou Shopee direto em cada vídeo da biblioteca, gerar uma descrição curta com IA em 1 clique e rastrear todos os cliques do Status no Ranking de Cliques.",
        items: [
            {
                category: "feature",
                title: "Modal Editar Link & Legenda com botão 'Gerar descrição com IA'",
                description: "Em cada vídeo ou imagem da Máquina de Vendas, clique em '+ Link & IA' (ou no ícone de lápis) para colar o link do Mercado Livre/Shopee, informar preço/cupom e gerar uma legenda persuasiva curta com IA sem precisar criar arquivos .txt no Google Drive.",
            },
            {
                category: "feature",
                title: "Rastreamento automático de cliques (/go/...) nas postagens do Status",
                description: "Ao agendar vídeos ou fotos com 'Converter links Shopee/ML para afiliado' ativo, o link de venda é convertido com sua conta de afiliado e envolvido no encurtador /go/... para contabilizar cliques reais no Ranking de Cliques.",
            },
        ],
    },
    {
        version: "v2.19.3",
        date: "2026-12-31",
        title: "Estabilidade WhatsApp: Blindagem contra Loop de Conflito (code=440)",
        summary: "Corrigido o bug de sockets duplicados durante reconexões que podia gerar loop infinito de desconexão (code=440 Stream Errored conflict) e atrasar o sincronismo de mensagens.",
        items: [
            {
                category: "fix",
                title: "Eliminação definitiva de sockets zumbis e loop de conflito (code=440)",
                description: "Cada reconexão agora encerra e limpa o socket anterior antes de abrir um novo, ignora eventos de conexões antigas e aplica backoff seguro contra conflitos repetidos — mantendo o sincronismo estável mesmo em sessões com centenas de grupos.",
            },
        ],
    },
    {
        version: "v2.19.2",
        date: "2026-12-31",
        title: "Google Drive: Reconhecimento de Vídeos e Imagens Renomeados sem Extensão",
        summary: "Corrigida a sincronização de pastas públicas do Google Drive quando vídeos ou fotos são renomeados sem a extensão (.mp4 / .jpg) no título.",
        items: [
            {
                category: "fix",
                title: "Sincronização do Google Drive lê o MIME real do arquivo mesmo sem extensão no nome",
                description: "Ao renomear um vídeo no Google Drive removendo o '.mp4' (ex.: 'Ganhe um cashback'), o MarcFlow agora identifica o tipo real (video/mp4, image/jpeg) pelos metadados do Drive e importa/atualiza o nome normalmente.",
            },
        ],
    },
    {
        version: "v2.19.1",
        date: "2026-12-28",
        title: "Avanço Automático de 'Novo Lead' para 'Em Atendimento' ao Atribuir Consultor",
        summary: "Quando um gestor ou consultor atribui um responsável a um card que está na 1ª coluna (Novo Lead), o MarcFlow move o card automaticamente para a próxima etapa (Em Atendimento).",
        items: [
            {
                category: "improvement",
                title: "Avanço automático de etapa no CRM ao atribuir consultor",
                description: "Evita que leads já atribuídos e em atendimento fiquem parados na coluna 'Novo Lead' — mantendo a fila limpa e o funil sempre organizado com registro na auditoria.",
            },
        ],
    },
    {
        version: "v2.19.0",
        date: "2026-12-28",
        title: "Nova Página Inicial de Vendas & Tela de Login Profissional",
        summary: "Página inicial (/) e tela de login (/auth/login) completamente redesenhadas com visual SaaS profissional, apresentando todos os módulos do MarcFlow, planos transparentes e botão direto para assinatura e WhatsApp.",
        items: [
            {
                category: "feature",
                title: "🚀 Nova Landing Page comercial do MarcFlow (/)",
                description: "Apresenta os 4 pilares do sistema (CRM & Multi-Atendimento, IA 24h & Agenda, Máquina de Postagem Drive/Status/Instagram e Central de Afiliados Shopee & Mercado Livre), prévia visual do painel, segmentos atendidos, planos com CTA de assinatura, FAQ e botão direto para o WhatsApp oficial.",
            },
            {
                category: "improvement",
                title: "🔐 Nova Tela de Login Split-Screen (/auth/login)",
                description: "Visual escuro esmeralda alinhado à marca MarcFlow, resumo dos diferenciais ao lado do formulário, botão de exibir/ocultar senha e atalhos diretos para conhecer planos, criar conta grátis e falar no suporte.",
            },
        ],
    },
    {
        version: "v2.18.2",
        date: "2026-12-28",
        title: "Histórico de Afiliados com Produto, Origem Real, Cliques e Exportação CSV",
        summary: "Agora fica muito mais fácil conciliar comissões aprovadas do Mercado Livre e Shopee: o Histórico mostra o nome do produto, quem recebeu (contato/grupo/canal), cliques reais e exportação em CSV.",
        items: [
            {
                category: "feature",
                title: "📦 Colunas 'Produto', 'Origem / Destinatário' e 'Cliques' no Histórico de Afiliados",
                description: "Salva e exibe o nome legível do produto (com ID MLB/Shopee e busca pelo nome), resolve automaticamente o nome real do contato ou grupo (Privado, Captador, Buscador ou Site Público) e cruza com os cliques reais do /go/....",
            },
            {
                category: "feature",
                title: "📥 Botão 'Exportar CSV' para conciliação de comissões",
                description: "Baixe em 1 clique a planilha filtrada (formato Excel BR) com Data, Loja, Produto, ID, Origem, Contato/Grupo, Cliques e Links para cruzar diretamente com o relatório do Mercado Livre e Shopee.",
            },
        ],
    },
    {
        version: "v2.18.1",
        date: "2026-12-28",
        title: "Botão 'Desfazer' (6 segundos) ao Excluir Itens no Sistema",
        summary: "Exclusões agora oferecem uma janela de 6 segundos com botão 'Desfazer' na notificação: se você clicar sem querer ou se arrepender, basta clicar em Desfazer e nada é perdido.",
        items: [
            {
                category: "improvement",
                title: "↩️ Botão 'Desfazer' por 6 segundos nas principais telas",
                description: "Disponível ao excluir automações, repositórios/Drive e mídias na Máquina de Vendas, Fluxos de Conversa, Agendamentos (individuais e em grupo) e Respostas Automáticas — a exclusão só é efetivada no servidor após os 6 segundos.",
            },
        ],
    },
    {
        version: "v2.18.0",
        date: "2026-12-28",
        title: "Google Drive com Atualização de Nomes & Privacidade de Status do WhatsApp",
        summary: "Sincronização do Google Drive agora atualiza automaticamente arquivos renomeados, e o Status do WhatsApp ganhou controle completo de privacidade ('Meus contatos, exceto...' ou 'Compartilhar somente com...').",
        items: [
            {
                category: "fix",
                title: "Sincronização do Google Drive atualiza arquivos renomeados",
                description: "Ao renomear arquivos (ou arquivos .txt de legenda) dentro da pasta do Google Drive e sincronizar novamente na Máquina de Vendas, o MarcFlow agora atualiza o título e os metadados do item existente automaticamente sem duplicar o arquivo.",
            },
            {
                category: "feature",
                title: "🔒 Lista de Privacidade / Restrição do Status do WhatsApp",
                description: "Novo botão 'Privacidade do Status' na Máquina de Vendas e em Afiliados → Engajamento: escolha ocultar seus Status automáticos de contatos específicos ('Meus contatos, exceto...') ou enviar somente para uma lista selecionada, com busca por contato ou digitação de números (com ou sem 9º dígito/DDI).",
            },
        ],
    },
    {
        version: "v2.17.6",
        date: "2026-12-27",
        title: "Correção de Falso Positivo no Alerta 'Recebimento Travado'",
        summary: "Corrigido o falso positivo do banner de sincronismo em sessões que postam ofertas em grupos: o cálculo agora considera todas as mensagens recebidas (privado e grupos) e zera alertas automaticamente ao receber novas mensagens.",
        items: [
            {
                category: "fix",
                title: "Eliminado falso positivo de 'Recebimento travado' após reconectar QR Code",
                description: "O verificador de sincronismo antes comparava envios em grupos contra recebimentos apenas no privado, disparando alerta indevido em sessões ativas de ofertas. Agora considera qualquer recebimento válido e conta apenas erros reais de descriptografia (stub=2 / Bad MAC).",
            },
        ],
    },
    {
        version: "v2.17.5",
        date: "2026-12-27",
        title: "Detector Automático de Chave Desalinhada (Bad MAC) com Alerta no WhatsApp",
        summary: "O MarcFlow agora detecta automaticamente quando uma sessão sofre 3 erros seguidos de descriptografia (Bad MAC / stub=2), acende o alerta amarelo no painel e avisa o dono no WhatsApp.",
        items: [
            {
                category: "feature",
                title: "⚠️ Alerta proativo de recebimento travado (Bad MAC)",
                description: "Ao detectar 3 falhas seguidas de descriptografia em 30 minutos (comum após oscilações do WhatsApp), o sistema gera uma notificação interna e envia alerta automático no WhatsApp do dono orientando a trocar o QR Code em 30 segundos sem perder dados.",
            },
        ],
    },
    {
        version: "v2.17.4",
        date: "2026-12-25",
        title: "Gestão Automática de Armazenamento & Economia de Disco no Servidor",
        summary: "Nova rotina automática de limpeza de mídias antigas (preservando 100% do histórico de texto) e economia inteligente que evita baixar fotos/vídeos de grupos arquivados.",
        items: [
            {
                category: "improvement",
                title: "♻️ Limpeza automática de mídias antigas (30d privado / 7d grupos)",
                description: "A cada 6 horas o sistema remove automaticamente arquivos de mídia antigos em disco (padrão 7 dias para grupos e 30 dias para conversas privadas, configuráveis por variável de ambiente), mantendo 100% das mensagens de texto e cards do CRM preservados.",
            },
            {
                category: "improvement",
                title: "🚫 Economia de disco em grupos arquivados",
                description: "Grupos arquivados (exceto os configurados como origem no Captador de Ofertas) não baixam mais fotos e vídeos automaticamente no servidor, evitando enchimento desnecessário do disco.",
            },
        ],
    },
    {
        version: "v2.17.3",
        date: "2026-12-25",
        title: "Busca Rápida com Lupa no Menu Lateral (Desktop e Celular)",
        summary: "Novo campo de busca com lupa no topo do menu lateral (no computador e no aplicativo mobile/PWA) para localizar qualquer tela instantaneamente, mesmo em grupos recolhidos.",
        items: [
            {
                category: "improvement",
                title: "🔍 Lupa de busca rápida no menu lateral",
                description: "Digite qualquer palavra (sem precisar de acento, ex.: 'afiliados', 'agenda', 'crm', 'ajuda') para filtrar os menus na hora e expandir automaticamente o grupo correspondente.",
            },
        ],
    },
    {
        version: "v2.17.2",
        date: "2026-12-25",
        title: "Barra Inteligente na Vitrine Pública (Busca + Conversão Instantânea de Links)",
        summary: "A barra da Vitrine Pública (/ofertas/seu-slug) agora detecta automaticamente quando alguém cola um link da Shopee ou Mercado Livre e converte na hora para o seu link comissionado oficial.",
        items: [
            {
                category: "improvement",
                title: "Conversão instantânea de links direto na Vitrine (/ofertas/[slug])",
                description: "Digite uma palavra para filtrar as ofertas da vitrine ou cole qualquer link Shopee/Mercado Livre para aparecer o botão 'Converter Link' na hora — além de botão Copiar em cada produto da vitrine e atalho para o Conversor completo (/a/[slug]).",
            },
        ],
    },
    {
        version: "v2.17.1",
        date: "2026-12-25",
        title: "Menu Mobile Completo (100% Sincronizado) & Guias de Afiliados na Central de Ajuda",
        summary: "Corrigido o menu do aplicativo mobile/PWA para exibir todas as telas do sistema (CRM, Agenda, Central de Ajuda, Novidades, Equipe, Auditoria e Afiliados) e adicionados tutoriais completos de todas as novas funções na Central de Ajuda.",
        items: [
            {
                category: "feature",
                title: "📌 Fixar conversas no topo do Chat (/dashboard/chat)",
                description: "Agora você pode fixar e desafixar conversas e grupos importantes no topo da lista (botão de alfinete ao passar o mouse ou clique com o botão direito), com sincronização no WhatsApp.",
            },
            {
                category: "fix",
                title: "Menu Mobile/PWA 100% sincronizado com o Desktop",
                description: "O menu lateral do celular agora usa exatamente a mesma lista de menus e permissões da barra lateral do computador — exibindo CRM, Agenda, Central de Ajuda, Novidades, Equipe, Identidade Visual, Planos, Auditoria e todos os Recursos Extras.",
            },
            {
                category: "improvement",
                title: "Nova categoria 'Afiliados & Ofertas' na Central de Ajuda (/dashboard/help)",
                description: "Adicionados 3 guias passo a passo com exemplos práticos explicando Buscadores Shopee/Mercado Livre, Captador de Grupos, Copy com IA, Filtro de Qualidade, Cartão Clicável, Ranking de Cliques (/go/...), Vitrine Pública, Enquete Semanal e Status do WhatsApp.",
            },
        ],
    },
    {
        version: "v2.17.0",
        date: "2026-12-25",
        title: "Alcance & Vitrine: Enquete Semanal, Status do WhatsApp e Vitrine Pública",
        summary: "Fase 2 de Ofertas & Afiliados: enquete nativa semanal para engajar o grupo, publicação automática da Oferta Campeã do Dia no Status do WhatsApp e Vitrine Pública (/ofertas/seu-slug) pronta para Link na Bio.",
        items: [
            {
                category: "feature",
                title: "📊 Enquete Automática Semanal no Grupo",
                description: "Agende uma enquete nativa do WhatsApp toda semana (com pergunta e opções editáveis + disparo manual em 1 clique) para manter o grupo engajado e descobrir o que o público quer comprar.",
            },
            {
                category: "feature",
                title: "🛍️ Vitrine Pública das Ofertas do Dia (/ofertas/[slug])",
                description: "Todas as ofertas postadas com rastreamento entram automaticamente numa vitrine pública responsiva (com filtros por loja, categoria e busca) pronta para colocar na bio do Instagram e TikTok.",
            },
            {
                category: "feature",
                title: "📱 Oferta Campeã do Dia no Status do WhatsApp",
                description: "Seleciona automaticamente a oferta com maior desconto do dia e publica no seu Status do WhatsApp com foto e link rastreável no horário escolhido (ou sob demanda em 1 clique).",
            },
        ],
    },
    {
        version: "v2.16.0",
        date: "2026-12-25",
        title: "Conversão Turbinada: Copy com IA, Filtro de Qualidade Real e Contador de Cliques",
        summary: "Fase 1 de Inteligência para Grupos de Ofertas: reescrita persuasiva com IA, filtro anti-produto ruim (nota, vendas e frete grátis) e rastreamento de cliques (/go/...) com ranking e melhor horário do grupo.",
        items: [
            {
                category: "feature",
                title: "✍️ Copy de Alta Conversão com IA (Opcional)",
                description: "Transforma automaticamente títulos técnicos da Shopee e Mercado Livre em chamadas curtas e persuasivas de WhatsApp usando o provedor de IA já configurado na sua sessão (Groq, Gemini ou OpenRouter).",
            },
            {
                category: "feature",
                title: "⭐ Filtro de Qualidade Real nos Buscadores",
                description: "Configure nota mínima (ex.: ≥ 4.5⭐) e vendas mínimas na Shopee, ou vendas mínimas e filtro de Frete Grátis no Mercado Livre — evitando produtos ruins que queimam a confiança do grupo.",
            },
            {
                category: "feature",
                title: "📈 Contador de Cliques (/go/...) & Melhor Horário do Grupo",
                description: "Encurtador rastreável opcional que redireciona instantaneamente (HTTP 302) para o seu link oficial de afiliado sem perder comissão, ignorando robôs de prévia e exibindo ranking das ofertas mais clicadas e distribuição por hora no painel de Afiliados.",
            },
        ],
    },
    {
        version: "v2.15.1",
        date: "2026-12-25",
        title: "Ofertas com Cartão de Pré-visualização Clicável no WhatsApp",
        summary: "As ofertas da Shopee e do Mercado Livre agora são enviadas como cartão de pré-visualização de link em alta qualidade: a imagem já aparece pronta sem precisar baixar e, ao tocar na foto, abre o link de afiliado direto.",
        items: [
            {
                category: "improvement",
                title: "Pré-visualização clicável em alta qualidade nas ofertas (Link Preview)",
                description: "No Captador de Grupos, Buscador Shopee e Buscador Mercado Livre, a imagem do produto vai anexada como pré-visualização oficial do link (thumbnail-link). Quem abre o grupo vê a imagem imediatamente sem baixar e, ao clicar na foto, é levado direto para o seu link de afiliado.",
            },
        ],
    },
    {
        version: "v2.15.0",
        date: "2026-12-25",
        title: "Buscador Automático de Ofertas do Mercado Livre (API Oficial)",
        summary: "Novo Buscador Automático direto na API oficial do Mercado Livre (Client ID + Client Secret) por categoria ou palavra-chave, gerando anúncios com foto, desconto e link de afiliado sem grupo de origem.",
        items: [
            {
                category: "feature",
                title: "Buscador Automático de Ofertas Mercado Livre (/dashboard/affiliates)",
                description: "Autentica via OAuth oficial do Mercado Livre Developers (Client ID e Client Secret), busca ofertas com desconto real por categoria oficial (Farmácia/Beleza, Pet, Casa, Eletrônicos, Bebê, Moda, Esporte, Mercado, Ferramentas ou Todas), gera o link curto de afiliado e posta com foto oficial nos horários configurados.",
            },
            {
                category: "fix",
                title: "Foto dos produtos do Mercado Livre no Captador de Grupos",
                description: "Corrigida a captura de imagem de produtos do Mercado Livre via API oficial autenticada (OAuth), páginas /social/ e prévia original da mensagem — antes bloqueada pela API pública sem token.",
            },
            {
                category: "improvement",
                title: "Fotos de ofertas otimizadas para exibição imediata no WhatsApp",
                description: "Todas as imagens de ofertas (Shopee e Mercado Livre) agora são convertidas automaticamente para JPEG leve (máx. 900px) com miniatura nítida (jpegThumbnail de 240px) e dimensões exatas, aparecendo prontas ao abrir o grupo sem borrado ou travamento.",
            },
        ],
    },
    {
        version: "v2.14.10",
        date: "2026-12-25",
        title: "Navegação Otimizada na Tela de Afiliados (Seções Recolhíveis)",
        summary: "Todas as funcionalidades da tela de Links de Afiliados agora ficam organizadas em blocos recolhíveis com botão 'Expandir / Recolher tudo' para uma navegação muito mais limpa e rápida.",
        items: [
            {
                category: "improvement",
                title: "Seções recolhíveis por funcionalidade em Afiliados (/dashboard/affiliates)",
                description: "Buscador Shopee, Captador de Grupos, Site Público, Histórico, Credenciais, Auto-resposta, Templates e Simulador agora abrem e recolhem em 1 clique, com atalho 'Expandir tudo / Recolher tudo' no topo.",
            },
        ],
    },
    {
        version: "v2.14.9",
        date: "2026-12-25",
        title: "Buscador Automático Shopee por Categoria, Fotos Oficiais & Sincronismo Real",
        summary: "Novo Buscador Automático direto na API da Shopee por categoria (sem grupo de origem), filtro de categorias no Captador de Grupos, foto oficial dos produtos e indicador real de sincronismo.",
        items: [
            {
                category: "feature",
                title: "Buscador Automático de Ofertas Shopee por Categoria (sem grupo de origem)",
                description: "Em Afiliados (/dashboard/affiliates), o MarcFlow agora garimpa sozinho direto na API oficial da Shopee os produtos mais vendidos ou de maior comissão na categoria escolhida (Farmácia/Beleza, Pet, Casa, Eletrônicos, Bebê, Moda, Esporte, Mercado, Ferramentas ou Todas), montando o anúncio com foto oficial, preço, % de desconto e seu link de afiliado.",
            },
            {
                category: "feature",
                title: "Filtro de Categorias + Palavras-chave e Foto Oficial no Captador de Grupos",
                description: "Escolha quais categorias (ou palavras-chave incluídas/bloqueadas) entram no seu grupo de promoções, com captura automática da foto oficial (Shopee GraphQL e Mercado Livre) e botão 'Testar com última oferta'.",
            },
            {
                category: "improvement",
                title: "Links curtos meli.la (/social/) do Mercado Livre em todos os canais",
                description: "Links curtos meli.la que apontam para páginas /social/ agora extraem o produto e convertem para o seu link de afiliado tanto nos grupos quanto no privado, chat 'Você' e Site Público.",
            },
            {
                category: "improvement",
                title: "Indicador real de sincronismo das sessões + botão Reconectar em 1 clique",
                description: "Substituído o selo genérico 'Sincronismo OK' pelo tempo real da última mensagem recebida ('Recebendo · última msg há X min' ou 'Sem receber msgs há Xh'), com botão Reconectar em 1 clique sem precisar ler QR Code.",
            },
            {
                category: "improvement",
                title: "Menu mais enxuto (remoção do Criador de Figurinhas)",
                description: "Removida a tela e os atalhos do Criador de Figurinhas para manter o painel mais limpo e focado em atendimento, CRM e vendas.",
            },
        ],
    },
    {
        version: "v2.14.8",
        date: "2026-12-24",
        title: "Grupos de Promoções: Captador Automático de Ofertas + Preset 10x/dia",
        summary: "Novo Captador/Espelho Automático de Ofertas Shopee & Mercado Livre entre grupos com limite diário, horário comercial e anti-duplicadas, mais preset 10 ofertas/dia na Máquina de Postagem.",
        items: [
            {
                category: "feature",
                title: "Captador Automático de Ofertas de Grupos (Afiliados)",
                description: "Em Afiliados (/dashboard/affiliates), escolha grupos de origem e seu grupo de destino: o sistema converte links Shopee e Mercado Livre para o seu link de afiliado e reposta mantendo foto/vídeo, respeitando limite diário (ex.: 10/dia), intervalo mínimo, horário comercial e filtro anti-duplicadas de 24h.",
            },
            {
                category: "improvement",
                title: "Preset '10x ofertas/dia' na Máquina de Postagem",
                description: "Novo atalho pronto de 10 horários comerciais (08:30 às 21:00) em 1 clique na Máquina de Postagem (/dashboard/autopilot).",
            },
        ],
    },
    {
        version: "v2.14.7",
        date: "2026-12-24",
        title: "Máquina de Postagem: Agendamento por Semana Toda, Mês Todo & Dias da Semana",
        summary: "Agora é possível escolher os dias da semana, editar automações existentes e programar em 1 clique todas as postagens para a semana toda (7 dias) ou mês todo (30 dias).",
        items: [
            {
                category: "feature",
                title: "Agendar Semana Toda (7d) ou Mês Todo (30d) em 1 clique",
                description: "Na Máquina de Postagem (/dashboard/autopilot), tanto ao criar/editar quanto diretamente no card da automação, você escolhe programar para 2 dias, Semana toda (7 dias) ou Mês todo (30 dias).",
            },
            {
                category: "feature",
                title: "Seletor de Dias da Semana + Edição de Regras",
                description: "Escolha exatamente quais dias da semana postar (Todos os dias, Seg a Sex, Seg/Qua/Sex, Fins de semana ou personalizado) e edite qualquer automação já criada sem precisar recriá-la.",
            },
            {
                category: "improvement",
                title: "Chat Mobile & Compositor Otimizados",
                description: "Menu de 3 pontos na caixa de conversa, cabeçalho mobile limpo (nome completo visível), tela cheia no celular e ocultação do botão flutuante na tela de Conversas.",
            },
        ],
    },
    {
        version: "v2.14.6",
        date: "2026-12-24",
        title: "Arquivar Conversas e Grupos no Chat (Estilo WhatsApp)",
        summary: "Organize a lista de conversas arquivando chats individuais, grupos específicos ou todos os grupos em 1 clique, com barra dedicada de Arquivadas.",
        items: [
            {
                category: "feature",
                title: "Arquivar e desarquivar conversas ou grupos",
                description: "Passe o mouse sobre qualquer conversa ou clique com o botão direito para arquivar ou desarquivar, com sincronização automática com o WhatsApp quando conectado.",
            },
            {
                category: "feature",
                title: "Seção 'Arquivadas' + 'Arquivar todos os grupos' em 1 clique",
                description: "Conversas arquivadas ficam agrupadas na barra 'Arquivadas' no topo da lista (igual ao WhatsApp) e o menu de filtros permite arquivar todos os grupos de uma vez para limpar a caixa de entrada.",
            },
        ],
    },
    {
        version: "v2.14.5",
        date: "2026-12-24",
        title: "Auditoria Global de Ações Sensíveis & Lixeira para Fluxos e Cards",
        summary: "Nova tela 'Auditoria & Lixeira' para gestores rastrearem exclusões/arquivamentos e restaurarem fluxos ou cards do CRM em 1 clique.",
        items: [
            {
                category: "feature",
                title: "Lixeira segura para Fluxos (soft-delete + restauração em 1 clique)",
                description: "Excluir um fluxo agora move o fluxo pausado para a Lixeira preservando blocos e gatilhos, permitindo restaurar em 1 clique ou excluir definitivamente.",
            },
            {
                category: "feature",
                title: "Tela 'Auditoria & Lixeira' (/dashboard/audit)",
                description: "Centraliza o log global de ações sensíveis (quem excluiu, arquivou ou restaurou) junto com a Lixeira de Fluxos e a Lixeira de Cards do CRM.",
            },
        ],
    },
    {
        version: "v2.14.4",
        date: "2026-12-24",
        title: "Roleta Automática de Leads (Opcional) com Pausa por Folga/Férias",
        summary: "Nova opção configurável no CRM para distribuir automaticamente novos leads em rodízio justo entre os consultores ativos, com pausa individual para folga ou férias.",
        items: [
            {
                category: "feature",
                title: "Roleta Automática de Leads (desligada por padrão — opcional)",
                description: "Em CRM → Automações WhatsApp ↔ CRM, ative a Roleta de Leads e escolha quais consultores participam do rodízio (pausando em 1 clique quem estiver de folga/férias). Cada novo lead já cai atribuído com notificação imediata para o consultor.",
            },
        ],
    },
    {
        version: "v2.14.3",
        date: "2026-12-24",
        title: "Experiência Mobile — Visão Lista no CRM & PWA Instalável no Celular",
        summary: "O CRM agora alterna automaticamente para uma Visão Lista limpa no celular (com chips por etapa e botões grandes de Chat/Mover) e o MarcFlow virou um PWA instalável com ícone oficial na tela inicial.",
        items: [
            {
                category: "feature",
                title: "Visão Lista Mobile automática no CRM (Kanban | Lista)",
                description: "Em telas de celular, o CRM abre automaticamente em lista limpa com filtros horizontais por etapa e ações fáceis com o polegar (Mover etapa, Detalhes e Chat). No computador, dá para alternar entre Kanban e Lista em 1 clique.",
            },
            {
                category: "feature",
                title: "PWA Instalável (Ícone oficial na tela inicial do celular)",
                description: "Adicionado manifest.webmanifest, ícones 192px/512px/Apple Touch e Service Worker seguro para instalar o MarcFlow como aplicativo em tela cheia no Android e iPhone.",
            },
        ],
    },
    {
        version: "v2.14.2",
        date: "2026-12-24",
        title: "Upgrades de Produtividade no Chat (Notas Internas, Atalho /, Transcrição IA & Transferência)",
        summary: "Cinco recursos essenciais de atendimento em equipe direto na janela do Chat: notas internas amarelas, atalho / para respostas rápidas, transcrição de áudio com IA em 1 clique, busca no histórico completo e transferência de conversa.",
        items: [
            {
                category: "feature",
                title: "Notas internas amarelas no Chat (só a equipe vê)",
                description: "Novo botão de nota interna no campo de digitação permite registrar recados amarelos no meio da conversa para outros atendentes sem enviar nada ao WhatsApp do cliente.",
            },
            {
                category: "feature",
                title: "Atalho '/' para Respostas Rápidas + Botão Transcrever Áudio (IA)",
                description: "Digite '/' no campo de mensagem para filtrar e inserir respostas rápidas pelo teclado (↑↓ Enter), e clique em 'Transcrever áudio' em qualquer áudio recebido para ler o conteúdo via IA com cache permanente.",
            },
            {
                category: "feature",
                title: "Transferir conversa no cabeçalho + Busca no histórico completo",
                description: "Transfira o atendimento para outro consultor direto do Chat (atualizando o ticket, o card aberto do CRM e notificando o novo responsável) e pesquise mensagens antigas no banco pela lupa.",
            },
        ],
    },
    {
        version: "v2.14.1",
        date: "2026-12-24",
        title: "Onda 1 — Performance do CRM (~90% mais leve), Menu Simplificado, Alertas de Queda & Nova Logo",
        summary: "Otimização drástica do carregamento do Kanban (detalhes sob demanda), correção dos totais da Home com arquivados, alertas automáticos quando um WhatsApp desconecta, menu lateral simplificado e nova identidade visual oficial.",
        items: [
            {
                category: "improvement",
                title: "Kanban do CRM ~90% mais leve (carregamento sob demanda)",
                description: "A listagem do CRM agora trafega apenas os contadores essenciais e carrega notas, anexos e auditoria somente ao abrir o card — deixando o sistema muito mais rápido para equipes e grandes carteiras.",
            },
            {
                category: "fix",
                title: "Totais exatos na tela inicial (/dashboard)",
                description: "Cards arquivados não inflam mais os indicadores de Valor em Aberto, Ganhos e Total de Leads na Home.",
            },
            {
                category: "feature",
                title: "Alerta automático de desconexão do WhatsApp (> 5 min)",
                description: "Quando uma sessão ficar desconectada por mais de 5 minutos, o sistema notifica automaticamente no painel, via WhatsApp do Dono (usando outra sessão conectada) e via e-mail (quando configurado).",
            },
            {
                category: "improvement",
                title: "Menu lateral simplificado + Nova Logo Oficial e Favicon",
                description: "Módulos extras/técnicos (Figurinhas, Afiliados, Webhooks, Swagger, Instagram) foram organizados no grupo recolhível 'Recursos Extras', e a nova logo oficial 'M' do MarcFlow foi aplicada no login, menu e aba do navegador.",
            },
        ],
    },
    {
        version: "v2.14.0",
        date: "2026-12-23",
        title: "Regras Automáticas de Pós-Venda/Renovação & Metas Mensais por Consultor",
        summary: "Motor automático para mover vendas ganhas para Renovação/Retorno com follow-up programado, regra de visibilidade de cards Perdidos para consultores e Termômetro de Metas Mensais com projeção no Dashboard do CRM.",
        items: [
            {
                category: "feature",
                title: "Regras Automáticas de Pós-Venda, Renovação & Carteira por Funil",
                description: "Em CRM → Editar Funil, configure mover automaticamente cards ganhos após X dias (ex.: 30d) para a etapa de Renovações com follow-up em 11 meses (330d) ou outro ciclo, além de ocultar cards Perdidos dos consultores após X dias mantendo-os visíveis apenas para a área central.",
            },
            {
                category: "feature",
                title: "Metas Mensais por Consultor + Termômetro & Projeção no Dashboard",
                description: "Defina metas mensais em R$ e/ou quantidade de fechamentos por consultor, acompanhe barras de progresso da equipe e individuais, selo 'Meta batida 🏆' e projeção automática de fechamento do mês.",
            },
        ],
    },
    {
        version: "v2.13.9",
        date: "2026-12-23",
        title: "Roteador Multi-IA com Fallback Automático (Créditos Grátis)",
        summary: "Agora é possível cadastrar uma fila de provedores de IA gratuitos/oficiais (Groq, Google Gemini, OpenRouter :free, Cerebras, Mistral ou Proxy OpenAI-compatible) com troca automática quando um atingir o limite ou ficar fora do ar.",
        items: [
            {
                category: "feature",
                title: "Fila Multi-IA com Fallback Automático e Cooldown Inteligente",
                description: "Em Configurações do Bot, cadastre e ordene múltiplos provedores de IA. Se um retornar limite de cota (429/402) ou erro (5xx), o MarcFlow troca automaticamente para o próximo da fila sem interromper o atendimento.",
            },
            {
                category: "feature",
                title: "Teste em 1 clique da fila + Status em tempo real",
                description: "Botão 'Testar fila agora' valida a cadeia completa, exibe qual provedor respondeu, a latência em ms e quais provedores estão em pausa temporária por limite.",
            },
        ],
    },
    {
        version: "v2.13.8",
        date: "2026-12-23",
        title: "Canal Oficial de Suporte no WhatsApp Integrado ao Sistema",
        summary: "Adicionado atalho direto para o WhatsApp oficial de suporte (11) 97448-8881 no menu lateral e na Central de Ajuda.",
        items: [
            {
                category: "improvement",
                title: "Atalho 'Suporte WhatsApp' no Menu Lateral e na Central de Ajuda",
                description: "Os usuários agora podem acionar o suporte oficial (11) 97448-8881 em 1 clique direto pelo menu do sistema ou pela Central de Ajuda.",
            },
        ],
    },
    {
        version: "v2.13.7",
        date: "2026-12-23",
        title: "Relatório Completo de Carteira & Jornada dos Leads (Tela + Excel 3 Abas)",
        summary: "Novo relatório analítico lead a lead no Dashboard do CRM mostrando data de entrada, trilha completa de etapas com datas, dias sem contato, conclusão e exportação nativa em Excel (.xlsx) com 3 abas.",
        items: [
            {
                category: "feature",
                title: "Relatório de Carteira & Jornada dos Leads (lead a lead)",
                description: "Tabela filtrável por período livre, conclusão (Em Aberto, Fechado, Perdido, Arquivado), etapa atual, consultor, sessão WhatsApp e busca, com trilha cronológica de etapas, dias sem contato, última nota e botão direto para abrir o Chat.",
            },
            {
                category: "feature",
                title: "Exportação nativa em Excel (.xlsx) com 3 abas + CSV",
                description: "Gera planilha Excel pronta para trabalho da carteira com 3 abas organizadas: Carteira Completa (Jornada), Resumo por Etapa e Resumo por Consultor.",
            },
        ],
    },
    {
        version: "v2.13.6",
        date: "2026-12-23",
        title: "Anexos de Propostas e Documentos nos Cards do CRM + Envio no WhatsApp",
        summary: "Agora é possível anexar propostas (PDF, Word, Excel, imagens e mais, até 25 MB) direto no card do cliente no CRM, visualizar/baixar a qualquer momento e disparar a proposta no WhatsApp do cliente em 1 clique.",
        items: [
            {
                category: "feature",
                title: "Aba 'Propostas & Anexos' no card do CRM",
                description: "Permite anexar propostas, contratos e documentos (até 25 MB) organizados por categoria, com selo de contagem no card do Kanban e registro automático na auditoria.",
            },
            {
                category: "feature",
                title: "Envio da proposta anexada direto no WhatsApp em 1 clique",
                description: "Dentro da aba de anexos do card, o consultor pode visualizar, baixar ou enviar a proposta diretamente para o WhatsApp do cliente com registro automático nas notas e auditoria.",
            },
        ],
    },
    {
        version: "v2.13.5",
        date: "2026-12-22",
        title: "Sinalização de Nova Mensagem do WhatsApp Direto no Card do CRM",
        summary: "Cards do Kanban agora destacam automaticamente quando o cliente envia mensagem no WhatsApp, com filtro rápido 'Com msg nova' e notificação em tempo real para o consultor atribuído.",
        items: [
            {
                category: "feature",
                title: "Selo pulsante 'Nova mensagem' direto no card do CRM",
                description: "Quando um cliente responde no WhatsApp, o card correspondente no Kanban ganha destaque em verde e um selo clicável com a quantidade de mensagens não lidas que abre direto a conversa para responder.",
            },
            {
                category: "feature",
                title: "Filtro rápido '💬 Com msg nova' + Notificação em tempo real ao consultor",
                description: "Novo filtro em 1 clique no topo do CRM para listar só os cards com resposta pendente, além de alerta em tempo real para o consultor atribuído ao card (com proteção anti-spam de 5 minutos).",
            },
        ],
    },
    {
        version: "v2.13.4",
        date: "2026-12-22",
        title: "Relatório Executivo de KPIs no Dashboard do CRM (Período Livre + Exportação)",
        summary: "Novo quadro executivo consolidado na aba Dashboard do CRM com Período, Leads, Leads trabalhados, Propostas enviadas, Propostas fechadas e Propostas em trabalho, com filtro de data livre, inclusão de arquivados e exportação em 1 clique.",
        items: [
            {
                category: "feature",
                title: "Card 'Relatório Executivo de KPIs' no Dashboard do CRM",
                description: "Consolida desde o início do uso ou por intervalo livre (data inicial e final) todos os indicadores comerciais — incluindo opção de contabilizar cards arquivados, detalhamento por etapa e alerta automático caso haja mais de uma etapa marcada como Ganho.",
            },
            {
                category: "feature",
                title: "Copiar para WhatsApp & Exportar CSV (Excel)",
                description: "Permite copiar o relatório formatado pronto para enviar no WhatsApp da diretoria/equipe ou baixar em arquivo CSV compatível com Excel.",
            },
        ],
    },
    {
        version: "v2.13.3",
        date: "2026-12-21",
        title: "Follow-up Somente Alerta na Tela (Envio Manual) & Histórico Privado Seletivo",
        summary: "Nova opção para usar o Follow-up do CRM apenas como lembrete/pop-up na tela do consultor sem disparar mensagem automática ao cliente, além do sincronismo de histórico focado apenas em conversas privadas recentes.",
        items: [
            {
                category: "feature",
                title: "Modo 'Somente Alerta na Tela' para Follow-up no CRM",
                description: "Em CRM → Automações WhatsApp ↔ CRM, agora é possível desligar o envio automático no WhatsApp para que os agendamentos de follow-up exibam apenas o alerta/pop-up na tela do consultor responsável, permitindo abordagem 100% manual e personalizada.",
            },
            {
                category: "improvement",
                title: "Sincronismo seletivo de histórico privado (últimos 14 dias, sem grupos)",
                description: "Ao reconectar uma sessão, o sistema recupera mensagens de conversas individuais dos últimos 14 dias ignorando completamente grupos e Status, mantendo o servidor leve e estável.",
            },
        ],
    },
    {
        version: "v2.13.2",
        date: "2026-12-21",
        title: "Estabilidade do Sincronismo WhatsApp para Sessões com Muitos Grupos",
        summary: "Eliminadas as quedas periódicas por Status/Stories (Stream Errored ack), otimizada a leitura de chaves Signal em lote no banco e adicionado suporte a retries de descriptografia.",
        items: [
            {
                category: "fix",
                title: "Ignorar Status/Broadcast no socket WhatsApp (fim das quedas code=500)",
                description: "Sessões com muitos grupos e contatos não sofrem mais desconexões periódicas causadas por acks de Status/Stories, além de evitar re-sincronizar todos os grupos a cada reconexão (cooldown de 6h).",
            },
            {
                category: "improvement",
                title: "Leitura de chaves Signal em lote (findMany) + getMessage para retries",
                description: "Reduz em até 50× as consultas ao banco durante rajadas de mensagens em grupos e melhora a entrega de mensagens que exigem retry de descriptografia.",
            },
        ],
    },
    {
        version: "v2.13.1",
        date: "2026-12-19",
        title: "Central de Ajuda (Base de Conhecimento) & Novo Construtor Visual de Formulários QR",
        summary: "Nova tela de Central de Ajuda com tutoriais práticos, exemplos por segmento e soluções rápidas, além do construtor amplo de formulários QR Code com preview ao vivo no celular.",
        items: [
            {
                category: "feature",
                title: "Central de Ajuda / Base de Conhecimento (/dashboard/help)",
                description: "Guias passo a passo pesquisáveis cobrindo WhatsApp, Chat, CRM, Radar, Fluxos, Agenda/Férias, Formulários QR Code e solução de problemas, com exemplos práticos e atalhos diretos.",
            },
            {
                category: "improvement",
                title: "Novo Construtor Visual de Formulários QR Code (2 colunas + Preview no Celular)",
                description: "Janela ampla com chips de categorias, campos dinâmicos (Texto, Número, Data, Lista de opções), reordenação, edição preservando o mesmo QR Code e pré-visualização em tempo real.",
            },
        ],
    },
    {
        version: "v2.13.0",
        date: "2026-12-18",
        title: "Agendamento Automático no WhatsApp + Bloqueio de Férias/Recesso & Voltar ao Menu",
        summary: "O fluxo agora consulta a agenda real, oferece só horários livres, trava automaticamente o horário escolhido e respeita bloqueios de férias ou recesso de fim de ano.",
        items: [
            {
                category: "feature",
                title: "Expediente, Capacidade Simultânea e Bloqueios (Férias / Recesso / Folgas)",
                description: "Em /dashboard/agenda, configure dias de atendimento, horário de abertura/fechamento, almoço, duração dos slots, atendimentos simultâneos e bloqueie férias ou recessos de fim de ano por dia inteiro ou faixa horária.",
            },
            {
                category: "feature",
                title: "Ação 'Agendamento Automático na Agenda' nos Fluxos (já ativo no template Barbearia)",
                description: "Pergunta o dia (entende hoje, amanhã, sexta, 22/12), avisa automaticamente se a data estiver bloqueada/lotada, mostra só horários livres, trava na agenda como Confirmado (anti-conflito) e ativa lembretes de 24h e 2h antes.",
            },
            {
                category: "improvement",
                title: "Voltar ao Menu Principal (0 / MENU / VOLTAR) + Nova Tela de Gatilhos em 1 Clique",
                description: "Clientes podem digitar 0, MENU ou VOLTAR em qualquer etapa do fluxo para retornar ao menu principal; e o modal de Gatilhos agora traz 3 cartões de escolha rápida.",
            },
        ],
    },
    {
        version: "v2.12.0",
        date: "2026-12-18",
        title: "Dashboard Gerencial do CRM, Formulários Públicos com QR Code & Template Condomínio",
        summary: "Nova aba Dashboard com gráficos interativos no CRM, Formulários Públicos com QR Code imprimível (ideal para áreas comuns de condomínio e captação de orçamentos) e template pronto de Condomínio & Portaria.",
        items: [
            {
                category: "feature",
                title: "Formulários Públicos com QR Code para Imprimir integrados ao CRM",
                description: "Crie formulários públicos (/f/slug) com White-Label, baixe o cartaz QR Code pronto para colar em elevadores, portarias ou balcões e receba cada solicitação direto como um card no Kanban + confirmação automática no WhatsApp.",
            },
            {
                category: "feature",
                title: "6 KPIs executivos com filtro de período e consultor",
                description: "Acompanhe Em Aberto, Vendas Fechadas, Ticket Médio, Taxa de Conversão, Dinheiro Parado (+48h) e Leads Sem Responsável filtrando por Hoje, 7d, 30d, 90d ou Todo o período.",
            },
            {
                category: "feature",
                title: "Gráficos interativos e Ranking da Equipe",
                description: "Evolução temporal (Leads vs. Ganhos), Funil por Etapa para identificar gargalos, distribuição por sessão WhatsApp, Ranking de Consultores e Top Motivos de Perda.",
            },
            {
                category: "feature",
                title: "Novo template pronto: Condomínio & Portaria (20º template da galeria)",
                description: "Responde automaticamente horários da recepção para retirada de pedidos/encomendas, delivery, regras de obras/mudanças, reserva de áreas comuns, ocorrências e 2ª via de boleto.",
            },
        ],
    },
    {
        version: "v2.11.1",
        date: "2026-12-18",
        title: "Monitor de Saúde do Sincronismo WhatsApp & Envio Completo de Arquivos (25 MB)",
        summary: "Alerta automático na tela quando uma sessão trava o recebimento e precisa renovar o QR Code, além de envio completo de Word, Excel, PowerPoint, ZIP, XML e outros até 25 MB.",
        items: [
            {
                category: "feature",
                title: "Monitor de Saúde do Sincronismo (Banner + Tela de Sessões)",
                description: "Detecta automaticamente quando uma sessão conectada está enviando mensagens mas parou de receber respostas (chave desalinhada) e exibe alerta com atalho direto para 'Trocar QR Code' sem perder nenhum card do CRM.",
            },
            {
                category: "improvement",
                title: "Suporte a múltiplos formatos no Chat e nos Disparos Agendados",
                description: "Além de PDF, agora suporta Word (.doc/.docx), Excel (.xls/.xlsx/.csv), PowerPoint (.ppt/.pptx), LibreOffice (.odt/.ods/.odp), compactados (.zip/.rar/.7z), XML, JSON, OFX, TXT, RTF e arquivos técnicos (.dwg/.dxf/.psd/.ai) até 25 MB.",
            },
            {
                category: "fix",
                title: "Resolução automática de MIME no WhatsApp e cards coloridos por extensão",
                description: "Corrige arquivos enviados pelo Windows/Chrome sem tipo MIME (evitando corrupção no WhatsApp) e exibe selos coloridos por extensão (PDF, XLSX, DOCX, PPTX, ZIP) direto na conversa.",
            },
        ],
    },
    {
        version: "v2.11.0",
        date: "2026-12-17",
        title: "Radar de Dinheiro Parado, Relatório Semanal no WhatsApp & 19 Templates de Receita",
        summary: "Novo Radar no CRM destacando negócios parados/quentes em 1 clique, Relatório Executivo Semanal automático no WhatsApp do dono (Modo Dono) e Galeria expandida para 19 templates prontos com filtros.",
        items: [
            {
                category: "feature",
                title: "Radar de Dinheiro Parado no topo do CRM (filtro em 1 clique)",
                description: "Mostra em tempo real quantos negócios e quanto em R$ estão parados há +48h (configurável), follow-ups vencidos e leads quentes/alta prioridade com filtro instantâneo no Kanban.",
            },
            {
                category: "feature",
                title: "Relatório Executivo Semanal no WhatsApp do Dono (Modo Dono)",
                description: "Envia automaticamente toda semana (dia e hora configuráveis, além de botão de envio imediato para teste) o resumo de novos leads, vendas fechadas, conversão, dinheiro parado, ranking da equipe e ação recomendada.",
            },
            {
                category: "feature",
                title: "7 novos segmentos prontos para ativar em 1 clique",
                description: "Material de Construção (Orçamento de Obra & Pedreiro Parceiro), Odontologia & Clínica Médica, Oficina Mecânica & Estética Automotiva, Pet Shop & Veterinária, Academia/Pilates, Advocacia/Contabilidade e Moda/Varejo/Atacado.",
            },
            {
                category: "feature",
                title: "4 templates geradores de receita para qualquer negócio",
                description: "Recuperação de Orçamento / Lead Frio, Indicação Premiada (Indique e Ganhe), Avaliação 5 Estrelas no Google + Cupom de Retorno e Clube de Assinatura / Recorrência.",
            },
            {
                category: "improvement",
                title: "Nova Galeria com busca e filtros por Objetivo e Segmento",
                description: "Filtre por Captar & Vender, Agendamento, Recorrência ou Recuperação, além de segmento e busca rápida — cada card destaca o impacto direto na receita.",
            },
        ],
    },
    {
        version: "v2.10.2",
        date: "2026-12-17",
        title: "Proteção Anti-Duplicação de Cards no CRM",
        summary: "Corrigida a criação de cards duplicados na captura automática de leads pelo WhatsApp (inclusive com @lid, mensagens simultâneas e múltiplas sessões).",
        items: [
            {
                category: "fix",
                title: "Resolução de @lid e telefone normalizado antes de buscar cards abertos",
                description: "O número real do cliente (com variações de DDI 55 e 9º dígito) agora é resolvido antes de verificar se já existe card aberto no funil.",
            },
            {
                category: "fix",
                title: "Deduplicação em todo o funil e trava contra mensagens simultâneas",
                description: "Evita duplicar cards quando o cliente envia várias mensagens seguidas no mesmo segundo ou entra em contato por mais de um WhatsApp da mesma empresa.",
            },
        ],
    },
    {
        version: "v2.10.1",
        date: "2026-12-16",
        title: "Novos Templates Prontos por Nicho (Barbearia, Manicure e Seguradora)",
        summary: "Mais 3 fluxos completos prontos para ativar em 1 clique com menu interativo, coleta de dados e qualificação por IA.",
        items: [
            {
                category: "feature",
                title: "Template pronto: Barbearia (Agendamento & Tabela de Cortes)",
                description: "Fluxo completo com menu de serviços (Corte, Barba, Combo), tabela de valores editável, endereço e coleta de dia/horário/barbeiro com resumo por IA.",
            },
            {
                category: "feature",
                title: "Template pronto: Manicure & Nail Designer",
                description: "Menu para Alongamento, Manutenção e Tradicional, verificação de remoção, preferência de horário e tabela de serviços.",
            },
            {
                category: "feature",
                title: "Template pronto: Seguradora & Proteção Veicular",
                description: "Fluxo de cotação e renovação coletando modelo/ano, placa e CEP/cidade, gerando briefing automático por IA para o consultor + atalho de Assistência 24h.",
            },
        ],
    },
    {
        version: "v2.10.0",
        date: "2026-12-16",
        title: "Diagnóstico de Fluxos em Tempo Real, Checklist de Saúde e Reset de Teste",
        summary: "Acaba com a dúvida de por que um fluxo não disparou: checklist automático, log em tempo real dos motivos de bloqueio e reset de contato em 1 clique.",
        items: [
            {
                category: "feature",
                title: "Painel \"Diagnóstico & Saúde do Fluxo\" no Editor de Fluxos",
                description: "Novo botão Diagnóstico no topo do editor (com alerta visual automático) validando publicação, status ativo, gatilhos configurados, erros estruturais e status da conexão WhatsApp.",
            },
            {
                category: "feature",
                title: "Log em tempo real: \"Por que disparou ou não disparou?\"",
                description: "Mostra em português o motivo exato de cada mensagem recebida na sessão (ex.: bot pausado por atendimento humano, execução anterior presa, gatilho Primeira Mensagem em contato antigo ou palavra-chave diferente).",
            },
            {
                category: "feature",
                title: "Botão \"Resetar contato para teste\" em 1 clique",
                description: "Encerra execuções travadas e limpa a pausa humana de 30 minutos do número informado para retestar o fluxo imediatamente.",
            },
        ],
    },
    {
        version: "v2.9.1",
        date: "2026-12-16",
        title: "Transferência Segura de Cards ao Excluir Sessão & Proteção no Sincronismo",
        summary: "Evita perda acidental de cards do CRM ao trocar ou excluir uma conexão WhatsApp e impede a recriação de cards arquivados.",
        items: [
            {
                category: "feature",
                title: "Transferir cards do CRM ao excluir uma conexão WhatsApp",
                description: "Ao excluir uma sessão com cards vinculados, o sistema agora avisa a quantidade de cards e permite transferi-los automaticamente para outra conexão WhatsApp (preservando notas, etapas e responsáveis).",
            },
            {
                category: "improvement",
                title: "Botão \"Desconectar (trocar QR Code)\" mais claro",
                description: "Facilita renovar a conexão com o celular sem precisar excluir a sessão nem mexer nos cards do CRM.",
            },
            {
                category: "fix",
                title: "Sincronizar Conversas não recria mais cards arquivados",
                description: "O sincronismo do CRM agora respeita cards arquivados e usa janela padrão de 24h para evitar duplicação de leads antigos.",
            },
        ],
    },
    {
        version: "v2.9.0",
        date: "2026-12-15",
        title: "Controle de Coluna ADM, Data no Card e Resolução de Telefone (@lid)",
        summary: "Mais controle comercial para o administrador no funil do CRM, visibilidade imediata de datas nos cards e telefones reais em novos leads.",
        items: [
            {
                category: "feature",
                title: "Coluna \"Somente ADM\" configurável no Funil do CRM",
                description: "Agora o administrador pode marcar qualquer coluna (como \"Novo Lead\") como Somente ADM em Configurar Funis. Consultores só passam a enxergar os cards após atribuição de responsável.",
            },
            {
                category: "improvement",
                title: "Data de criação visível direto no card do Kanban",
                description: "Cada card do funil agora exibe a data e hora de criação diretamente na frente do card, sem precisar abrir os detalhes.",
            },
            {
                category: "fix",
                title: "Data real da conversa ao sincronizar leads + filtro padrão de 7 dias",
                description: "O botão Sincronizar Conversas passou a gravar a data real da conversa no WhatsApp como data de criação do card e limitar por padrão aos últimos 7 dias.",
            },
            {
                category: "fix",
                title: "Resolução automática de IDs privados (@lid) para telefone real",
                description: "Novos leads vindos com identificador interno do WhatsApp agora consultam o mapeamento da conexão ativa para exibir o número real formatado no título e no card.",
            },
            {
                category: "feature",
                title: "Tela de Novidades & Notas de Atualização",
                description: "Nova página dedicada para acompanhar a evolução do sistema, melhorias entregues e correções aplicadas em cada versão.",
            },
        ],
    },
    {
        version: "v2.8.0",
        date: "2026-12-14",
        title: "Salvar Contato no Chat, DDI 55 Automático e Estabilidade do Banco",
        summary: "Edição rápida do nome do contato direto na conversa, normalização automática de telefones brasileiros e aumento da capacidade de conexões simultâneas.",
        items: [
            {
                category: "feature",
                title: "Salvar nome do contato direto no Chat",
                description: "No ícone de Dados do Contato dentro da conversa agora é possível salvar ou editar o nome do cliente, sincronizando automaticamente com a Agenda de Contatos e os cards do CRM.",
            },
            {
                category: "fix",
                title: "Normalização automática do DDI 55 em telefones brasileiros",
                description: "Números cadastrados apenas com DDD + telefone (10 ou 11 dígitos) agora recebem o prefixo 55 automaticamente, garantindo sincronização correta nos dois sentidos entre CRM e WhatsApp.",
            },
            {
                category: "fix",
                title: "Mensagens de erro amigáveis no envio do Chat",
                description: "Quando uma sessão do WhatsApp está reconectando, o chat exibe um aviso claro em português em vez de erro técnico.",
            },
            {
                category: "improvement",
                title: "Pool de conexões do banco ampliado (5x mais capacidade)",
                description: "Ajuste no pool do Prisma para suportar múltiplas sessões WhatsApp sincronizando simultaneamente sem quedas ou 502.",
            },
        ],
    },
    {
        version: "v2.7.0",
        date: "2026-12-12",
        title: "Pacote Completo de Produtividade no CRM e Chat (13 Melhorias)",
        summary: "Grande pacote focado em velocidade de atendimento, organização do funil Kanban, priorização visual e alertas em tempo real.",
        items: [
            {
                category: "feature",
                title: "Links clicáveis e visualizador de PDF direto na conversa",
                description: "URLs recebidas e enviadas no chat agora são clicáveis e documentos PDF abrem em um visualizador integrado na própria conversa, com opção de baixar com extensão correta.",
            },
            {
                category: "improvement",
                title: "Envio instantâneo (otimista) no Chat",
                description: "Mensagens enviadas manualmente por atendentes aparecem instantaneamente na tela e não sofrem atraso artificial do filtro anti-spam (mantido apenas para disparos automáticos).",
            },
            {
                category: "feature",
                title: "Prioridade nos cards do CRM e ordenação por data de renovação",
                description: "Novos níveis de prioridade (Baixa, Normal, Alta, Urgente) com borda colorida e filtro, além de ordenação padrão por data de Follow-up / Renovação.",
            },
            {
                category: "improvement",
                title: "Barra de rolagem no topo do Kanban e confirmação ao sair",
                description: "Barra horizontal sincronizada no topo do funil, botão Salvar fixo logo após selecionar o atendente e alerta de confirmação caso haja alterações não salvas no card.",
            },
            {
                category: "feature",
                title: "Pop-up em tempo real para agendamentos e follow-ups",
                description: "O painel exibe um pop-up interativo no momento em que chega o horário de um follow-up do CRM ou compromisso da Agenda.",
            },
            {
                category: "improvement",
                title: "Transferência de cards e sincronização liberadas para atendentes",
                description: "Consultores podem transferir cards entre responsáveis, sincronizar conversas pelo CRM e cadastrar/editar nome e telefone mesmo em contatos sem WhatsApp.",
            },
        ],
    },
    {
        version: "v2.6.0",
        date: "2026-12-11",
        title: "Identidade Visual (White-Label) e Relatórios Excel/CSV no CRM",
        summary: "Personalização de marca para cada empresa cliente e exportação gerencial completa do funil de vendas.",
        items: [
            {
                category: "feature",
                title: "Identidade Visual personalizada por empresa",
                description: "Cada conta agora pode subir sua própria logo, nome da empresa, cor primária e cor da barra lateral — aplicadas automaticamente para toda a equipe.",
            },
            {
                category: "feature",
                title: "Exportação de relatórios em Excel (.xlsx) e CSV no CRM",
                description: "Extração completa dos negócios filtrados com aba de KPIs e métricas consolidadas.",
            },
            {
                category: "improvement",
                title: "Filtro e identificação por número de WhatsApp no CRM",
                description: "Contas com múltiplos WhatsApps conectados agora identificam facilmente a origem de cada card e podem filtrar o funil por conexão.",
            },
        ],
    },
    {
        version: "v2.5.0",
        date: "2026-12-10",
        title: "Auditoria Completa de Segurança e Canal de Feedback",
        summary: "Endurecimento completo de segurança em 14 pontos de auditoria e novo canal direto para dúvidas e sugestões dos usuários.",
        items: [
            {
                category: "security",
                title: "Hardening completo de segurança (14 pontos auditados)",
                description: "Reforço de isolamento multi-tenant, validação de assinaturas em webhooks, proteção de segredos, restrição de acesso ao banco de dados e controle estrito de permissões por perfil.",
            },
            {
                category: "feature",
                title: "Botão flutuante de Dúvidas & Sugestões",
                description: "Canal direto no canto da tela para usuários enviarem sugestões e acompanharem respostas do administrador.",
            },
            {
                category: "improvement",
                title: "Padronização de deploy via imagem pré-compilada (GHCR)",
                description: "Atualizações mais rápidas e estáveis em produção sem sobrecarregar a memória do servidor.",
            },
        ],
    },
];
