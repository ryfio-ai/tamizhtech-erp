import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS, isPeopleModuleEnabled, PeopleAction } from "@/lib/people/config";

export interface PeopleUserLike {
  id?: string;
  email?: string | null;
  name?: string | null;
  role?: string | null;
}

export interface PeopleAuthContext {
  userId: string;
  email: string;
  name: string;
  role: string;
}

/**
 * Single future-proof access helper for the People & Learning module.
 * Currently strictly restricts every action to SUPER_ADMIN.
 */
export function canPeople(
  user: PeopleUserLike | null | undefined,
  _action: PeopleAction | string,
  _resource?: unknown
): boolean {
  if (!user) return false;
  return user.role === "SUPER_ADMIN";
}

export async function requirePeopleAccess(
  action: PeopleAction | string,
  resource?: unknown
): Promise<
  | { success: true; context: PeopleAuthContext }
  | { success: false; response: NextResponse }
> {
  if (!isPeopleModuleEnabled()) {
    return {
      success: false,
      response: NextResponse.json(
        { success: false, error: "People & Learning module is disabled" },
        { status: 404 }
      ),
    };
  }

  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return {
      success: false,
      response: NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  const user = session.user as PeopleUserLike;
  if (!canPeople(user, action, resource)) {
    return {
      success: false,
      response: NextResponse.json(
        { success: false, error: "Forbidden: SUPER_ADMIN access required" },
        { status: 403 }
      ),
    };
  }

  return {
    success: true,
    context: {
      userId: user.id || "system",
      email: user.email || "",
      name: user.name || "",
      role: user.role || "SUPER_ADMIN",
    },
  };
}

export async function logPeopleAudit(params: {
  userId?: string;
  action: string;
  entityId?: string;
  oldData?: unknown;
  newData?: unknown;
  ipAddress?: string;
}): Promise<void> {
  try {
    if (!params.userId || !ObjectId.isValid(params.userId)) {
      return;
    }

    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        module: "PEOPLE_LEARNING",
        entityId: params.entityId || null,
        oldData:
          params.oldData !== undefined ? JSON.stringify(params.oldData) : null,
        newData:
          params.newData !== undefined ? JSON.stringify(params.newData) : null,
        ipAddress: params.ipAddress || null,
      },
    });
  } catch (err) {
    console.warn("[PeopleAudit] Failed to write AuditLog:", err);
  }
}

export async function logPeopleAccessView(params: {
  userId: string;
  action: "PEOPLE_VIEW" | "PEOPLE_DOCUMENT_VIEW";
  personId?: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    const db = await getMongoDb();
    await db.collection(PEOPLE_COLLECTIONS.ACCESS_LOG).insertOne({
      actorId: params.userId,
      action: params.action,
      personId: params.personId || null,
      entityId: params.entityId || null,
      details: params.details || null,
      ipAddress: params.ipAddress || null,
      accessedAt: new Date(),
    });
  } catch (err) {
    console.warn("[PeopleAccessLog] Failed to write access log:", err);
  }
}
