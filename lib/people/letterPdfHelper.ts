import { NextResponse } from "next/server";

/**
 * Legacy Phase 3 direct-download endpoint helper has been retired.
 * All official documents in People & Learning must go through the manual
 * Draft -> Preview -> Approve workflow in lib/people/letterIssuanceService.ts.
 */
export async function renderInternshipLetterPdfResponse(): Promise<NextResponse> {
  return NextResponse.json(
    {
      success: false,
      error:
        "Legacy direct PDF generation is retired. Create a draft and approve it via /people/letters or /api/v2/people/internships/letters.",
    },
    { status: 410 }
  );
}
