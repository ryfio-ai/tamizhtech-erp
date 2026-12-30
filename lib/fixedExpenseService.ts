import { ObjectId } from "mongodb";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { put, get } from "@vercel/blob";
import prisma from "@/lib/prisma";
import { getMongoDb } from "@/lib/mongodb";
import { generateExpenseNo } from "@/lib/sequence";
import { toPaise, fromPaise, roundMoney, formatINR } from "@/lib/money";
import { sendEmail, COMPANY_EMAIL_FOOTER_HTML } from "@/lib/mail";
import { getISTTodayString } from "@/lib/time";
import {
  format,
  parseISO,
  isValid,
  startOfMonth,
  endOfMonth,
  startOfQuarter,
  endOfQuarter,
  startOfYear,
  endOfYear,
  addDays,
  addMonths,
  addQuarters,
  addYears,
  subMonths,
  getDaysInMonth,
  getQuarter,
  differenceInCalendarDays,
} from "date-fns";

export const FIXED_EXPENSE_TEMPLATE_COLLECTION = "FixedExpenseTemplate";
export const FIXED_EXPENSE_DUE_COLLECTION = "FixedExpenseDue";
export const FIXED_EXPENSE_CATEGORY_COLLECTION = "FixedExpenseCategory";

export const DEFAULT_FIXED_EXPENSE_CATEGORIES = [
  { code: "RENT", label: "Rent" },
  { code: "EB_ELECTRICITY", label: "EB / Electricity" },
  { code: "AI_SUBSCRIPTION", label: "AI Subscription" },
  { code: "SERVER_HOSTING", label: "Server / Hosting" },
  { code: "INTERNET", label: "Internet" },
  { code: "SOFTWARE", label: "Software" },
  { code: "EMAIL", label: "Email" },
  { code: "OTHER", label: "Other" },
] as const;

export type FixedExpenseFrequency = "MONTHLY" | "QUARTERLY" | "YEARLY";
export type FixedExpenseAmountMode = "FIXED" | "ESTIMATED";
export type FixedExpenseTemplateStatus = "ACTIVE" | "PAUSED";
export type FixedExpenseDueBucket = "OVERDUE" | "DUE" | "UPCOMING" | "PAID";

export interface FixedExpenseAttachment {
  storageKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

export const FIXED_EXPENSE_WRITE_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "FINANCE"]);

export function canWriteFixedExpenses(role?: string | null): boolean {
  return Boolean(role && FIXED_EXPENSE_WRITE_ROLES.has(role));
}

let indexesEnsured = false;

export async function ensureFixedExpenseIndexes() {
  if (indexesEnsured) return;
  try {
    const db = await getMongoDb();
    await db
      .collection(FIXED_EXPENSE_DUE_COLLECTION)
      .createIndex({ templateId: 1, periodKey: 1 }, { unique: true, name: "template_period_unique" });
    await db
      .collection(FIXED_EXPENSE_DUE_COLLECTION)
      .createIndex({ dueDate: 1, status: 1 }, { name: "dueDate_status_idx" });
    await db
      .collection(FIXED_EXPENSE_TEMPLATE_COLLECTION)
      .createIndex({ status: 1, frequency: 1 }, { name: "status_freq_idx" });
    await db
      .collection(FIXED_EXPENSE_CATEGORY_COLLECTION)
      .createIndex({ code: 1 }, { unique: true, name: "cat_code_unique" });
    indexesEnsured = true;
  } catch (err) {
    console.warn("[FixedExpense] Index warning:", err);
  }
}

export async function logFixedExpenseAudit(params: {
  userId?: string;
  action: string;
  entityId: string;
  oldData?: any;
  newData?: any;
}) {
  try {
    const validUserId =
      params.userId && ObjectId.isValid(params.userId) ? params.userId : undefined;
    if (!validUserId) return;
    await (prisma.auditLog.create as any)({
      data: {
        userId: validUserId,
        action: params.action,
        module: "FIXED_EXPENSE",
        entityId: params.entityId,
        oldData: params.oldData ? JSON.stringify(params.oldData) : undefined,
        newData: params.newData ? JSON.stringify(params.newData) : undefined,
      },
    });
  } catch (err) {
    console.error("[FixedExpense] AuditLog error:", err);
  }
}

const DEFAULT_COA_EXPENSE_ACCOUNTS = [
  { code: "5100", name: "Office & Workshop Rent", type: "EXPENSE", subType: "RENT" },
  { code: "5200", name: "Electricity & Utilities", type: "EXPENSE", subType: "UTILITIES" },
  { code: "5300", name: "Cloud, AI & Software Subscriptions", type: "EXPENSE", subType: "SOFTWARE" },
  { code: "5400", name: "Internet, Telecom & Email", type: "EXPENSE", subType: "TELECOM" },
  { code: "5900", name: "General Fixed Operating Expenses", type: "EXPENSE", subType: "OTHER" },
];

export async function ensureExpenseChartOfAccounts() {
  const existing = await prisma.chartOfAccount.findMany({
    where: { type: "EXPENSE" },
    orderBy: { code: "asc" },
  });
  if (existing.length > 0) return existing;

  for (const acc of DEFAULT_COA_EXPENSE_ACCOUNTS) {
    await prisma.chartOfAccount
      .upsert({
        where: { code: acc.code },
        update: {},
        create: {
          code: acc.code,
          name: acc.name,
          type: acc.type,
          subType: acc.subType,
          balance: 0,
        },
      })
      .catch(() => {});
  }

  return prisma.chartOfAccount.findMany({
    where: { type: "EXPENSE" },
    orderBy: { code: "asc" },
  });
}

export function defaultCoaCodeForCategory(category: string): string {
  const up = category.toUpperCase();
  if (up.includes("RENT")) return "5100";
  if (up.includes("EB") || up.includes("ELECTRIC")) return "5200";
  if (up.includes("AI") || up.includes("SERVER") || up.includes("SOFTWARE")) return "5300";
  if (up.includes("INTERNET") || up.includes("EMAIL")) return "5400";
  return "5900";
}

export async function listFixedExpenseCategories() {
  await ensureFixedExpenseIndexes();
  const db = await getMongoDb();
  const customDocs = await db
    .collection(FIXED_EXPENSE_CATEGORY_COLLECTION)
    .find({})
    .sort({ label: 1 })
    .toArray();

  const merged = [...DEFAULT_FIXED_EXPENSE_CATEGORIES] as Array<{
    code: string;
    label: string;
    custom?: boolean;
  }>;
  const seen = new Set(merged.map((c) => c.code));

  for (const doc of customDocs) {
    if (doc.code && !seen.has(doc.code)) {
      seen.add(doc.code);
      merged.push({
        code: String(doc.code),
        label: String(doc.label || doc.code),
        custom: true,
      });
    }
  }
  return merged;
}

export async function addFixedExpenseCategory(label: string, userId?: string) {
  await ensureFixedExpenseIndexes();
  const cleanLabel = label.trim();
  if (cleanLabel.length < 2) {
    throw new Error("Category name must be at least 2 characters");
  }
  const code = cleanLabel
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!code) throw new Error("Invalid category name");

  const existingDefault = DEFAULT_FIXED_EXPENSE_CATEGORIES.find((c) => c.code === code);
  if (existingDefault) return existingDefault;

  const db = await getMongoDb();
  await db.collection(FIXED_EXPENSE_CATEGORY_COLLECTION).updateOne(
    { code },
    {
      $setOnInsert: {
        code,
        label: cleanLabel,
        createdById: userId || null,
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );

  await logFixedExpenseAudit({
    userId,
    action: "FIXED_EXPENSE_CATEGORY_ADDED",
    entityId: code,
    newData: { code, label: cleanLabel },
  });

  return { code, label: cleanLabel, custom: true };
}

function getISTTodayDate(): Date {
  return parseISO(getISTTodayString());
}

function clampDueDate(year: number, monthIndex0: number, dueDay: number): Date {
  const base = new Date(year, monthIndex0, 1);
  const maxDay = getDaysInMonth(base);
  const clamped = Math.max(1, Math.min(dueDay || 1, maxDay));
  return new Date(year, monthIndex0, clamped);
}

export function getPeriodDescriptor(
  frequency: FixedExpenseFrequency,
  anchorDate: Date,
  dueDay: number,
  templateStartDate: Date
): { periodKey: string; periodStart: Date; periodEnd: Date; dueDate: Date; periodLabel: string } {
  if (frequency === "QUARTERLY") {
    const pStart = startOfQuarter(anchorDate);
    const pEnd = endOfQuarter(anchorDate);
    const q = getQuarter(anchorDate);
    const y = anchorDate.getFullYear();
    const dueDate = clampDueDate(pStart.getFullYear(), pStart.getMonth(), dueDay);
    return {
      periodKey: `${y}-Q${q}`,
      periodStart: pStart,
      periodEnd: pEnd,
      dueDate,
      periodLabel: `Q${q} ${y}`,
    };
  }

  if (frequency === "YEARLY") {
    const pStart = startOfYear(anchorDate);
    const pEnd = endOfYear(anchorDate);
    const y = anchorDate.getFullYear();
    const startMonth = templateStartDate.getMonth();
    const dueDate = clampDueDate(y, startMonth, dueDay);
    return {
      periodKey: `${y}`,
      periodStart: pStart,
      periodEnd: pEnd,
      dueDate,
      periodLabel: `Annual ${y} (${format(dueDate, "MMM yyyy")})`,
    };
  }

  // MONTHLY default
  const pStart = startOfMonth(anchorDate);
  const pEnd = endOfMonth(anchorDate);
  const dueDate = clampDueDate(pStart.getFullYear(), pStart.getMonth(), dueDay);
  return {
    periodKey: format(pStart, "yyyy-MM"),
    periodStart: pStart,
    periodEnd: pEnd,
    dueDate,
    periodLabel: format(pStart, "MMM yyyy"),
  };
}

function advanceByFrequency(date: Date, frequency: FixedExpenseFrequency, step: number = 1): Date {
  if (frequency === "QUARTERLY") return addQuarters(date, step);
  if (frequency === "YEARLY") return addYears(date, step);
  return addMonths(date, step);
}

/**
 * Generates at most one FixedExpenseDue document per template per period, using a unique index { templateId, periodKey }.
 * Never duplicates; never auto-marks paid.
 */
export async function ensurePeriodDuesGenerated(referenceToday?: Date) {
  await ensureFixedExpenseIndexes();
  const db = await getMongoDb();
  const today = referenceToday ? new Date(referenceToday.getFullYear(), referenceToday.getMonth(), referenceToday.getDate()) : getISTTodayDate();

  const templates = await db
    .collection(FIXED_EXPENSE_TEMPLATE_COLLECTION)
    .find({ status: "ACTIVE" })
    .toArray();

  if (templates.length === 0) return { checkedTemplates: 0, insertedCount: 0 };

  let insertedCount = 0;
  const maxLookbackDate = startOfMonth(subMonths(today, 12));

  for (const tpl of templates) {
    const templateId = tpl._id.toString();
    const freq: FixedExpenseFrequency =
      tpl.frequency === "QUARTERLY" || tpl.frequency === "YEARLY" ? tpl.frequency : "MONTHLY";
    const dueDay = Math.max(1, Math.min(31, Number(tpl.dueDay) || 1));

    const rawStart = tpl.startDate ? new Date(tpl.startDate) : today;
    const tStart = new Date(rawStart.getFullYear(), rawStart.getMonth(), rawStart.getDate());
    const tEnd = tpl.endDate
      ? new Date(new Date(tpl.endDate).getFullYear(), new Date(tpl.endDate).getMonth(), new Date(tpl.endDate).getDate())
      : null;

    // Horizon: include upcoming next period or next 90 days for yearly renewals
    const horizon = freq === "YEARLY" ? addDays(today, 90) : addDays(today, 35);

    // Start cursor from later of template startDate or 12 months ago (if start is future, anchor at startDate so first upcoming shows)
    let cursor = tStart > today ? tStart : tStart > maxLookbackDate ? tStart : maxLookbackDate;
    const firstDesc = getPeriodDescriptor(freq, cursor, dueDay, tStart);
    cursor = firstDesc.periodStart;

    let safety = 0;
    while (safety < 24) {
      safety++;
      const desc = getPeriodDescriptor(freq, cursor, dueDay, tStart);
      if (desc.dueDate > horizon && cursor > tStart) break;
      if (tStart > horizon && safety > 1) break;

      const withinStart = desc.dueDate >= tStart || desc.periodEnd >= tStart;
      const withinEnd = !tEnd || desc.dueDate <= tEnd;

      if (withinStart && withinEnd) {
        const res = await db.collection(FIXED_EXPENSE_DUE_COLLECTION).updateOne(
          { templateId, periodKey: desc.periodKey },
          {
            $setOnInsert: {
              templateId,
              periodKey: desc.periodKey,
              periodLabel: desc.periodLabel,
              periodStart: desc.periodStart,
              periodEnd: desc.periodEnd,
              dueDate: desc.dueDate,
              templateName: tpl.name,
              category: tpl.category,
              payee: tpl.payee,
              frequency: freq,
              amountMode: tpl.amountMode || "FIXED",
              currency: tpl.currency || "INR",
              expectedForeignAmount: tpl.expectedForeignAmount ?? null,
              expectedAmountPaise: Number(tpl.expectedAmountPaise) || 0,
              gstAmountPaise: Number(tpl.gstAmountPaise) || 0,
              paymentMethod: tpl.paymentMethod || "BANK_TRANSFER",
              accountNo: tpl.accountNo || null,
              coaAccountCode: tpl.coaAccountCode || defaultCoaCodeForCategory(tpl.category || "OTHER"),
              status: "DUE",
              paidExpenseId: null,
              paidExpenseNo: null,
              actualInrPaise: null,
              actualForeignAmount: null,
              paidDate: null,
              paymentReference: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          },
          { upsert: true }
        );
        if (res.upsertedCount > 0) insertedCount++;
      }

      if (tStart > horizon) break;
      cursor = advanceByFrequency(desc.periodStart, freq, 1);
      if (tEnd && cursor > tEnd) break;
    }
  }

  return { checkedTemplates: templates.length, insertedCount };
}

export function classifyDueBucket(status: string, dueDate: Date, today: Date = getISTTodayDate()): {
  bucket: FixedExpenseDueBucket;
  daysUntilDue: number;
} {
  if (status === "PAID") {
    return { bucket: "PAID", daysUntilDue: 0 };
  }
  const dOnly = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
  const tOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysUntilDue = differenceInCalendarDays(dOnly, tOnly);

  if (daysUntilDue < 0) {
    return { bucket: "OVERDUE", daysUntilDue };
  }
  if (daysUntilDue <= 5) {
    return { bucket: "DUE", daysUntilDue };
  }
  return { bucket: "UPCOMING", daysUntilDue };
}

export interface CreateFixedExpenseInput {
  name: string;
  category: string;
  payee: string;
  amountMode?: FixedExpenseAmountMode;
  expectedAmount: number;
  currency?: string;
  expectedForeignAmount?: number | null;
  gstAmount?: number;
  frequency: FixedExpenseFrequency;
  dueDay: number;
  startDate: string | Date;
  endDate?: string | Date | null;
  notes?: string | null;
  accountNo?: string | null;
  paymentMethod?: string;
  coaAccountCode?: string | null;
  billAttachment?: FixedExpenseAttachment | null;
  status?: FixedExpenseTemplateStatus;
  userId?: string;
}

export async function createFixedExpenseTemplate(input: CreateFixedExpenseInput) {
  await ensureFixedExpenseIndexes();
  const db = await getMongoDb();

  const name = input.name?.trim();
  const payee = input.payee?.trim();
  const category = (input.category || "OTHER").trim().toUpperCase();
  if (!name || name.length < 2) throw new Error("Fixed expense name is required");
  if (!payee || payee.length < 2) throw new Error("Payee is required");

  const freq: FixedExpenseFrequency =
    input.frequency === "QUARTERLY" || input.frequency === "YEARLY" ? input.frequency : "MONTHLY";
  const amountMode: FixedExpenseAmountMode = input.amountMode === "ESTIMATED" ? "ESTIMATED" : "FIXED";
  const currency = (input.currency || "INR").trim().toUpperCase();
  const cleanInr = roundMoney(Number(input.expectedAmount) || 0);
  if (cleanInr <= 0) throw new Error("Expected INR amount must be greater than 0");
  const expectedAmountPaise = toPaise(cleanInr);
  const gstAmountPaise = toPaise(Math.max(0, roundMoney(Number(input.gstAmount) || 0)));

  const dueDay = Math.max(1, Math.min(31, Math.round(Number(input.dueDay) || 1)));
  const startDate =
    input.startDate instanceof Date ? input.startDate : parseISO(String(input.startDate));
  if (!isValid(startDate)) throw new Error("Valid start date is required");

  let endDate: Date | null = null;
  if (input.endDate) {
    endDate = input.endDate instanceof Date ? input.endDate : parseISO(String(input.endDate));
    if (!isValid(endDate)) throw new Error("Invalid end date");
    if (endDate < startDate) throw new Error("End date cannot be earlier than start date");
  }

  const now = new Date();
  const doc = {
    name,
    category,
    payee,
    amountMode,
    expectedAmount: cleanInr,
    expectedAmountPaise,
    currency,
    expectedForeignAmount:
      currency !== "INR" && input.expectedForeignAmount
        ? roundMoney(Number(input.expectedForeignAmount))
        : null,
    gstAmount: fromPaise(gstAmountPaise),
    gstAmountPaise,
    frequency: freq,
    dueDay,
    startDate,
    endDate,
    notes: input.notes?.trim() || null,
    accountNo: input.accountNo?.trim() || null,
    paymentMethod: input.paymentMethod || "BANK_TRANSFER",
    coaAccountCode: input.coaAccountCode?.trim() || defaultCoaCodeForCategory(category),
    billAttachment: input.billAttachment || null,
    status: (input.status === "PAUSED" ? "PAUSED" : "ACTIVE") as FixedExpenseTemplateStatus,
    createdById: input.userId || null,
    updatedById: input.userId || null,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).insertOne(doc);
  const created = { id: res.insertedId.toString(), ...doc };

  await logFixedExpenseAudit({
    userId: input.userId,
    action: "FIXED_EXPENSE_CREATED",
    entityId: created.id,
    newData: {
      name: doc.name,
      category: doc.category,
      payee: doc.payee,
      frequency: doc.frequency,
      expectedAmount: doc.expectedAmount,
      currency: doc.currency,
      status: doc.status,
    },
  });

  if (doc.status === "ACTIVE") {
    await ensurePeriodDuesGenerated();
  }

  return created;
}

export async function updateFixedExpenseTemplate(
  id: string,
  updates: Partial<CreateFixedExpenseInput>,
  userId?: string
) {
  await ensureFixedExpenseIndexes();
  if (!ObjectId.isValid(id)) throw new Error("Invalid fixed expense ID");
  const db = await getMongoDb();
  const oid = new ObjectId(id);

  const existing = await db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).findOne({ _id: oid });
  if (!existing) throw new Error("Fixed expense schedule not found");

  const setFields: Record<string, any> = { updatedAt: new Date(), updatedById: userId || null };

  if (updates.name !== undefined) {
    const clean = updates.name.trim();
    if (clean.length < 2) throw new Error("Name must be at least 2 characters");
    setFields.name = clean;
  }
  if (updates.category !== undefined) setFields.category = updates.category.trim().toUpperCase();
  if (updates.payee !== undefined) {
    const clean = updates.payee.trim();
    if (clean.length < 2) throw new Error("Payee is required");
    setFields.payee = clean;
  }
  if (updates.amountMode !== undefined) {
    setFields.amountMode = updates.amountMode === "ESTIMATED" ? "ESTIMATED" : "FIXED";
  }
  if (updates.expectedAmount !== undefined) {
    const cleanInr = roundMoney(Number(updates.expectedAmount) || 0);
    if (cleanInr <= 0) throw new Error("Amount must be greater than 0");
    setFields.expectedAmount = cleanInr;
    setFields.expectedAmountPaise = toPaise(cleanInr);
  }
  if (updates.currency !== undefined) setFields.currency = updates.currency.trim().toUpperCase();
  if (updates.expectedForeignAmount !== undefined) {
    setFields.expectedForeignAmount =
      updates.expectedForeignAmount !== null && updates.expectedForeignAmount !== undefined
        ? roundMoney(Number(updates.expectedForeignAmount))
        : null;
  }
  if (updates.gstAmount !== undefined) {
    const gstPaise = toPaise(Math.max(0, roundMoney(Number(updates.gstAmount) || 0)));
    setFields.gstAmount = fromPaise(gstPaise);
    setFields.gstAmountPaise = gstPaise;
  }
  if (updates.frequency !== undefined) {
    setFields.frequency =
      updates.frequency === "QUARTERLY" || updates.frequency === "YEARLY"
        ? updates.frequency
        : "MONTHLY";
  }
  if (updates.dueDay !== undefined) {
    setFields.dueDay = Math.max(1, Math.min(31, Math.round(Number(updates.dueDay) || 1)));
  }
  if (updates.startDate !== undefined) {
    const d =
      updates.startDate instanceof Date
        ? updates.startDate
        : parseISO(String(updates.startDate));
    if (!isValid(d)) throw new Error("Invalid start date");
    setFields.startDate = d;
  }
  if (updates.endDate !== undefined) {
    if (!updates.endDate) {
      setFields.endDate = null;
    } else {
      const d =
        updates.endDate instanceof Date
          ? updates.endDate
          : parseISO(String(updates.endDate));
      if (!isValid(d)) throw new Error("Invalid end date");
      setFields.endDate = d;
    }
  }
  if (updates.notes !== undefined) setFields.notes = updates.notes ? updates.notes.trim() : null;
  if (updates.accountNo !== undefined) setFields.accountNo = updates.accountNo ? updates.accountNo.trim() : null;
  if (updates.paymentMethod !== undefined) setFields.paymentMethod = updates.paymentMethod;
  if (updates.coaAccountCode !== undefined) setFields.coaAccountCode = updates.coaAccountCode || null;
  if (updates.billAttachment !== undefined) setFields.billAttachment = updates.billAttachment || null;
  if (updates.status !== undefined) {
    setFields.status = updates.status === "PAUSED" ? "PAUSED" : "ACTIVE";
  }

  await db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).updateOne({ _id: oid }, { $set: setFields });

  // Sync future/unpaid due labels & metadata safely without modifying paid historical records
  await db.collection(FIXED_EXPENSE_DUE_COLLECTION).updateMany(
    { templateId: id, status: { $ne: "PAID" } },
    {
      $set: {
        ...(setFields.name ? { templateName: setFields.name } : {}),
        ...(setFields.category ? { category: setFields.category } : {}),
        ...(setFields.payee ? { payee: setFields.payee } : {}),
        ...(setFields.expectedAmountPaise !== undefined ? { expectedAmountPaise: setFields.expectedAmountPaise } : {}),
        ...(setFields.gstAmountPaise !== undefined ? { gstAmountPaise: setFields.gstAmountPaise } : {}),
        ...(setFields.paymentMethod ? { paymentMethod: setFields.paymentMethod } : {}),
        ...(setFields.accountNo !== undefined ? { accountNo: setFields.accountNo } : {}),
        ...(setFields.coaAccountCode !== undefined ? { coaAccountCode: setFields.coaAccountCode } : {}),
        updatedAt: new Date(),
      },
    }
  );

  await logFixedExpenseAudit({
    userId,
    action:
      updates.status && updates.status !== existing.status
        ? `FIXED_EXPENSE_${setFields.status}`
        : "FIXED_EXPENSE_UPDATED",
    entityId: id,
    oldData: {
      name: existing.name,
      category: existing.category,
      expectedAmount: existing.expectedAmount,
      status: existing.status,
    },
    newData: setFields,
  });

  if (setFields.status === "ACTIVE" || (existing.status === "ACTIVE" && !setFields.status)) {
    await ensurePeriodDuesGenerated();
  }

  const updated = await db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).findOne({ _id: oid });
  return updated ? { id: updated._id.toString(), ...updated, _id: undefined } : null;
}

export async function markFixedExpenseDuePaid(
  dueId: string,
  input: {
    actualInrAmount: number;
    foreignAmount?: number | null;
    gstAmount?: number;
    paidDate: string | Date;
    paymentMethod?: string;
    paymentReference?: string | null;
    notes?: string | null;
    paidAttachment?: FixedExpenseAttachment | null;
  },
  userId?: string
) {
  await ensureFixedExpenseIndexes();
  if (!ObjectId.isValid(dueId)) throw new Error("Invalid fixed expense due ID");
  const db = await getMongoDb();
  const oid = new ObjectId(dueId);

  const due = await db.collection(FIXED_EXPENSE_DUE_COLLECTION).findOne({ _id: oid });
  if (!due) throw new Error("Due entry not found");
  if (due.status === "PAID" || due.paidExpenseId) {
    throw new Error("This period is already marked paid. Cannot record duplicate payment.");
  }

  const cleanInr = roundMoney(Number(input.actualInrAmount) || 0);
  if (cleanInr <= 0) throw new Error("Actual paid INR amount must be greater than 0");
  const actualInrPaise = toPaise(cleanInr);
  const gstPaise = toPaise(Math.max(0, roundMoney(Number(input.gstAmount ?? fromPaise(due.gstAmountPaise || 0)) || 0)));

  const paidDate =
    input.paidDate instanceof Date ? input.paidDate : parseISO(String(input.paidDate));
  if (!isValid(paidDate)) throw new Error("Valid paid date is required");

  const paymentMethod = input.paymentMethod || due.paymentMethod || "BANK_TRANSFER";
  const paymentReference = input.paymentReference?.trim() || null;

  // Atomic lock: transition DUE -> PAID_LOCKED before creating Prisma Expense so concurrent clicks never double-count in P&L
  const lockRes = await db.collection(FIXED_EXPENSE_DUE_COLLECTION).updateOne(
    { _id: oid, status: { $ne: "PAID" }, paidExpenseId: null },
    { $set: { status: "PAID", updatedAt: new Date() } }
  );
  if (lockRes.modifiedCount === 0) {
    throw new Error("This period was just marked paid. Duplicate payment prevented.");
  }

  let createdExpense: any = null;
  try {
    const expenseNo = await generateExpenseNo();
    const validUserId = userId && ObjectId.isValid(userId) ? userId : undefined;

    const fxNote =
      due.currency && due.currency !== "INR"
        ? ` | ${due.currency} ${input.foreignAmount ?? due.expectedForeignAmount ?? ""}`
        : "";
    const gstNote = gstPaise > 0 ? ` | GST ₹${fromPaise(gstPaise).toFixed(2)}` : "";
    const acctNote = due.accountNo ? ` | A/C ${due.accountNo}` : "";
    const fullDescription = `Fixed Expense: ${due.templateName} (${due.periodLabel})${fxNote}${gstNote}${acctNote}`;

    createdExpense = await prisma.expense.create({
      data: {
        expenseNo,
        category: due.category || "OTHER",
        amount: actualInrPaise,
        paidAmount: actualInrPaise,
        date: paidDate,
        paidAt: paidDate,
        description: fullDescription,
        status: "APPROVED",
        paymentStatus: "PAID",
        paidTo: due.payee,
        paymentMethod,
        referenceNo: paymentReference,
        paymentReference,
        notes: input.notes?.trim() || fullDescription,
        createdById: validUserId || null,
        approvedById: validUserId || null,
      },
    });

    await prisma.expensePayment.create({
      data: {
        expenseId: createdExpense.id,
        amountPaise: actualInrPaise,
        amount: actualInrPaise,
        direction: "INCREASE",
        type: "PAYMENT",
        paymentDate: paidDate,
        paymentMethod,
        paymentReference,
        notes: `Fixed expense settlement (${due.periodKey})`,
        createdById: validUserId || null,
      },
    });

    // Link Chart of Accounts debit journal if configured/available
    const coaCode = due.coaAccountCode || defaultCoaCodeForCategory(due.category || "OTHER");
    const coa = await prisma.chartOfAccount.findUnique({ where: { code: coaCode } }).catch(() => null);
    if (coa) {
      await prisma.journalEntry.create({
        data: {
          date: paidDate,
          accountId: coa.id,
          type: "DEBIT",
          amount: actualInrPaise,
          description: `${expenseNo}: ${due.templateName} (${due.periodKey})`,
        },
      });
      await prisma.chartOfAccount.update({
        where: { id: coa.id },
        data: { balance: { increment: actualInrPaise } },
      });
    }

    await db.collection(FIXED_EXPENSE_DUE_COLLECTION).updateOne(
      { _id: oid },
      {
        $set: {
          status: "PAID",
          paidExpenseId: createdExpense.id,
          paidExpenseNo: createdExpense.expenseNo,
          actualInrPaise,
          actualForeignAmount: input.foreignAmount ?? due.expectedForeignAmount ?? null,
          gstAmountPaise: gstPaise,
          paidDate,
          paymentMethod,
          paymentReference,
          paidNotes: input.notes?.trim() || null,
          paidAttachment: input.paidAttachment || null,
          paidById: validUserId || null,
          updatedAt: new Date(),
        },
      }
    );

    await logFixedExpenseAudit({
      userId,
      action: "FIXED_EXPENSE_PAID",
      entityId: dueId,
      newData: {
        templateId: due.templateId,
        periodKey: due.periodKey,
        expenseId: createdExpense.id,
        expenseNo: createdExpense.expenseNo,
        actualInr: fromPaise(actualInrPaise),
        gstAmount: fromPaise(gstPaise),
        paymentReference,
      },
    });

    const updatedDue = await db.collection(FIXED_EXPENSE_DUE_COLLECTION).findOne({ _id: oid });
    return {
      due: updatedDue ? { id: updatedDue._id.toString(), ...updatedDue, _id: undefined } : null,
      expense: {
        ...createdExpense,
        amount: fromPaise(createdExpense.amount),
        paidAmount: fromPaise(createdExpense.paidAmount),
      },
    };
  } catch (err) {
    // Release lock only if Expense was not created
    if (!createdExpense) {
      await db
        .collection(FIXED_EXPENSE_DUE_COLLECTION)
        .updateOne({ _id: oid }, { $set: { status: "DUE", updatedAt: new Date() } })
        .catch(() => {});
    }
    throw err;
  }
}

export async function getFixedExpensesDashboardData(referenceToday?: Date) {
  await ensurePeriodDuesGenerated(referenceToday);
  const db = await getMongoDb();
  const today = referenceToday ? new Date(referenceToday.getFullYear(), referenceToday.getMonth(), referenceToday.getDate()) : getISTTodayDate();

  const [templatesRaw, duesRaw, categories, coaAccounts] = await Promise.all([
    db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).find({}).sort({ createdAt: -1 }).toArray(),
    db.collection(FIXED_EXPENSE_DUE_COLLECTION).find({}).sort({ dueDate: 1 }).toArray(),
    listFixedExpenseCategories(),
    ensureExpenseChartOfAccounts(),
  ]);

  const templates = templatesRaw.map((t: any) => ({
    ...t,
    id: t._id.toString(),
    _id: undefined,
    expectedAmount: fromPaise(t.expectedAmountPaise || 0),
    gstAmount: fromPaise(t.gstAmountPaise || 0),
  }));

  const templateStatusMap = new Map(templates.map((t) => [t.id, t.status]));
  const templateAttachMap = new Map(templates.map((t) => [t.id, t.billAttachment || null]));

  const dues = duesRaw.map((d: any) => {
    const dueDateObj = new Date(d.dueDate);
    const { bucket, daysUntilDue } = classifyDueBucket(d.status, dueDateObj, today);
    const expectedAmount = fromPaise(d.expectedAmountPaise || 0);
    const actualInrAmount = d.actualInrPaise !== null && d.actualInrPaise !== undefined ? fromPaise(d.actualInrPaise) : null;
    const gstAmount = fromPaise(d.gstAmountPaise || 0);
    return {
      ...d,
      id: d._id.toString(),
      _id: undefined,
      templateStatus: templateStatusMap.get(d.templateId) || "ACTIVE",
      billAttachment: d.paidAttachment || templateAttachMap.get(d.templateId) || null,
      bucket,
      daysUntilDue,
      expectedAmount,
      actualInrAmount,
      gstAmount,
      effectiveInrAmount: d.status === "PAID" && actualInrAmount !== null ? actualInrAmount : expectedAmount,
    };
  });

  // This Month Summary (IST current calendar month)
  const monthStart = startOfMonth(today);
  const monthEnd = endOfMonth(today);
  const currentMonthKey = format(monthStart, "yyyy-MM");

  let thisMonthTotalPaise = 0;
  let thisMonthPaidPaise = 0;
  let thisMonthPendingPaise = 0;

  let totalPendingAllPaise = 0;
  let totalPendingCount = 0;
  let overdueCount = 0;
  let overdueAmountPaise = 0;
  let dueSoonCount = 0;
  let upcomingCount = 0;

  const byCategoryMap = new Map<string, { category: string; totalPaise: number; paidPaise: number; pendingPaise: number }>();

  for (const d of dues) {
    const dueD = new Date(d.dueDate);
    const isPaid = d.status === "PAID";
    const paiseVal = isPaid ? (d.actualInrPaise ?? d.expectedAmountPaise ?? 0) : (d.expectedAmountPaise ?? 0);

    if (!isPaid && (d.bucket === "OVERDUE" || d.bucket === "DUE")) {
      totalPendingAllPaise += paiseVal;
      totalPendingCount++;
    }
    if (d.bucket === "OVERDUE") {
      overdueCount++;
      overdueAmountPaise += paiseVal;
    } else if (d.bucket === "DUE") {
      dueSoonCount++;
    } else if (d.bucket === "UPCOMING") {
      upcomingCount++;
    }

    const inThisMonth =
      (dueD >= monthStart && dueD <= monthEnd) ||
      d.periodKey === currentMonthKey ||
      (isPaid && d.paidDate && new Date(d.paidDate) >= monthStart && new Date(d.paidDate) <= monthEnd);

    if (inThisMonth) {
      thisMonthTotalPaise += paiseVal;
      if (isPaid) {
        thisMonthPaidPaise += paiseVal;
      } else {
        thisMonthPendingPaise += paiseVal;
      }

      const catKey = d.category || "OTHER";
      const cur = byCategoryMap.get(catKey) || { category: catKey, totalPaise: 0, paidPaise: 0, pendingPaise: 0 };
      cur.totalPaise += paiseVal;
      if (isPaid) cur.paidPaise += paiseVal;
      else cur.pendingPaise += paiseVal;
      byCategoryMap.set(catKey, cur);
    }
  }

  // 12-Month Trend (oldest to newest: 11 months ago .. current month)
  const monthlyTrend: Array<{ monthKey: string; label: string; paid: number; pending: number; total: number }> = [];
  for (let i = 11; i >= 0; i--) {
    const mDate = subMonths(monthStart, i);
    const mStart = startOfMonth(mDate);
    const mEnd = endOfMonth(mDate);
    let paidPaise = 0;
    let pendingPaise = 0;

    for (const d of dues) {
      const targetDate = d.status === "PAID" && d.paidDate ? new Date(d.paidDate) : new Date(d.dueDate);
      if (targetDate >= mStart && targetDate <= mEnd) {
        if (d.status === "PAID") {
          paidPaise += d.actualInrPaise ?? d.expectedAmountPaise ?? 0;
        } else {
          pendingPaise += d.expectedAmountPaise ?? 0;
        }
      }
    }

    monthlyTrend.push({
      monthKey: format(mStart, "yyyy-MM"),
      label: format(mStart, "MMM yy"),
      paid: fromPaise(paidPaise),
      pending: fromPaise(pendingPaise),
      total: fromPaise(paidPaise + pendingPaise),
    });
  }

  // Yearly Renewals Coming Up (unpaid YEARLY dues within 90 days or overdue)
  const yearlyRenewals = dues
    .filter((d) => d.frequency === "YEARLY" && d.status !== "PAID" && d.daysUntilDue <= 90)
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue);

  return {
    summary: {
      currentMonthLabel: format(monthStart, "MMMM yyyy"),
      thisMonthTotal: fromPaise(thisMonthTotalPaise),
      thisMonthPaid: fromPaise(thisMonthPaidPaise),
      thisMonthPending: fromPaise(thisMonthPendingPaise),
      pendingTotal: fromPaise(totalPendingAllPaise),
      pendingCount: totalPendingCount,
      overdueCount,
      overdueAmount: fromPaise(overdueAmountPaise),
      dueSoonCount,
      upcomingCount,
      activeTemplatesCount: templates.filter((t) => t.status === "ACTIVE").length,
      pausedTemplatesCount: templates.filter((t) => t.status === "PAUSED").length,
    },
    byCategory: Array.from(byCategoryMap.values())
      .map((c) => ({
        category: c.category,
        total: fromPaise(c.totalPaise),
        paid: fromPaise(c.paidPaise),
        pending: fromPaise(c.pendingPaise),
      }))
      .sort((a, b) => b.total - a.total),
    monthlyTrend,
    yearlyRenewals,
    dues,
    templates,
    categories,
    coaAccounts: coaAccounts.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      subType: a.subType,
      balance: fromPaise(a.balance),
    })),
  };
}

/**
 * Pending Fixed Bills metric used cleanly on main Dashboard.
 */
export async function getFixedExpensesPendingSummary() {
  await ensurePeriodDuesGenerated();
  const db = await getMongoDb();
  const today = getISTTodayDate();
  const dues = await db
    .collection(FIXED_EXPENSE_DUE_COLLECTION)
    .find({ status: { $ne: "PAID" } })
    .toArray();

  let pendingAmountPaise = 0;
  let pendingCount = 0;
  let overdueCount = 0;

  for (const d of dues) {
    const { bucket } = classifyDueBucket(d.status, new Date(d.dueDate), today);
    if (bucket === "OVERDUE" || bucket === "DUE") {
      pendingAmountPaise += Number(d.expectedAmountPaise) || 0;
      pendingCount++;
      if (bucket === "OVERDUE") overdueCount++;
    }
  }

  return {
    pendingAmount: fromPaise(pendingAmountPaise),
    pendingCount,
    overdueCount,
  };
}

/**
 * Sends 5-day advance & overdue email reminders for unpaid Fixed Expense dues via existing lib/mail.ts & /api/cron/reminders.
 */
export async function processFixedExpenseReminders(referenceToday?: Date) {
  await ensurePeriodDuesGenerated(referenceToday);
  const db = await getMongoDb();
  const today = referenceToday ? new Date(referenceToday.getFullYear(), referenceToday.getMonth(), referenceToday.getDate()) : getISTTodayDate();
  const reminderCutoff = addDays(today, 5);

  const dueRows = await db
    .collection(FIXED_EXPENSE_DUE_COLLECTION)
    .find({
      status: { $ne: "PAID" },
      dueDate: { $lte: reminderCutoff },
    })
    .sort({ dueDate: 1 })
    .toArray();

  if (dueRows.length === 0) {
    return { checked: 0, eligible: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const adminUsers = await prisma.user.findMany({
    where: { role: { in: ["SUPER_ADMIN", "ADMIN", "FINANCE"] }, status: "ACTIVE" },
    select: { email: true },
  });

  const recipients = Array.from(
    new Set(
      [
        process.env.LEAD_NOTIFICATION_EMAIL,
        process.env.COMPANY_EMAIL,
        ...adminUsers.map((u) => u.email),
      ]
        .filter(Boolean)
        .map((e) => String(e).trim())
    )
  );

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let eligible = 0;

  const toNotify: Array<{
    due: any;
    bucket: FixedExpenseDueBucket;
    daysUntilDue: number;
    idemKey: string;
  }> = [];

  for (const d of dueRows) {
    const { bucket, daysUntilDue } = classifyDueBucket(d.status, new Date(d.dueDate), today);
    if (bucket !== "DUE" && bucket !== "OVERDUE") continue;
    eligible++;

    const idemKey = `fixed-exp-rem:${d.templateId}:${d.periodKey}:${bucket}:${format(today, "yyyy-MM-dd")}`;
    const existingLock = await prisma.idempotencyRecord
      .findUnique({ where: { key_scope: { key: idemKey, scope: "FIXED_EXPENSE_REMINDER" } } })
      .catch(() => null);
    if (existingLock) {
      skipped++;
      continue;
    }

    toNotify.push({ due: d, bucket, daysUntilDue, idemKey });
  }

  if (toNotify.length === 0 || recipients.length === 0) {
    return { checked: dueRows.length, eligible, sent, skipped, failed };
  }

  const rowsHtml = toNotify
    .map(
      ({ due, bucket, daysUntilDue }) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:bold;">${due.templateName}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${due.payee}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${format(new Date(due.dueDate), "dd MMM yyyy")}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${bucket} (${daysUntilDue < 0 ? `${Math.abs(daysUntilDue)}d overdue` : `${daysUntilDue}d left`})</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">${formatINR(due.expectedAmountPaise || 0)}</td>
        </tr>`
    )
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#1B2A4A;color:#fff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">Fixed Bills Reminder (Due within 5 days / Overdue)</h2>
      </div>
      <div style="padding:20px 24px;color:#0f172a;">
        <p style="font-size:14px;">The following recurring fixed expenses require review and manual payment recording in TamizhTech ERP:</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;">
          <thead>
            <tr style="background:#f8fafc;text-align:left;">
              <th style="padding:8px;">Expense</th>
              <th style="padding:8px;">Payee</th>
              <th style="padding:8px;">Due Date</th>
              <th style="padding:8px;">Status</th>
              <th style="padding:8px;text-align:right;">Expected INR</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${COMPANY_EMAIL_FOOTER_HTML}
      </div>
    </div>
  `;

  try {
    const mailRes = await sendEmail({
      to: recipients,
      subject: `[ERP Alert] ${toNotify.length} Fixed Expense(s) Due / Overdue`,
      html,
    });

    if (mailRes.success) {
      sent = toNotify.length;
      const expiresAt = addDays(new Date(), 30);
      for (const item of toNotify) {
        await prisma.idempotencyRecord
          .create({
            data: {
              key: item.idemKey,
              scope: "FIXED_EXPENSE_REMINDER",
              requestHash: item.idemKey,
              entityType: "FIXED_EXPENSE_DUE",
              entityId: item.due._id.toString(),
              status: "COMPLETED",
              responseSnapshot: JSON.stringify({ messageId: mailRes.messageId }),
              expiresAt,
            },
          })
          .catch(() => {});
        await db.collection(FIXED_EXPENSE_DUE_COLLECTION).updateOne(
          { _id: item.due._id },
          { $set: { lastReminderSentAt: new Date() } }
        );
      }
      await logFixedExpenseAudit({
        action: "FIXED_EXPENSE_REMINDER_SENT",
        entityId: format(today, "yyyy-MM-dd"),
        newData: { count: toNotify.length, recipients },
      });
    } else {
      failed = toNotify.length;
      await logFixedExpenseAudit({
        action: "FIXED_EXPENSE_REMINDER_SKIPPED",
        entityId: format(today, "yyyy-MM-dd"),
        newData: { reason: mailRes.error || "Email disabled", count: toNotify.length },
      });
    }
  } catch (err: any) {
    failed = toNotify.length;
    console.error("[FixedExpenseReminder] Dispatch error:", err);
  }

  return { checked: dueRows.length, eligible, sent, skipped, failed };
}

// =========================================================================
// Bill Attachment Storage (Vercel Private Blob / Isolated QA Local Dir)
// =========================================================================

const ALLOWED_BILL_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function getFixedExpenseUploadDir(): string {
  const override = process.env.FIXED_EXPENSE_UPLOAD_DIR?.trim() || process.env.PEOPLE_LOCAL_UPLOAD_DIR?.trim();
  return override
    ? path.resolve(override, "fixed-expenses")
    : path.join(process.cwd(), "private_uploads", "fixed-expenses");
}

export async function saveFixedExpenseAttachment(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<FixedExpenseAttachment> {
  if (buffer.length <= 0) throw new Error("Attachment file is empty");
  if (buffer.length > 5 * 1024 * 1024) throw new Error("Attachment must be <= 5 MB");
  if (mimeType && !ALLOWED_BILL_MIME.has(mimeType.toLowerCase())) {
    throw new Error("Only PDF, JPG, PNG, or WEBP attachments are allowed");
  }

  const safeName = path.basename(fileName || "bill.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
  const ext = path.extname(safeName) || ".pdf";
  const storageKey = `fix_${Date.now()}_${crypto.randomBytes(10).toString("hex")}${ext}`;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

  if (blobToken) {
    await put(`fixed-expenses/${storageKey}`, buffer, {
      access: "private",
      contentType: mimeType || "application/pdf",
      token: blobToken,
    });
  } else {
    const dir = getFixedExpenseUploadDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, storageKey), buffer);
  }

  return {
    storageKey,
    fileName: safeName,
    mimeType: mimeType || "application/pdf",
    size: buffer.length,
    uploadedAt: new Date().toISOString(),
  };
}

export async function readFixedExpenseAttachment(storageKey: string): Promise<Buffer> {
  const cleanKey = path.basename(storageKey);
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

  if (blobToken) {
    const res = await get(`fixed-expenses/${cleanKey}`, {
      access: "private",
      token: blobToken,
    });
    if (res && res.statusCode === 200 && res.stream) {
      const chunks: Buffer[] = [];
      const reader = res.stream.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    }
  }

  return fs.readFile(path.join(getFixedExpenseUploadDir(), cleanKey));
}
