import "./people/loadEnv";
import assert from "assert";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import sharedPrisma from "../lib/prisma";
import clientPromise from "../lib/mongodb";
import {
  createSalesOrderFromQuotation,
  fulfillOrder,
  getSalesOrderById,
  linkExistingQuotationInvoicesToOrders,
  reserveStockForOrder,
} from "../lib/salesOrderService";
import { createProductWithStock } from "../lib/stockService";

const BASE = process.env.APP_URL || "http://localhost:3100";

function parseCookies(setCookies: string[]) {
  const map = new Map<string, string>();
  for (const raw of setCookies || []) {
    const first = raw.split(";")[0];
    const eq = first.indexOf("=");
    if (eq > 0) map.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
  }
  return map;
}

async function login(email: string, password: string) {
  const jar: Record<string, string> = {};
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrfCookies = (csrfRes.headers as any).getSetCookie?.() || [];
  parseCookies(csrfCookies).forEach((v, k) => { jar[k] = v; });
  const { csrfToken } = await csrfRes.json();
  const cookieStr = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");

  const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookieStr() },
    body: new URLSearchParams({ csrfToken, email, password, callbackUrl: `${BASE}/`, json: "true" }),
  });
  const loginCookies = (loginRes.headers as any).getSetCookie?.() || [];
  parseCookies(loginCookies).forEach((v, k) => { jar[k] = v; });
  const sessRes = await fetch(`${BASE}/api/auth/session`, { headers: { Cookie: cookieStr() } });
  const sess = await sessRes.json();
  if (!sess?.user?.email) throw new Error(`Login failed for ${email}`);
  return { cookie: cookieStr(), userId: sess.user.id as string };
}

async function main() {
  const prisma = new PrismaClient();
  await prisma.$connect();
  const probe: any = await prisma.$runCommandRaw({ find: "User", limit: 1 });
  const activeDb = String(probe?.cursor?.ns || "").split(".")[0];
  console.log("[QTN-SO-TEST] Connected DB:", activeDb);
  if (activeDb !== "tamizhtech_erp_qa") {
    throw new Error(`SAFETY ABORT: Expected tamizhtech_erp_qa, got ${activeDb}`);
  }

  const admin = await login(
    process.env.INITIAL_ADMIN_EMAIL!,
    process.env.INITIAL_ADMIN_PASSWORD!
  );
  const headers = { "Content-Type": "application/json", Cookie: admin.cookie };

  const client = await prisma.client.findFirst();
  assert(client, "QA DB needs at least one client");

  const uniq = crypto.randomBytes(4).toString("hex");
  const createdProductIds: string[] = [];
  const createdQuotationIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdInvoiceIds: string[] = [];

  try {
    // Physical product with initialStock = 10
    await sharedPrisma.$connect();
    await sharedPrisma.product.findFirst(); // warm shared Prisma pool
    const product = await createProductWithStock({
      name: `QA SO Stock Test Bot ${uniq}`,
      category: "Robotics",
      type: "FINISHED_PRODUCT",
      basePrice: 1000,
      initialStock: 10,
      taxRate: 18,
    });
    createdProductIds.push(product.id);

    // ─── PART A: Prevent Double Conversion / Double Billing from One Quotation ──

    // A1: Quotation Q1 -> Sales Order -> Attempt Convert Q1 to Invoice (MUST fail)
    const q1Res = await fetch(`${BASE}/api/quotations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        validUntil: new Date(Date.now() + 7 * 86400_000).toISOString(),
        items: [{ productId: product.id, description: product.name, qty: 2, unitPrice: 1000, taxRate: 18 }],
      }),
    });
    const q1Json = await q1Res.json();
    assert(q1Json.success && q1Json.quotation?.id, `Q1 create failed: ${JSON.stringify(q1Json)}`);
    const q1Id = q1Json.quotation.id as string;
    createdQuotationIds.push(q1Id);

    const so1Res = await fetch(`${BASE}/api/sales-orders/from-quotation/${q1Id}`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    const so1Json = await so1Res.json();
    assert.strictEqual(so1Res.status, 201, `Expected 201 creating SO1, got ${so1Res.status}`);
    createdOrderIds.push(so1Json.data.id);

    const invFromQ1Res = await fetch(`${BASE}/api/quotations/${q1Id}/convert`, {
      method: "POST",
      headers,
      body: JSON.stringify({ status: "DRAFT" }),
    });
    const invFromQ1Json = await invFromQ1Res.json();
    if (invFromQ1Json?.invoice?.id) createdInvoiceIds.push(invFromQ1Json.invoice.id);
    assert(
      !invFromQ1Res.ok && invFromQ1Res.status >= 400,
      `DOUBLE BILLING BUG: Q1 already converted to SO ${so1Json.data.orderNo}, yet POST /convert returned HTTP ${invFromQ1Res.status}`
    );

    // A2: Quotation Q2 -> Invoice -> Attempt Second Invoice & Sales Order (BOTH MUST fail)
    const q2Res = await fetch(`${BASE}/api/quotations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        validUntil: new Date(Date.now() + 7 * 86400_000).toISOString(),
        items: [{ productId: product.id, description: product.name, qty: 2, unitPrice: 1000, taxRate: 18 }],
      }),
    });
    const q2Json = await q2Res.json();
    assert(q2Json.success && q2Json.quotation?.id);
    const q2Id = q2Json.quotation.id as string;
    createdQuotationIds.push(q2Id);

    const inv2FirstRes = await fetch(`${BASE}/api/quotations/${q2Id}/convert`, {
      method: "POST",
      headers,
      body: JSON.stringify({ status: "DRAFT" }),
    });
    const inv2FirstJson = await inv2FirstRes.json();
    assert(inv2FirstRes.ok && inv2FirstJson.invoice?.id, "First Q2 -> Invoice failed");
    const inv2Id = inv2FirstJson.invoice.id as string;
    createdInvoiceIds.push(inv2Id);

    const inv2SecondRes = await fetch(`${BASE}/api/quotations/${q2Id}/convert`, {
      method: "POST",
      headers,
      body: JSON.stringify({ status: "DRAFT" }),
    });
    const inv2SecondJson = await inv2SecondRes.json();
    if (inv2SecondJson?.invoice?.id) createdInvoiceIds.push(inv2SecondJson.invoice.id);
    assert(
      !inv2SecondRes.ok && inv2SecondRes.status >= 400,
      `DOUBLE BILLING BUG: Q2 converted to a second Invoice (HTTP ${inv2SecondRes.status})`
    );

    const soFromQ2Res = await fetch(`${BASE}/api/sales-orders/from-quotation/${q2Id}`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    const soFromQ2Json = await soFromQ2Res.json();
    if (soFromQ2Json?.data?.id) createdOrderIds.push(soFromQ2Json.data.id);
    assert(
      !soFromQ2Res.ok && soFromQ2Res.status >= 400,
      `DOUBLE BILLING BUG: Q2 already converted to Invoice ${inv2FirstJson.invoice.invoiceNo}, yet from-quotation returned HTTP ${soFromQ2Res.status}`
    );

    // A3: If Q2's converted invoice is CANCELLED, converting Q2 to SO is allowed
    await prisma.invoice.update({ where: { id: inv2Id }, data: { status: "CANCELLED", balance: 0 } });
    const soAfterCancel = await createSalesOrderFromQuotation(q2Id, { userId: admin.userId });
    assert(soAfterCancel, "Expected SO creation after previous invoice was cancelled");
    createdOrderIds.push(soAfterCancel.id);
    console.log("[PASS] Part A: One quotation cannot create both an active Sales Order and Invoice or duplicate Invoices.");

    // ─── PART B: Sales Order Fulfillment + Invoice Issue Must Not Deduct Stock Twice ──
    const q3Res = await fetch(`${BASE}/api/quotations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        validUntil: new Date(Date.now() + 7 * 86400_000).toISOString(),
        items: [{ productId: product.id, description: product.name, qty: 3, unitPrice: 1000, taxRate: 18 }],
      }),
    });
    const q3Json = await q3Res.json();
    const q3Id = q3Json.quotation.id as string;
    createdQuotationIds.push(q3Id);

    const so3 = await createSalesOrderFromQuotation(q3Id, { userId: admin.userId });
    assert(so3, "Expected SO3 creation");
    createdOrderIds.push(so3.id);

    await reserveStockForOrder(so3.id, admin.userId);
    const afterReserve = await prisma.product.findUnique({ where: { id: product.id } });
    assert.strictEqual(afterReserve?.stockQuantity, 10, "Reservation must not change physical stock");

    await fulfillOrder(so3.id, undefined, admin.userId);
    const afterFulfill = await prisma.product.findUnique({ where: { id: product.id } });
    assert.strictEqual(afterFulfill?.stockQuantity, 10, "SO fulfillment must not deduct physical stock");

    // Issuing a linked/direct invoice for 3 units deducts 3 units ONCE (10 -> 7)
    const issuedInvRes = await fetch(`${BASE}/api/invoices`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        status: "ISSUED",
        date: new Date().toISOString(),
        dueDate: new Date(Date.now() + 7 * 86400_000).toISOString(),
        gstPercent: 18,
        items: [{ productId: product.id, description: product.name, qty: 3, unitPrice: 1000 }],
      }),
    });
    const issuedInvJson = await issuedInvRes.json();
    assert(issuedInvJson.success && issuedInvJson.data?.id, `Issued invoice failed: ${JSON.stringify(issuedInvJson)}`);
    createdInvoiceIds.push(issuedInvJson.data.id);

    const afterIssue = await prisma.product.findUnique({ where: { id: product.id } });
    assert.strictEqual(
      afterIssue?.stockQuantity,
      7,
      `Expected stock 7 (single deduction of 3 from 10), got ${afterIssue?.stockQuantity}`
    );
    console.log("[PASS] Part B: Reservation + Fulfillment + Invoice Issue deducts stock exactly once (10 -> 7).");

    // ─── PART C: Existing Sales Order whose Quotation was ALREADY invoiced (TTRC-SO-2026-0026 pattern) ──
    const q4Res = await fetch(`${BASE}/api/quotations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        validUntil: new Date(Date.now() + 7 * 86400_000).toISOString(),
        items: [{ productId: product.id, description: product.name, qty: 1, unitPrice: 1000, taxRate: 18 }],
      }),
    });
    const q4Json = await q4Res.json();
    const q4Id = q4Json.quotation.id as string;
    createdQuotationIds.push(q4Id);

    // Create Sales Order FIRST (simulating legacy pre-fix SO + Invoice both on same quotation)
    const so4 = await createSalesOrderFromQuotation(q4Id, { userId: admin.userId });
    assert(so4, "Expected SO4 creation");
    createdOrderIds.push(so4.id);

    // Create unlinked invoice & point quotation.convertedToInvoiceId to it (like TTRC-SO-2026-0026)
    const inv4 = await prisma.invoice.create({
      data: {
        invoiceNo: `DRAFT-QA-SO4-${uniq}`,
        clientId: client.id,
        clientName: client.name,
        status: "ISSUED",
        issuedAt: new Date(),
        date: new Date(),
        dueDate: new Date(Date.now() + 7 * 86400_000),
        subtotal: 100000,
        gstPercent: 18,
        gstAmount: 18000,
        discountAmount: 0,
        total: 118000,
        paidAmount: 0,
        balance: 118000,
        items: { create: [{ productId: product.id, description: product.name, qty: 1, unitPrice: 100000, amount: 100000 }] },
      },
    });
    createdInvoiceIds.push(inv4.id);
    await prisma.quotation.update({ where: { id: q4Id }, data: { convertedToInvoiceId: inv4.id } });

    // getSalesOrderById must already surface the unlinked quotation invoice
    const so4Detail = await getSalesOrderById(so4.id);
    assert(
      so4Detail?.invoices.some((i) => i.id === inv4.id),
      "getSalesOrderById must surface source quotation invoice before linking"
    );

    // Attempting to invoice SO4 via POST /api/invoices must return 409 AND auto-link inv4.orderId = so4.id
    const dupOrderInvRes = await fetch(`${BASE}/api/invoices`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        orderId: so4.id,
        status: "DRAFT",
        date: new Date().toISOString(),
        dueDate: new Date(Date.now() + 7 * 86400_000).toISOString(),
        gstPercent: 18,
        items: [{ productId: product.id, description: product.name, qty: 1, unitPrice: 1000 }],
      }),
    });
    const dupOrderInvJson = await dupOrderInvRes.json();
    if (dupOrderInvJson?.data?.id) createdInvoiceIds.push(dupOrderInvJson.data.id);
    assert.strictEqual(dupOrderInvRes.status, 409, `Expected 409 blocking SO re-invoice, got ${dupOrderInvRes.status}`);

    const inv4Linked = await prisma.invoice.findUnique({ where: { id: inv4.id } });
    assert.strictEqual(inv4Linked?.orderId, so4.id, "Existing quotation invoice must be linked to SO4");

    // Batch linker works cleanly & idempotently
    const inv5 = await prisma.invoice.create({
      data: {
        invoiceNo: `DRAFT-QA-SO3-${uniq}`,
        clientId: client.id,
        clientName: client.name,
        status: "DRAFT",
        date: new Date(),
        dueDate: new Date(Date.now() + 7 * 86400_000),
        subtotal: 300000,
        gstPercent: 18,
        gstAmount: 54000,
        discountAmount: 0,
        total: 354000,
        paidAmount: 0,
        balance: 354000,
        items: { create: [{ productId: product.id, description: product.name, qty: 3, unitPrice: 100000, amount: 300000 }] },
      },
    });
    createdInvoiceIds.push(inv5.id);
    await prisma.quotation.update({ where: { id: q3Id }, data: { convertedToInvoiceId: inv5.id } });

    const linkRun1 = await linkExistingQuotationInvoicesToOrders({ orderId: so3.id });
    assert.strictEqual(linkRun1.linkedCount, 1, "Expected batch linker to link inv5 to so3");
    const linkRun2 = await linkExistingQuotationInvoicesToOrders({ orderId: so3.id });
    assert.strictEqual(linkRun2.linkedCount, 0, "Expected batch linker to be idempotent");

    // Cancelled invoice allows re-invoicing the order
    await prisma.invoice.update({ where: { id: inv4.id }, data: { status: "CANCELLED", balance: 0 } });
    const reinvRes = await fetch(`${BASE}/api/invoices`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        clientId: client.id,
        orderId: so4.id,
        status: "DRAFT",
        date: new Date().toISOString(),
        dueDate: new Date(Date.now() + 7 * 86400_000).toISOString(),
        gstPercent: 18,
        items: [{ productId: product.id, description: product.name, qty: 1, unitPrice: 1000 }],
      }),
    });
    const reinvJson = await reinvRes.json();
    assert.strictEqual(reinvRes.status, 201, `Expected 201 after prior invoice cancelled, got ${reinvRes.status}`);
    createdInvoiceIds.push(reinvJson.data.id);
    assert.strictEqual(reinvJson.data.orderId, so4.id);
    console.log("[PASS] Part C: Sales Order linked to already-invoiced Quotation is blocked (409) & auto-linked.");
  } finally {
    await prisma.stockLedgerEntry.deleteMany({ where: { productId: { in: createdProductIds } } }).catch(() => {});
    await prisma.invoiceItem.deleteMany({ where: { invoiceId: { in: createdInvoiceIds } } }).catch(() => {});
    await prisma.invoice.deleteMany({ where: { id: { in: createdInvoiceIds } } }).catch(() => {});
    await prisma.salesOrderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } }).catch(() => {});
    await prisma.salesOrder.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {});
    if (createdOrderIds.length > 0) {
      await prisma.$runCommandRaw({
        delete: "SalesOrderMeta",
        deletes: [{ q: { salesOrderId: { $in: createdOrderIds } }, limit: 0 }],
      }).catch(() => {});
    }
    await prisma.quotationItem.deleteMany({ where: { quotationId: { in: createdQuotationIds } } }).catch(() => {});
    await prisma.quotation.deleteMany({ where: { id: { in: createdQuotationIds } } }).catch(() => {});
    await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } }).catch(() => {});
    await prisma.$disconnect();
    await sharedPrisma.$disconnect();
    try { await (await clientPromise).close(); } catch {}
  }
}

main().catch((err) => {
  console.error("[QTN-SO-TEST] FAILED:", err);
  process.exit(1);
});
