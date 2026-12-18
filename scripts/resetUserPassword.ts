import fs from "fs";
import path from "path";
import readline from "readline";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

function loadDotEnvIfUnset(filePath = path.join(process.cwd(), ".env")) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadDotEnvIfUnset();
const prisma = new PrismaClient();

const BCRYPT_COST = 12; // Matches app/api/employees/route.ts and prisma/seed.ts
const MIN_PASSWORD_LENGTH = 12;

function parseEmailArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--password" || arg.startsWith("--password=") || arg === "-p") {
      console.error("Error: Passing passwords on the command line is forbidden. You will be prompted securely.");
      process.exit(1);
    }
    if (arg.startsWith("--email=")) {
      return arg.slice("--email=".length).trim().toLowerCase();
    }
    if (arg === "--email" && argv[i + 1]) {
      return argv[i + 1].trim().toLowerCase();
    }
  }
  return "";
}

function getDbNameFromEnv(): string {
  const urlStr = process.env.DATABASE_URL || "";
  if (!urlStr) {
    throw new Error("DATABASE_URL is not set in .env");
  }
  const parsed = new URL(urlStr);
  return parsed.pathname.replace(/^\//, "") || "(unknown)";
}

function promptVisible(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("Interactive TTY is required for hidden password input."));
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    stdin.setRawMode(true);
    stdin.resume();

    let value = "";
    const onData = (buf: Buffer) => {
      const str = buf.toString("utf8");
      for (const ch of str) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          return;
        } else if (ch === "\u0003") {
          // Ctrl+C
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Cancelled by user."));
          return;
        } else if (ch === "\u007f" || ch === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
        } else if (ch >= " ") {
          value += ch;
        }
      }
    };

    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
    };

    stdin.on("data", onData);
  });
}

async function main() {
  const email = parseEmailArg(process.argv.slice(2));
  if (!email) {
    console.error("Usage: npx ts-node -r tsconfig-paths/register -O '{\"module\":\"commonjs\"}' scripts/resetUserPassword.ts --email <address>");
    process.exit(1);
  }

  const dbName = getDbNameFromEnv();
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, email: true, name: true, role: true, status: true },
  });

  if (!user) {
    console.error(`No user found with email matching '${email}' in database '${dbName}'.`);
    process.exit(1);
  }

  console.log("");
  console.log("=== ERP User Password Reset ===");
  console.log(`Target database : ${dbName}`);
  console.log(`Target user     : ${user.name} <${user.email}>`);
  console.log(`Role / Status   : ${user.role} / ${user.status}`);
  console.log("");

  const password = await promptHidden(`Enter new password (min ${MIN_PASSWORD_LENGTH} characters, hidden): `);
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`Error: Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
    process.exit(1);
  }

  const confirmPassword = await promptHidden("Confirm new password (hidden): ");
  if (password !== confirmPassword) {
    console.error("Error: Passwords do not match.");
    process.exit(1);
  }

  const confirmDb = await promptVisible(
    `Type "yes" to update passwordHash in database "${dbName}" for ${user.email}: `
  );
  if (confirmDb.trim() !== "yes") {
    console.log("Aborted. No changes were written.");
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "USER_PASSWORD_RESET_CLI",
        module: "ADMIN",
        entityId: user.id,
        newData: JSON.stringify({
          email: user.email,
          role: user.role,
          via: "scripts/resetUserPassword.ts",
          resetAt: new Date().toISOString(),
        }),
      },
    });
  });

  console.log(`Password updated and AuditLog recorded for ${user.email} in database "${dbName}".`);
}

main()
  .catch((err) => {
    console.error("Reset password failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
