import type { CelebrationQuestion } from "./ai";

export interface CelebrationNicheTemplate {
    id: string;
    name: string;
    badge: string;
    description: string;
    formTitle: string;
    formDescription: string;
    discountPercent: number;
    couponPrefix: string;
    labelName: string;
    aiPromptHint: string;
    questions: CelebrationQuestion[];
}

export const CELEBRATION_NICHE_TEMPLATES: CelebrationNicheTemplate[] = [
    {
        id: "perfumaria",
        name: "Perfumaria & Cosméticos",
        badge: "Mais Vendido",
        description: "Captura notas olfativas preferidas, intensidade e faixa de preço para sugerir fragrâncias e kits.",
        formTitle: "Clube VIP de Fragrâncias — Aniversariantes",
        formDescription:
            "Cadastre seu aniversário e suas fragrâncias preferidas para ganhar 10% OFF e receber sugestões selecionadas no WhatsApp!",
        discountPercent: 10,
        couponPrefix: "PERFUME",
        labelName: "VIP Perfumaria",
        aiPromptHint:
            "Atue como consultor(a) de perfumaria. Combine a família olfativa e orçamento respondidos com os itens em estoque e destaque notas marcantes.",
        questions: [
            {
                id: "familia_olfativa",
                label: "Qual família olfativa você mais gosta?",
                type: "multiselect",
                required: true,
                options: ["Doce / Baunilha", "Amadeirado", "Cítrico / Refrescante", "Floral", "Oriental / Intenso"],
            },
            {
                id: "tipo_uso",
                label: "Para qual ocasião costuma usar mais?",
                type: "select",
                required: false,
                options: ["Dia a dia / Trabalho", "Noite / Festas", "Para presentear", "Qualquer ocasião"],
            },
            {
                id: "faixa_orcamento",
                label: "Qual faixa de valor você prefere?",
                type: "select",
                required: false,
                options: ["Até R$ 120", "Entre R$ 120 e R$ 250", "Acima de R$ 250", "Sem preferência"],
            },
        ],
    },
    {
        id: "moda",
        name: "Moda, Roupas & Acessórios",
        badge: "Varejo",
        description: "Coleta numeração, estilo e cores favoritas para montar looks do estoque na semana do aniversário.",
        formTitle: "Lista VIP de Moda & Aniversário",
        formDescription:
            "Conte seu estilo e tamanho para receber um look especial com cupom exclusivo na semana do seu aniversário!",
        discountPercent: 15,
        couponPrefix: "LOOK",
        labelName: "VIP Moda",
        aiPromptHint:
            "Atue como personal stylist. Escolha peças em estoque compatíveis com o estilo, cor e faixa de preço do cliente.",
        questions: [
            {
                id: "estilo_moda",
                label: "Qual é o seu estilo principal?",
                type: "multiselect",
                required: true,
                options: ["Casual / Conforto", "Social / Trabalho", "Festa / Noite", "Fitness", "Acessórios / Bolsas"],
            },
            {
                id: "tamanho_roupa",
                label: "Qual numeração ou tamanho costuma usar?",
                type: "text",
                required: false,
                placeholder: "Ex: M ou 40",
            },
            {
                id: "faixa_orcamento",
                label: "Investimento médio por peça:",
                type: "select",
                required: false,
                options: ["Até R$ 100", "Entre R$ 100 e R$ 220", "Acima de R$ 220", "Sem preferência"],
            },
        ],
    },
    {
        id: "estetica",
        name: "Clínica & Estética",
        badge: "Serviços",
        description: "Ideal para pacotes de cuidados faciais, cabelo, spa e estética com agendamento antecipado.",
        formTitle: "Mimo de Aniversário — Estética & Bem-Estar",
        formDescription:
            "Cadastre sua data especial para garantir seu voucher de 15% OFF em nossos tratamentos disponíveis!",
        discountPercent: 15,
        couponPrefix: "BELEZA",
        labelName: "VIP Estética",
        aiPromptHint:
            "Seja acolhedor e elegante. Recomende procedimentos/pacotes do catálogo alinhados ao objetivo estético do cliente.",
        questions: [
            {
                id: "objetivo_estetica",
                label: "Qual cuidado você mais deseja experimentar?",
                type: "multiselect",
                required: true,
                options: ["Limpeza de pele / Facial", "Massagem / Spa", "Cabelo / Hidratação", "Estética corporal"],
            },
            {
                id: "melhor_turno",
                label: "Qual turno costuma ser melhor para você?",
                type: "select",
                required: false,
                options: ["Manhã", "Tarde", "Sábados", "Indiferente"],
            },
        ],
    },
    {
        id: "afiliado",
        name: "Afiliado / Achadinhos VIP",
        badge: "Shopee & ML",
        description: "Captura nicho de interesse e envia achadinhos com foto, preço promocional e link de afiliado.",
        formTitle: "Clube de Achadinhos VIP — Presentes",
        formDescription:
            "Diga o que você mais gosta de comprar e receba uma curadoria personalizada com links especiais 7 dias antes da sua data!",
        discountPercent: 0,
        couponPrefix: "VIP",
        labelName: "Lista Achadinhos",
        aiPromptHint:
            "Atue como curador de achadinhos e ofertas. Escolha produtos que combinem com a categoria desejada e destaque o link direto de compra.",
        questions: [
            {
                id: "categorias_interesse",
                label: "O que você mais gosta de receber em oferta?",
                type: "multiselect",
                required: true,
                options: ["Casa & Decoração", "Eletrônicos / Tech", "Beleza & Perfumes", "Moda", "Presentes Criativos"],
            },
            {
                id: "faixa_orcamento",
                label: "Até quanto costuma investir em presentes?",
                type: "select",
                required: false,
                options: ["Até R$ 80", "Até R$ 150", "Até R$ 300", "Qualquer valor se valer a pena"],
            },
        ],
    },
    {
        id: "delivery",
        name: "Doceria, Confeitaria & Delivery",
        badge: "Alimentação",
        description: "Excelente para vender bolos, kits festa, boxes e combos na semana do aniversário do cliente.",
        formTitle: "Clube Doce Aniversário — Encomendas VIP",
        formDescription:
            "Cadastre seu aniversário e sabor favorito para garantir 15% OFF no seu bolo ou kit festa com entrega programada!",
        discountPercent: 15,
        couponPrefix: "FESTA",
        labelName: "VIP Confeitaria",
        aiPromptHint:
            "Seja festivo e apetitoso. Sugira bolos, kits ou combos em estoque combinando com os sabores favoritos do cliente.",
        questions: [
            {
                id: "sabores",
                label: "Quais sabores não podem faltar?",
                type: "multiselect",
                required: true,
                options: ["Chocolate / Brigadeiro", "Ninho com Morango", "Frutas Vermelhas", "Doce de Leite", "Salgados / Torta"],
            },
            {
                id: "porte_festa",
                label: "Para quantas pessoas costuma comemorar?",
                type: "select",
                required: false,
                options: ["Só em casa (2-5 pessoas)", "Família (10-15 pessoas)", "Festa maior (25+ pessoas)"],
            },
        ],
    },
];
