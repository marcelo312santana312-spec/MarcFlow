import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  FolderSync,
  Headphones,
  Instagram,
  Kanban,
  Layers,
  Lock,
  MessageSquareText,
  Mic,
  MousePointerClick,
  QrCode,
  Rocket,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Target,
  Users,
  Workflow,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarcFlowLogo } from "@/components/brand/marcflow-logo";
import { SUPPORT_WHATSAPP_DISPLAY, getSupportWhatsAppUrl } from "@/lib/support-config";

export const metadata = {
  title: "MarcFlow | CRM WhatsApp, IA 24h, Auto-Post e Afiliados",
  description:
    "Transforme seu WhatsApp em uma máquina completa de vendas: CRM Kanban, Multi-Atendimento, IA 24h com transcrição de áudio, Máquina de Postagem (Drive, Status e Instagram) e Central de Afiliados Shopee & Mercado Livre.",
  openGraph: {
    title: "MarcFlow | Plataforma Completa de Vendas e Automação no WhatsApp",
    description:
      "CRM Kanban, IA atendendo 24h, Agenda automática, Auto-Post no Status/Instagram e Robô de Ofertas Shopee & Mercado Livre. Teste 7 dias grátis.",
    type: "website",
    url: process.env.NEXT_PUBLIC_APP_URL || "https://marcflow.marctech.me",
  },
  twitter: {
    card: "summary_large_image",
    title: "MarcFlow | CRM WhatsApp, IA 24h, Auto-Post e Afiliados",
    description:
      "Centralize sua equipe, automatize vendas com IA, agende postagens e escale grupos de ofertas pelo WhatsApp.",
  },
};

const PILLARS = [
  {
    badge: "Vendas & Atendimento",
    accent: "emerald",
    icon: Kanban,
    title: "CRM Kanban & Multi-Atendimento",
    subtitle: "Organize toda a sua equipe comercial em um ou vários números de WhatsApp.",
    bullets: [
      "Funil de vendas Kanban com arrastar-e-soltar e múltiplos funis",
      "Roleta automática de leads e metas mensais por consultor",
      "Pós-venda e renovações automáticas (follow-up no piloto automático)",
      "Notas internas amarelas, respostas rápidas (/), fixar e arquivar chats",
      "Transcrição de áudios com IA em 1 clique direto na conversa",
    ],
  },
  {
    badge: "Inteligência Artificial",
    accent: "violet",
    icon: Sparkles,
    title: "IA 24h, Fluxos Visuais & Agenda",
    subtitle: "Atendimento instantâneo que qualifica leads, tira dúvidas e agenda horários.",
    bullets: [
      "Construtor visual de fluxos sem código com gatilhos inteligentes",
      "IA multi-provedor (Gemini, Groq, OpenRouter) respondendo 24/7",
      "Agenda integrada com lembretes automáticos D-1 e 2h antes",
      "Formulários públicos com QR Code que caem direto no CRM",
      "Relatório executivo semanal enviado no WhatsApp do dono",
    ],
  },
  {
    badge: "Conteúdo no Piloto Automático",
    accent: "sky",
    icon: Rocket,
    title: "Máquina de Postagem (Auto-Post)",
    subtitle: "Conecte sua pasta do Google Drive e publique a semana ou o mês inteiro.",
    bullets: [
      "Sincronização automática de vídeos, artes e legendas do Google Drive",
      "Postagem agendada no Status do WhatsApp, Grupos e Instagram (Feed/Reels/Stories)",
      "Controle de privacidade do Status ('Meus contatos, exceto...' ou lista VIP)",
      "Agendamento em 1 clique para 7 dias ou 30 dias",
      "Repositório compartilhável por código para equipes e revendedores",
    ],
  },
  {
    badge: "Shopee & Mercado Livre",
    accent: "amber",
    icon: ShoppingBag,
    title: "Central Completa de Afiliados",
    subtitle: "Transforme grupos de promoções e bio do Instagram em receita recorrente.",
    bullets: [
      "Buscadores automáticos por categoria direto nas APIs oficiais Shopee & ML",
      "Captador de ofertas de grupos com troca automática para o seu link",
      "Cartão de pré-visualização clicável (tocou na foto, abriu seu link)",
      "Copy persuasiva com IA + Filtro de Qualidade (nota, vendas e Frete Grátis)",
      "Ranking de cliques (/go/...), Vitrine Pública (/ofertas/...) e Enquete semanal",
    ],
  },
];

const SEGMENTS = [
  {
    icon: ShieldCheck,
    title: "Corretoras & Seguros",
    text: "Controle renovações anuais no piloto automático, distribua leads na roleta e acompanhe metas de cada consultor.",
  },
  {
    icon: CalendarCheck,
    title: "Clínicas, Estética & Serviços",
    text: "Reduza faltas com lembretes automáticos no WhatsApp e qualifique agendamentos 24h com IA.",
  },
  {
    icon: ShoppingBag,
    title: "Afiliados & Grupos de Ofertas",
    text: "Busque descontos reais na Shopee e Mercado Livre, poste com cartão clicável, acompanhe cliques e tenha sua Vitrine na Bio.",
  },
  {
    icon: Store,
    title: "Lojas, Revendas & E-commerce",
    text: "Sincronize artes no Google Drive e publique todo dia no Status do WhatsApp e Instagram sem esforço manual.",
  },
];

const PLANS = [
  {
    slug: "starter",
    name: "Starter",
    price: "R$ 97",
    period: "/mês",
    description: "Para autônomos e pequenos negócios organizarem o WhatsApp e começarem a automatizar.",
    highlight: false,
    features: [
      "1 número de WhatsApp conectado",
      "Até 2 atendentes na equipe",
      "CRM com Funil Kanban + Agenda",
      "Chat completo (notas internas, fixar, arquivar)",
      "Respostas rápidas (/) e etiquetas",
      "App instalável no celular (PWA)",
    ],
    cta: "Começar 7 dias grátis",
  },
  {
    slug: "pro",
    name: "Pro",
    price: "R$ 197",
    period: "/mês",
    description: "O mais escolhido por empresas e afiliados que querem IA, Auto-Post e escala real.",
    highlight: true,
    badge: "Mais Popular",
    features: [
      "Até 3 números de WhatsApp conectados",
      "Até 5 atendentes com Roleta & Metas",
      "IA 24h + Transcrição de Áudio + Fluxos Visuais",
      "Máquina de Postagem (Drive, Status & Instagram)",
      "Central de Afiliados Shopee & Mercado Livre + Vitrine",
      "Follow-up, pós-venda e lembretes automáticos",
      "Relatório executivo semanal no WhatsApp do dono",
    ],
    cta: "Assinar Pro (7 dias grátis)",
  },
  {
    slug: "enterprise",
    name: "Enterprise",
    price: "R$ 397",
    period: "/mês",
    description: "Para operações consolidadas, múltiplas equipes comerciais e alto volume.",
    highlight: false,
    features: [
      "Até 10 números de WhatsApp conectados",
      "Até 20 atendentes na equipe",
      "Todos os recursos de IA, Auto-Post e Afiliados",
      "White-Label (sua logo e cores no painel e formulários)",
      "Auditoria completa, Lixeira e Webhooks / API",
      "Suporte prioritário na implantação via WhatsApp",
    ],
    cta: "Começar no Enterprise",
  },
];

const FAQS = [
  {
    q: "Preciso deixar meu computador ou celular ligado?",
    a: "Não! O MarcFlow roda 100% na nuvem 24 horas por dia. Depois de escanear o QR Code uma única vez, seus fluxos, IA, postagens e buscadores de ofertas funcionam mesmo com o PC desligado.",
  },
  {
    q: "Funciona no celular como aplicativo?",
    a: "Sim! O MarcFlow é um PWA instalável: você adiciona o ícone direto na tela inicial do Android ou iPhone e acessa conversas, CRM, agenda e afiliados de qualquer lugar.",
  },
  {
    q: "Posso testar antes de pagar e cancelar quando quiser?",
    a: "Sim. Você cria sua conta em menos de 1 minuto com 7 dias de teste grátis, sem fidelidade e sem multa de cancelamento.",
  },
  {
    q: "Tem suporte se eu precisar de ajuda para configurar?",
    a: `Com certeza! Além da Central de Ajuda com tutoriais passo a passo dentro do sistema, você conta com suporte humano direto no WhatsApp (${SUPPORT_WHATSAPP_DISPLAY}).`,
  },
];

export default function Home() {
  const whatsappSalesUrl = getSupportWhatsAppUrl(
    "Olá! Vi o site do MarcFlow e quero conhecer os planos e ativar minha conta."
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 selection:bg-emerald-500/30 selection:text-emerald-100 overflow-x-hidden">
      {/* Ambient Background Glows */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 h-[540px] w-[960px] rounded-full bg-emerald-500/12 blur-[140px]" />
        <div className="absolute top-[45%] -right-40 h-[420px] w-[420px] rounded-full bg-teal-500/10 blur-[120px]" />
        <div className="absolute bottom-0 -left-40 h-[380px] w-[380px] rounded-full bg-emerald-600/10 blur-[120px]" />
      </div>

      {/* Navbar */}
      <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-zinc-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
            <MarcFlowLogo className="h-9 w-9 rounded-xl shadow-md shadow-emerald-950/40" />
            <span className="text-white">MarcFlow</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-zinc-400">
            <Link href="#recursos" className="hover:text-white transition-colors">
              O que faz
            </Link>
            <Link href="#segmentos" className="hover:text-white transition-colors">
              Para quem é
            </Link>
            <Link href="#como-funciona" className="hover:text-white transition-colors">
              Como funciona
            </Link>
            <Link href="#planos" className="hover:text-white transition-colors">
              Planos
            </Link>
            <Link href="#faq" className="hover:text-white transition-colors">
              Dúvidas
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-zinc-300 hover:text-white hover:bg-white/[0.07]"
            >
              <Link href="/auth/login">Entrar</Link>
            </Button>
            <Button
              asChild
              size="sm"
              className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold rounded-lg shadow-lg shadow-emerald-500/20"
            >
              <Link href="/auth/register">
                Testar grátis
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative pt-14 pb-16 sm:pt-20 sm:pb-24 px-4 sm:px-6">
          <div className="mx-auto max-w-6xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-300 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              CRM WhatsApp · IA 24h · Auto-Post · Afiliados Shopee &amp; Mercado Livre
            </div>

            <h1 className="mx-auto max-w-4xl text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.1]">
              Transforme seu WhatsApp em uma{" "}
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                Máquina Completa de Vendas
              </span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base sm:text-lg text-zinc-400 leading-relaxed">
              Atendimento multi-equipe, Funil Kanban, Inteligência Artificial respondendo 24h,
              postagens automáticas no Status e Instagram e robô de ofertas Shopee &amp; Mercado Livre —
              tudo em uma única plataforma na nuvem.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto h-12 px-7 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-base shadow-xl shadow-emerald-500/25"
              >
                <Link href="/auth/register">
                  Criar conta — 7 dias grátis
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full sm:w-auto h-12 px-6 rounded-xl border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white font-medium text-base"
              >
                <a href={whatsappSalesUrl} target="_blank" rel="noopener noreferrer">
                  <Headphones className="mr-2 h-4 w-4 text-emerald-400" />
                  Falar no WhatsApp
                </a>
              </Button>
            </div>

            {/* Trust bar */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-zinc-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Ativação em 30s via QR Code
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Roda 24h na nuvem
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> App instalável no celular (PWA)
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Sem fidelidade
              </span>
            </div>

            {/* Visual Product Showcase Mockup */}
            <div className="mt-12 sm:mt-16 rounded-2xl border border-white/10 bg-zinc-900/80 p-3 sm:p-5 shadow-2xl shadow-black/60 backdrop-blur">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-3 mb-4 px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                  <span className="ml-2 text-xs text-zinc-400 font-mono">marcflow.marctech.me/dashboard</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  WhatsApp conectado · IA ativa
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-left">
                {/* Card 1: CRM */}
                <div className="rounded-xl border border-white/[0.08] bg-zinc-950/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                      <Kanban className="h-3.5 w-3.5" /> CRM &amp; Metas do Mês
                    </span>
                    <span className="text-[11px] font-bold text-emerald-400">84% da meta</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div className="h-full w-[84%] rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" />
                  </div>
                  <div className="space-y-2 pt-1">
                    <div className="rounded-lg bg-zinc-900 border border-white/[0.06] p-2.5 flex items-center justify-between text-xs">
                      <span className="text-zinc-200 font-medium">Renovação Seguro Auto</span>
                      <span className="text-emerald-400 font-semibold">R$ 2.450</span>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-white/[0.06] p-2.5 flex items-center justify-between text-xs">
                      <span className="text-zinc-200 font-medium">Orçamento Clínica</span>
                      <span className="text-amber-300 text-[11px]">Follow-up 14h</span>
                    </div>
                  </div>
                </div>

                {/* Card 2: Chat + IA */}
                <div className="rounded-xl border border-white/[0.08] bg-zinc-950/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-violet-300 flex items-center gap-1.5">
                      <Bot className="h-3.5 w-3.5" /> Chat Multi-Atendente + IA
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300">
                      Áudio transcrito
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="rounded-lg bg-zinc-900 p-2.5 text-zinc-300">
                      <span className="flex items-center gap-1 text-[10px] text-zinc-400 mb-1">
                        <Mic className="h-3 w-3 text-emerald-400" /> Transcrição automática (0:18)
                      </span>
                      &ldquo;Quero agendar avaliação pra amanhã às 15h.&rdquo;
                    </div>
                    <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/25 p-2.5 text-emerald-100">
                      🤖 IA confirmou o horário e criou o lembrete automático 2h antes!
                    </div>
                  </div>
                </div>

                {/* Card 3: Auto-Post + Afiliados */}
                <div className="rounded-xl border border-white/[0.08] bg-zinc-950/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5" /> Afiliados &amp; Auto-Post
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                      <MousePointerClick className="h-3 w-3" /> 142 cliques hoje
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="rounded-lg bg-zinc-900 border border-white/[0.06] p-2.5 flex items-center justify-between">
                      <span className="text-zinc-200 truncate">🛍️ Buscador Shopee · 38% OFF</span>
                      <span className="text-[10px] text-emerald-400 shrink-0 ml-2">Postado</span>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-white/[0.06] p-2.5 flex items-center justify-between">
                      <span className="text-zinc-200 truncate">🟡 Buscador Mercado Livre</span>
                      <span className="text-[10px] text-amber-300 shrink-0 ml-2">Status + Grupo</span>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-white/[0.06] p-2.5 flex items-center justify-between">
                      <span className="text-zinc-200 truncate">📁 Drive → Instagram &amp; Status</span>
                      <span className="text-[10px] text-sky-300 shrink-0 ml-2">Agendado 30d</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4 Pilares Completos */}
        <section id="recursos" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06]">
          <div className="mx-auto max-w-6xl">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                Tudo em um só lugar
              </span>
              <h2 className="mt-2 text-2xl sm:text-4xl font-bold text-white tracking-tight">
                Veja tudo o que o MarcFlow faz pela sua operação
              </h2>
              <p className="mt-3 text-sm sm:text-base text-zinc-400">
                Substitua 4 ferramentas caras por uma plataforma rápida, moderna e 100% em português.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-5">
              {PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                const badgeClass =
                  pillar.accent === "emerald"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : pillar.accent === "violet"
                      ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
                      : pillar.accent === "sky"
                        ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/30";
                const iconClass =
                  pillar.accent === "emerald"
                    ? "text-emerald-400"
                    : pillar.accent === "violet"
                      ? "text-violet-400"
                      : pillar.accent === "sky"
                        ? "text-sky-400"
                        : "text-amber-400";

                return (
                  <div
                    key={pillar.title}
                    className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-6 hover:border-emerald-500/30 transition-colors flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div className="h-11 w-11 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center">
                          <Icon className={`h-5 w-5 ${iconClass}`} />
                        </div>
                        <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${badgeClass}`}>
                          {pillar.badge}
                        </span>
                      </div>
                      <h3 className="text-xl font-bold text-white">{pillar.title}</h3>
                      <p className="mt-1.5 text-sm text-zinc-400">{pillar.subtitle}</p>
                      <ul className="mt-5 space-y-2.5">
                        {pillar.bullets.map((b) => (
                          <li key={b} className="flex items-start gap-2.5 text-sm text-zinc-300">
                            <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Extra highlight strip */}
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { icon: Smartphone, label: "App no Celular (PWA)" },
                { icon: Lock, label: "Privacidade no Status" },
                { icon: BarChart3, label: "Ranking de Cliques /go/" },
                { icon: ShieldCheck, label: "Auditoria & Lixeira" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-white/[0.07] bg-zinc-900/40 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-medium text-zinc-200"
                >
                  <item.icon className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Para quem é */}
        <section id="segmentos" className="py-16 sm:py-20 px-4 sm:px-6 border-t border-white/[0.06] bg-zinc-900/30">
          <div className="mx-auto max-w-6xl">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <span className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                Feito para quem vende pelo WhatsApp
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
                Ideal para qualquer operação comercial ou de afiliados
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {SEGMENTS.map((seg) => (
                <div
                  key={seg.title}
                  className="rounded-2xl border border-white/[0.07] bg-zinc-950/70 p-5 space-y-2.5"
                >
                  <div className="h-10 w-10 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                    <seg.icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-white">{seg.title}</h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{seg.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Como Funciona */}
        <section id="como-funciona" className="py-16 sm:py-20 px-4 sm:px-6 border-t border-white/[0.06]">
          <div className="mx-auto max-w-5xl">
            <div className="text-center max-w-xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                Rápido de começar
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
                No ar em menos de 2 minutos
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {[
                {
                  step: "01",
                  icon: Zap,
                  title: "Crie sua conta grátis",
                  desc: "Cadastre-se com seu e-mail e ganhe 7 dias grátis para testar todos os módulos na prática.",
                },
                {
                  step: "02",
                  icon: QrCode,
                  title: "Conecte seu WhatsApp",
                  desc: "Escaneie o QR Code igual ao WhatsApp Web. Em 30 segundos suas conversas e grupos sincronizam.",
                },
                {
                  step: "03",
                  icon: Target,
                  title: "Ative e comece a vender",
                  desc: "Ligue o CRM Kanban, a IA 24h, a Máquina de Postagem ou o Buscador de Ofertas e acompanhe os resultados.",
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 p-6 relative"
                >
                  <span className="text-xs font-mono font-bold text-emerald-400">PASSO {s.step}</span>
                  <div className="mt-3 flex items-center gap-2.5">
                    <s.icon className="h-5 w-5 text-emerald-400" />
                    <h3 className="text-lg font-bold text-white">{s.title}</h3>
                  </div>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Planos & Assinatura */}
        <section id="planos" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] bg-zinc-900/30">
          <div className="mx-auto max-w-6xl">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                Planos transparentes
              </span>
              <h2 className="mt-2 text-2xl sm:text-4xl font-bold text-white tracking-tight">
                Escolha o plano ideal para o seu momento
              </h2>
              <p className="mt-3 text-sm sm:text-base text-zinc-400">
                Todos os planos incluem 7 dias grátis, atualizações contínuas e suporte direto pelo WhatsApp.
              </p>
            </div>

            <div className="grid lg:grid-cols-3 gap-6 items-stretch">
              {PLANS.map((plan) => (
                <div
                  key={plan.name}
                  className={`rounded-2xl p-6 sm:p-7 flex flex-col justify-between relative ${
                    plan.highlight
                      ? "border-2 border-emerald-500 bg-gradient-to-b from-emerald-500/10 via-zinc-900 to-zinc-950 shadow-2xl shadow-emerald-950/40"
                      : "border border-white/10 bg-zinc-950/80"
                  }`}
                >
                  {plan.badge && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 px-3.5 py-1 text-xs font-bold text-zinc-950 shadow-md">
                      {plan.badge}
                    </span>
                  )}

                  <div>
                    <h3 className="text-xl font-bold text-white">{plan.name}</h3>
                    <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 min-h-[40px]">{plan.description}</p>

                    <div className="mt-5 flex items-baseline gap-1">
                      <span className="text-4xl font-extrabold text-white">{plan.price}</span>
                      <span className="text-sm text-zinc-400">{plan.period}</span>
                    </div>

                    <ul className="mt-6 space-y-3">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-start gap-2.5 text-sm text-zinc-200">
                          <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-8 space-y-2.5">
                    <Button
                      asChild
                      size="lg"
                      className={`w-full h-11 rounded-xl font-semibold ${
                        plan.highlight
                          ? "bg-emerald-500 hover:bg-emerald-400 text-zinc-950"
                          : "bg-white/[0.08] hover:bg-white/[0.14] text-white"
                      }`}
                    >
                      <Link href={`/auth/register?plan=${plan.slug}`}>
                        {plan.cta}
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                    <a
                      href={getSupportWhatsAppUrl(`Olá! Tenho interesse no plano ${plan.name} do MarcFlow.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center text-xs text-zinc-400 hover:text-emerald-300 transition-colors pt-1"
                    >
                      Ou tire dúvidas sobre o {plan.name} no WhatsApp →
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-16 sm:py-20 px-4 sm:px-6 border-t border-white/[0.06]">
          <div className="mx-auto max-w-4xl">
            <div className="text-center mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold text-white">Perguntas frequentes</h2>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-2"
                >
                  <h3 className="text-sm font-bold text-white">{item.q}</h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="py-16 px-4 sm:px-6">
          <div className="mx-auto max-w-5xl rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/15 via-zinc-900 to-zinc-950 p-8 sm:p-12 text-center">
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white">
              Pronto para profissionalizar seu WhatsApp?
            </h2>
            <p className="mt-3 mx-auto max-w-xl text-sm sm:text-base text-zinc-300">
              Crie sua conta agora e teste o MarcFlow por 7 dias grátis — sem compromisso.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto h-12 px-8 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-base"
              >
                <Link href="/auth/register">
                  Começar agora grátis
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full sm:w-auto h-12 px-6 rounded-xl border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-white"
              >
                <Link href="/auth/login">Já tenho conta · Entrar</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.07] py-10 px-4 sm:px-6 text-xs text-zinc-500">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <MarcFlowLogo className="h-7 w-7 rounded-lg" />
            <span className="font-semibold text-zinc-300">MarcFlow</span>
            <span>· Plataforma de CRM, IA &amp; Automação WhatsApp</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/auth/login" className="hover:text-zinc-200 transition-colors">
              Entrar
            </Link>
            <Link href="/auth/register" className="hover:text-zinc-200 transition-colors">
              Criar conta
            </Link>
            <a
              href={whatsappSalesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-emerald-400 transition-colors"
            >
              Suporte WhatsApp {SUPPORT_WHATSAPP_DISPLAY}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
