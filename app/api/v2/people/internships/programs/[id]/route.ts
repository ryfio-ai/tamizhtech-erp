import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { updateInternshipProgram } from "@/lib/people/internshipService";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const program = await updateInternshipProgram(
      params.id,
      body,
      auth.context.userId
    );
    return NextResponse.json({ success: true, program });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update program" },
      { status: 400 }
    );
  }
}
