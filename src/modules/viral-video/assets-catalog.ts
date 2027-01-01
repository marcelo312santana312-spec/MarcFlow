export type ViralEnvironmentId =
    | "auto"
    | "none"
    | "casa"
    | "tech"
    | "beleza"
    | "fitness"
    | "podio"
    | "auto-garagem";

export type ViralCharacterId = "none" | "3d-male" | "3d-female" | "2d-editorial";

export interface ViralEnvironmentPreset {
    id: Exclude<ViralEnvironmentId, "auto" | "none">;
    name: string;
    shortDesc: string;
    emoji: string;
    publicUrl: string;
    filename: string;
    keywords: string[];
}

export interface ViralCharacterPreset {
    id: Exclude<ViralCharacterId, "none">;
    name: string;
    styleTag: "3D" | "2D";
    shortDesc: string;
    previewUrl: string;
    poses: {
        hook: string; // filename em public/viral-assets/
        present: string;
        cta: string;
    };
}

export const VIRAL_ENVIRONMENTS: ViralEnvironmentPreset[] = [
    {
        id: "casa",
        name: "Casa & Cozinha",
        shortDesc: "Sala/cozinha moderna iluminada",
        emoji: "🏠",
        publicUrl: "/viral-assets/env-casa.webp",
        filename: "env-casa.webp",
        keywords: [
            "ventilador", "cozinha", "casa", "quarto", "sala", "airfryer", "fritadeira",
            "liquidificador", "panela", "aspirador", "robo", "luminaria", "lampada", "led",
            "bocal", "cafeteira", "organizador", "banheiro", "limpeza", "tapete", "colchao",
            "travesseiro", "ar condicionado", "climatizador", "umidificador", "mesa", "cadeira",
        ],
    },
    {
        id: "tech",
        name: "Setup Tech",
        shortDesc: "Escritório & gadgets com LED suave",
        emoji: "💻",
        publicUrl: "/viral-assets/env-tech.webp",
        filename: "env-tech.webp",
        keywords: [
            "fone", "bluetooth", "celular", "smartphone", "iphone", "samsung", "xiaomi",
            "notebook", "pc", "gamer", "mouse", "teclado", "monitor", "smartwatch", "relogio",
            "carregador", "powerbank", "cabo", "camera", "webcam", "microfone", "caixa de som",
            "jbl", "tablet", "roteador", "wifi", "ssd", "eletronico", "controle", "tv", "alexa",
        ],
    },
    {
        id: "beleza",
        name: "Beleza & Skincare",
        shortDesc: "Bancada mármore e luz rosé/dourada",
        emoji: "💄",
        publicUrl: "/viral-assets/env-beleza.webp",
        filename: "env-beleza.webp",
        keywords: [
            "perfume", "skincare", "creme", "serum", "maquiagem", "batom", "base", "cabelo",
            "secador", "chapinha", "escova", "shampoo", "hidratante", "protetor solar",
            "beleza", "estetica", "unha", "joia", "colar", "bolsa", "moda", "vestido", "oculos",
        ],
    },
    {
        id: "fitness",
        name: "Fitness & Esporte",
        shortDesc: "Estúdio atlético energético",
        emoji: "🏋️",
        publicUrl: "/viral-assets/env-fitness.webp",
        filename: "env-fitness.webp",
        keywords: [
            "whey", "creatina", "suplemento", "academia", "treino", "garrafa", "termica",
            "stanley", "tenis", "corrida", "bicicleta", "bike", "esporte", "musculacao",
            "elastico", "tapete yoga", "halter", "mochila", "camping", "trilha",
        ],
    },
    {
        id: "podio",
        name: "Pódio 3D Estúdio",
        shortDesc: "Cenário comercial universal de TV",
        emoji: "🛍️",
        publicUrl: "/viral-assets/env-podio.webp",
        filename: "env-podio.webp",
        keywords: ["oferta", "promocao", "desconto", "kit", "presente", "combo", "mercado livre", "shopee"],
    },
    {
        id: "auto-garagem",
        name: "Auto & Oficina",
        shortDesc: "Estúdio automotivo LED clean",
        emoji: "🚗",
        publicUrl: "/viral-assets/env-auto.webp",
        filename: "env-auto.webp",
        keywords: [
            "carro", "moto", "automotivo", "pneu", "compressor", "lavadora", "alta pressao",
            "ferramenta", "parafusadeira", "furadeira", "chave", "multimetro", "farol",
            "capacete", "suporte veicular", "som automotivo", "cera", "polimento",
        ],
    },
];

export const VIRAL_CHARACTERS: ViralCharacterPreset[] = [
    {
        id: "3d-male",
        name: "Lucas 3D",
        styleTag: "3D",
        shortDesc: "Apresentador 3D estilo estúdio Pixar (3 poses)",
        previewUrl: "/viral-assets/char-3d-male-present.webp",
        poses: {
            hook: "char-3d-male-hook.webp",
            present: "char-3d-male-present.webp",
            cta: "char-3d-male-cta.webp",
        },
    },
    {
        id: "3d-female",
        name: "Clara 3D",
        styleTag: "3D",
        shortDesc: "Apresentadora 3D moderna comercial (3 poses)",
        previewUrl: "/viral-assets/char-3d-female-present.webp",
        poses: {
            hook: "char-3d-female-hook.webp",
            present: "char-3d-female-present.webp",
            cta: "char-3d-female-cta.webp",
        },
    },
    {
        id: "2d-editorial",
        name: "Marc 2D",
        styleTag: "2D",
        shortDesc: "Mascote 2D Neo-Brutalista editorial (3 poses)",
        previewUrl: "/viral-assets/char-2d-editorial-present.webp",
        poses: {
            hook: "char-2d-editorial-hook.webp",
            present: "char-2d-editorial-present.webp",
            cta: "char-2d-editorial-cta.webp",
        },
    },
];

function stripAccents(str: string): string {
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Detecta automaticamente o melhor ambiente/cenário com base no nome do produto e tema.
 */
export function detectBestEnvironmentId(text: string): Exclude<ViralEnvironmentId, "auto" | "none"> {
    const clean = stripAccents(text || "");
    if (!clean.trim()) return "podio";

    let bestId: Exclude<ViralEnvironmentId, "auto" | "none"> = "podio";
    let bestScore = 0;

    for (const env of VIRAL_ENVIRONMENTS) {
        if (env.id === "podio") continue;
        let score = 0;
        for (const kw of env.keywords) {
            if (clean.includes(kw)) {
                score += kw.includes(" ") ? 3 : 2;
            }
        }
        if (score > bestScore) {
            bestScore = score;
            bestId = env.id;
        }
    }

    return bestId;
}
