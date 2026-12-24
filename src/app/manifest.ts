import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "MarcFlow — CRM & Automação WhatsApp",
        short_name: "MarcFlow",
        description: "CRM de vendas, atendimento multi-atendente, agenda e automação de WhatsApp.",
        start_url: "/dashboard",
        scope: "/",
        display: "standalone",
        orientation: "portrait-primary",
        background_color: "#0C1110",
        theme_color: "#10B981",
        lang: "pt-BR",
        icons: [
            {
                src: "/icon-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/marcflow-logo.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/marcflow-logo.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
            },
        ],
    };
}
