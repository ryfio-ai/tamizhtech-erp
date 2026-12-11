import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  getPersonProfileById,
  softDeletePersonProfile,
  updatePersonProfile,
} from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW, params.id);
  if (!auth.success) return auth.response;

  const data = await getPersonProfileById(params.id, {
    ...auth.context,
    ipAddress: extractPublicClientIp(req),
  });

  if (!data) {
    return NextResponse.json(
      { success: false, error: "Person not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, ...data });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EDIT, params.id);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const updated = await updatePersonProfile(params.id, body, {
      userId: auth.context.userId,
      name: auth.context.name,
      ipAddress: extractPublicClientIp(req),
    });
    return NextResponse.json({ success: true, profile: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update person" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.DELETE, params.id);
  if (!auth.success) return auth.response;

  try {
    const archived = await softDeletePersonProfile(params.id, {
      userId: auth.context.userId,
      name: auth.context.name,
      ipAddress: extractPublicClientIp(req),
    });
    return NextResponse.json({ success: true, profile: archived });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to archive person" },
      { status: 400 }
    );
  }
}
