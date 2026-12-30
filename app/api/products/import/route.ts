import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/prisma";
import { getMongoDb } from "@/lib/mongodb";
import { createProductWithStock, ProductClassificationType } from "@/lib/stockService";
import { normalizeProductName } from "@/lib/productUtils";
import {
  INVENTORY_IMPORT_LOG_COLLECTION,
  ensureInventoryMetaIndexes,
  upsertInventoryMeta,
  logInventoryAudit,
} from "@/lib/inventoryMetaService";
import { requireAuth } from "@/lib/rbac";

const ALLOWED_TYPES: ProductClassificationType[] = [
  "RAW_MATERIAL",
  "COMPONENT",
  "FINISHED_PRODUCT",
  "CONSUMABLE",
  "SERVICE",
  "PHYSICAL_PRODUCT",
];

interface ImportRowInput {
  sku?: string;
  name: string;
  category?: string;
  type?: string;
  pricingMode?: string;
  basePrice?: number | string | null;
  taxRate?: number | string;
  initialStock?: number | string;
  minStock?: number | string;
  preferredSupplier?: string;
  description?: string;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("inventory.adjust");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const rawRows: ImportRowInput[] = Array.isArray(body.rows) ? body.rows : [];

    if (rawRows.length === 0) {
      return NextResponse.json(
        { success: false, error: "CSV contains no rows to import" },
        { status: 400 }
      );
    }

    if (rawRows.length > 500) {
      return NextResponse.json(
        { success: false, error: "Maximum 500 rows per CSV import batch" },
        { status: 400 }
      );
    }

    await ensureInventoryMetaIndexes();
    const db = await getMongoDb();

    // Deterministic batch idempotency key so exact re-import NEVER doubles stock
    const canonicalPayload = JSON.stringify(
      rawRows.map((r) => ({
        sku: String(r.sku || "").trim().toUpperCase(),
        name: normalizeProductName(String(r.name || "")),
        type: String(r.type || "COMPONENT").trim().toUpperCase(),
        initialStock: Number(r.initialStock) || 0,
        minStock: Number(r.minStock) || 5,
        basePrice: r.basePrice ?? "",
      }))
    );
    const importKey =
      String(body.importKey || "").trim() ||
      crypto.createHash("sha256").update(canonicalPayload).digest("hex");

    const existingBatch = await db
      .collection(INVENTORY_IMPORT_LOG_COLLECTION)
      .findOne({ importKey });

    if (existingBatch) {
      return NextResponse.json({
        success: true,
        alreadyImported: true,
        message:
          "This CSV batch was already imported earlier. No duplicate products or extra stock entries were created.",
        data: {
          importKey,
          createdCount: 0,
          skippedCount: rawRows.length,
          errorCount: 0,
          results: rawRows.map((r, idx) => ({
            row: idx + 1,
            name: r.name || "(unnamed)",
            status: "SKIPPED_DUPLICATE_BATCH",
            message: "Batch already imported previously",
          })),
        },
      });
    }

    // Load vendors once for preferredSupplier name resolution
    const vendors = await prisma.vendor.findMany({
      select: { id: true, name: true },
    });
    const vendorByName = new Map(vendors.map((v) => [v.name.trim().toLowerCase(), v]));

    let createdCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    const results: Array<{
      row: number;
      sku?: string;
      name: string;
      status: "CREATED" | "SKIPPED_EXISTING" | "ERROR";
      message: string;
    }> = [];

    for (let i = 0; i < rawRows.length; i++) {
      const row = rawRows[i];
      const name = String(row.name || "").trim();
      if (name.length < 2) {
        errorCount++;
        results.push({
          row: i + 1,
          name: name || "(empty)",
          status: "ERROR",
          message: "Product name is required (min 2 characters)",
        });
        continue;
      }

      const rawType = String(row.type || "COMPONENT").trim().toUpperCase();
      const productType: ProductClassificationType = ALLOWED_TYPES.includes(
        rawType as ProductClassificationType
      )
        ? (rawType as ProductClassificationType)
        : "COMPONENT";

      const skuInput = String(row.sku || "").trim();
      const normName = normalizeProductName(name);

      // Per-row idempotency check: existing SKU OR normalizedName + type
      const existing = await prisma.product.findFirst({
        where: skuInput
          ? {
              OR: [
                { sku: skuInput },
                { normalizedName: normName, type: productType },
              ],
            }
          : {
              normalizedName: normName,
              type: productType,
            },
      });

      if (existing) {
        skippedCount++;
        results.push({
          row: i + 1,
          sku: existing.sku,
          name: existing.name,
          status: "SKIPPED_EXISTING",
          message: `Existing item matched (${existing.sku}); stock left unchanged to prevent double counting.`,
        });
        continue;
      }

      const isReqBased =
        String(row.pricingMode || "").toUpperCase() === "REQUIREMENT_BASED" ||
        row.basePrice === null ||
        row.basePrice === undefined ||
        row.basePrice === "";

      const parsedPrice = isReqBased ? null : Math.max(0, Number(row.basePrice) || 0);
      const parsedMinStock = Math.max(0, Math.round(Number(row.minStock ?? 5) || 0));
      const parsedInitialStock =
        productType === "SERVICE"
          ? 0
          : Math.max(0, Math.round(Number(row.initialStock ?? 0) || 0));

      const created = await createProductWithStock(
        {
          name,
          category: String(row.category || "General").trim() || "General",
          type: productType,
          pricingMode: isReqBased ? "REQUIREMENT_BASED" : "FIXED",
          basePrice: parsedPrice,
          taxRate: Number(row.taxRate) || 18,
          initialStock: parsedInitialStock,
          minStock: parsedMinStock,
          description: row.description ? String(row.description).trim() : undefined,
        },
        auth.context.userId
      );

      if (row.preferredSupplier) {
        const matchedVendor = vendorByName.get(String(row.preferredSupplier).trim().toLowerCase());
        if (matchedVendor) {
          await upsertInventoryMeta(
            created.id,
            { preferredSupplierId: matchedVendor.id },
            auth.context.userId
          );
        }
      }

      createdCount++;
      results.push({
        row: i + 1,
        sku: created.sku,
        name: created.name,
        status: "CREATED",
        message: `Imported (${created.sku}) with stock ${created.stockQuantity}`,
      });
    }

    await db.collection(INVENTORY_IMPORT_LOG_COLLECTION).insertOne({
      importKey,
      createdCount,
      skippedCount,
      errorCount,
      totalRows: rawRows.length,
      importedById: auth.context.userId || null,
      createdAt: new Date(),
    });

    await logInventoryAudit({
      userId: auth.context.userId,
      action: "INVENTORY_CSV_IMPORT",
      entityId: importKey,
      newData: { createdCount, skippedCount, errorCount, totalRows: rawRows.length },
    });

    return NextResponse.json(
      {
        success: true,
        alreadyImported: false,
        data: {
          importKey,
          createdCount,
          skippedCount,
          errorCount,
          results,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Inventory CSV Import Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to import inventory CSV" },
      { status: 500 }
    );
  }
}
