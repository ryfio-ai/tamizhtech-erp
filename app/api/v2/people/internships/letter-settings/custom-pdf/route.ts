import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { generateCustomLetterheadDocument } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const mode = body.mode === "download" ? "download" : "preview";
    const bodyContent = String(body.bodyContent || "").trim();
    if (!bodyContent) {
      return NextResponse.json(
        { success: false, error: "Center body content is required." },
        { status: 400 }
      );
    }

    const res = await generateCustomLetterheadDocument(
      {
        mode,
        signatoryChoice: String(body.signatoryChoice || "A"),
        issueDate: body.issueDate ? String(body.issueDate) : undefined,
        externalRef: body.externalRef ? String(body.externalRef) : undefined,
        recipientBlock: body.recipientBlock ? String(body.recipientBlock) : "",
        title: body.title ? String(body.title) : "",
        subject: body.subject ? String(body.subject) : "",
        salutation: body.salutation ? String(body.salutation) : "",
        bodyContent,
        closingLine: body.closingLine ? String(body.closingLine) : "Yours sincerely,",
        includeQr: Boolean(body.includeQr),
        requestOrigin: req.nextUrl?.origin,
      },
      { userId: auth.context.userId, name: auth.context.name }
    );

    return new NextResponse(new Uint8Array(res.pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          mode === "download"
            ? `attachment; filename="${res.filename}"`
            : "inline; filename=\"custom-letterhead-preview.pdf\"",
        "Cache-Control": "no-store",
        ...(res.verificationId ? { "X-Verification-Id": res.verificationId } : {}),
        ...(res.letterNo ? { "X-Letter-No": res.letterNo } : {}),
        ...(res.recordId ? { "X-Record-Id": res.recordId } : {}),
        ...(mode === "download" ? { "X-Sha256-Hash": res.sha256Hash } : {}),
      },
    });
  } catch (err: any) {
    console.error("[CustomLetterheadPdf]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to generate custom letterhead PDF." },
      { status: 400 }
    );
  }
}
