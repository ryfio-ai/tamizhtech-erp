import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { requireAuth } from "@/lib/rbac";
import {
  canWriteFixedExpenses,
  updateFixedExpenseTemplate,
  FIXED_EXPENSE_TEMPLATE_COLLECTION,
  FIXED_EXPENSE_DUE_COLLECTION,
  logFixedExpenseAudit,
} from "@/lib/fixedExpenseService";

export const revalidate = 0;

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can edit fixed expenses" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const updated = await updateFixedExpenseTemplate(params.id, body, auth.context.userId);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error("PATCH /api/finance/fixed-expenses/[id] Error:", error);
    const status = error.message?.includes("not found") ? 404 : 400;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can delete fixed expenses" },
        { status: 403 }
      );
    }

    if (!ObjectId.isValid(params.id)) {
      return NextResponse.json({ success: false, error: "Invalid ID" }, { status: 400 });
    }

    const db = await getMongoDb();
    const oid = new ObjectId(params.id);
    const existing = await db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).findOne({ _id: oid });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Schedule not found" }, { status: 404 });
    }

    const paidCount = await db
      .collection(FIXED_EXPENSE_DUE_COLLECTION)
      .countDocuments({ templateId: params.id, status: "PAID" });

    if (paidCount > 0) {
      // Preserve paid history safely: pause schedule & clean only unpaid pending future dues
      await db
        .collection(FIXED_EXPENSE_TEMPLATE_COLLECTION)
        .updateOne({ _id: oid }, { $set: { status: "PAUSED", updatedAt: new Date() } });
      await db
        .collection(FIXED_EXPENSE_DUE_COLLECTION)
        .deleteMany({ templateId: params.id, status: { $ne: "PAID" } });

      await logFixedExpenseAudit({
        userId: auth.context.userId,
        action: "FIXED_EXPENSE_PAUSED_ON_DELETE",
        entityId: params.id,
        newData: { paidCount, reason: "Schedule has historical paid expenses; paused cleanly" },
      });

      return NextResponse.json({
        success: true,
        pausedOnly: true,
        message: "Schedule has paid expenses and was paused (historical Expense & P&L rows preserved).",
      });
    }

    await db.collection(FIXED_EXPENSE_DUE_COLLECTION).deleteMany({ templateId: params.id });
    await db.collection(FIXED_EXPENSE_TEMPLATE_COLLECTION).deleteOne({ _id: oid });

    await logFixedExpenseAudit({
      userId: auth.context.userId,
      action: "FIXED_EXPENSE_DELETED",
      entityId: params.id,
      oldData: { name: existing.name, category: existing.category },
    });

    return NextResponse.json({ success: true, message: "Fixed expense schedule deleted" });
  } catch (error: any) {
    console.error("DELETE /api/finance/fixed-expenses/[id] Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
