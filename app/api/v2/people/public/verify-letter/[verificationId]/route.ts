import { NextRequest, NextResponse } from "next/server";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import {
  checkPeoplePublicRateLimit,
  extractPublicClientIp,
} from "@/lib/people/publicSecurity";
import {
  verifyIssuedLetterPublic,
  verifyUploadedPdfHash,
} from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

const MAX_VERIFY_PDF_BYTES = 5 * 1024 * 1024;

export async function GET(
  req: NextRequest,
  { params }: { params: { verificationId: string } }
) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json({ success: false, error: "Module disabled" }, { status: 404 });
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "verify_letter_get", 60, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Rate limit exceeded" },
      { status: 429 }
    );
  }

  if (params.verificationId === "ping") {
    return NextResponse.json({ success: true, ok: true });
  }

  const data = await verifyIssuedLetterPublic(params.verificationId);
  if (!data) {
    return NextResponse.json(
      { success: false, found: false, error: "No issued letter found for this verification code." },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, verification: data });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { verificationId: string } }
) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json({ success: false, error: "Module disabled" }, { status: 404 });
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "verify_letter_pdf", 20, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Rate limit exceeded" },
      { status: 429 }
    );
  }

  try {
    const formData = await req.formData();
    const hp = String(formData.get("website_hp") || formData.get("hp") || "").trim();
    if (hp.length > 0) {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });
    }

    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Please upload a PDF file to verify." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_VERIFY_PDF_BYTES) {
      return NextResponse.json(
        { success: false, error: "PDF file must be non-empty and under 5 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await verifyUploadedPdfHash(
      buffer,
      params.verificationId === "any" ? undefined : params.verificationId
    );

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to verify uploaded PDF" },
      { status: 400 }
    );
  }
}
