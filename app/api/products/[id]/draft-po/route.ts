import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { createPurchaseOrder } from "@/lib/procurementService";
import {
  getInventoryMetaMap,
  getReservedQuantityMap,
  getProductRollingWACPaise,
  isPhysicalProductType,
  logInventoryAudit,
} from "@/lib/inventoryMetaService";
import { fromPaise } from "@/lib/money";
import { requireAuth } from "@/lib/rbac";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("inventory.adjust");
    if (!auth.success) return auth.response;

    const product = await prisma.product.findUnique({
      where: { id: params.id },
    });

    if (!product) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    if (!isPhysicalProductType(product.type)) {
      return NextResponse.json(
        { success: false, error: "Draft PO can only be created for physical inventory items" },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const [metaMap, reservedMap, wacPaise] = await Promise.all([
      getInventoryMetaMap([product.id]),
      getReservedQuantityMap(),
      getProductRollingWACPaise(product.id),
    ]);

    const meta = metaMap.get(product.id);
    const supplierId = String(body.supplierId || meta?.preferredSupplierId || "").trim();
    if (!supplierId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No preferred supplier configured for this item. Please set a preferred supplier or pick one.",
        },
        { status: 400 }
      );
    }

    const onHand = Number(product.stockQuantity || 0);
    const reserved = reservedMap.get(product.id) || 0;
    const available = Math.max(0, onHand - reserved);
    const suggestedQty = Math.max(1, (product.minStock || 5) * 2 - available);
    const quantity = Math.max(
      1,
      Math.round(Number(body.quantity || meta?.reorderQuantity || suggestedQty) || 1)
    );

    const fallbackCost = fromPaise(wacPaise) || Number(product.basePrice || 0) || 0;
    const unitCost =
      body.unitCost !== undefined && body.unitCost !== null && body.unitCost !== ""
        ? Math.max(0, Number(body.unitCost) || 0)
        : fallbackCost;

    // Creates status = "DRAFT" ONLY — never sends email or alters stock
    const po = await createPurchaseOrder({
      supplierId,
      items: [
        {
          productId: product.id,
          description: `${product.name} (${product.sku})`,
          quantity,
          unitCost,
          taxRate: Number(product.taxRate) || 18,
          notes: body.notes?.trim() || `Reorder triggered from Inventory (Available: ${available}, Min: ${product.minStock})`,
        },
      ],
      notes:
        body.notes?.trim() ||
        `Draft reorder PO generated for ${product.sku} (${product.name}). Review before sending to supplier.`,
      userId: auth.context.userId || "",
      idempotencyKey: body.idempotencyKey || undefined,
    });

    await logInventoryAudit({
      userId: auth.context.userId,
      action: "DRAFT_PO_CREATED",
      entityId: product.id,
      newData: {
        purchaseOrderId: po?.id,
        poNo: po?.poNo,
        supplierId,
        quantity,
        unitCost,
        status: "DRAFT",
      },
    });

    return NextResponse.json({ success: true, data: po }, { status: 201 });
  } catch (error: any) {
    console.error("POST Draft PO Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create draft purchase order" },
      { status: 500 }
    );
  }
}
