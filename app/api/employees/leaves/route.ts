import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/rbac";
import { createLeaveRequest, listLeaveRequests, reviewLeaveRequest } from "@/lib/hr/staffService";

export const revalidate = 0;

const createLeaveSchema = z.object({
  employeeObjectId: z.string().min(1, "Employee is required"),
  leaveType: z.enum(["CASUAL", "SICK", "EARNED", "UNPAID", "COMP_OFF"]).default("CASUAL"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be YYYY-MM-DD"),
  reason: z.string().optional(),
});

const reviewLeaveSchema = z.object({
  id: z.string().min(1, "Leave request ID is required"),
  status: z.enum(["APPROVED", "REJECTED"]),
  reviewNote: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const status = req.nextUrl.searchParams.get("status") || "ALL";
    const items = await listLeaveRequests(status);
    return NextResponse.json({ success: true, data: items });
  } catch (error: any) {
    console.error("GET Leaves Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = createLeaveSchema.parse(body);
    const created = await createLeaveRequest(validated, auth.context);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    console.error("POST Leave Error:", error);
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
    const validated = reviewLeaveSchema.parse(body);
    const updated = await reviewLeaveRequest(validated.id, validated.status, validated.reviewNote, auth.context);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error("PATCH Leave Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    const msg = error?.message || "Failed to update leave request";
    const status = msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
