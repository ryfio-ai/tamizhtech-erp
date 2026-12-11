import { NextRequest, NextResponse } from "next/server";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import {
  checkPeoplePublicRateLimit,
  extractPublicClientIp,
  isHoneypotTriggered,
} from "@/lib/people/publicSecurity";
import {
  getCompleteProfileTokenContext,
  submitCompleteProfileToken,
} from "@/lib/people/profileTokenService";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json({ success: false, error: "Module disabled" }, { status: 404 });
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "complete_get", 30, 60);
  if (!rate.allowed) {
    return NextResponse.json({ success: false, error: "Rate limit exceeded" }, { status: 429 });
  }

  const context = await getCompleteProfileTokenContext(params.token);
  if (!context || !context.valid) {
    return NextResponse.json(
      { success: false, error: (context as any)?.reason || "Invalid link" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, context });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json({ success: false, error: "Module disabled" }, { status: 404 });
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "complete_post", 15, 60);
  if (!rate.allowed) {
    return NextResponse.json({ success: false, error: "Rate limit exceeded" }, { status: 429 });
  }

  try {
    const body = await req.json();
    if (isHoneypotTriggered(body)) {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });
    }

    const res = await submitCompleteProfileToken(params.token, body, ip);
    return NextResponse.json(res);
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update profile" },
      { status: 400 }
    );
  }
}
