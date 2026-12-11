import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  listClubMemberships,
  createClubMembershipManual,
} from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const { searchParams } = new URL(req.url);
  const members = await listClubMemberships({
    status: searchParams.get("status") || undefined,
    category: searchParams.get("category") || undefined,
    search: searchParams.get("search") || undefined,
  });
  return NextResponse.json({ success: true, members });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const member = await createClubMembershipManual(body, {
      userId: auth.context.userId,
    });
    return NextResponse.json({ success: true, member }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to add club member" },
      { status: 400 }
    );
  }
}
