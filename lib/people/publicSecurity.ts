import { NextRequest } from "next/server";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";

export function extractPublicClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

export async function checkPeoplePublicRateLimit(
  ip: string,
  bucket: string,
  maxRequests = 15,
  windowSeconds = 60
): Promise<{ allowed: boolean; remaining: number }> {
  try {
    const db = await getMongoDb();
    const key = `${bucket}:${ip}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + windowSeconds * 1000);

    const existing = await db
      .collection(PEOPLE_COLLECTIONS.PUBLIC_RATE_LIMITS)
      .findOne({ _id: key as any });

    if (!existing || new Date(existing.expiresAt) <= now) {
      await db.collection(PEOPLE_COLLECTIONS.PUBLIC_RATE_LIMITS).updateOne(
        { _id: key as any },
        {
          $set: {
            count: 1,
            expiresAt,
            updatedAt: now,
          },
        },
        { upsert: true }
      );
      return { allowed: true, remaining: maxRequests - 1 };
    }

    const updated = await db
      .collection(PEOPLE_COLLECTIONS.PUBLIC_RATE_LIMITS)
      .findOneAndUpdate(
        { _id: key as any },
        { $inc: { count: 1 }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      );

    const count = (updated as any)?.count ?? existing.count + 1;
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
    };
  } catch (err) {
    console.warn("[PeoplePublicRateLimit] Fallback allow due to error:", err);
    return { allowed: true, remaining: 1 };
  }
}

export function isHoneypotTriggered(body: Record<string, any> | null | undefined): boolean {
  if (!body) return false;
  const hp = body.website_hp ?? body.hp_field ?? body.company_website_hp;
  return typeof hp === "string" && hp.trim().length > 0;
}
