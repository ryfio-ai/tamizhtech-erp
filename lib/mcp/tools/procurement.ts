import { z } from "zod";
import { getMongoDb } from "@/lib/mongodb";
import {
  getProcurementDashboardMetrics,
  listProcurementRequests,
  listPurchaseOrders,
  listSuppliers,
  GRN_COLLECTION,
  PURCHASE_RETURN_COLLECTION,
  SUPPLIER_BILL_COLLECTION,
  SUPPLIER_PAYMENT_COLLECTION,
} from "@/lib/procurementService";
import { clampLimit, defineMcpTool, McpToolDefinition } from "@/lib/mcp/types";

export const procurementTools: McpToolDefinition<any>[] = [
  defineMcpTool({
    name: "procurement_dashboard",
    description:
      "Get procurement overview metrics (pending requests, open purchase orders, unpaid supplier bills, recent GRNs).",
    requiredPermission: "procurement.read",
    inputSchema: z.object({}),
    handler: async () => {
      const metrics = await getProcurementDashboardMetrics();
      return { metrics };
    },
  }),

  defineMcpTool({
    name: "procurement_list_suppliers",
    description:
      "List or search suppliers/vendors with contact, GSTIN, payment terms, and PO counts.",
    requiredPermission: "procurement.read",
    inputSchema: z.object({
      search: z.string().optional().describe("Search by vendor name, code, email, or GSTIN"),
      status: z.string().optional().describe("Filter by status (ACTIVE, INACTIVE, BLOCKED, ALL)"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ search, status, limit }) => {
      const take = clampLimit(limit, 25, 100);
      return await listSuppliers({ search, status, limit: take, skip: 0 });
    },
  }),

  defineMcpTool({
    name: "procurement_list_purchase_orders",
    description:
      "List or search Purchase Orders and/or Procurement Requests.",
    requiredPermission: "procurement.read",
    inputSchema: z.object({
      search: z.string().optional().describe("Search by PO number or vendor name"),
      status: z.string().optional().describe("Filter by PO status (DRAFT, CONFIRMED, RECEIVED, CANCELLED, ALL)"),
      supplierId: z.string().optional().describe("Filter by vendor ObjectId"),
      includeRequests: z
        .boolean()
        .optional()
        .describe("If true, also include ProcurementRequests"),
      limit: z.number().int().optional().describe("Max POs (default 25, max 100)"),
    }),
    handler: async ({ search, status, supplierId, includeRequests, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const [poResult, requests] = await Promise.all([
        listPurchaseOrders({ search, status, supplierId, limit: take, skip: 0 }),
        includeRequests ? listProcurementRequests() : Promise.resolve(undefined),
      ]);

      return {
        purchaseOrders: poResult,
        ...(requests ? { procurementRequests: requests.slice(0, take) } : {}),
      };
    },
  }),

  defineMcpTool({
    name: "procurement_list_grns_bills_payments",
    description:
      "Read Goods Receipts (GRNs), Supplier Bills, Supplier Payments, or Purchase Returns.",
    requiredPermission: "procurement.read",
    inputSchema: z.object({
      recordType: z
        .enum(["GRN", "SUPPLIER_BILL", "SUPPLIER_PAYMENT", "PURCHASE_RETURN"])
        .describe("Which procurement downstream collection to query"),
      supplierId: z.string().optional().describe("Filter by supplier/vendor ObjectId"),
      purchaseOrderId: z.string().optional().describe("Filter by PurchaseOrder ObjectId (for GRN/SUPPLIER_BILL)"),
      status: z.string().optional().describe("Optional status filter"),
      limit: z.number().int().optional().describe("Max records (default 25, max 100)"),
    }),
    handler: async ({ recordType, supplierId, purchaseOrderId, status, limit }) => {
      const take = clampLimit(limit, 25, 100);
      const db = await getMongoDb();
      const query: any = {};
      if (supplierId) query.supplierId = supplierId;
      if (purchaseOrderId) query.purchaseOrderId = purchaseOrderId;
      if (status) query.status = status;

      const collectionMap = {
        GRN: { name: GRN_COLLECTION, sortField: "receivedAt" },
        SUPPLIER_BILL: { name: SUPPLIER_BILL_COLLECTION, sortField: "billDate" },
        SUPPLIER_PAYMENT: { name: SUPPLIER_PAYMENT_COLLECTION, sortField: "paymentDate" },
        PURCHASE_RETURN: { name: PURCHASE_RETURN_COLLECTION, sortField: "createdAt" },
      } as const;

      const cfg = collectionMap[recordType];
      const docs = await db
        .collection(cfg.name)
        .find(query)
        .sort({ [cfg.sortField]: -1 })
        .limit(take)
        .toArray();

      return {
        recordType,
        returned: docs.length,
        records: docs.map((d) => ({ ...d, id: d._id.toString(), _id: undefined })),
      };
    },
  }),
];
