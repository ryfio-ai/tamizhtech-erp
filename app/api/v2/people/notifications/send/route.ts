import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { sendPeopleNotification } from "@/lib/people/notifications";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const result = await sendPeopleNotification(body, {
      userId: auth.context.userId,
      ipAddress: extractPublicClientIp(req),
    });
    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Dispatch failed" },
      { status: 400 }
    );
  }
}
