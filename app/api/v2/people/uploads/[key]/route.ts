import { NextRequest, NextResponse } from "next/server";
import { logPeopleAccessView, requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { readEncryptedPeopleDocument } from "@/lib/people/storage";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { key: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW, params.key);
  if (!auth.success) return auth.response;

  try {
    const doc = await readEncryptedPeopleDocument(params.key);
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Document not found" },
        { status: 404 }
      );
    }

    if (doc.meta.category === "LETTER_SIGNATURE") {
      return NextResponse.json(
        { success: false, error: "Signatory images are restricted to server-side PDF composition only." },
        { status: 403 }
      );
    }

    await logPeopleAccessView({
      userId: auth.context.userId,
      action: "PEOPLE_DOCUMENT_VIEW",
      entityId: params.key,
      details: { fileName: doc.meta.fileName, category: doc.meta.category },
      ipAddress: extractPublicClientIp(req),
    });

    return new NextResponse(new Uint8Array(doc.buffer), {
      headers: {
        "Content-Type": doc.meta.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${doc.meta.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to decrypt document" },
      { status: 500 }
    );
  }
}
