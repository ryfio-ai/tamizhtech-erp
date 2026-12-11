import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { restorePersonProfile } from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT, params.id);
  if (!auth.success) return auth.response;

  try {
    const profile = await restorePersonProfile(params.id, {
      userId: auth.context.userId,
      name: auth.context.name,
      ipAddress: extractPublicClientIp(req),
    });
    return NextResponse.json({ success: true, profile });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to restore person" },
      { status: 400 }
    );
  }
}
