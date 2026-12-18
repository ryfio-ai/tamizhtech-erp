import fs from "fs";
import path from "path";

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

async function main() {
  const apply = process.argv.includes("--apply");

  const { default: prisma } = await import("@/lib/prisma");
  const { getMongoClient, getMongoDb } = await import("@/lib/mongodb");
  const {
    DOCUMENT_ISSUER_COLLECTION,
    buildLegacyIdentitySnapshot,
    ensureIssuerSnapshotIndexes,
  } = await import("@/lib/issuerSnapshotService");

  const db = await getMongoDb();
  console.log(`=== Backfill Legacy Document Issuer Snapshots ===`);
  console.log(`Database: ${db.databaseName}`);
  console.log(`Mode    : ${apply ? "APPLY" : "DRY-RUN"}\n`);

  if (apply) {
    await ensureIssuerSnapshotIndexes();
  }

  const col = db.collection(DOCUMENT_ISSUER_COLLECTION);
  const existingDocs = await col
    .find({}, { projection: { docType: 1, documentId: 1 } })
    .toArray();
  const existingKeys = new Set(
    existingDocs.map((d) => `${d.docType}:${String(d.documentId)}`)
  );

  const stats = {
    INVOICE: { scanned: 0, already: 0, queued: 0, inserted: 0 },
    QUOTATION: { scanned: 0, already: 0, queued: 0, inserted: 0 },
    CHALLAN: { scanned: 0, already: 0, queued: 0, inserted: 0 },
  };

  const toInsert: Array<Record<string, any>> = [];
  const now = new Date();

  // 1. Issued/Non-draft Invoices
  const invoices = await prisma.invoice.findMany({
    where: { status: { not: "DRAFT" } },
    select: {
      id: true,
      invoiceNo: true,
      status: true,
      date: true,
      issuedAt: true,
      gstAmount: true,
      gstPercent: true,
    },
    orderBy: { createdAt: "asc" },
  });

  for (const inv of invoices) {
    stats.INVOICE.scanned += 1;
    const key = `INVOICE:${inv.id}`;
    if (existingKeys.has(key)) {
      stats.INVOICE.already += 1;
      continue;
    }
    stats.INVOICE.queued += 1;
    const gstRegistered = (inv.gstAmount || 0) > 0 || (inv.gstPercent || 0) > 0;
    const identity = buildLegacyIdentitySnapshot("INVOICE", {
      gstRegistered,
      gstRate: gstRegistered ? inv.gstPercent || 0 : 0,
    });
    const docDate = inv.issuedAt || inv.date;
    // IMPORTANT: write LEGACY identity snapshot ONLY — never write a payment snapshot in backfill
    toInsert.push({
      docType: "INVOICE",
      documentId: inv.id,
      documentNo: inv.invoiceNo,
      documentDate: docDate,
      issuedAt: docDate,
      source: "LEGACY_BACKFILL",
      identity,
      createdAt: now,
    });
  }

  // 2. Non-draft Quotations
  const quotations = await prisma.quotation.findMany({
    where: { status: { not: "DRAFT" } },
    select: {
      id: true,
      quotationNo: true,
      status: true,
      subtotal: true,
      discountAmount: true,
      taxAmount: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });

  for (const q of quotations) {
    stats.QUOTATION.scanned += 1;
    const key = `QUOTATION:${q.id}`;
    if (existingKeys.has(key)) {
      stats.QUOTATION.already += 1;
      continue;
    }
    stats.QUOTATION.queued += 1;
    const gstRegistered = (q.taxAmount || 0) > 0;
    const taxableBase = Math.max(1, (q.subtotal || 0) - (q.discountAmount || 0));
    const inferredRate = gstRegistered
      ? Math.round(((q.taxAmount || 0) / taxableBase) * 100)
      : 0;
    const identity = buildLegacyIdentitySnapshot("QUOTATION", {
      gstRegistered,
      gstRate: inferredRate,
    });
    toInsert.push({
      docType: "QUOTATION",
      documentId: q.id,
      documentNo: q.quotationNo,
      documentDate: q.createdAt,
      issuedAt: q.createdAt,
      source: "LEGACY_BACKFILL",
      identity,
      createdAt: now,
    });
  }

  // 3. Non-draft Delivery Challans
  const challans = await db
    .collection("DeliveryChallan")
    .find({ status: { $ne: "DRAFT" } })
    .sort({ createdAt: 1 })
    .toArray();

  for (const ch of challans) {
    stats.CHALLAN.scanned += 1;
    const docId = ch._id.toString();
    const key = `CHALLAN:${docId}`;
    if (existingKeys.has(key)) {
      stats.CHALLAN.already += 1;
      continue;
    }
    stats.CHALLAN.queued += 1;
    const identity = buildLegacyIdentitySnapshot("CHALLAN", {
      gstRegistered: false,
      gstRate: 0,
    });
    const docDate = ch.date
      ? new Date(ch.date)
      : ch.createdAt
        ? new Date(ch.createdAt)
        : now;
    toInsert.push({
      docType: "CHALLAN",
      documentId: docId,
      documentNo: String(ch.challanNumber || ""),
      documentDate: docDate,
      issuedAt: docDate,
      source: "LEGACY_BACKFILL",
      identity,
      createdAt: now,
    });
  }

  if (apply && toInsert.length > 0) {
    for (const record of toInsert) {
      const res = await col.updateOne(
        { docType: record.docType, documentId: record.documentId },
        { $setOnInsert: record },
        { upsert: true }
      );
      if (res.upsertedCount > 0) {
        stats[record.docType as "INVOICE" | "QUOTATION" | "CHALLAN"].inserted += 1;
      }
    }
  }

  for (const docType of ["INVOICE", "QUOTATION", "CHALLAN"] as const) {
    const s = stats[docType];
    console.log(
      `${docType.padEnd(10)} -> scanned=${s.scanned}, alreadySnapshotted=${s.already}, ${
        apply ? `inserted=${s.inserted}` : `toBackfill=${s.queued}`
      }`
    );
  }
  const totalQueued = toInsert.length;
  const totalInserted =
    stats.INVOICE.inserted + stats.QUOTATION.inserted + stats.CHALLAN.inserted;
  console.log(
    `\nTOTAL -> scanned=${
      stats.INVOICE.scanned + stats.QUOTATION.scanned + stats.CHALLAN.scanned
    }, ${apply ? `inserted=${totalInserted}` : `toBackfill=${totalQueued}`}`
  );
  if (!apply && totalQueued > 0) {
    console.log("\nRe-run with --apply to write these legacy identity snapshots.");
  }

  await prisma.$disconnect();
  const client = await getMongoClient();
  await client.close();
}

main().catch((err) => {
  console.error("[backfillDocumentIssuers] Error:", err);
  process.exit(1);
});
