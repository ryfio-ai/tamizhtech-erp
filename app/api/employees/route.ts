import { NextRequest, NextResponse } from "next/server";
import { employeeSchema } from "@/lib/validations";
import { requireAuth } from "@/lib/rbac";
import { createStaffMember, listStaffDirectory } from "@/lib/hr/staffService";
import { z } from "zod";

export const revalidate = 0;

export async function GET() {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const directory = await listStaffDirectory();
    return NextResponse.json({
      success: true,
      data: directory.items,
      summary: directory.summary,
      availableJoinedInterns: directory.availableJoinedInterns,
    });
  } catch (error: any) {
    console.error("GET Employees Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = employeeSchema.parse(body);

    const created = await createStaffMember(validated, auth.context);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    console.error("POST Employee Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    const msg = error?.message || "Failed to add staff member";
    const status = msg.includes("already exists") || msg.includes("required") ? 400 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
