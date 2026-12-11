import { NextRequest } from "next/server";
import { logPeopleAudit, requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { renderInternshipLetterPdfResponse } from "@/lib/people/letterPdfHelper";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  await logPeopleAudit({
    userId: auth.context.userId,
    action: "INTERN_OFFER_PDF_GENERATED",
    entityId: params.id,
  });

  return renderInternshipLetterPdfResponse(params.id, "OFFER");
}
