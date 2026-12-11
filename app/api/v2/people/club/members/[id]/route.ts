import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { updateClubMembershipStatus } from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const result = await updateClubMembershipStatus(params.id, body, {
      userId: auth.context.userId,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update membership" },
      { status: 400 }
    );
  }
}
