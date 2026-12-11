import { z } from "zod";
import prisma from "@/lib/prisma";
import { fromPaise } from "@/lib/money";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const salesTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "sales_list_quotations",
    description:
      "List or search sales quotations with line items, validity date, and amounts in INR.",
    requiredPermission: "quotation.read",
    inputSchema: z.object({
      status: z
        .enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"])
        .optional()
        .describe("Filter by quotation status"),
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      search: z.string().optional().describe("Search by quotationNo or client name"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ status, clientId, search, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (clientId) where.clientId = clientId;
      if (search?.trim()) {
        const regex = { contains: search.trim(), mode: "insensitive" as const };
        where.OR = [{ quotationNo: regex }, { client: { name: regex } }];
      }

      const [quotations, total] = await Promise.all([
        prisma.quotation.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true, company: true } },
            items: true,
          },
        }),
        prisma.quotation.count({ where }),
      ]);

      return {
        total,
        returned: quotations.length,
        quotations: quotations.map((q) => ({
          id: q.id,
          quotationNo: q.quotationNo,
          status: q.status,
          client: q.client,
          validUntil: q.validUntil.toISOString(),
          subtotalRupees: fromPaise(q.subtotal),
          discountRupees: fromPaise(q.discountAmount),
          taxRupees: fromPaise(q.taxAmount),
          totalRupees: fromPaise(q.total),
          convertedToInvoiceId: q.convertedToInvoiceId,
          items: q.items.map((it) => ({
            id: it.id,
            sku: it.sku,
            name: it.name,
            description: it.description,
            itemType: it.itemType,
            qty: it.qty,
            unitPriceRupees: fromPaise(it.unitPrice),
            taxRate: it.taxRate,
            amountRupees: fromPaise(it.amount),
          })),
          createdAt: q.createdAt.toISOString(),
        })),
      };
    },
  }),

  defineMcpTool({
    name: "sales_list_orders",
    description:
      "List or search sales orders with orderType, status, fulfillmentStatus, items, and linked invoices/projects.",
    requiredPermission: "salesOrder.read",
    inputSchema: z.object({
      status: z
        .enum(["PENDING", "IN_PROGRESS", "FULFILLED", "CANCELLED"])
        .optional()
        .describe("Filter by sales order status"),
      fulfillmentStatus: z
        .enum(["NOT_REQUIRED", "PENDING", "PARTIAL", "FULFILLED"])
        .optional()
        .describe("Filter by fulfillment status"),
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      search: z.string().optional().describe("Search by orderNo or client name"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ status, fulfillmentStatus, clientId, search, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (fulfillmentStatus) where.fulfillmentStatus = fulfillmentStatus;
      if (clientId) where.clientId = clientId;
      if (search?.trim()) {
        const regex = { contains: search.trim(), mode: "insensitive" as const };
        where.OR = [{ orderNo: regex }, { client: { name: regex } }];
      }

      const [orders, total] = await Promise.all([
        prisma.salesOrder.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true, company: true } },
            quotation: { select: { id: true, quotationNo: true } },
            items: {
              include: { product: { select: { id: true, sku: true, name: true } } },
            },
            invoices: { select: { id: true, invoiceNo: true, status: true } },
            projects: { select: { id: true, projectCode: true, name: true, status: true } },
          },
        }),
        prisma.salesOrder.count({ where }),
      ]);

      return { total, returned: orders.length, orders };
    },
  }),
];
