import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/rbac";
import { bulkSaveAttendance, getAttendanceRegister } from "@/lib/hr/staffService";

export const revalidate = 0;

const bulkAttendanceSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateKey must be YYYY-MM-DD"),
  entries: z
    .array(
      z.object({
        employeeObjectId: z.string().min(1),
        status: z.enum(["PRESENT", "HALF_DAY", "WFH", "ABSENT", "ON_LEAVE", "HOLIDAY"]),
        checkIn: z.string().optional(),
        checkOut: z.string().optional(),
        notes: z.string().optional(),
      })
    )
    .min(1, "At least one attendance entry is required"),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const dateKey = req.nextUrl.searchParams.get("date") || undefined;
    const monthKey = req.nextUrl.searchParams.get("month") || undefined;
    const data = await getAttendanceRegister({ dateKey, monthKey });
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("GET Attendance Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = bulkAttendanceSchema.parse(body);

    const res = await bulkSaveAttendance(validated.dateKey, validated.entries, auth.context);
    return NextResponse.json({ success: true, data: res });
  } catch (error: any) {
    console.error("POST Attendance Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
