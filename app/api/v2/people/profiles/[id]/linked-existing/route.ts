import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { findMatchingExistingErpRecords } from "@/lib/people/registryService";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW, params.id);
  if (!auth.success) return auth.response;

  if (!ObjectId.isValid(params.id)) {
    return NextResponse.json(
      { success: false, error: "Invalid person ID" },
      { status: 400 }
    );
  }

  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(params.id) });

  if (!doc) {
    return NextResponse.json(
      { success: false, error: "Person not found" },
      { status: 404 }
    );
  }

  const linked = await findMatchingExistingErpRecords({
    mobileNormalized: doc.mobileNormalized,
    email: doc.email,
    linkedExistingIds: doc.linkedExistingIds,
  });

  return NextResponse.json({ success: true, linkedExisting: linked });
}
