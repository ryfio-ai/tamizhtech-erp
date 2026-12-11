import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  listInternAttendance,
  markInternAttendance,
} from "@/lib/people/internshipService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const { searchParams } = new URL(req.url);
  const records = await listInternAttendance({
    monthKey: searchParams.get("monthKey") || undefined,
    date: searchParams.get("date") || undefined,
    applicationId: searchParams.get("applicationId") || undefined,
  });
  return NextResponse.json({ success: true, records });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const entries = Array.isArray(body?.entries) ? body.entries : [body];
    const result = await markInternAttendance(entries, auth.context.userId);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to mark attendance" },
      { status: 400 }
    );
  }
}
