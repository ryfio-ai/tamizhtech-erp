import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  createInternshipApplication,
  listInternshipApplications,
} from "@/lib/people/internshipService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const { searchParams } = new URL(req.url);
  const applications = await listInternshipApplications({
    stage: searchParams.get("stage") || undefined,
    programId: searchParams.get("programId") || undefined,
    source: searchParams.get("source") || undefined,
    college: searchParams.get("college") || undefined,
    search: searchParams.get("search") || undefined,
    unmappedOnly: searchParams.get("unmappedOnly") === "true",
  });

  return NextResponse.json({ success: true, applications });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const application = await createInternshipApplication(body, {
      userId: auth.context.userId,
      name: auth.context.name,
    });
    return NextResponse.json({ success: true, application }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create application" },
      { status: 400 }
    );
  }
}
