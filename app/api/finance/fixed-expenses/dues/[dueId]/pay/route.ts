import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import { canWriteFixedExpenses, markFixedExpenseDuePaid } from "@/lib/fixedExpenseService";

export const revalidate = 0;

export async function POST(
  req: NextRequest,
  { params }: { params: { dueId: string } }
) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can mark fixed expenses paid" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const res = await markFixedExpenseDuePaid(
      params.dueId,
      {
        actualInrAmount: Number(body.actualInrAmount),
        foreignAmount:
          body.foreignAmount !== undefined && body.foreignAmount !== ""
            ? Number(body.foreignAmount)
            : null,
        gstAmount: Number(body.gstAmount) || 0,
        paidDate: body.paidDate,
        paymentMethod: body.paymentMethod,
        paymentReference: body.paymentReference || null,
        notes: body.notes || null,
        paidAttachment: body.paidAttachment || null,
      },
      auth.context.userId
    );

    return NextResponse.json({ success: true, data: res });
  } catch (error: any) {
    console.error("POST /api/finance/fixed-expenses/dues/[dueId]/pay Error:", error);
    const status =
      error.message?.includes("already marked paid") ||
      error.message?.includes("Duplicate payment") ||
      error.message?.includes("must be greater") ||
      error.message?.includes("Valid paid date")
        ? 400
        : error.message?.includes("not found")
        ? 404
        : 500;
    return NextResponse.json({ success: false, error: error.message }, { status });
  }
}
