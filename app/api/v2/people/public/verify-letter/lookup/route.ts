import { NextRequest, NextResponse } from "next/server";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import {
  checkPeoplePublicRateLimit,
  extractPublicClientIp,
} from "@/lib/people/publicSecurity";
import { verifyLetterByRefAndDate } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json({ success: false, error: "Module disabled" }, { status: 404 });
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "verify_letter_lookup", 20, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many verification attempts. Please try again in a minute." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const hp = String(body.website_hp || body.hp || "").trim();
    if (hp.length > 0) {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });
    }

    const refNo = String(body.refNo || "").trim();
    const issueDate = String(body.issueDate || "").trim();

    if (!refNo || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
      return NextResponse.json(
        { success: false, error: "Both Reference Number and Issue Date (YYYY-MM-DD) are required." },
        { status: 400 }
      );
    }

    const verification = await verifyLetterByRefAndDate(refNo, issueDate);
    if (!verification) {
      return NextResponse.json(
        {
          success: false,
          found: false,
          error: "No matching issued document found for this Reference Number and Issue Date.",
        },
        { status: 404 }
      );
    }

    // Minimal public fields only: status, type, recipient name, date, signedBy (no custom body/subject/PII)
    return NextResponse.json({
      success: true,
      verification: {
        found: true,
        status: verification.status,
        documentType: verification.documentType,
        letterNo: verification.letterNo,
        name: verification.name,
        issueDate: verification.issueDate,
        signedBy: verification.signedBy,
        companyName: verification.companyName,
        cin: verification.cin,
        digitallySigned: verification.digitallySigned,
        signerSubject: verification.signerSubject,
        revokedReason: verification.revokedReason,
        supersededByLetterNo: verification.supersededByLetterNo,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Verification lookup failed" },
      { status: 500 }
    );
  }
}
