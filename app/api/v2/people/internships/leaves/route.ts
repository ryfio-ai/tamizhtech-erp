import { NextRequest, NextResponse } from "next/server";
import { getMongoDb } from "@/lib/mongodb";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import {
  createInternLeave,
  updateInternLeaveStatus,
} from "@/lib/people/internshipService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const applicationId = new URL(req.url).searchParams.get("applicationId");
  const db = await getMongoDb();
  const leaves = await db
    .collection(PEOPLE_COLLECTIONS.INTERN_LEAVES)
    .find(applicationId ? { applicationId } : {})
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  return NextResponse.json({
    success: true,
    leaves: leaves.map((l) => ({ ...l, id: l._id.toString(), _id: undefined })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const leave = await createInternLeave(body, auth.context.userId);
    return NextResponse.json({ success: true, leave }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create leave" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const leave = await updateInternLeaveStatus(
      body?.leaveId,
      body?.status,
      auth.context.userId
    );
    return NextResponse.json({ success: true, leave });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update leave" },
      { status: 400 }
    );
  }
}
