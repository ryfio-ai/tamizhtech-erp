import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { logPeopleAudit, requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import {
  createReissueDraft,
  getDraftPreviewAndEmailBundle,
  OfferAcceptanceStatus,
  saveLetterDraft,
  updateOfferAcceptanceStatus,
} from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW, params.id);
  if (!auth.success) return auth.response;

  try {
    const bundle = await getDraftPreviewAndEmailBundle(
      params.id,
      req.nextUrl.origin
    );
    return NextResponse.json({ success: true, ...bundle });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Letter not found" },
      { status: 404 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();

    if (body.action === "REISSUE") {
      const draft = await createReissueDraft(params.id, {
        userId: auth.context.userId,
        name: auth.context.name,
      });
      return NextResponse.json({ success: true, draft });
    }

    if (body.offerAcceptanceStatus) {
      const updated = await updateOfferAcceptanceStatus(
        params.id,
        body.offerAcceptanceStatus as OfferAcceptanceStatus,
        { userId: auth.context.userId }
      );
      return NextResponse.json({ success: true, ...updated });
    }

    const updatedDraft = await saveLetterDraft(
      { ...body, draftId: params.id },
      { userId: auth.context.userId, name: auth.context.name }
    );
    return NextResponse.json({ success: true, draft: updatedDraft });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Update failed",
        missingFields: error?.missingFields || undefined,
      },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE, params.id);
  if (!auth.success) return auth.response;

  if (!ObjectId.isValid(params.id)) {
    return NextResponse.json({ success: false, error: "Invalid ID" }, { status: 400 });
  }
  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .findOne({ _id: new ObjectId(params.id) });
  if (!doc) {
    return NextResponse.json({ success: false, error: "Draft not found" }, { status: 404 });
  }
  if (doc.status !== "DRAFT") {
    return NextResponse.json(
      { success: false, error: "Only DRAFT letters can be deleted; issued letters must be REVOKED." },
      { status: 400 }
    );
  }

  await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .deleteOne({ _id: new ObjectId(params.id) });

  await logPeopleAudit({
    userId: auth.context.userId,
    action: "LETTER_DRAFT_DELETED",
    entityId: params.id,
  });

  return NextResponse.json({ success: true });
}
