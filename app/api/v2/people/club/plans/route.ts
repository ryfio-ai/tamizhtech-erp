import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { listTrcPlans, createTrcPlan } from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const plans = await listTrcPlans();
  return NextResponse.json({ success: true, plans });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const plan = await createTrcPlan(body, auth.context.userId);
    return NextResponse.json({ success: true, plan }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create plan" },
      { status: 400 }
    );
  }
}
