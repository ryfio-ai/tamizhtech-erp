import { z } from "zod";
import prisma from "@/lib/prisma";
import { fromPaise } from "@/lib/money";
import { calculateBOMRequirements, listBOMs } from "@/lib/bomService";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const inventoryMfgTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "inventory_list_products",
    description:
      "List or search inventory products, raw materials, components, finished goods, and services with stock levels, minStock alerts, and pricing.",
    requiredPermission: "inventory.read",
    inputSchema: z.object({
      search: z.string().optional().describe("Search by product name, SKU, or category"),
      type: z
        .string()
        .optional()
        .describe("Filter by type (RAW_MATERIAL, COMPONENT, FINISHED_PRODUCT, CONSUMABLE, SERVICE, PHYSICAL_PRODUCT)"),
      lowStockOnly: z
        .boolean()
        .optional()
        .describe("If true, only return non-service products where stockQuantity <= minStock"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ search, type, lowStockOnly, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (type) where.type = type;
      if (search?.trim()) {
        const regex = { contains: search.trim(), mode: "insensitive" as const };
        where.OR = [{ name: regex }, { sku: regex }, { category: regex }];
      }

      const products = await prisma.product.findMany({
        where,
        orderBy: { name: "asc" },
        ...(lowStockOnly ? {} : { take }),
        select: {
          id: true,
          sku: true,
          name: true,
          category: true,
          type: true,
          status: true,
          isSaleable: true,
          pricingMode: true,
          basePrice: true,
          taxRate: true,
          stockQuantity: true,
          minStock: true,
          quantityScale: true,
        },
      });

      const filtered = lowStockOnly
        ? products
            .filter((p) => p.type !== "SERVICE" && p.stockQuantity <= p.minStock)
            .slice(0, take)
        : products;

      return {
        returned: filtered.length,
        products: filtered,
      };
    },
  }),

  defineMcpTool({
    name: "inventory_stock_ledger_and_sourcing",
    description:
      "Inspect stock ledger movements (OPENING, PURCHASE, PRODUCTION, SALE, ADJUSTMENT, etc.) and inventory sourcing batches with costs in INR.",
    requiredPermission: "inventory.read",
    inputSchema: z.object({
      productId: z.string().optional().describe("Filter by product ObjectId"),
      movementType: z.string().optional().describe("Filter StockLedgerEntry by type (e.g. SALE, PURCHASE, PRODUCTION)"),
      includeSourcing: z
        .boolean()
        .optional()
        .describe("If true, also include recent InventorySourcing records"),
      limit: z.number().int().optional().describe("Max records per list (default 25, max 100)"),
    }),
    handler: async ({ productId, movementType, includeSourcing, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const ledgerWhere: any = {};
      if (productId) ledgerWhere.productId = productId;
      if (movementType) ledgerWhere.type = movementType;

      const [entries, sourcings] = await Promise.all([
        prisma.stockLedgerEntry.findMany({
          where: ledgerWhere,
          take,
          orderBy: { createdAt: "desc" },
          include: {
            product: { select: { id: true, sku: true, name: true } },
          },
        }),
        includeSourcing
          ? prisma.inventorySourcing.findMany({
              where: productId ? { productId } : {},
              take,
              orderBy: { purchaseDate: "desc" },
              include: {
                product: { select: { id: true, sku: true, name: true } },
              },
            })
          : Promise.resolve([]),
      ]);

      return {
        ledgerEntries: entries.map((e) => ({
          id: e.id,
          product: e.product,
          type: e.type,
          quantitySigned: e.quantitySigned,
          unitCostRupees: fromPaise(e.unitCostPaise ?? e.unitCost ?? 0),
          costAmountRupees: fromPaise(e.costAmountPaise ?? e.costAmount ?? 0),
          referenceType: e.referenceType,
          referenceId: e.referenceId,
          location: e.location,
          notes: e.notes,
          effectiveAt: (e.effectiveAt || e.createdAt).toISOString(),
        })),
        ...(includeSourcing
          ? {
              sourcings: sourcings.map((s) => ({
                id: s.id,
                sourcingNo: s.sourcingNo,
                product: s.product,
                quantity: s.quantity,
                sourceType: s.sourceType,
                vendorName: s.vendorName,
                unitCostRupees: fromPaise(s.unitCostPaise ?? s.unitCost),
                totalCostRupees: fromPaise(s.totalCostPaise ?? s.totalCost),
                paidRupees: fromPaise(s.paidAmountPaise ?? s.paidAmount),
                paymentStatus: s.paymentStatus,
                status: s.status,
                purchaseDate: s.purchaseDate.toISOString(),
              })),
            }
          : {}),
      };
    },
  }),

  defineMcpTool({
    name: "mfg_list_boms",
    description:
      "List Bills of Materials (BOMs) and optionally calculate component requirements, shortages, and estimated material cost for a target build quantity.",
    requiredPermission: "inventory.read",
    inputSchema: z.object({
      parentProductId: z.string().optional().describe("Filter BOMs by finished/parent product ObjectId"),
      status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional().describe("Filter by BOM status"),
      bomIdForCalculation: z
        .string()
        .optional()
        .describe("Optional BOM id to run component requirement & shortage calculation"),
      buildQuantity: z
        .number()
        .positive()
        .optional()
        .describe("Target units to build when bomIdForCalculation is provided (default 1)"),
    }),
    handler: async ({ parentProductId, status, bomIdForCalculation, buildQuantity }) => {
      if (bomIdForCalculation) {
        const calc = await calculateBOMRequirements(
          bomIdForCalculation,
          buildQuantity ?? 1
        );
        return {
          requirementCalculation: {
            ...calc,
            estimatedMaterialCostRupees: fromPaise(calc.estimatedMaterialCostPaise),
            components: calc.components.map((c) => ({
              ...c,
              unitCostRupees: fromPaise(c.unitCostPaise),
              totalCostRupees: fromPaise(c.totalCostPaise),
            })),
          },
        };
      }

      const boms = await listBOMs({ parentProductId, status });
      return { count: boms.length, boms };
    },
  }),

  defineMcpTool({
    name: "mfg_list_production",
    description:
      "List manufacturing production batch records with produced quantities, consumed components, and material/direct/unit production costs in INR.",
    requiredPermission: "production.read",
    inputSchema: z.object({
      finishedProductId: z.string().optional().describe("Filter by finished product ObjectId"),
      status: z.enum(["COMPLETED", "CANCELLED"]).optional().describe("Filter by production status"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ finishedProductId, status, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const where: any = {};
      if (finishedProductId) where.finishedProductId = finishedProductId;
      if (status) where.status = status;

      const [records, total] = await Promise.all([
        prisma.productionRecord.findMany({
          where,
          take,
          orderBy: { productionDate: "desc" },
          include: {
            finishedProduct: { select: { id: true, sku: true, name: true } },
            items: {
              include: {
                inputProduct: { select: { id: true, sku: true, name: true } },
              },
            },
          },
        }),
        prisma.productionRecord.count({ where }),
      ]);

      return {
        total,
        returned: records.length,
        records: records.map((r) => ({
          id: r.id,
          productionNo: r.productionNo,
          finishedProduct: r.finishedProduct,
          quantityProduced: r.quantityProduced,
          status: r.status,
          productionDate: r.productionDate.toISOString(),
          materialCostRupees: fromPaise(r.materialCostPaise),
          directCostRupees: fromPaise(r.directCostPaise),
          totalProductionCostRupees: fromPaise(r.totalProductionCostPaise),
          unitProductionCostRupees: fromPaise(r.unitProductionCostPaise),
          consumedItems: r.items.map((it) => ({
            inputProduct: it.inputProduct,
            quantityConsumed: it.quantityConsumed,
            unitCostRupees: fromPaise(it.unitCostPaise ?? it.unitCost),
            totalCostRupees: fromPaise(it.totalCostPaise ?? it.totalCost),
          })),
        })),
      };
    },
  }),
];
