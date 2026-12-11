import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { getClubWelcomeMessagePreview } from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW, params.id);
  if (!auth.success) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const channelParam = (searchParams.get("channel") || "EMAIL").toUpperCase();
    const channel =
      channelParam === "WHATSAPP" || channelParam === "SMS" ? channelParam : "EMAIL";

    let personId = searchParams.get("personId") || "";
    let membershipNo = searchParams.get("membershipNo") || null;

    if (!personId && ObjectId.isValid(params.id)) {
      const db = await getMongoDb();
      const doc = await db
        .collection(PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS)
        .findOne({ _id: new ObjectId(params.id) });
      if (!doc) {
        return NextResponse.json(
          { success: false, error: "Club membership not found" },
          { status: 404 }
        );
      }
      personId = doc.personId;
      membershipNo = doc.membershipNo || null;
    }

    if (!personId) {
      return NextResponse.json(
        { success: false, error: "personId is required" },
        { status: 400 }
      );
    }

    const preview = await getClubWelcomeMessagePreview(
      personId,
      membershipNo,
      channel
    );
    return NextResponse.json({ success: true, preview });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to preview welcome message" },
      { status: 400 }
    );
  }
}
