"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { QRCodeCanvas } from "qrcode.react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Copy,
    Download,
    ExternalLink,
    Globe,
    KeyRound,
    Loader2,
    QrCode,
    Save,
    ShieldCheck,
    Users,
} from "lucide-react";

export interface AffiliatePortalState {
    slug: string;
    title: string;
    subtitle: string;
    themeColor: string;
    accessPin: string;
    rateLimitPerMin: number;
    groupInviteUrl: string;
    groupButtonLabel: string;
    isActive: boolean;
}

interface Props {
    sessionId: string;
    portal: AffiliatePortalState;
    configuredOnce: boolean;
    onChange: (next: AffiliatePortalState) => void;
    onSavePortal: () => Promise<void>;
    saving: boolean;
}

export function AffiliatePublicPortalCard({
    sessionId,
    portal,
    configuredOnce,
    onChange,
    onSavePortal,
    saving,
}: Props) {
    const [qrOpen, setQrOpen] = useState(false);
    const qrRef = useRef<HTMLDivElement | null>(null);

    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const effectiveSlug = portal.slug || `ofertas-${sessionId}`;
    const publicUrl = `${origin}/a/${effectiveSlug}`;

    const copyUrl = () => {
        navigator.clipboard.writeText(publicUrl);
        toast.success("Link do site público copiado!");
    };

    const downloadQr = () => {
        const canvas = qrRef.current?.querySelector("canvas");
        if (!canvas) return;
        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = `qrcode-afiliado-${effectiveSlug}.png`;
        a.click();
    };

    return (
        <Card className="border-emerald-500/30 shadow-sm">
            <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-lg flex items-center gap-2">
                            <Globe className="h-5 w-5 text-emerald-500" />
                            Site Público Seguro de Conversão de Links
                        </CardTitle>
                        <CardDescription>
                            Compartilhe uma página protegida onde clientes e revendedores colam links do Mercado Livre ou Shopee e recebem seu link comissionado na hora.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <Badge variant={configuredOnce && portal.isActive ? "default" : "secondary"}>
                            {configuredOnce ? (portal.isActive ? "No Ar" : "Pausado") : "Pronto para Ativar"}
                        </Badge>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                <div className="rounded-lg border bg-emerald-500/5 border-emerald-500/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                        <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                        <span className="font-mono truncate">{publicUrl}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={copyUrl}>
                            <Copy className="h-3.5 w-3.5 mr-1" />
                            Copiar Link
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setQrOpen(true)}>
                            <QrCode className="h-3.5 w-3.5 mr-1" />
                            QR Code
                        </Button>
                        {configuredOnce && (
                            <>
                                <Button type="button" size="sm" variant="outline" className="h-7 text-xs" asChild>
                                    <a href={`/a/${effectiveSlug}`} target="_blank" rel="noopener noreferrer">
                                        <ExternalLink className="h-3.5 w-3.5 mr-1" />
                                        Abrir Conversor
                                    </a>
                                </Button>
                                <Button type="button" size="sm" variant="outline" className="h-7 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300" asChild>
                                    <a href={`/ofertas/${effectiveSlug}`} target="_blank" rel="noopener noreferrer">
                                        <ExternalLink className="h-3.5 w-3.5 mr-1" />
                                        Abrir Vitrine
                                    </a>
                                </Button>
                            </>
                        )}
                    </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1">
                        <Label className="text-xs">Endereço (slug após /a/)</Label>
                        <Input
                            placeholder={`ofertas-${sessionId}`}
                            value={portal.slug}
                            onChange={(e) => onChange({ ...portal, slug: e.target.value })}
                        />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs">Título exibido no site público</Label>
                        <Input
                            placeholder="Conversor Seguro de Ofertas"
                            value={portal.title}
                            onChange={(e) => onChange({ ...portal, title: e.target.value })}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-xs flex items-center gap-1">
                            <KeyRound className="h-3 w-3" />
                            PIN VIP (opcional)
                        </Label>
                        <Input
                            placeholder="Vazio = aberto a todos"
                            value={portal.accessPin}
                            onChange={(e) => onChange({ ...portal, accessPin: e.target.value })}
                        />
                    </div>
                    <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                        <Label className="text-xs">Subtítulo / Instruções</Label>
                        <Input
                            placeholder="Cole o link do Mercado Livre ou Shopee para gerar seu link comissionado com segurança."
                            value={portal.subtitle}
                            onChange={(e) => onChange({ ...portal, subtitle: e.target.value })}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-xs">Limite por minuto (anti-abuso)</Label>
                        <Input
                            type="number"
                            min={3}
                            max={60}
                            value={portal.rateLimitPerMin}
                            onChange={(e) =>
                                onChange({ ...portal, rateLimitPerMin: Number(e.target.value || 12) })
                            }
                        />
                    </div>
                    <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                        <Label className="text-xs flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                            <Users className="h-3.5 w-3.5" />
                            Link do seu Grupo VIP de Ofertas (WhatsApp / Telegram — aparece como botão na Vitrine)
                        </Label>
                        <Input
                            placeholder="https://chat.whatsapp.com/... (deixe vazio para não exibir o botão)"
                            value={portal.groupInviteUrl}
                            onChange={(e) => onChange({ ...portal, groupInviteUrl: e.target.value })}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-xs">Texto do botão do grupo</Label>
                        <Input
                            placeholder="Entrar no Grupo VIP"
                            maxLength={60}
                            value={portal.groupButtonLabel}
                            onChange={(e) => onChange({ ...portal, groupButtonLabel: e.target.value })}
                        />
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t">
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <Switch
                            checked={portal.isActive}
                            onCheckedChange={(c) => onChange({ ...portal, isActive: c })}
                        />
                        Site público ativo (protegido contra SSRF, phishings e bots)
                    </label>
                    <Button type="button" size="sm" onClick={onSavePortal} disabled={saving}>
                        {saving ? (
                            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                        ) : (
                            <Save className="h-4 w-4 mr-1.5" />
                        )}
                        {configuredOnce ? "Salvar Site Público" : "Ativar Site Público Agora"}
                    </Button>
                </div>
            </CardContent>

            <Dialog open={qrOpen} onOpenChange={setQrOpen}>
                <DialogContent className="max-w-sm text-center">
                    <DialogHeader>
                        <DialogTitle>QR Code do Site Público</DialogTitle>
                        <DialogDescription>
                            Compartilhe nos Stories, grupos ou embalagens para clientes converterem links na hora.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col items-center gap-3 py-2">
                        <div ref={qrRef} className="rounded-xl border bg-white p-4">
                            <QRCodeCanvas value={publicUrl} size={210} level="M" />
                        </div>
                        <p className="text-xs font-mono text-muted-foreground break-all">{publicUrl}</p>
                    </div>
                    <DialogFooter className="sm:justify-center gap-2">
                        <Button type="button" variant="outline" onClick={copyUrl}>
                            <Copy className="h-4 w-4 mr-1" />
                            Copiar
                        </Button>
                        <Button type="button" onClick={downloadQr}>
                            <Download className="h-4 w-4 mr-1" />
                            Baixar PNG
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
