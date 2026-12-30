import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import {
  addFixedExpenseCategory,
  canWriteFixedExpenses,
  listFixedExpenseCategories,
} from "@/lib/fixedExpenseService";

export const revalidate = 0;

export async function GET() {
  try {
    const auth = await requireAuth("reports.read");
    if (!auth.success) return auth.response;
    const categories = await listFixedExpenseCategories();
    return NextResponse.json({ success: true, data: categories });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can add categories" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const created = await addFixedExpenseCategory(String(body.label || ""), auth.context.userId);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
