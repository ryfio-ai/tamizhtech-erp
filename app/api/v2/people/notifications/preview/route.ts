import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { previewPeopleNotification } from "@/lib/people/notifications";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const preview = await previewPeopleNotification(body);
    return NextResponse.json({ success: true, preview });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Preview failed" },
      { status: 400 }
    );
  }
}
