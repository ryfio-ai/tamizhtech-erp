import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  createInternshipProgram,
  listInternshipPrograms,
} from "@/lib/people/internshipService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const programs = await listInternshipPrograms();
  return NextResponse.json({ success: true, programs });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const program = await createInternshipProgram(body, auth.context.userId);
    return NextResponse.json({ success: true, program }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create program" },
      { status: 400 }
    );
  }
}
