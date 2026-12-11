import { z } from "zod";
import prisma from "@/lib/prisma";
import { fromPaise } from "@/lib/money";
import { getGstr1SalesData } from "@/lib/gstr1Service";
import { getSystemSettings } from "@/lib/settings";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const hrSupportAdminTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "hr_list_employees",
    description:
      "List HR employees, departments, designations, and optionally recent attendance, leave requests, and payroll records.",
    allowedRoles: ["SUPER_ADMIN", "ADMIN", "MANAGER"],
    inputSchema: z.object({
      department: z.string().optional().describe("Filter by department"),
      status: z.string().optional().describe("Filter by employee status (e.g., ACTIVE)"),
      includeLeaveAndPayroll: z
        .boolean()
        .optional()
        .describe("If true, include recent leave requests and payroll records"),
      limit: z.number().int().optional().describe("Max employees (default 50, max 100)"),
    }),
    handler: async ({ department, status, includeLeaveAndPayroll, limit }) => {
      const take = clampLimit(limit, 50, 100);
      const where: any = {};
      if (department) where.department = { contains: department, mode: "insensitive" };
      if (status) where.status = status;

      const employees = await prisma.employee.findMany({
        where,
        take,
        orderBy: { employeeId: "asc" },
        include: {
          user: { select: { id: true, email: true, role: true, status: true } },
          ...(includeLeaveAndPayroll
            ? {
                leaveRequests: { take: 10, orderBy: { startDate: "desc" } },
                salary: { take: 6, orderBy: [{ year: "desc" }, { month: "desc" }] },
                attendance: { take: 15, orderBy: { date: "desc" } },
              }
            : {}),
        },
      });

      return { returned: employees.length, employees };
    },
  }),

  defineMcpTool({
    name: "training_and_support_list",
    description:
      "List training course Applications, Events, and customer Support Tickets.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      module: z
        .enum(["APPLICATIONS", "EVENTS", "SUPPORT_TICKETS", "ALL"])
        .default("ALL")
        .describe("Which sub-module to fetch"),
      status: z.string().optional().describe("Optional status filter"),
      limit: z.number().int().optional().describe("Max records per type (default 25, max 100)"),
    }),
    handler: async ({ module, status, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const fetchApps = module === "ALL" || module === "APPLICATIONS";
      const fetchEvents = module === "ALL" || module === "EVENTS";
      const fetchTickets = module === "ALL" || module === "SUPPORT_TICKETS";

      const [applications, events, tickets] = await Promise.all([
        fetchApps
          ? prisma.application.findMany({
              where: status ? { status } : {},
              take,
              orderBy: { createdAt: "desc" },
              include: {
                client: { select: { id: true, clientCode: true, name: true, phone: true } },
              },
            })
          : Promise.resolve(undefined),
        fetchEvents
          ? prisma.event.findMany({
              where: status ? { status } : {},
              take,
              orderBy: { date: "desc" },
            })
          : Promise.resolve(undefined),
        fetchTickets
          ? prisma.supportTicket.findMany({
              where: status ? { status } : {},
              take,
              include: {
                assignedTo: { select: { id: true, name: true } },
              },
            })
          : Promise.resolve(undefined),
      ]);

      return {
        ...(applications ? { applications } : {}),
        ...(events ? { events } : {}),
        ...(tickets ? { supportTickets: tickets } : {}),
      };
    },
  }),

  defineMcpTool({
    name: "reports_gstr1_sales",
    description:
      "Generate read-only GSTR-1 GST sales tax report (B2B/B2C split, CGST, SGST, IGST, taxable value in INR) for a date range or Indian financial year.",
    requiredPermission: "reports.read",
    inputSchema: z.object({
      financialYear: z
        .string()
        .optional()
        .describe("Indian financial year e.g. '2026-27'"),
      fromDate: z.string().optional().describe("Start date ISO string (YYYY-MM-DD)"),
      toDate: z.string().optional().describe("End date ISO string (YYYY-MM-DD)"),
      clientId: z.string().optional().describe("Optional client ObjectId filter"),
    }),
    handler: async ({ financialYear, fromDate, toDate, clientId }) => {
      const data = await getGstr1SalesData({
        financialYear,
        fromDate,
        toDate,
        clientId,
      });
      return {
        summary: data.summary,
        rowsCount: data.rows.length,
        rows: data.rows.slice(0, 100),
      };
    },
  }),

  defineMcpTool({
    name: "reports_accrual_pnl",
    description:
      "Get accrual-based sales revenue (product vs service), COGS from stock movements, cash inflows, expenses, and receivables for a date range.",
    requiredPermission: "reports.read",
    inputSchema: z.object({
      startDate: z.string().optional().describe("Start ISO date (defaults to start of current month)"),
      endDate: z.string().optional().describe("End ISO date (defaults to end of current month)"),
    }),
    handler: async ({ startDate: startStr, endDate: endStr }) => {
      const now = new Date();
      const startDate = startStr
        ? new Date(startStr)
        : new Date(now.getFullYear(), now.getMonth(), 1);
      const endDate = endStr
        ? new Date(endStr)
        : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

      const [issuedInvoices, saleMovements, payments, expenses] = await Promise.all([
        prisma.invoice.findMany({
          where: {
            date: { gte: startDate, lte: endDate },
            status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] },
          },
          include: { items: { include: { product: { select: { type: true } } } } },
        }),
        prisma.stockLedgerEntry.findMany({
          where: { createdAt: { gte: startDate, lte: endDate }, type: "SALE" },
          select: { costAmountPaise: true, costAmount: true },
        }),
        prisma.payment.findMany({
          where: { date: { gte: startDate, lte: endDate }, status: "COMPLETED" },
          select: { amount: true, type: true },
        }),
        prisma.expense.findMany({
          where: { date: { gte: startDate, lte: endDate }, status: "APPROVED" },
          select: { amount: true, paidAmount: true },
        }),
      ]);

      let productSalesPaise = 0;
      let serviceSalesPaise = 0;
      let gstPaise = 0;
      let grossInvoicedPaise = 0;
      let discountsPaise = 0;

      for (const inv of issuedInvoices) {
        grossInvoicedPaise += inv.total;
        gstPaise += inv.gstAmount;
        discountsPaise += inv.discountAmount;
        for (const it of inv.items) {
          if (it.product?.type === "SERVICE") {
            serviceSalesPaise += it.amount;
          } else {
            productSalesPaise += it.amount;
          }
        }
      }

      const cogsPaise = saleMovements.reduce(
        (s, m) => s + (m.costAmountPaise ?? m.costAmount ?? 0),
        0
      );
      const cashInflowPaise = payments.reduce(
        (s, p) => s + (p.type === "REVERSAL" ? -p.amount : p.amount),
        0
      );
      const expensesIncurredPaise = expenses.reduce((s, e) => s + e.amount, 0);

      return {
        period: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        currency: "INR",
        invoicesCount: issuedInvoices.length,
        productSalesRupees: fromPaise(productSalesPaise),
        serviceSalesRupees: fromPaise(serviceSalesPaise),
        discountsRupees: fromPaise(discountsPaise),
        gstRupees: fromPaise(gstPaise),
        grossInvoicedRupees: fromPaise(grossInvoicedPaise),
        cogsRupees: fromPaise(cogsPaise),
        grossProfitExclTaxRupees: fromPaise(
          productSalesPaise + serviceSalesPaise - cogsPaise
        ),
        cashInflowRupees: fromPaise(cashInflowPaise),
        approvedExpensesRupees: fromPaise(expensesIncurredPaise),
      };
    },
  }),

  defineMcpTool({
    name: "admin_audit_and_settings",
    description:
      "Read ERP audit logs, user activity logs, or company/tax system settings.",
    allowedRoles: ["SUPER_ADMIN", "ADMIN", "MANAGER"],
    inputSchema: z.object({
      section: z
        .enum(["AUDIT_LOGS", "ACTIVITY_LOGS", "SYSTEM_SETTINGS"])
        .describe("Which admin section to read"),
      moduleFilter: z.string().optional().describe("Optional module filter for logs"),
      limit: z.number().int().optional().describe("Max log entries (default 30, max 100)"),
    }),
    handler: async ({ section, moduleFilter, limit }) => {
      if (section === "SYSTEM_SETTINGS") {
        const settings = await getSystemSettings();
        return { settings };
      }

      const take = clampLimit(limit, 30, 100);
      const where: any = {};
      if (moduleFilter) {
        where.module = { contains: moduleFilter, mode: "insensitive" };
      }

      if (section === "AUDIT_LOGS") {
        const logs = await prisma.auditLog.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: { user: { select: { id: true, name: true, email: true, role: true } } },
        });
        return { returned: logs.length, logs };
      }

      const logs = await prisma.activityLog.findMany({
        where,
        take,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { id: true, name: true, email: true, role: true } } },
      });
      return { returned: logs.length, logs };
    },
  }),
];
