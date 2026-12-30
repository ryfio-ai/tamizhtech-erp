import { NextRequest, NextResponse } from "next/server";
import { getMongoDb } from "@/lib/mongodb";
import { requireAuth } from "@/lib/rbac";
import {
  canWriteFixedExpenses,
  createFixedExpenseTemplate,
  FIXED_EXPENSE_TEMPLATE_COLLECTION,
  logFixedExpenseAudit,
} from "@/lib/fixedExpenseService";
import { getISTTodayString } from "@/lib/time";

export const revalidate = 0;

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can import fixed expenses" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: "No rows provided in Excel sheet" }, { status: 400 });
    }
    if (rows.length > 300) {
      return NextResponse.json({ success: false, error: "Maximum 300 rows per Excel import" }, { status: 400 });
    }

    const db = await getMongoDb();
    const existing = await db
      .collection(FIXED_EXPENSE_TEMPLATE_COLLECTION)
      .find({}, { projection: { name: 1, payee: 1, frequency: 1 } })
      .toArray();
    const existingKeys = new Set(
      existing.map((e: any) =>
        `${String(e.name || "").trim().toLowerCase()}__${String(e.payee || "").trim().toLowerCase()}__${String(e.frequency || "MONTHLY").toUpperCase()}`
      )
    );

    let createdCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const row of rows) {
      const name = String(row.name || row.Name || "").trim();
      const payee = String(row.payee || row.Payee || "").trim();
      const frequency = String(row.frequency || row.Frequency || "MONTHLY").trim().toUpperCase();
      if (name.length < 2 || payee.length < 2) {
        errorCount++;
        continue;
      }

      const key = `${name.toLowerCase()}__${payee.toLowerCase()}__${frequency}`;
      if (existingKeys.has(key)) {
        skippedCount++;
        continue;
      }

      try {
        await createFixedExpenseTemplate({
          name,
          category: String(row.category || row.Category || "OTHER").trim(),
          payee,
          amountMode:
            String(row.amountMode || row.AmountMode || "FIXED").toUpperCase() === "ESTIMATED"
              ? "ESTIMATED"
              : "FIXED",
          expectedAmount: Number(row.expectedAmount || row.Amount || row.amount || 0),
          currency: String(row.currency || row.Currency || "INR").trim().toUpperCase(),
          expectedForeignAmount:
            row.expectedForeignAmount !== undefined && row.expectedForeignAmount !== ""
              ? Number(row.expectedForeignAmount)
              : null,
          gstAmount: Number(row.gstAmount || row.GST || 0) || 0,
          frequency:
            frequency === "QUARTERLY" || frequency === "YEARLY" ? frequency : "MONTHLY",
          dueDay: Number(row.dueDay || row.DueDay || 1) || 1,
          startDate: String(row.startDate || row.StartDate || getISTTodayString()),
          endDate: row.endDate || row.EndDate || null,
          accountNo: row.accountNo || row.AccountNo || null,
          paymentMethod: String(row.paymentMethod || row.PaymentMethod || "BANK_TRANSFER").toUpperCase(),
          notes: row.notes || row.Notes || null,
          status:
            String(row.status || "ACTIVE").toUpperCase() === "PAUSED" ? "PAUSED" : "ACTIVE",
          userId: auth.context.userId,
        });
        existingKeys.add(key);
        createdCount++;
      } catch {
        errorCount++;
      }
    }

    await logFixedExpenseAudit({
      userId: auth.context.userId,
      action: "FIXED_EXPENSE_EXCEL_IMPORTED",
      entityId: `batch_${Date.now()}`,
      newData: { createdCount, skippedCount, errorCount, totalRows: rows.length },
    });

    return NextResponse.json(
      { success: true, data: { createdCount, skippedCount, errorCount } },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
