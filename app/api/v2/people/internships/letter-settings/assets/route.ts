import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { saveLetterAsset } from "@/lib/people/letterSettingsService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const formData = await req.formData();
    const kindRaw = String(formData.get("kind") || "").toUpperCase();
    const signatoryId = String(formData.get("signatoryId") || "A").trim();
    const file = formData.get("file");

    if (kindRaw !== "LOGO" && kindRaw !== "SIGNATURE") {
      return NextResponse.json(
        { success: false, error: "kind must be LOGO or SIGNATURE" },
        { status: 400 }
      );
    }
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Image file is required" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const settings = await saveLetterAsset({
      kind: kindRaw,
      signatoryId,
      buffer,
      fileName: file.name,
      mimeType: file.type,
      actorId: auth.context.userId,
    });

    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Asset upload failed" },
      { status: 400 }
    );
  }
}
