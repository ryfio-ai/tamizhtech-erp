import { NextRequest, NextResponse } from "next/server";
import { logPeopleAudit, requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { renderInternshipLetterPdfResponse } from "@/lib/people/letterPdfHelper";

export const dynamic = "force-dynamic";

const ALLOWED_COLLEGE_TYPES = new Set<string>([
  "BONAFIDE",
  "ATTENDANCE",
  "COMPLETION",
  "INTERNSHIP_CERTIFICATE",
]);

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  const rawType = (new URL(req.url).searchParams.get("type") || "COMPLETION").toUpperCase();
  if (!ALLOWED_COLLEGE_TYPES.has(rawType)) {
    return NextResponse.json(
      { success: false, error: "type must be BONAFIDE, ATTENDANCE, COMPLETION, or INTERNSHIP_CERTIFICATE" },
      { status: 400 }
    );
  }

  await logPeopleAudit({
    userId: auth.context.userId,
    action: `INTERN_LETTER_PREVIEW_${rawType}`,
    entityId: params.id,
  });

  return renderInternshipLetterPdfResponse(params.id, rawType as any);
}
