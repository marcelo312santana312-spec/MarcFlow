export const SUPPORT_WHATSAPP_DIGITS = "5511974488881";
export const SUPPORT_WHATSAPP_DISPLAY = "(11) 97448-8881";

export function getSupportWhatsAppUrl(
    message = "Olá! Preciso de ajuda com o sistema MarcFlow."
): string {
    return `https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(message)}`;
}
