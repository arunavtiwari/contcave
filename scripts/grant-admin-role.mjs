import { PrismaClient } from "@prisma/client";

// Gives one existing account the Admin role before a release whose code needs it, when the admin Users page isn't live yet.
// Usage: node --env-file=.env scripts/grant-admin-role.mjs <email> [--dry-run|--execute|--verify]
const MODES = ["--dry-run", "--execute", "--verify"];
const requestedModes = MODES.filter((flag) => process.argv.includes(flag));
if (requestedModes.length > 1) throw new Error("Use only one mode: --dry-run, --execute or --verify");
const mode = requestedModes[0] ?? "--dry-run";

const email = process.argv.slice(2).find((argument) => !argument.startsWith("--"))?.trim().toLowerCase();
if (!email) throw new Error("Give the account's email address");

const prisma = new PrismaClient();

function databaseLabel() {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    return `${url.host}${url.pathname}`;
  } catch {
    return "unknown (DATABASE_URL is not a valid URL)";
  }
}

async function main() {
  console.log(`Database: ${databaseLabel()}`);
  console.log(`Mode: ${mode}`);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true, email_verified: true, markedForDeletion: true },
  });
  if (!user) throw new Error("No account has that email address");
  console.log(`Current role: ${user.role}`);

  if (user.role === "ADMIN") {
    console.log("This account is already an admin.");
    return;
  }
  if (mode === "--verify") throw new Error("This account is not an admin yet");
  if (user.markedForDeletion) throw new Error("This account is deactivated");
  if (!user.email_verified) throw new Error("This account's email address was never confirmed");

  if (mode === "--dry-run") {
    console.log("Re-run with --execute to make it an admin.");
    return;
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } }),
    prisma.auditLog.create({
      data: { userId: user.id, action: "STAFF_ROLE_CHANGED", resource: "User", resourceId: user.id, metadata: { from: user.role, to: "ADMIN", via: "grant-admin-role script" } },
    }),
  ]);
  console.log("New role: ADMIN");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
