import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  getInternshipApplicationById,
  updateInternshipApplication,
} from "@/lib/people/internshipService";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW, params.id);
  if (!auth.success) return auth.response;

  const detail = await getInternshipApplicationById(params.id);
  if (!detail) {
    return NextResponse.json(
      { success: false, error: "Application not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({ success: true, ...detail });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const application = await updateInternshipApplication(params.id, body, {
      userId: auth.context.userId,
      name: auth.context.name,
    });
    return NextResponse.json({ success: true, application });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update application" },
      { status: 400 }
    );
  }
}
