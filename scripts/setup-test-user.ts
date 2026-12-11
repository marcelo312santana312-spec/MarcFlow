
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

async function main() {
    if (process.env.NODE_ENV === "production") {
        throw new Error("setup-test-user.ts cannot be run in production.");
    }
    const email = process.env.TEST_USER_EMAIL || "test@api.com";
    const apiKey = process.env.TEST_USER_API_KEY || "wag_local_dev_only";
    const password = await bcrypt.hash(process.env.TEST_USER_PASSWORD || "local_dev_only", 10);

    const user = await prisma.user.upsert({
        where: { email },
        update: { apiKey, role: 'SUPERADMIN' },
        create: {
            email,
            password,
            name: "Test User",
            apiKey,
            role: 'SUPERADMIN'
        }
    });

    console.log(`User ${user.email} ready with API Key: ${user.apiKey}`);
    
    // Also ensure a session exists for testing
    const session = await prisma.session.upsert({
        where: { sessionId: "test-session" },
        update: { userId: user.id },
        create: {
            sessionId: "test-session",
            name: "Test Session",
            userId: user.id,
            status: "CONNECTED"
        }
    });
    console.log(`Session ${session.sessionId} ready.`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
