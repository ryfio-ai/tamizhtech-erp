import { NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  return NextResponse.json(
    {
      success: false,
      error:
        "Retired. Use the new Letters & Certificates workflow (/api/v2/people/internships/letters) with type BONAFIDE_LETTER or INTERNSHIP_CERTIFICATE.",
    },
    { status: 410 }
  );
}
