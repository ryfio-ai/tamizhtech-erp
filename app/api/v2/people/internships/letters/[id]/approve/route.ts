import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { approveLetterDraft } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const res = await approveLetterDraft({
      letterId: params.id,
      sendEmail: body.sendEmail === true,
      emailOverrides: body.emailOverrides,
      requestOrigin: req.nextUrl.origin,
      actor: { userId: auth.context.userId, name: auth.context.name },
    });
    return NextResponse.json({ success: true, letter: res });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Approval failed",
        missingFields: error?.missingFields || undefined,
      },
      { status: 400 }
    );
  }
}
