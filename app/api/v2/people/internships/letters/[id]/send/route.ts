import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { sendOrResendIssuedLetter } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const res = await sendOrResendIssuedLetter({
      letterId: params.id,
      emailOverrides: body.emailOverrides,
      requestOrigin: req.nextUrl.origin,
      actor: { userId: auth.context.userId },
    });
    return NextResponse.json(res);
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to send letter email" },
      { status: 400 }
    );
  }
}
