import { z } from "zod";
import prisma from "@/lib/prisma";
import { fromPaise } from "@/lib/money";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const overviewTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "erp_dashboard_summary",
    description:
      "Get a high-level TamizhTech ERP dashboard summary for a date range (invoiced revenue, payments received, expenses, overdue invoices, low-stock products, pending follow-ups, active projects, open orders).",
    requiredPermission: "reports.read",
    inputSchema: z.object({
      range: z
        .enum(["today", "7d", "30d", "6m", "1y", "custom"])
        .default("30d")
        .describe("Predefined time range or 'custom' with startDate/endDate"),
      startDate: z
        .string()
        .optional()
        .describe("ISO date string (YYYY-MM-DD) when range='custom'"),
      endDate: z
        .string()
        .optional()
        .describe("ISO date string (YYYY-MM-DD) when range='custom'"),
    }),
    handler: async ({ range, startDate: customStart, endDate: customEnd }) => {
      const now = new Date();
      let startDate: Date;
      let endDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
        999
      );

      if (range === "today") {
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      } else if (range === "7d") {
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        startDate.setHours(0, 0, 0, 0);
      } else if (range === "6m") {
        startDate = new Date(now);
        startDate.setMonth(startDate.getMonth() - 6);
        startDate.setHours(0, 0, 0, 0);
      } else if (range === "1y") {
        startDate = new Date(now);
        startDate.setFullYear(startDate.getFullYear() - 1);
        startDate.setHours(0, 0, 0, 0);
      } else if (range === "custom") {
        startDate = customStart
          ? new Date(customStart)
          : new Date(now.getFullYear(), now.getMonth(), 1);
        if (customEnd) {
          endDate = new Date(customEnd);
          endDate.setHours(23, 59, 59, 999);
        }
      } else {
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        startDate.setHours(0, 0, 0, 0);
      }

      const [
        invoicesInPeriod,
        overdueInvoices,
        paymentsInPeriod,
        expensesInPeriod,
        lowStockProducts,
        pendingFollowUps,
        openOrdersCount,
        activeProjectsCount,
        newSubmissionsCount,
      ] = await Promise.all([
        prisma.invoice.findMany({
          where: {
            date: { gte: startDate, lte: endDate },
            status: { notIn: ["CANCELLED", "DRAFT"] },
          },
          select: { total: true, paidAmount: true, balance: true, status: true },
        }),
        prisma.invoice.findMany({
          where: {
            dueDate: { lt: now },
            status: { in: ["ISSUED", "PARTIALLY_PAID"] },
            balance: { gt: 0 },
          },
          select: {
            id: true,
            invoiceNo: true,
            clientName: true,
            dueDate: true,
            balance: true,
          },
          orderBy: { dueDate: "asc" },
          take: 15,
        }),
        prisma.payment.findMany({
          where: {
            date: { gte: startDate, lte: endDate },
            status: "COMPLETED",
          },
          select: { amount: true, type: true },
        }),
        prisma.expense.findMany({
          where: {
            date: { gte: startDate, lte: endDate },
            status: "APPROVED",
          },
          select: { amount: true, paidAmount: true },
        }),
        prisma.product.findMany({
          where: { status: "ACTIVE" },
          select: {
            id: true,
            sku: true,
            name: true,
            stockQuantity: true,
            minStock: true,
            type: true,
          },
        }),
        prisma.followUp.count({ where: { status: "PENDING" } }),
        prisma.salesOrder.count({
          where: { status: { in: ["PENDING", "IN_PROGRESS"] } },
        }),
        prisma.project.count({
          where: { status: { in: ["PLANNING", "ACTIVE"] } },
        }),
        prisma.inboundSubmission.count({ where: { status: "NEW" } }),
      ]);

      const invoicedPaise = invoicesInPeriod.reduce((s, i) => s + i.total, 0);
      const outstandingPaise = invoicesInPeriod.reduce((s, i) => s + i.balance, 0);
      const paymentsReceivedPaise = paymentsInPeriod.reduce(
        (s, p) => s + (p.type === "REVERSAL" ? -p.amount : p.amount),
        0
      );
      const expensesPaise = expensesInPeriod.reduce((s, e) => s + e.amount, 0);

      const lowStockAlerts = lowStockProducts
        .filter((p) => p.type !== "SERVICE" && p.stockQuantity <= p.minStock)
        .slice(0, 20);

      return {
        period: {
          range,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        currency: "INR",
        metrics: {
          invoicesCount: invoicesInPeriod.length,
          invoicedAmountRupees: fromPaise(invoicedPaise),
          outstandingInPeriodRupees: fromPaise(outstandingPaise),
          paymentsReceivedRupees: fromPaise(paymentsReceivedPaise),
          approvedExpensesRupees: fromPaise(expensesPaise),
          netCashFlowRupees: fromPaise(paymentsReceivedPaise - expensesPaise),
          pendingFollowUpsCount: pendingFollowUps,
          openSalesOrdersCount: openOrdersCount,
          activeProjectsCount,
          newInboundSubmissionsCount: newSubmissionsCount,
          lowStockItemsCount: lowStockProducts.filter(
            (p) => p.type !== "SERVICE" && p.stockQuantity <= p.minStock
          ).length,
        },
        overdueInvoicesSample: overdueInvoices.map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          clientName: inv.clientName,
          dueDate: inv.dueDate.toISOString(),
          balanceRupees: fromPaise(inv.balance),
        })),
        lowStockSample: lowStockAlerts,
      };
    },
  }),

  defineMcpTool({
    name: "erp_global_search",
    description:
      "Search across all core ERP entities (clients, leads, invoices, payments, quotations, sales orders, products, projects, vendors, purchase orders, inbound submissions) by keyword, code, or number.",
    inputSchema: z.object({
      query: z.string().min(1).describe("Search keyword, code, name, or document number"),
      limitPerModule: z
        .number()
        .int()
        .optional()
        .describe("Max matches per module (default 5, max 20)"),
    }),
    handler: async ({ query, limitPerModule }) => {
      const q = query.trim();
      const take = clampLimit(limitPerModule, 5, 20);
      const regex = { contains: q, mode: "insensitive" as const };

      const [
        clients,
        leads,
        invoices,
        payments,
        quotations,
        salesOrders,
        products,
        projects,
        vendors,
        purchaseOrders,
        submissions,
      ] = await Promise.all([
        prisma.client.findMany({
          where: {
            OR: [
              { name: regex },
              { clientCode: regex },
              { company: regex },
              { phone: regex },
              { email: regex },
            ],
          },
          take,
          select: { id: true, clientCode: true, name: true, company: true, phone: true, status: true },
        }),
        prisma.lead.findMany({
          where: {
            OR: [{ name: regex }, { leadCode: regex }, { company: regex }, { email: regex }],
          },
          take,
          select: { id: true, leadCode: true, name: true, company: true, status: true },
        }),
        prisma.invoice.findMany({
          where: { OR: [{ invoiceNo: regex }, { clientName: regex }] },
          take,
          select: { id: true, invoiceNo: true, clientName: true, total: true, balance: true, status: true },
        }),
        prisma.payment.findMany({
          where: { OR: [{ paymentNo: regex }, { referenceNo: regex }] },
          take,
          select: {
            id: true,
            paymentNo: true,
            amount: true,
            mode: true,
            status: true,
            client: { select: { name: true } },
          },
        }),
        prisma.quotation.findMany({
          where: { OR: [{ quotationNo: regex }, { client: { name: regex } }] },
          take,
          select: {
            id: true,
            quotationNo: true,
            total: true,
            status: true,
            client: { select: { name: true } },
          },
        }),
        prisma.salesOrder.findMany({
          where: { OR: [{ orderNo: regex }, { client: { name: regex } }] },
          take,
          select: {
            id: true,
            orderNo: true,
            totalAmount: true,
            status: true,
            client: { select: { name: true } },
          },
        }),
        prisma.product.findMany({
          where: { OR: [{ name: regex }, { sku: regex }, { category: regex }] },
          take,
          select: { id: true, sku: true, name: true, type: true, stockQuantity: true, basePrice: true },
        }),
        prisma.project.findMany({
          where: { OR: [{ name: regex }, { projectCode: regex }] },
          take,
          select: { id: true, projectCode: true, name: true, status: true },
        }),
        prisma.vendor.findMany({
          where: { OR: [{ name: regex }, { vendorCode: regex }, { gstin: regex }] },
          take,
          select: { id: true, vendorCode: true, name: true, status: true },
        }),
        prisma.purchaseOrder.findMany({
          where: { OR: [{ poNo: regex }, { vendor: { name: regex } }] },
          take,
          select: {
            id: true,
            poNo: true,
            totalAmount: true,
            status: true,
            vendor: { select: { name: true } },
          },
        }),
        prisma.inboundSubmission.findMany({
          where: {
            OR: [{ submissionNo: regex }, { name: regex }, { email: regex }, { subject: regex }],
          },
          take,
          select: { id: true, submissionNo: true, name: true, type: true, status: true },
        }),
      ]);

      return {
        query: q,
        results: {
          clients,
          leads,
          invoices: invoices.map((i) => ({
            ...i,
            totalRupees: fromPaise(i.total),
            balanceRupees: fromPaise(i.balance),
          })),
          payments: payments.map((p) => ({
            ...p,
            amountRupees: fromPaise(p.amount),
          })),
          quotations: quotations.map((qt) => ({
            ...qt,
            totalRupees: fromPaise(qt.total),
          })),
          salesOrders,
          products,
          projects,
          vendors,
          purchaseOrders,
          submissions,
        },
      };
    },
  }),
];
