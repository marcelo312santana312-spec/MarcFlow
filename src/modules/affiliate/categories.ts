export interface OfferCategoryDef {
    id: string;
    label: string;
    emoji: string;
    keywords: string[];
}

export const OFFER_CATEGORIES: OfferCategoryDef[] = [
    {
        id: "farmacia",
        label: "Farmácia, Saúde & Beleza",
        emoji: "💊",
        keywords: [
            "farmacia", "drogaria", "vitamina", "suplemento", "colageno", "omega", "magnesio", "melatonina",
            "protetor solar", "bloqueador solar", "fps", "hidratante", "creme", "serum", "acido hialuronico",
            "retinol", "niacinamida", "sabonete", "shampoo", "condicionador", "mascara capilar", "skincare",
            "perfume", "colonia", "desodorante", "maquiagem", "batom", "base facial", "rimel", "corretivo",
            "escova dental", "creme dental", "enxaguante", "fio dental", "absorvente", "preservativo",
            "curativo", "termometro", "oximetro", "medidor de pressao", "inalador", "nebulizador",
            "pomada", "gel massageador", "alcool", "algodao", "cotonete", "lenco", "barbeador", "gilete",
            "depilador", "esmalte", "acetona", "oleo corporal", "loçao", "locao", "probiotico",
            "dermocosmetico", "la roche", "cerave", "nivea", "eucerin", "neutrogena", "bioderma",
            "bepantol", "cetaphil", "vichy", "isdin", "pantene", "elseve", "dove", "rexona", "colgate",
            "oral-b", "sensodyne", "listerine", "cicaplast", "principia", "sallve", "océane", "oceane",
        ],
    },
    {
        id: "pet",
        label: "Pet Shop",
        emoji: "🐾",
        keywords: [
            "pet", "cachorro", "caes", "cao", "gato", "gatos", "felino", "canino", "racao", "petisco",
            "areia", "catbio", "pipicat", "granulado", "coleira", "peitoral", "guia", "antipulgas",
            "carrapato", "simparic", "bravecto", "nexgard", "comedouro", "bebedouro", "arranhador",
            "caminha pet", "tapete higienico", "mordedor", "brinquedo pet", "shampoo pet", "caixa de areia",
            "transporte pet", "golden", "premier", "pedigree", "whiskas", "royal canin",
        ],
    },
    {
        id: "casa",
        label: "Casa, Cozinha & Eletro",
        emoji: "🏠",
        keywords: [
            "cozinha", "panela", "frigideira", "airfryer", "air fryer", "fritadeira", "liquidificador",
            "cafeteira", "batedeira", "microondas", "forno", "aspirador", "robo aspirador", "ventilador",
            "climatizador", "ar condicionado", "ferro de passar", "vaporizador", "sanduicheira", "torradeira",
            "chaleira", "garrafa termica", "copo termico", "stanley", "taca", "bowl", "pote", "talher",
            "faqueiro", "prato", "xicara", "escorredor", "lixeira", "organizador", "cabide", "mop",
            "toalha", "lencol", "edredom", "travesseiro", "cortina", "tapete", "almofada", "luminaria",
            "lampada", "led", "espelho", "prateleira", "armario", "cadeira", "mesa", "tramontina",
            "mondial", "arno", "philips walita", "electrolux", "oster", "britania", "wap", "nadir",
        ],
    },
    {
        id: "eletronicos",
        label: "Eletrônicos & Informática",
        emoji: "📱",
        keywords: [
            "celular", "smartphone", "iphone", "samsung galaxy", "xiaomi", "redmi", "motorola", "tablet",
            "ipad", "notebook", "laptop", "computador", "monitor", "teclado", "mouse", "headset",
            "fone", "earbud", "airpods", "bluetooth", "caixa de som", "jbl", "soundbar", "smart tv",
            "televisao", "fire tv", "chromecast", "roku", "alexa", "echo dot", "powerbank", "power bank",
            "carregador", "cabo usb", "ssd", "hd externo", "pendrive", "cartao de memoria", "roteador",
            "repetidor wi-fi", "webcam", "microfone", "ring light", "tripé", "tripe", "smartwatch",
            "relogio inteligente", "camera", "gopro", "controle", "playstation", "xbox", "nintendo",
            "impressora", "nobreak", "filtro de linha", "logitech", "anker", "baseus", "ugreen",
        ],
    },
    {
        id: "bebe",
        label: "Bebê & Infantil",
        emoji: "👶",
        keywords: [
            "bebe", "infantil", "fralda", "pampers", "huggies", "mamypoko", "lenco umedecido",
            "mamadeira", "chupeta", "babador", "canguru", "carrinho de bebe", "bebe conforto",
            "cadeirinha", "berco", "banheira bebe", "baba eletronica", "extrator de leite",
            "brinquedo", "lego", "boneca", "barbie", "hot wheels", "pelucia", "quebra-cabeca",
            "jogo de tabuleiro", "bicicleta infantil", "patinete", "escolar", "mochila infantil",
        ],
    },
    {
        id: "moda",
        label: "Moda, Calçados & Acessórios",
        emoji: "👗",
        keywords: [
            "tenis", "sapato", "sandalia", "chinelo", "bota", "sapatenis", "camiseta", "camisa",
            "blusa", "calca", "jeans", "short", "bermuda", "vestido", "saia", "jaqueta", "moletom",
            "casaco", "cueca", "calcinha", "sutiã", "sutia", "meia", "pijama", "biquini", "maio",
            "mochila", "bolsa", "carteira", "cinto", "bone", "chapeu", "oculos de sol", "relogio",
            "pulseira", "colar", "brinco", "anel", "mala de viagem", "nike", "adidas", "puma", "fila",
            "olympikus", "mizuno", "asics", "havaianas", "lup", "lupo",
        ],
    },
    {
        id: "esporte",
        label: "Esporte & Fitness",
        emoji: "🏋️",
        keywords: [
            "whey", "creatina", "pre-treino", "pre treino", "bcaa", "glutamina", "hipercalorico",
            "barra de proteina", "coqueteleira", "academia", "fitness", "musculacao", "halter",
            "anilha", "kettlebell", "elastico", "faixa elastica", "corda de pular", "colchonete",
            "tapete yoga", "pilates", "esteira", "bicicleta", "bike", "capacete", "luva", "joelheira",
            "bola", "futebol", "volei", "basquete", "natacao", "corrida", "caminhada", "camping",
            "barraca", "colchao inflavel", "growth", "max titanium", "integralmedica", "dux", "black skull",
        ],
    },
    {
        id: "mercado",
        label: "Mercado & Limpeza",
        emoji: "🛒",
        keywords: [
            "cafe", "capsula", "nespresso", "dolce gusto", "tres coracoes", "azeite", "chocolate",
            "biscoito", "bolacha", "macarrao", "arroz", "feijao", "leite", "achocolatado", "cha",
            "suco", "refrigerante", "energetico", "cerveja", "vinho", "whisky", "gin", "vodka",
            "sabao em po", "sabao liquido", "lava roupas", "amaciante", "detergente", "desinfetante",
            "alvejante", "percarbonato", "agua sanitaria", "multiuso", "esponja", "papel higienico",
            "papel toalha", "saco de lixo", "inseticida", "omo", "ariel", "downy", "comfort", "ype",
            "veja", "vanish", "finish", "cif", "lysoform",
        ],
    },
    {
        id: "ferramentas",
        label: "Ferramentas & Automotivo",
        emoji: "🔧",
        keywords: [
            "ferramenta", "furadeira", "parafusadeira", "serra", "esmerilhadeira", "lixadeira",
            "chave catraca", "jogo de chaves", "alicate", "martelo", "trena", "nivel laser",
            "maleta de ferramentas", "caixa de ferramentas", "compressor", "lavadora de alta pressao",
            "lava-jato", "solda", "multimetro", "extensao eletrica", "escada", "automotivo",
            "carro", "moto", "pneu", "oleo motor", "cera automotiva", "shampoo automotivo",
            "aspirador automotivo", "suporte veicular", "camera veicular", "palheta", "farol",
            "bateria", "wd-40", "bosch", "makita", "dewalt", "vonder", "black+decker", "wap",
        ],
    },
];

export function normalizeSearchText(input: string): string {
    return (input || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

export function parseKeywordList(raw: unknown): string[] {
    if (Array.isArray(raw)) {
        return Array.from(
            new Set(
                raw
                    .map((s) => String(s || "").trim())
                    .filter(Boolean)
                    .slice(0, 40)
            )
        );
    }
    if (typeof raw === "string") {
        return Array.from(
            new Set(
                raw
                    .split(/[,;\n]+/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .slice(0, 40)
            )
        );
    }
    return [];
}

export function matchesOfferFilters(params: {
    text: string;
    categories?: string[] | null;
    includeKeywords?: string[] | null;
    excludeKeywords?: string[] | null;
}): { matched: boolean; matchedCategory?: string; reason?: string } {
    const normalized = normalizeSearchText(params.text);
    const excludeList = (params.excludeKeywords || []).map(normalizeSearchText).filter(Boolean);

    for (const bad of excludeList) {
        if (normalized.includes(bad)) {
            return { matched: false, reason: `Bloqueada pela palavra "${bad}"` };
        }
    }

    const selectedCats = (params.categories || []).filter((c) => c && c !== "all");
    const includeList = (params.includeKeywords || []).map(normalizeSearchText).filter(Boolean);

    // Sem restrição de categoria nem palavra obrigatória => aceita tudo
    if (selectedCats.length === 0 && includeList.length === 0) {
        return { matched: true, matchedCategory: "Todas as categorias" };
    }

    for (const kw of includeList) {
        if (normalized.includes(kw)) {
            return { matched: true, matchedCategory: `Palavra-chave: ${kw}` };
        }
    }

    for (const catId of selectedCats) {
        const def = OFFER_CATEGORIES.find((c) => c.id === catId);
        if (!def) continue;
        for (const kw of def.keywords) {
            if (normalized.includes(normalizeSearchText(kw))) {
                return { matched: true, matchedCategory: `${def.emoji} ${def.label}` };
            }
        }
    }

    return {
        matched: false,
        reason: "Não corresponde às categorias ou palavras-chave configuradas",
    };
}
