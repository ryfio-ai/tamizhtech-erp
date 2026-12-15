import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { revokeIssuedLetter } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const res = await revokeIssuedLetter(params.id, body.reason, {
      userId: auth.context.userId,
    });
    return NextResponse.json({ success: true, letter: res });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Revocation failed" },
      { status: 400 }
    );
  }
}
