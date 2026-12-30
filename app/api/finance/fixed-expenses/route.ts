import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import {
  canWriteFixedExpenses,
  createFixedExpenseTemplate,
  getFixedExpensesDashboardData,
} from "@/lib/fixedExpenseService";

export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("reports.read");
    if (!auth.success) return auth.response;

    const data = await getFixedExpensesDashboardData();
    return NextResponse.json({
      success: true,
      data: {
        ...data,
        canEdit: canWriteFixedExpenses(auth.context.role),
      },
    });
  } catch (error: any) {
    console.error("GET /api/finance/fixed-expenses Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load fixed expenses" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can add fixed expenses" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const created = await createFixedExpenseTemplate({
      name: body.name,
      category: body.category,
      payee: body.payee,
      amountMode: body.amountMode,
      expectedAmount: Number(body.expectedAmount),
      currency: body.currency,
      expectedForeignAmount:
        body.expectedForeignAmount !== undefined && body.expectedForeignAmount !== ""
          ? Number(body.expectedForeignAmount)
          : null,
      gstAmount: Number(body.gstAmount) || 0,
      frequency: body.frequency,
      dueDay: Number(body.dueDay),
      startDate: body.startDate,
      endDate: body.endDate || null,
      notes: body.notes || null,
      accountNo: body.accountNo || null,
      paymentMethod: body.paymentMethod,
      coaAccountCode: body.coaAccountCode || null,
      billAttachment: body.billAttachment || null,
      status: body.status,
      userId: auth.context.userId,
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/finance/fixed-expenses Error:", error);
    const status = error.message?.includes("required") || error.message?.includes("Invalid") ? 400 : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
