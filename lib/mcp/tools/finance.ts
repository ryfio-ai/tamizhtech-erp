import { z } from "zod";
import prisma from "@/lib/prisma";
import { fromPaise } from "@/lib/money";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const financeTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "finance_list_invoices",
    description:
      "List or search customer invoices with GST, totals, paid amount, outstanding balance (in INR), and line items.",
    requiredPermission: "invoice.read",
    inputSchema: z.object({
      status: z
        .enum(["DRAFT", "ISSUED", "PARTIALLY_PAID", "PAID", "CANCELLED"])
        .optional()
        .describe("Filter by invoice status"),
      overdueOnly: z
        .boolean()
        .optional()
        .describe("If true, only return unpaid/partially paid invoices past dueDate"),
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      search: z.string().optional().describe("Search by invoiceNo or clientName"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ status, overdueOnly, clientId, search, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (clientId) where.clientId = clientId;
      if (overdueOnly) {
        where.dueDate = { lt: new Date() };
        where.status = { in: ["ISSUED", "PARTIALLY_PAID"] };
        where.balance = { gt: 0 };
      }
      if (search?.trim()) {
        const regex = { contains: search.trim(), mode: "insensitive" as const };
        where.OR = [{ invoiceNo: regex }, { clientName: regex }];
      }

      const [invoices, total] = await Promise.all([
        prisma.invoice.findMany({
          where,
          take,
          orderBy: { date: "desc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true, gstin: true } },
            items: true,
          },
        }),
        prisma.invoice.count({ where }),
      ]);

      return {
        total,
        returned: invoices.length,
        invoices: invoices.map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          status: inv.status,
          clientName: inv.clientName,
          client: inv.client,
          date: inv.date.toISOString(),
          dueDate: inv.dueDate.toISOString(),
          subtotalRupees: fromPaise(inv.subtotal),
          gstPercent: inv.gstPercent,
          gstRupees: fromPaise(inv.gstAmount),
          discountRupees: fromPaise(inv.discountAmount),
          totalRupees: fromPaise(inv.total),
          paidRupees: fromPaise(inv.paidAmount),
          balanceRupees: fromPaise(inv.balance),
          items: inv.items.map((it) => ({
            description: it.description,
            qty: it.qty,
            unitPriceRupees: fromPaise(it.unitPrice),
            amountRupees: fromPaise(it.amount),
          })),
        })),
      };
    },
  }),

  defineMcpTool({
    name: "finance_list_payments",
    description:
      "List customer payment ledger entries (payments, reversals, adjustments) in INR.",
    requiredPermission: "payment.read",
    inputSchema: z.object({
      status: z
        .enum(["PENDING", "COMPLETED", "FAILED", "REVERSED"])
        .optional()
        .describe("Filter by payment status"),
      mode: z.string().optional().describe("Filter by payment mode (e.g., UPI, BANK_TRANSFER, CASH)"),
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      invoiceId: z.string().optional().describe("Filter by invoice ObjectId"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ status, mode, clientId, invoiceId, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (mode) where.mode = mode;
      if (clientId) where.clientId = clientId;
      if (invoiceId) where.invoiceId = invoiceId;

      const [payments, total] = await Promise.all([
        prisma.payment.findMany({
          where,
          take,
          orderBy: { date: "desc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true } },
            invoice: { select: { id: true, invoiceNo: true } },
          },
        }),
        prisma.payment.count({ where }),
      ]);

      return {
        total,
        returned: payments.length,
        payments: payments.map((p) => ({
          id: p.id,
          paymentNo: p.paymentNo,
          amountRupees: fromPaise(p.amount),
          date: p.date.toISOString(),
          mode: p.mode,
          status: p.status,
          type: p.type,
          referenceNo: p.referenceNo,
          transactionId: p.transactionId,
          client: p.client,
          invoice: p.invoice,
          notes: p.notes,
        })),
      };
    },
  }),

  defineMcpTool({
    name: "finance_list_expenses",
    description:
      "List business expenses by category, approval status, or payment status, with totals in INR.",
    requiredPermission: "reports.read",
    inputSchema: z.object({
      category: z.string().optional().describe("Filter by expense category"),
      status: z.string().optional().describe("Filter by status (PENDING, APPROVED, VOIDED)"),
      paymentStatus: z.string().optional().describe("Filter by paymentStatus (UNPAID, PARTIAL, PAID)"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ category, status, paymentStatus, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (category) where.category = category;
      if (status) where.status = status;
      if (paymentStatus) where.paymentStatus = paymentStatus;

      const [expenses, total] = await Promise.all([
        prisma.expense.findMany({
          where,
          take,
          orderBy: { date: "desc" },
        }),
        prisma.expense.count({ where }),
      ]);

      return {
        total,
        returned: expenses.length,
        expenses: expenses.map((e) => ({
          id: e.id,
          expenseNo: e.expenseNo,
          category: e.category,
          amountRupees: fromPaise(e.amount),
          paidAmountRupees: fromPaise(e.paidAmount),
          date: e.date.toISOString(),
          status: e.status,
          paymentStatus: e.paymentStatus,
          paidTo: e.paidTo,
          paymentMethod: e.paymentMethod,
          description: e.description,
        })),
      };
    },
  }),

  defineMcpTool({
    name: "finance_stats_and_coa",
    description:
      "Get all-time & current-month financial statistics (invoiced, collected, expenses, profit, expense breakdown by category) plus Chart of Accounts.",
    requiredPermission: "reports.read",
    inputSchema: z.object({
      includeRecentJournalEntries: z
        .boolean()
        .optional()
        .describe("If true, include latest 25 journal entries"),
    }),
    handler: async ({ includeRecentJournalEntries }) => {
      const [invoices, payments, expenses, accounts, journals] = await Promise.all([
        prisma.invoice.findMany({
          select: { total: true, balance: true, status: true, date: true },
        }),
        prisma.payment.findMany({
          select: { amount: true, status: true, type: true, date: true },
        }),
        prisma.expense.findMany({
          select: { amount: true, status: true, category: true, date: true },
        }),
        prisma.chartOfAccount.findMany({ orderBy: { code: "asc" } }),
        includeRecentJournalEntries
          ? prisma.journalEntry.findMany({
              take: 25,
              orderBy: { date: "desc" },
              include: { account: { select: { code: true, name: true } } },
            })
          : Promise.resolve([]),
      ]);

      const now = new Date();
      const isThisMonth = (d: Date) =>
        d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();

      let invoicedAll = 0;
      let invoicedMonth = 0;
      let totalReceivable = 0;
      for (const inv of invoices) {
        if (inv.status !== "CANCELLED" && inv.status !== "DRAFT") {
          invoicedAll += inv.total;
          totalReceivable += inv.balance;
          if (isThisMonth(inv.date)) invoicedMonth += inv.total;
        }
      }

      let receivedAll = 0;
      let receivedMonth = 0;
      for (const p of payments) {
        if (p.status === "COMPLETED") {
          const signed = p.type === "REVERSAL" ? -p.amount : p.amount;
          receivedAll += signed;
          if (isThisMonth(p.date)) receivedMonth += signed;
        }
      }

      let expAll = 0;
      let expMonth = 0;
      const byCategory: Record<string, number> = {};
      for (const e of expenses) {
        if (e.status === "APPROVED") {
          expAll += e.amount;
          if (isThisMonth(e.date)) expMonth += e.amount;
          byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
        }
      }

      return {
        currency: "INR",
        summary: {
          invoicedAllTimeRupees: fromPaise(invoicedAll),
          invoicedThisMonthRupees: fromPaise(invoicedMonth),
          totalReceivableRupees: fromPaise(totalReceivable),
          receivedAllTimeRupees: fromPaise(receivedAll),
          receivedThisMonthRupees: fromPaise(receivedMonth),
          expensesAllTimeRupees: fromPaise(expAll),
          expensesThisMonthRupees: fromPaise(expMonth),
          netCashThisMonthRupees: fromPaise(receivedMonth - expMonth),
          netCashAllTimeRupees: fromPaise(receivedAll - expAll),
        },
        expensesByCategoryRupees: Object.fromEntries(
          Object.entries(byCategory).map(([k, v]) => [k, fromPaise(v)])
        ),
        chartOfAccounts: accounts,
        ...(includeRecentJournalEntries ? { recentJournalEntries: journals } : {}),
      };
    },
  }),
];
