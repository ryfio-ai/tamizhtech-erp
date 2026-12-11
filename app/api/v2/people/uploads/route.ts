import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { saveEncryptedPeopleDocument } from "@/lib/people/storage";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CREATE);
  if (!auth.success) return auth.response;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const category = String(formData.get("category") || "DOCUMENT");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "No file uploaded." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const stored = await saveEncryptedPeopleDocument({
      buffer,
      originalName: file.name,
      mimeType: file.type,
      category,
      uploadedBy: auth.context.userId,
    });

    return NextResponse.json({ success: true, document: stored }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Upload failed" },
      { status: 400 }
    );
  }
}
