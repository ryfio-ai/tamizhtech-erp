import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { normalizeProductName } from "@/lib/productUtils";
import {
  enrichProductsWithInventoryMetrics,
  upsertInventoryMeta,
  logInventoryAudit,
} from "@/lib/inventoryMetaService";
import { requireAuth } from "@/lib/rbac";

// GET /api/products/[id]
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await requireAuth("inventory.read");
    if (!auth.success) return auth.response;

    const product = await prisma.product.findUnique({
      where: { id: params.id },
      include: {
        stockLedgerEntries: {
          orderBy: { createdAt: "desc" },
          take: 20,
          include: { createdBy: { select: { name: true, email: true } } },
        },
      },
    });

    if (!product) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    const [enriched] = await enrichProductsWithInventoryMetrics([product], true);
    return NextResponse.json({ success: true, data: enriched });
  } catch (error: any) {
    console.error("Fetch product error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PATCH /api/products/[id]
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await requireAuth("inventory.adjust");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const existing = await prisma.product.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    const {
      name,
      category,
      type,
      isSaleable,
      taxRate,
      unit,
      description,
      minStock,
      basePrice,
      pricingMode,
      configurationNotes,
      status,
      preferredSupplierId,
      reorderQuantity,
    } = body;

    const dataToUpdate: any = {};

    if (name !== undefined) {
      dataToUpdate.name = name.trim();
      dataToUpdate.normalizedName = normalizeProductName(name.trim());
    }

    if (type !== undefined) {
      dataToUpdate.type = type;
      if (type === "FINISHED_PRODUCT" && isSaleable === undefined) {
        dataToUpdate.isSaleable = true;
      }
    }

    if (isSaleable !== undefined) {
      dataToUpdate.isSaleable = Boolean(isSaleable);
    }

    if (taxRate !== undefined) {
      dataToUpdate.taxRate = Number(taxRate) || 0;
    }

    if (unit !== undefined) {
      dataToUpdate.unit = unit;
    }

    if (category !== undefined) dataToUpdate.category = category;
    if (description !== undefined) dataToUpdate.description = description ? description.trim() : null;
    if (minStock !== undefined) {
      dataToUpdate.minStock = Math.max(0, parseInt(String(minStock), 10) || 0);
    }
    if (configurationNotes !== undefined) dataToUpdate.configurationNotes = configurationNotes ? configurationNotes.trim() : null;
    if (status !== undefined) dataToUpdate.status = status;

    if (pricingMode !== undefined) {
      dataToUpdate.pricingMode = pricingMode;
      if (pricingMode === "REQUIREMENT_BASED") {
        dataToUpdate.basePrice = null;
      } else if (basePrice !== undefined) {
        dataToUpdate.basePrice = parseFloat(basePrice) || 0;
      }
    } else if (basePrice !== undefined) {
      dataToUpdate.basePrice = existing.pricingMode === "REQUIREMENT_BASED" ? null : (parseFloat(basePrice) || 0);
    }

    const updated = await prisma.product.update({
      where: { id: params.id },
      data: dataToUpdate,
    });

    if (preferredSupplierId !== undefined || reorderQuantity !== undefined) {
      await upsertInventoryMeta(
        params.id,
        {
          preferredSupplierId: preferredSupplierId !== undefined ? preferredSupplierId : undefined,
          reorderQuantity: reorderQuantity !== undefined ? Number(reorderQuantity) : undefined,
        },
        auth.context.userId
      );
    }

    await logInventoryAudit({
      userId: auth.context.userId,
      action: "PRODUCT_UPDATED",
      entityId: params.id,
      oldData: {
        name: existing.name,
        minStock: existing.minStock,
        basePrice: existing.basePrice,
        status: existing.status,
      },
      newData: { ...dataToUpdate, preferredSupplierId, reorderQuantity },
    });

    const [enriched] = await enrichProductsWithInventoryMetrics([updated], true);
    return NextResponse.json({ success: true, data: enriched });
  } catch (error: any) {
    console.error("Update product error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// DELETE /api/products/[id] - Safe Archive / Soft Delete
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await requireAuth("inventory.adjust");
    if (!auth.success) return auth.response;

    const product = await prisma.product.findUnique({
      where: { id: params.id },
      include: {
        invoiceItems: { select: { id: true } },
        stockLedgerEntries: { select: { id: true } },
      },
    });

    if (!product) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    const hasInvoices = product.invoiceItems.length > 0;
    const hasLedger = product.stockLedgerEntries.length > 0;

    // If product has accounting or ledger history, soft-archive it to protect integrity
    if (hasInvoices || hasLedger) {
      const archived = await prisma.product.update({
        where: { id: params.id },
        data: { status: "ARCHIVED" },
      });
      await logInventoryAudit({
        userId: auth.context.userId,
        action: "PRODUCT_ARCHIVED",
        entityId: params.id,
        oldData: { status: product.status },
        newData: { status: "ARCHIVED", sku: product.sku },
      });
      return NextResponse.json({
        success: true,
        data: archived,
        message: "Product archived successfully. Historical invoices and ledger entries preserved.",
      });
    }

    // Otherwise, safe to permanently delete
    await prisma.product.delete({ where: { id: params.id } });
    await logInventoryAudit({
      userId: auth.context.userId,
      action: "PRODUCT_DELETED",
      entityId: params.id,
      oldData: { sku: product.sku, name: product.name },
    });
    return NextResponse.json({ success: true, data: null, message: "Product deleted successfully" });
  } catch (error: any) {
    console.error("Delete product error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
