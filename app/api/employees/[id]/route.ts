import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/rbac";
import { employeeUpdateSchema } from "@/lib/validations";
import { deleteStaffMember, getStaffMemberById, updateStaffMember } from "@/lib/hr/staffService";

export const revalidate = 0;

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const revealBank =
      req.nextUrl.searchParams.get("reveal") === "1" &&
      auth.context.role === "SUPER_ADMIN";

    const detail = await getStaffMemberById(params.id, { revealBank });
    if (!detail) {
      return NextResponse.json({ success: false, error: "Staff member not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: detail });
  } catch (error: any) {
    console.error("GET Employee Detail Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = employeeUpdateSchema.parse(body);

    const updated = await updateStaffMember(params.id, validated, auth.context);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error("PATCH Employee Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    const msg = error?.message || "Failed to update staff member";
    const status = msg.includes("not found") ? 404 : msg.includes("Invalid") ? 400 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const deleted = await deleteStaffMember(params.id, auth.context);
    return NextResponse.json({ success: true, data: deleted });
  } catch (error: any) {
    console.error("DELETE Employee Error:", error);
    const msg = error?.message || "Failed to delete staff member";
    const status = msg.includes("not found") ? 404 : msg.includes("Invalid") || msg.includes("Cannot delete") ? 400 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
