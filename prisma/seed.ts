import { PrismaClient, type UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

import { getE2EConnectionEnv } from "../tests/support/env";

/**
 * Staff test logins for the test database. Refuses to run anywhere but the guarded E2E
 * database (E2E_ALLOW_STAGING_WRITES=true and the expected database name), so these
 * well-known passwords can never reach production.
 */
const TEST_PASSWORD = "Contcave-Test-2026";

const STAFF: Array<{ email: string; name: string; role: UserRole }> = [
    { email: "qa-admin@contcave.test", name: "QA Admin", role: "ADMIN" },
    { email: "qa-finance@contcave.test", name: "QA Finance", role: "FINANCE" },
];

async function main() {
    const { databaseUrl } = getE2EConnectionEnv();
    const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    try {
        const hashedPassword = await bcrypt.hash(TEST_PASSWORD, 12);
        for (const account of STAFF) {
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
