import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { createCompleteProfileToken } from "@/lib/people/profileTokenService";
import { previewPeopleNotification } from "@/lib/people/notifications";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT, params.id);
  if (!auth.success) return auth.response;

  try {
    const tokenRes = await createCompleteProfileToken(
      params.id,
      auth.context.userId
    );
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
      req.nextUrl.origin;
    const fullUrl = `${origin}${tokenRes.relativeUrl}`;

    const messagePreview = await previewPeopleNotification({
      personId: params.id,
      channel: "EMAIL",
      templateKey: "COMPLETE_PROFILE",
      completeProfileUrl: fullUrl,
    });

    return NextResponse.json({
      success: true,
      url: fullUrl,
      relativeUrl: tokenRes.relativeUrl,
      expiresAt: tokenRes.expiresAt,
      messagePreview,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to generate link" },
      { status: 400 }
    );
  }
}
