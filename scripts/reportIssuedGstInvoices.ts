import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { fromPaise } from "@/lib/money";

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

async function main() {
  const nsCheck: any = await prisma.$runCommandRaw({ find: "Invoice", limit: 1 });
  const dbName = String(nsCheck?.cursor?.ns || "").split(".")[0] || "(unknown)";
  console.log(`=== Issued Invoices GST & Payment Mode Report (Read-Only) ===`);
  console.log(`Database: ${dbName}\n`);

  const payments = await prisma.payment.findMany({
    select: {
      mode: true,
      status: true,
      amount: true,
      date: true,
      transactionId: true,
      referenceNo: true,
      notes: true,
    },
  });

  const byMode: Record<string, { count: number; totalRupees: number }> = {};
  const placeholderBankMatches: Array<{
    mode: string;
    status: string;
    amountRupees: number;
    date: string;
    placeholderRef: boolean;
  }> = [];

  for (const p of payments) {
    const mode = p.mode || "UNKNOWN";
    if (!byMode[mode]) byMode[mode] = { count: 0, totalRupees: 0 };
    byMode[mode].count += 1;
    byMode[mode].totalRupees += fromPaise(p.amount);

    const blob = [p.transactionId, p.referenceNo, p.notes].filter(Boolean).join(" ");
    const hasPlaceholderRef = /50200012345678|HDFC0001234/i.test(blob);
    if (
      hasPlaceholderRef ||
      ["BANK_TRANSFER", "BANK TRANSFER", "NEFT", "IMPS", "RTGS"].includes(mode.toUpperCase())
    ) {
      placeholderBankMatches.push({
        mode,
        status: p.status,
        amountRupees: fromPaise(p.amount),
        date: p.date.toISOString().slice(0, 10),
        placeholderRef: hasPlaceholderRef,
      });
    }
  }

  console.log("Payments by mode:");
  for (const [mode, agg] of Object.entries(byMode)) {
    console.log(`  - ${mode}: ${agg.count} payment(s), ₹${agg.totalRupees.toFixed(2)}`);
  }
  console.log(`Bank-transfer / placeholder-account matches: ${placeholderBankMatches.length}`);
  for (const m of placeholderBankMatches) {
    console.log(
      `  * ${m.date} | ${m.mode} | ${m.status} | ₹${m.amountRupees.toFixed(2)} | placeholderRef=${m.placeholderRef}`
    );
  }

  const issuedInvoices = await prisma.invoice.findMany({
    where: {
      status: { not: "DRAFT" },
    },
    select: {
      invoiceNo: true,
      date: true,
      issuedAt: true,
      status: true,
      gstPercent: true,
      subtotal: true,
      gstAmount: true,
      total: true,
      paidAmount: true,
      balance: true,
      client: { select: { name: true, company: true, gstin: true } },
    },
    orderBy: { date: "asc" },
  });

  const gstInvoices = issuedInvoices.filter((inv) => (inv.gstAmount || 0) > 0);
  const nonCancelGst = gstInvoices.filter((inv) => inv.status !== "CANCELLED");

  console.log("\nIssued Invoices (non-DRAFT) Summary:");
  console.log(`  Total non-DRAFT invoices   : ${issuedInvoices.length}`);
  console.log(`  Invoices with gstAmount > 0: ${gstInvoices.length} (${nonCancelGst.length} active, ${gstInvoices.length - nonCancelGst.length} CANCELLED)`);
  console.log(
    `  Active Taxable Subtotal    : ₹${fromPaise(nonCancelGst.reduce((s, i) => s + (i.subtotal || 0), 0)).toFixed(2)}`
  );
  console.log(
    `  Active GST Collected/Billed: ₹${fromPaise(nonCancelGst.reduce((s, i) => s + (i.gstAmount || 0), 0)).toFixed(2)}`
  );
  console.log(
    `  Active Grand Total         : ₹${fromPaise(nonCancelGst.reduce((s, i) => s + (i.total || 0), 0)).toFixed(2)}`
  );

  console.log("\nIssued Invoices Containing GST Amounts (for CA Review):");
  console.log("InvoiceNo | Date | Status | B2B GSTIN | GST% | Subtotal | GST Amt | Total | Balance");
  for (const inv of gstInvoices) {
    const dateStr = (inv.issuedAt || inv.date).toISOString().slice(0, 10);
    const gstin = inv.client?.gstin?.trim() || "URP";
    console.log(
      `${inv.invoiceNo} | ${dateStr} | ${inv.status} | ${gstin} | ${inv.gstPercent}% | ₹${fromPaise(inv.subtotal).toFixed(2)} | ₹${fromPaise(inv.gstAmount).toFixed(2)} | ₹${fromPaise(inv.total).toFixed(2)} | ₹${fromPaise(inv.balance).toFixed(2)}`
    );
  }
}

main()
  .catch((err) => {
    console.error("Report failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
