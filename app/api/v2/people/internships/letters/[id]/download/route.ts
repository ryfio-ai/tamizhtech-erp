import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { getStoredIssuedLetterPdf } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const { buffer, letterNo, sha256Hash } = await getStoredIssuedLetterPdf(
      params.id,
      { userId: auth.context.userId }
    );
    const safeName = letterNo.replace(/[^a-zA-Z0-9_-]/g, "_");
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeName}.pdf"`,
        "X-Letter-SHA256": sha256Hash,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Letter PDF not found" },
      { status: 404 }
    );
  }
}
