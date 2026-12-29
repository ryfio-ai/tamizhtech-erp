import fs from "fs";
import path from "path";
import dns from "dns";

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

function loadEnvFile(envFile: string) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (!fs.existsSync(fullPath)) throw new Error(`Env file not found: ${fullPath}`);
  for (const raw of fs.readFileSync(fullPath, "utf8").split(/\r?\n/)) {
    const t = raw.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  const useQa = process.argv.includes("--qa");
  const envFile = useQa ? ".env.qa" : ".env";
  loadEnvFile(envFile);

  const expectedDb = useQa ? "tamizhtech_erp_qa" : "tamizhtech";
  const dbName = new URL(process.env.DATABASE_URL || "").pathname.replace(/^\//, "");
  if (dbName !== expectedDb) {
    throw new Error(`SAFETY ABORT: Expected '${expectedDb}', got '${dbName}'`);
  }

  const prisma = (await import("../lib/prisma")).default;
  const { linkExistingQuotationInvoicesToOrders } = await import("../lib/salesOrderService");
  const clientPromise = (await import("../lib/mongodb")).default;

  try {
    const nsProbe: any = await prisma.$runCommandRaw({ find: "User", limit: 1, projection: { _id: 1 } });
    const activeDb = String(nsProbe?.cursor?.ns || "").split(".")[0];
    if (activeDb !== expectedDb) {
      throw new Error(`SAFETY ABORT: Active Mongo DB '${activeDb}' !== '${expectedDb}'`);
    }

    console.log(`Database : ${activeDb} (${envFile})`);
    console.log(`Mode     : ${apply ? "APPLY" : "DRY-RUN"}`);

    const result = await linkExistingQuotationInvoicesToOrders({ dryRun: !apply });
    console.log(`Scanned active quotation-backed orders: ${result.scannedOrders}`);
    console.log(`Links ${apply ? "applied" : "pending"}: ${result.linkedCount}`);
    for (const l of result.links) {
      console.log(`  - ${l.orderNo} (${l.quotationNo}) <-> ${l.invoiceNo} (${l.invoiceId})`);
    }
  } finally {
    await prisma.$disconnect();
    try {
      await (await clientPromise).close();
    } catch {}
  }
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
