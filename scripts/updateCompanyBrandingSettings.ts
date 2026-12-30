import fs from "fs";
import path from "path";
import prisma from "@/lib/prisma";

function loadDotEnvIfNeeded() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

const TARGET_SETTINGS: Array<{ key: string; value: string; category: string }> = [
  { key: "COMPANY_NAME", value: "TAMIZH TECH PRIVATE LIMITED", category: "GENERAL" },
  { key: "COMPANY_LEGAL_NAME", value: "TAMIZH TECH PRIVATE LIMITED", category: "GENERAL" },
  { key: "COMPANY_CIN", value: "U28299TZ2026PTC041878", category: "GENERAL" },
  { key: "BANK_ACCOUNT_NAME", value: "TAMIZH TECH PRIVATE LIMITED", category: "FINANCE" },
];

async function main() {
  loadDotEnvIfNeeded();
  const apply = process.argv.includes("--apply");

  const nsProbe = (await prisma.$runCommandRaw({ find: "User", limit: 1, projection: { _id: 1 } })) as any;
  const dbName = String(nsProbe?.cursor?.ns || "").split(".")[0] || "(unknown)";

  console.log("=== Update Company Branding SystemSettings ===");
  console.log("Database:", dbName);
  console.log("Mode    :", apply ? "APPLY" : "DRY-RUN");

  for (const item of TARGET_SETTINGS) {
    const existing = await prisma.systemSetting.findUnique({ where: { key: item.key } });
    console.log(`  ${item.key}: ${JSON.stringify(existing?.value ?? "(missing)")} -> ${JSON.stringify(item.value)}`);
    if (apply) {
      await prisma.systemSetting.upsert({
        where: { key: item.key },
        update: { value: item.value, category: item.category },
        create: { key: item.key, value: item.value, category: item.category },
      });
    }
  }

  console.log(apply ? "[DONE] Updated branding keys in SystemSetting." : "[DRY-RUN] No changes written. Re-run with --apply to save.");
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("[ERR]", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
