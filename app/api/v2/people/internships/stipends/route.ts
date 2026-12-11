import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { logPeopleAudit, requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { generateMonthlyStipendSheet } from "@/lib/people/internshipService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const monthKey =
      searchParams.get("monthKey") || new Date().toISOString().slice(0, 7);
    const workingDays = parseInt(searchParams.get("workingDays") || "26", 10);
    const exportFormat = searchParams.get("export");

    const sheet = await generateMonthlyStipendSheet(
      { monthKey, workingDays: Number.isNaN(workingDays) ? 26 : workingDays },
      auth.context.userId
    );

    if (exportFormat === "xlsx" || exportFormat === "csv") {
      const exportAuth = await requirePeopleAccess(PEOPLE_ACTIONS.EXPORT);
      if (!exportAuth.success) return exportAuth.response;

      const exportRows = sheet.exportRows.map((r) => ({
        "Application No": r.applicationNo,
        "Person ID": r.personNo,
        Name: r.name,
        Program: r.programTitle,
        "Paid?": r.isPaid ? "YES" : "UNPAID",
        "Monthly Stipend (INR)": r.monthlyStipendRupees,
        "Working Days": r.workingDays,
        "Payable Days": r.payableDays,
        "Payable Amount (INR)": r.payableAmountRupees,
        "Account Holder": r.bankHolderName,
        "Bank Name": r.bankName,
        "Account Number": r.accountNumber,
        "IFSC Code": r.ifscCode,
        "UPI ID": r.upiId,
      }));

      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Stipend ${monthKey}`);

      await logPeopleAudit({
        userId: auth.context.userId,
        action: "INTERN_STIPEND_EXPORT",
        entityId: monthKey,
        newData: {
          exportedBy: auth.context.email || auth.context.userId,
          exportedAt: new Date().toISOString(),
          monthKey,
          rowCount: exportRows.length,
          format: exportFormat,
        },
        ipAddress: extractPublicClientIp(req),
      });

      if (exportFormat === "csv") {
        const csv = XLSX.utils.sheet_to_csv(ws);
        return new NextResponse(csv, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="stipend-sheet-${monthKey}.csv"`,
          },
        });
      }

      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
      return new NextResponse(buf, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="stipend-sheet-${monthKey}.xlsx"`,
        },
      });
    }

    // Never expose full exportRows in JSON response
    const { exportRows: _omit, ...screenSheet } = sheet;
    return NextResponse.json({ success: true, sheet: screenSheet });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to generate stipend sheet" },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const sheet = await generateMonthlyStipendSheet(
      { monthKey: body?.monthKey, workingDays: body?.workingDays },
      auth.context.userId
    );
    const { exportRows: _omit, ...screenSheet } = sheet;
    return NextResponse.json({ success: true, sheet: screenSheet });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to generate stipend sheet" },
      { status: 400 }
    );
  }
}
