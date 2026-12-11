import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { mergeDuplicateProfiles } from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const db = await getMongoDb();
  const items = await db
    .collection(PEOPLE_COLLECTIONS.DUPLICATE_QUEUE)
    .find({ status: "PENDING" })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const personIds = Array.from(
    new Set(
      items
        .flatMap((i) => [i.sourcePersonId, i.candidatePersonId])
        .filter((id) => typeof id === "string" && ObjectId.isValid(id))
    )
  ).map((id) => new ObjectId(id));

  const people = personIds.length
    ? await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .find({ _id: { $in: personIds } })
        .project({
          personNo: 1,
          name: 1,
          mobileNormalized: 1,
          email: 1,
          city: 1,
          institution: 1,
          types: 1,
          source: 1,
        })
        .toArray()
    : [];

  const peopleMap = new Map(
    people.map((p) => [p._id.toString(), { ...p, id: p._id.toString(), _id: undefined }])
  );

  return NextResponse.json({
    success: true,
    items: items.map((i) => ({
      id: i._id.toString(),
      matchedOn: i.matchedOn,
      status: i.status,
      incomingSnapshot: i.incomingSnapshot,
      sourcePerson: peopleMap.get(i.sourcePersonId) || null,
      candidatePerson: peopleMap.get(i.candidatePersonId) || null,
      createdAt: i.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const action = body?.action;

    if (action === "MERGE") {
      const merged = await mergeDuplicateProfiles(
        body.primaryId,
        body.duplicateId,
        {
          userId: auth.context.userId,
          name: auth.context.name,
          ipAddress: extractPublicClientIp(req),
        }
      );
      return NextResponse.json({ success: true, profile: merged });
    }

    if (action === "DISMISS" && ObjectId.isValid(body?.queueId)) {
      const db = await getMongoDb();
      await db.collection(PEOPLE_COLLECTIONS.DUPLICATE_QUEUE).updateOne(
        { _id: new ObjectId(body.queueId) },
        {
          $set: {
            status: "DISMISSED",
            resolvedAt: new Date(),
            resolvedBy: auth.context.userId,
          },
        }
      );
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: "Invalid duplicate action" },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Duplicate operation failed" },
      { status: 400 }
    );
  }
}
