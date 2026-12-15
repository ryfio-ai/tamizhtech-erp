import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  getPublicLetterSettings,
  updateLetterSettings,
} from "@/lib/people/letterSettingsService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const settings = await getPublicLetterSettings();
  return NextResponse.json({ success: true, settings });
}

export async function PUT(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    if (!body?.registeredOfficeAddress || !String(body.registeredOfficeAddress).trim()) {
      return NextResponse.json(
        {
          success: false,
          error: "Registered office address is required (Companies Act 2013 sec 12(3)(c)).",
        },
        { status: 400 }
      );
    }

    const settings = await updateLetterSettings(body, auth.context.userId);
    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update letter settings" },
      { status: 400 }
    );
  }
}
