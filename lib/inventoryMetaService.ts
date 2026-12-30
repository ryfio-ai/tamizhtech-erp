import { ObjectId } from "mongodb";
import prisma from "@/lib/prisma";
import { getMongoDb } from "@/lib/mongodb";
import { getProductRollingWACPaise, calculateRollingWACPaise } from "@/lib/costService";
import { fromPaise, fromMinorQuantity, roundToPaise, safeMultiplyQuantityByPaise } from "@/lib/money";

export const INVENTORY_META_COLLECTION = "InventoryProductMeta";
export const INVENTORY_IMPORT_LOG_COLLECTION = "InventoryImportLog";
const SALES_ORDER_META_COLLECTION = "SalesOrderMeta";

export const PHYSICAL_PRODUCT_TYPES = [
  "RAW_MATERIAL",
  "COMPONENT",
  "FINISHED_PRODUCT",
  "CONSUMABLE",
  "PHYSICAL_PRODUCT",
] as const;

export function isPhysicalProductType(type?: string | null): boolean {
  if (!type) return false;
  return PHYSICAL_PRODUCT_TYPES.includes(type.toUpperCase() as any);
}

export interface InventoryMetaRecord {
  productId: string;
  preferredSupplierId?: string | null;
  preferredSupplierName?: string | null;
  reorderQuantity?: number | null;
  updatedAt?: Date;
  updatedById?: string | null;
}

let indexesEnsured = false;

export async function ensureInventoryMetaIndexes() {
  if (indexesEnsured) return;
  try {
    const db = await getMongoDb();
    await db
      .collection(INVENTORY_META_COLLECTION)
      .createIndex({ productId: 1 }, { unique: true, name: "productId_unique" });
    await db
      .collection(INVENTORY_IMPORT_LOG_COLLECTION)
      .createIndex({ importKey: 1 }, { unique: true, name: "importKey_unique" });
    indexesEnsured = true;
  } catch (err) {
    console.warn("[InventoryMeta] Index warning:", err);
  }
}

export async function getInventoryMetaMap(
  productIds?: string[]
): Promise<Map<string, InventoryMetaRecord>> {
  await ensureInventoryMetaIndexes();
  const db = await getMongoDb();
  const query =
    productIds && productIds.length > 0 ? { productId: { $in: productIds } } : {};
  const docs = await db.collection(INVENTORY_META_COLLECTION).find(query).toArray();
  const map = new Map<string, InventoryMetaRecord>();
  for (const doc of docs) {
    if (doc.productId) {
      map.set(String(doc.productId), {
        productId: String(doc.productId),
        preferredSupplierId: doc.preferredSupplierId ? String(doc.preferredSupplierId) : null,
        preferredSupplierName: doc.preferredSupplierName ? String(doc.preferredSupplierName) : null,
        reorderQuantity:
          doc.reorderQuantity !== undefined && doc.reorderQuantity !== null
            ? Number(doc.reorderQuantity)
            : null,
        updatedAt: doc.updatedAt,
        updatedById: doc.updatedById ? String(doc.updatedById) : null,
      });
    }
  }
  return map;
}

export async function upsertInventoryMeta(
  productId: string,
  input: {
    preferredSupplierId?: string | null;
    reorderQuantity?: number | null;
  },
  userId?: string
): Promise<InventoryMetaRecord> {
  await ensureInventoryMetaIndexes();
  const db = await getMongoDb();

  let preferredSupplierName: string | null = null;
  const cleanSupplierId = input.preferredSupplierId?.trim() || null;

  if (cleanSupplierId) {
    const supplier = await prisma.vendor.findUnique({
      where: { id: cleanSupplierId },
      select: { id: true, name: true },
    });
    if (!supplier) {
      throw new Error("Preferred supplier not found");
    }
    preferredSupplierName = supplier.name;
  }

  const updateFields: Record<string, any> = {
    productId,
    updatedAt: new Date(),
    updatedById: userId || null,
  };

  if (input.preferredSupplierId !== undefined) {
    updateFields.preferredSupplierId = cleanSupplierId;
    updateFields.preferredSupplierName = preferredSupplierName;
  }
  if (input.reorderQuantity !== undefined) {
    updateFields.reorderQuantity =
      input.reorderQuantity !== null && Number(input.reorderQuantity) > 0
        ? Math.round(Number(input.reorderQuantity))
        : null;
  }

  await db
    .collection(INVENTORY_META_COLLECTION)
    .updateOne({ productId }, { $set: updateFields }, { upsert: true });

  const saved = await db.collection(INVENTORY_META_COLLECTION).findOne({ productId });
  return {
    productId,
    preferredSupplierId: saved?.preferredSupplierId || null,
    preferredSupplierName: saved?.preferredSupplierName || null,
    reorderQuantity: saved?.reorderQuantity ?? null,
    updatedAt: saved?.updatedAt,
    updatedById: saved?.updatedById || null,
  };
}

/**
 * Computes active reserved quantities per productId from active SalesOrders + SalesOrderMeta.reservedQuantityMap.
 * Also counts reserved quantities from SalesOrders with status PENDING/IN_PROGRESS whose items haven't been fulfilled yet if reservedQuantityMap explicitly holds them.
 */
export async function getReservedQuantityMap(): Promise<Map<string, number>> {
  const activeOrders = await prisma.salesOrder.findMany({
    where: {
      status: { in: ["PENDING", "IN_PROGRESS"] },
    },
    select: { id: true },
  });

  const reservedMap = new Map<string, number>();
  if (activeOrders.length === 0) return reservedMap;

  const activeOrderIds = activeOrders.map((o) => o.id);
  const db = await getMongoDb();
  const metas = await db
    .collection(SALES_ORDER_META_COLLECTION)
    .find({ salesOrderId: { $in: activeOrderIds } })
    .toArray();

  for (const meta of metas) {
    const rMap = meta?.reservedQuantityMap;
    if (rMap && typeof rMap === "object") {
      for (const [prodId, qty] of Object.entries(rMap)) {
        const numericQty = Number(qty) || 0;
        if (numericQty > 0) {
          reservedMap.set(prodId, (reservedMap.get(prodId) || 0) + numericQty);
        }
      }
    }
  }

  return reservedMap;
}

/**
 * Batch-computes rolling WAC (paise) for multiple products in a single ledger query.
 */
export async function getBatchRollingWACPaise(
  productIds: string[]
): Promise<Map<string, number>> {
  const wacMap = new Map<string, number>();
  if (productIds.length === 0) return wacMap;

  const entries = await prisma.stockLedgerEntry.findMany({
    where: { productId: { in: productIds } },
    orderBy: { effectiveAt: "asc" },
    select: {
      productId: true,
      quantitySigned: true,
      unitCostPaise: true,
      unitCost: true,
    },
  });

  const runningQtyMap = new Map<string, number>();
  const runningWacMap = new Map<string, number>();

  for (const entry of entries) {
    const pid = entry.productId;
    const prevQty = runningQtyMap.get(pid) || 0;
    const prevWac = runningWacMap.get(pid) || 0;
    const qty = entry.quantitySigned;

    if (qty > 0) {
      const unitCost = entry.unitCostPaise ?? entry.unitCost ?? 0;
      const nextWac = calculateRollingWACPaise(prevQty, prevWac, qty, unitCost);
      runningWacMap.set(pid, nextWac);
      runningQtyMap.set(pid, prevQty + qty);
    } else if (qty < 0) {
      runningQtyMap.set(pid, Math.max(0, prevQty + qty));
    }
  }

  for (const pid of productIds) {
    wacMap.set(pid, roundToPaise(runningWacMap.get(pid) || 0));
  }

  return wacMap;
}

export async function enrichProductsWithInventoryMetrics<
  T extends {
    id: string;
    type: string;
    status: string;
    stockQuantity: number;
    stockQuantityMinor?: number;
    quantityScale?: number;
    minStock: number;
  }
>(products: T[], includeValuation: boolean) {
  const ids = products.map((p) => p.id);
  const physicalIds = products.filter((p) => isPhysicalProductType(p.type)).map((p) => p.id);

  const [metaMap, reservedMap, wacMap] = await Promise.all([
    getInventoryMetaMap(ids),
    getReservedQuantityMap(),
    includeValuation ? getBatchRollingWACPaise(physicalIds) : Promise.resolve(new Map<string, number>()),
  ]);

  return products.map((prod) => {
    const isPhysical = isPhysicalProductType(prod.type);
    const scale = prod.quantityScale || 1;
    const onHand = isPhysical
      ? prod.stockQuantityMinor !== undefined
        ? fromMinorQuantity(prod.stockQuantityMinor, scale)
        : Number(prod.stockQuantity || 0)
      : 0;
    const reserved = isPhysical ? reservedMap.get(prod.id) || 0 : 0;
    const available = isPhysical ? Math.max(0, onHand - reserved) : 0;
    const lowStock = isPhysical && prod.status !== "ARCHIVED" && available <= (prod.minStock ?? 0);
    const meta = metaMap.get(prod.id);

    const wacPaise = isPhysical && includeValuation ? wacMap.get(prod.id) || 0 : 0;
    const valuationPaise =
      isPhysical && includeValuation ? safeMultiplyQuantityByPaise(onHand, wacPaise) : 0;

    return {
      ...prod,
      isPhysical,
      onHand,
      reserved,
      available,
      lowStock,
      preferredSupplierId: meta?.preferredSupplierId || null,
      preferredSupplierName: meta?.preferredSupplierName || null,
      reorderQuantity: meta?.reorderQuantity ?? null,
      ...(includeValuation
        ? {
            rollingWACRupees: isPhysical ? fromPaise(wacPaise) : 0,
            valuationRupees: isPhysical ? fromPaise(valuationPaise) : 0,
          }
        : {}),
    };
  });
}

export async function logInventoryAudit(params: {
  userId?: string;
  action: string;
  entityId: string;
  oldData?: any;
  newData?: any;
}) {
  try {
    const validUserId =
      params.userId && ObjectId.isValid(params.userId) ? params.userId : undefined;
    await (prisma.auditLog.create as any)({
      data: {
        userId: validUserId,
        action: params.action,
        module: "INVENTORY",
        entityId: params.entityId,
        oldData: params.oldData ? JSON.stringify(params.oldData) : undefined,
        newData: params.newData ? JSON.stringify(params.newData) : undefined,
      },
    });
  } catch (err) {
    console.error("[Inventory] AuditLog write error:", err);
  }
}

export { getProductRollingWACPaise };
