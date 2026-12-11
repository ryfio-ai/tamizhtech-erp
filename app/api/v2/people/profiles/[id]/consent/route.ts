import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { recordConsent } from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const res = await recordConsent(
      params.id,
      {
        purpose: body?.purpose || "PEOPLE_REGISTRY_AND_LEARNING",
        method: body?.method || "PAPER",
        proofStorageKey: body?.proofStorageKey || null,
        notes: body?.notes || null,
        guardianConsentGiven: Boolean(body?.guardianConsentGiven),
      },
      {
        userId: auth.context.userId,
        name: auth.context.name,
        ipAddress: extractPublicClientIp(req),
      }
    );
    return NextResponse.json({ success: true, ...res });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to record consent" },
      { status: 400 }
    );
  }
}
