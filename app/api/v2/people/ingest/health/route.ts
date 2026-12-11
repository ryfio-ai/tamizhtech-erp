import { NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { getIngestionHealth } from "@/lib/people/ingestionService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  try {
    const health = await getIngestionHealth();
    return NextResponse.json({ success: true, health });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to load ingestion health" },
      { status: 500 }
    );
  }
}
