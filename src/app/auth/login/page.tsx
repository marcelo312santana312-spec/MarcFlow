'use client';

import { useState, Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  Kanban,
  Loader2,
  Rocket,
  ShoppingBag,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { MarcFlowLogo } from '@/components/brand/marcflow-logo';
import { SUPPORT_WHATSAPP_DISPLAY, getSupportWhatsAppUrl } from '@/lib/support-config';

const formSchema = z.object({
  email: z.string().email('Informe um e-mail válido'),
  password: z.string().min(1, 'A senha é obrigatória'),
});

function GoogleIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

const HIGHLIGHTS = [
  {
    icon: Kanban,
    title: 'CRM Kanban, Roleta & Metas',
    desc: 'Funis visuais, follow-up e renovações automáticas no WhatsApp.',
  },
  {
    icon: Bot,
    title: 'IA 24h & Transcrição de Áudio',
    desc: 'Atendimento automático inteligente, fluxos visuais e agenda.',
  },
  {
    icon: Rocket,
    title: 'Máquina de Postagem (Drive, Status & IG)',
    desc: 'Agende a semana ou o mês inteiro com lista de privacidade no Status.',
  },
  {
    icon: ShoppingBag,
    title: 'Central de Afiliados Shopee & Mercado Livre',
    desc: 'Buscadores automáticos, cartão clicável, cliques /go/ e Vitrine na Bio.',
  },
  {
    icon: Smartphone,
    title: 'App Instalável no Celular (PWA)',
    desc: 'Acompanhe sua operação em tempo real de qualquer lugar.',
  },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard';
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true';

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setLoading(true);
    setError(null);
    try {
      const result = await signIn('credentials', {
        redirect: false,
        email: values.email,
        password: values.password,
      });

      if (result?.error) {
        setError('E-mail ou senha inválidos. Verifique seus dados e tente novamente.');
      } else {
        let dest = callbackUrl;
        try {
          if (dest.startsWith('http://') || dest.startsWith('https://')) {
            const u = new URL(dest);
            dest = u.pathname + u.search;
          }
        } catch {}
        if (!dest || dest === '/' || dest.includes('/auth/login')) dest = '/dashboard';
        window.location.href = dest;
        router.refresh();
      }
    } catch {
      setError('Ocorreu um erro inesperado. Tente novamente em instantes.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setGoogleLoading(true);
    setError(null);
    try {
      await signIn('google', { callbackUrl });
    } catch {
      setError('Erro ao conectar com o Google. Tente novamente.');
      setGoogleLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-zinc-950 text-zinc-100">
      {/* Coluna Esquerda: Vitrine Profissional do MarcFlow */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 border-r border-white/[0.08] overflow-hidden bg-gradient-to-br from-emerald-950/60 via-zinc-950 to-zinc-950">
        <div className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-emerald-500/15 blur-[120px]" />
        <div className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-teal-500/10 blur-[120px]" />

        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center gap-3">
            <MarcFlowLogo className="h-11 w-11 rounded-xl shadow-lg shadow-emerald-950/50" />
            <div>
              <span className="text-xl font-bold text-white tracking-tight block leading-none">MarcFlow</span>
              <span className="text-xs text-emerald-400 font-medium">CRM, IA &amp; Automação WhatsApp</span>
            </div>
          </Link>

          <div className="mt-10 max-w-lg">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 mb-4">
              <Sparkles className="h-3.5 w-3.5" />
              Tudo o que sua operação precisa em um só painel
            </div>
            <h2 className="text-3xl font-extrabold text-white leading-tight">
              Seu WhatsApp vendendo no piloto automático, 24 horas por dia.
            </h2>
            <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
              Organize atendimentos, automatize respostas com IA, agende postagens e escale ofertas da Shopee e Mercado Livre sem perder nenhum lead.
            </p>
          </div>

          <div className="mt-8 space-y-3 max-w-lg">
            {HIGHLIGHTS.map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3"
              >
                <div className="h-8 w-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                  <item.icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">{item.title}</div>
                  <div className="text-xs text-zinc-400 mt-0.5">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between pt-8 border-t border-white/[0.07] text-xs text-zinc-400">
          <Link href="/#planos" className="font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1">
            Ver planos e assinar <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <a
            href={getSupportWhatsAppUrl('Olá! Estou na tela de login do MarcFlow e preciso de ajuda.')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
          >
            <Headphones className="h-3.5 w-3.5 text-emerald-400" />
            Suporte {SUPPORT_WHATSAPP_DISPLAY}
          </a>
        </div>
      </div>

      {/* Coluna Direita: Formulário de Login */}
      <div className="relative flex flex-col justify-center items-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          {/* Topo Mobile */}
          <div className="flex flex-col items-center text-center">
            <Link href="/" className="mb-4">
              <MarcFlowLogo className="h-14 w-14 rounded-2xl shadow-lg shadow-emerald-950/40" />
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Acesse sua conta
            </h1>
            <p className="text-sm text-zinc-400 mt-1.5">
              Entre no painel do MarcFlow ou crie sua conta grátis
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-zinc-900/75 p-6 sm:p-8 shadow-2xl shadow-black/50 backdrop-blur">
            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm text-center font-medium">
                {error}
              </div>
            )}

            {googleEnabled && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-full h-11 rounded-xl text-sm border-white/15 bg-zinc-950/60 hover:bg-zinc-800 text-white gap-3 mb-5"
                  onClick={handleGoogleSignIn}
                  disabled={googleLoading || loading}
                >
                  {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
                  Entrar com Google
                </Button>

                <div className="relative mb-5">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-white/10" />
                  </div>
                  <div className="relative flex justify-center text-[11px] uppercase">
                    <span className="bg-zinc-900 px-3 text-zinc-500">ou continue com e-mail</span>
                  </div>
                </div>
              </>
            )}

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-zinc-300">E-mail</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          autoComplete="email"
                          placeholder="voce@suaempresa.com.br"
                          className="h-11 px-3.5 rounded-xl bg-zinc-950/80 border-white/10 text-white placeholder:text-zinc-500 focus-visible:ring-emerald-500/50"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-zinc-300">Senha</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="••••••••"
                            className="h-11 px-3.5 pr-10 rounded-xl bg-zinc-950/80 border-white/10 text-white placeholder:text-zinc-500 focus-visible:ring-emerald-500/50"
                            {...field}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            aria-label="Mostrar ou ocultar senha"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button
                  type="submit"
                  size="lg"
                  disabled={loading || googleLoading}
                  className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm shadow-lg shadow-emerald-500/20 mt-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Entrando...
                    </>
                  ) : (
                    <>
                      Entrar no MarcFlow
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>
            </Form>

            <div className="mt-6 pt-5 border-t border-white/[0.08] space-y-3 text-center">
              <p className="text-xs text-zinc-400">
                Ainda não tem conta?{' '}
                <Link href="/auth/register" className="font-semibold text-emerald-400 hover:text-emerald-300">
                  Testar 7 dias grátis →
                </Link>
              </p>
              <div className="flex items-center justify-center gap-4 text-[11px] text-zinc-500">
                <Link href="/" className="hover:text-zinc-200 transition-colors">
                  Ver tudo que o sistema faz
                </Link>
                <span>·</span>
                <Link href="/#planos" className="hover:text-zinc-200 transition-colors">
                  Ver planos e preços
                </Link>
              </div>
            </div>
          </div>

          {/* Resumo compacto no mobile */}
          <div className="lg:hidden rounded-xl border border-white/[0.07] bg-zinc-900/40 p-4 space-y-2 text-xs text-zinc-400">
            <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Por que escolher o MarcFlow?
            </div>
            <p>
              CRM Kanban, IA 24h, Máquina de Postagem (Drive, Status &amp; Instagram) e Central de Afiliados Shopee &amp; Mercado Livre em 1 só lugar.
            </p>
            <div className="flex items-center justify-between pt-1">
              <Link href="/#planos" className="text-emerald-400 font-semibold">
                Conhecer planos →
              </Link>
              <a
                href={getSupportWhatsAppUrl('Olá! Quero conhecer o MarcFlow.')}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-300"
              >
                WhatsApp {SUPPORT_WHATSAPP_DISPLAY}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
