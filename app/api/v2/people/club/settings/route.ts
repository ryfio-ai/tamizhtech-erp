import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { getTrcSettings, updateTrcSettings } from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const settings = await getTrcSettings();
  return NextResponse.json({ success: true, settings });
}

export async function PUT(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const settings = await updateTrcSettings(body, auth.context.userId);
    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update club settings" },
      { status: 400 }
    );
  }
}
