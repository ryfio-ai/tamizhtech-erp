import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/rbac";
import { generatePayrollMonth, getPayrollForMonth, updatePayrollRow } from "@/lib/hr/staffService";

export const revalidate = 0;

const generateSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/, "monthKey must be YYYY-MM"),
  workingDays: z.coerce.number().min(1).max(31).default(26),
});

const patchPayrollSchema = z.object({
  id: z.string().min(1, "Payroll row ID is required"),
  bonus: z.coerce.number().min(0).optional(),
  otherDeductions: z.coerce.number().min(0).optional(),
  lopDeduction: z.coerce.number().min(0).optional(),
  status: z.enum(["DRAFT", "APPROVED", "PAID"]).optional(),
  paymentMode: z.string().optional(),
  paymentRef: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const monthKey = req.nextUrl.searchParams.get("month") || undefined;
    const data = await getPayrollForMonth(monthKey);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("GET Payroll Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = generateSchema.parse(body);
    const data = await generatePayrollMonth(validated.monthKey, validated.workingDays, auth.context);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("POST Payroll Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = patchPayrollSchema.parse(body);
    const data = await updatePayrollRow(validated.id, validated, auth.context);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("PATCH Payroll Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    const msg = error?.message || "Failed to update payroll";
    const status = msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
