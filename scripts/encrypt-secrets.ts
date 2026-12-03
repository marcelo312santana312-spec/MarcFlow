import { prisma } from "../src/lib/prisma";
import { encryptSecret, isEncryptedSecret } from "../src/lib/crypto-secrets";

async function main() {
    let updatedSessions = 0;
    let updatedBotConfigs = 0;
    let updatedWebhooks = 0;

    // 1. Session.config.affiliate (shopee.secret & mercadolivre.token)
    const sessions = await prisma.session.findMany({
        select: { id: true, sessionId: true, config: true },
    });
    for (const s of sessions) {
        const cfg = (s.config && typeof s.config === "object" ? { ...(s.config as any) } : null) as Record<string, any> | null;
        if (!cfg?.affiliate || typeof cfg.affiliate !== "object") continue;

        const aff = { ...cfg.affiliate };
        let changed = false;

        if (aff.shopee?.secret && typeof aff.shopee.secret === "string" && !isEncryptedSecret(aff.shopee.secret)) {
            aff.shopee = { ...aff.shopee, secret: encryptSecret(aff.shopee.secret) };
            changed = true;
        }
        if (aff.mercadolivre?.token && typeof aff.mercadolivre.token === "string" && !isEncryptedSecret(aff.mercadolivre.token)) {
            aff.mercadolivre = { ...aff.mercadolivre, token: encryptSecret(aff.mercadolivre.token) };
            changed = true;
        }

        if (changed) {
            await prisma.session.update({
                where: { id: s.id },
                data: { config: { ...cfg, affiliate: aff } },
            });
            updatedSessions++;
        }
    }

    // 2. BotConfig (aiApiKey & removeBgApiKey)
    const botConfigs = await prisma.botConfig.findMany({
        select: { id: true, aiApiKey: true, removeBgApiKey: true },
    });
    for (const bc of botConfigs) {
        const data: Record<string, string | null> = {};
        if (bc.aiApiKey && !isEncryptedSecret(bc.aiApiKey)) {
            data.aiApiKey = encryptSecret(bc.aiApiKey);
        }
        if (bc.removeBgApiKey && !isEncryptedSecret(bc.removeBgApiKey)) {
            data.removeBgApiKey = encryptSecret(bc.removeBgApiKey);
        }
        if (Object.keys(data).length > 0) {
            await prisma.botConfig.update({ where: { id: bc.id }, data });
            updatedBotConfigs++;
        }
    }

    // 3. Webhook (secret)
    const webhooks = await prisma.webhook.findMany({
        select: { id: true, secret: true },
    });
    for (const wh of webhooks) {
        if (wh.secret && !isEncryptedSecret(wh.secret)) {
            await prisma.webhook.update({
                where: { id: wh.id },
                data: { secret: encryptSecret(wh.secret) },
            });
            updatedWebhooks++;
        }
    }

    console.log(
        JSON.stringify({
            ok: true,
            updatedSessions,
            updatedBotConfigs,
            updatedWebhooks,
        })
    );
}

main()
    .catch((err) => {
        console.error("Failed to encrypt existing secrets:", err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
