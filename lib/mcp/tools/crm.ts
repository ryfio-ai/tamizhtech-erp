import { z } from "zod";
import prisma from "@/lib/prisma";
import { fromPaise } from "@/lib/money";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const crmTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "crm_list_clients",
    description:
      "List or search ERP clients/customers with financial summary (total invoiced, paid, outstanding balance in INR) and status.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      search: z.string().optional().describe("Filter by name, company, email, phone, or clientCode"),
      status: z.string().optional().describe("Filter by client status (e.g., LEAD, ACTIVE, STUDENT)"),
      limit: z.number().int().optional().describe("Max records to return (default 25, max 100)"),
    }),
    handler: async ({ search, status, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (search?.trim()) {
        const q = search.trim();
        const regex = { contains: q, mode: "insensitive" as const };
        where.OR = [
          { name: regex },
          { clientCode: regex },
          { company: regex },
          { email: regex },
          { phone: { contains: q } },
        ];
      }

      const [clients, total] = await Promise.all([
        prisma.client.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: {
            invoices: { select: { total: true, balance: true, status: true } },
            payments: { select: { amount: true, status: true, type: true } },
            _count: { select: { orders: true, quotations: true, projects: true } },
          },
        }),
        prisma.client.count({ where }),
      ]);

      return {
        total,
        returned: clients.length,
        clients: clients.map((c) => {
          const activeInvoices = c.invoices.filter((i) => i.status !== "CANCELLED");
          const totalInvoicedPaise = activeInvoices.reduce((s, i) => s + i.total, 0);
          const outstandingPaise = activeInvoices.reduce((s, i) => s + i.balance, 0);
          const totalPaidPaise = c.payments
            .filter((p) => p.status === "COMPLETED")
            .reduce((s, p) => s + (p.type === "REVERSAL" ? -p.amount : p.amount), 0);

          return {
            id: c.id,
            clientCode: c.clientCode,
            name: c.name,
            company: c.company,
            type: c.type,
            status: c.status,
            phone: c.phone,
            email: c.email,
            city: c.city,
            state: c.state,
            gstin: c.gstin,
            totalInvoicedRupees: fromPaise(totalInvoicedPaise),
            totalPaidRupees: fromPaise(totalPaidPaise),
            outstandingRupees: fromPaise(outstandingPaise),
            counts: c._count,
            createdAt: c.createdAt.toISOString(),
          };
        }),
      };
    },
  }),

  defineMcpTool({
    name: "crm_get_client_details",
    description:
      "Get full 360-degree details for a single client by id or clientCode, including contacts, recent invoices, quotations, orders, projects, and follow-ups.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      clientIdOrCode: z
        .string()
        .min(1)
        .describe("Client ObjectId or clientCode (e.g., CL-0001)"),
    }),
    handler: async ({ clientIdOrCode }) => {
      const key = clientIdOrCode.trim();
      const isObjectId = /^[0-9a-fA-F]{24}$/.test(key);
      const client = await prisma.client.findFirst({
        where: isObjectId ? { id: key } : { clientCode: key },
        include: {
          contacts: true,
          assignedTo: { select: { id: true, name: true, email: true } },
          invoices: { orderBy: { date: "desc" }, take: 10 },
          quotations: { orderBy: { createdAt: "desc" }, take: 10 },
          orders: { orderBy: { createdAt: "desc" }, take: 10 },
          projects: { orderBy: { createdAt: "desc" }, take: 10 },
          followUps: { orderBy: { date: "desc" }, take: 10 },
        },
      });

      if (!client) {
        return { found: false, error: `Client not found: ${key}` };
      }

      return {
        found: true,
        client: {
          ...client,
          invoices: client.invoices.map((i) => ({
            id: i.id,
            invoiceNo: i.invoiceNo,
            status: i.status,
            date: i.date.toISOString(),
            dueDate: i.dueDate.toISOString(),
            totalRupees: fromPaise(i.total),
            paidRupees: fromPaise(i.paidAmount),
            balanceRupees: fromPaise(i.balance),
          })),
          quotations: client.quotations.map((q) => ({
            id: q.id,
            quotationNo: q.quotationNo,
            status: q.status,
            totalRupees: fromPaise(q.total),
            validUntil: q.validUntil.toISOString(),
          })),
        },
      };
    },
  }),

  defineMcpTool({
    name: "crm_list_leads",
    description: "List or search CRM leads with requirement details and assignment.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      search: z.string().optional().describe("Search by name, company, email, leadCode, or requirement"),
      status: z.string().optional().describe("Filter by lead status (e.g., NEW, CONTACTED, QUALIFIED, CONVERTED)"),
      source: z.string().optional().describe("Filter by source (e.g., WEBSITE)"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ search, status, source, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (source) where.source = source;
      if (search?.trim()) {
        const q = search.trim();
        const regex = { contains: q, mode: "insensitive" as const };
        where.OR = [
          { name: regex },
          { leadCode: regex },
          { company: regex },
          { email: regex },
          { requirement: regex },
        ];
      }

      const [leads, total] = await Promise.all([
        prisma.lead.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: { assignedTo: { select: { id: true, name: true } } },
        }),
        prisma.lead.count({ where }),
      ]);

      return { total, returned: leads.length, leads };
    },
  }),

  defineMcpTool({
    name: "crm_list_followups",
    description:
      "List scheduled CRM follow-ups for clients and leads, optionally filtering by status (PENDING, COMPLETED) or overdue/upcoming.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      status: z.string().optional().describe("Filter by status (e.g., PENDING, COMPLETED)"),
      overdueOnly: z.boolean().optional().describe("If true, only return PENDING follow-ups past due date"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ status, overdueOnly, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (overdueOnly) {
        where.status = "PENDING";
        where.date = { lt: new Date() };
      }

      const [followUps, total] = await Promise.all([
        prisma.followUp.findMany({
          where,
          take,
          orderBy: { date: "asc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true, phone: true } },
            lead: { select: { id: true, leadCode: true, name: true, phone: true } },
          },
        }),
        prisma.followUp.count({ where }),
      ]);

      return { total, returned: followUps.length, followUps };
    },
  }),

  defineMcpTool({
    name: "crm_list_submissions",
    description:
      "List website inbound submissions (RFQ, CONTACT, CAREER, CLUB_REGISTRATION) along with sheet sync and email statuses.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      type: z
        .enum(["RFQ", "CONTACT", "CAREER", "CLUB_REGISTRATION"])
        .optional()
        .describe("Submission category"),
      status: z.string().optional().describe("Filter by status (e.g., NEW, IN_PROGRESS, CONVERTED)"),
      search: z.string().optional().describe("Search by submissionNo, name, email, company, or subject"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ type, status, search, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (type) where.type = type;
      if (status) where.status = status;
      if (search?.trim()) {
        const q = search.trim();
        const regex = { contains: q, mode: "insensitive" as const };
        where.OR = [
          { submissionNo: regex },
          { name: regex },
          { email: regex },
          { company: regex },
          { subject: regex },
        ];
      }

      const [submissions, total] = await Promise.all([
        prisma.inboundSubmission.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true } },
            lead: { select: { id: true, leadCode: true, name: true } },
            assignedTo: { select: { id: true, name: true } },
          },
        }),
        prisma.inboundSubmission.count({ where }),
      ]);

      return { total, returned: submissions.length, submissions };
    },
  }),
];
