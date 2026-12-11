import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { checkDuplicatePerson } from "@/lib/people/registryService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const { searchParams } = new URL(req.url);
  const mobile = searchParams.get("mobile");
  const email = searchParams.get("email");
  const name = searchParams.get("name");
  const excludeId = searchParams.get("excludeId") || undefined;

  const result = await checkDuplicatePerson({ mobile, email, name, excludeId });
  return NextResponse.json({ success: true, ...result });
}
