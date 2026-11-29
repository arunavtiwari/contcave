import { PrismaClient, type UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

import { getE2EConnectionEnv } from "../tests/support/env";

/**
 * Test logins for every role in the test database. getE2EConnectionEnv refuses production
 * (NODE_ENV/VERCEL_ENV, PRODUCTION_DATABASE_HOST) and any database but the expected E2E one.
 */
const TEST_PASSWORD = "Contcave-Test-2026";

const ACCOUNTS: Array<{ email: string; name: string; role: UserRole }> = [
    { email: "qa-admin@contcave.test", name: "QA Admin", role: "ADMIN" },
    { email: "qa-finance@contcave.test", name: "QA Finance", role: "FINANCE" },
    { email: "qa-owner@contcave.test", name: "QA Owner", role: "OWNER" },
    { email: "qa-customer@contcave.test", name: "QA Customer", role: "CUSTOMER" },
];

async function main() {
    const { databaseUrl } = getE2EConnectionEnv();
    const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    try {
        const hashedPassword = await bcrypt.hash(TEST_PASSWORD, 12);
        for (const account of ACCOUNTS) {
            await prisma.user.upsert({
                where: { email: account.email },
                update: { hashedPassword, role: account.role, email_verified: true },
                create: { ...account, hashedPassword, email_verified: true },
            });
            process.stdout.write(`${account.role.padEnd(8)} ${account.email}\n`);
        }
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
});
