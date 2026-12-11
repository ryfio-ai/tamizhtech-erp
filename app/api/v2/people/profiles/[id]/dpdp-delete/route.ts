import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { dpdpErasePersonProfile } from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.DELETE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const res = await dpdpErasePersonProfile(
      params.id,
      body?.reason || "DPDP erasure request",
      {
        userId: auth.context.userId,
        name: auth.context.name,
        ipAddress: extractPublicClientIp(req),
      }
    );
    return NextResponse.json({ success: true, ...res });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "DPDP erasure failed" },
      { status: 400 }
    );
  }
}
