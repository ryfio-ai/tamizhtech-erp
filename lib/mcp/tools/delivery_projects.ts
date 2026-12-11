import { z } from "zod";
import prisma from "@/lib/prisma";
import { listDeliveryChallans } from "@/lib/challanService";
import { listCertificates } from "@/lib/certificateService";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const deliveryProjectsTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "projects_list",
    description:
      "List or search engineering/delivery projects along with their tasks, client, manager, budget, and timeline.",
    requiredPermission: "project.read",
    inputSchema: z.object({
      status: z
        .enum(["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"])
        .optional()
        .describe("Filter by project status"),
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      search: z.string().optional().describe("Search by project name or projectCode"),
      includeTasks: z.boolean().optional().describe("Include project tasks (default true)"),
      limit: z.number().int().optional().describe("Max projects (default 25, max 100)"),
    }),
    handler: async ({ status, clientId, search, includeTasks, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (status) where.status = status;
      if (clientId) where.clientId = clientId;
      if (search?.trim()) {
        const regex = { contains: search.trim(), mode: "insensitive" as const };
        where.OR = [{ name: regex }, { projectCode: regex }];
      }

      const [projects, total] = await Promise.all([
        prisma.project.findMany({
          where,
          take,
          orderBy: { createdAt: "desc" },
          include: {
            client: { select: { id: true, clientCode: true, name: true } },
            manager: { select: { id: true, name: true, email: true } },
            order: { select: { id: true, orderNo: true } },
            ...(includeTasks !== false
              ? {
                  tasks: {
                    orderBy: { createdAt: "desc" },
                    include: {
                      assignedTo: { select: { id: true, name: true } },
                    },
                  },
                }
              : {}),
          },
        }),
        prisma.project.count({ where }),
      ]);

      return { total, returned: projects.length, projects };
    },
  }),

  defineMcpTool({
    name: "logistics_list_challans",
    description:
      "List delivery challans (demonstration, project delivery, customer site, repair return, sample, internal transfer, etc.).",
    requiredPermission: "project.read",
    inputSchema: z.object({
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      status: z
        .enum(["DRAFT", "ISSUED", "CANCELLED"])
        .optional()
        .describe("Filter by challan status"),
      purpose: z
        .enum([
          "DEMONSTRATION",
          "PROJECT_DELIVERY",
          "CUSTOMER_SITE",
          "REPAIR_RETURN",
          "SAMPLE",
          "INTERNAL_TRANSFER",
          "WORKSHOP_EQUIPMENT",
          "OTHER",
        ])
        .optional()
        .describe("Filter by challan purpose"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ clientId, status, purpose, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const challans = await listDeliveryChallans({ clientId, status, purpose });
      return {
        total: challans.length,
        returned: Math.min(take, challans.length),
        challans: challans.slice(0, take),
      };
    },
  }),

  defineMcpTool({
    name: "quality_list_certificates",
    description:
      "List training/completion certificates issued to students/clients with verification IDs and status.",
    requiredPermission: "client.read",
    inputSchema: z.object({
      clientId: z.string().optional().describe("Filter by client ObjectId"),
      status: z
        .enum(["DRAFT", "ISSUED", "VOID"])
        .optional()
        .describe("Filter by certificate status"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ clientId, status, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const certificates = await listCertificates({ clientId, status });
      return {
        total: certificates.length,
        returned: Math.min(take, certificates.length),
        certificates: certificates.slice(0, take),
      };
    },
  }),
];
