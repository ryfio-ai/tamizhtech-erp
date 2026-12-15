import { NextResponse } from "next/server";
import { prefillLetterDraftData, renderDraftPreviewPdf } from "@/lib/people/letterIssuanceService";
import { LetterDocumentType } from "@/lib/people/letterSettingsService";
import { InternshipLetterType } from "@/components/people/InternshipLetterPDFTemplate";

/**
 * Draft-only PDF preview helper for legacy internship buttons (renders DRAFT – NOT VALID
 * without allocating a real number or compositing real signature PNGs).
 */
export async function renderInternshipLetterPdfResponse(
  applicationId: string,
  letterType: InternshipLetterType | "OFFER" | "BONAFIDE" | "ATTENDANCE" | "COMPLETION"
): Promise<NextResponse> {
  const mappedType: LetterDocumentType =
    letterType === "COMPLETION" || letterType === "INTERNSHIP_CERTIFICATE"
      ? "INTERNSHIP_CERTIFICATE"
      : "INTERNSHIP_OFFER";

  const { prefill, person } = await prefillLetterDraftData({
    documentType: mappedType,
    applicationId,
  });

  if (!person) {
    return NextResponse.json(
      { success: false, error: "Internship application or person not found" },
      { status: 404 }
    );
  }

  const buffer = await renderDraftPreviewPdf(prefill);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${mappedType}-DRAFT-PREVIEW.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
