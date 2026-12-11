import { NextRequest, NextResponse } from "next/server";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import {
  checkPeoplePublicRateLimit,
  extractPublicClientIp,
} from "@/lib/people/publicSecurity";
import { saveEncryptedPeopleDocument } from "@/lib/people/storage";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json(
      { success: false, error: "Module disabled" },
      { status: 404 }
    );
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "public_upload", 10, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many uploads. Please try again in a minute." },
      { status: 429 }
    );
  }

  try {
    const formData = await req.formData();
    const honeypot = formData.get("website_hp");
    if (typeof honeypot === "string" && honeypot.trim().length > 0) {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });
    }

    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "No file uploaded." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = await saveEncryptedPeopleDocument({
      buffer,
      originalName: file.name,
      mimeType: file.type,
      category: "PUBLIC_RESUME",
      uploadedBy: "PUBLIC_FORM",
    });

    return NextResponse.json(
      { success: true, storageKey: stored.storageKey, fileName: stored.fileName },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Upload failed" },
      { status: 400 }
    );
  }
}
