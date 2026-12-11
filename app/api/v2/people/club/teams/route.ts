import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { listTrcTeams, createTrcTeam } from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const teams = await listTrcTeams();
  return NextResponse.json({ success: true, teams });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const team = await createTrcTeam(body, auth.context.userId);
    return NextResponse.json({ success: true, team }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create team" },
      { status: 400 }
    );
  }
}
