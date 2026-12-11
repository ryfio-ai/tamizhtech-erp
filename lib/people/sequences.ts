import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";

export async function allocatePeopleSequence(
  sequenceName: string,
  prefix: string,
  padDigits = 4
): Promise<string> {
  const db = await getMongoDb();
  const result = await db
    .collection(PEOPLE_COLLECTIONS.SEQUENCES)
    .findOneAndUpdate(
      { _id: sequenceName as any },
      {
        $inc: { lastNumber: 1 },
        $set: { prefix, updatedAt: new Date() },
      },
      { upsert: true, returnDocument: "after" }
    );

  const nextNum = (result as any)?.lastNumber ?? 1;
  return `${prefix}${String(nextNum).padStart(padDigits, "0")}`;
}

export async function generatePersonNo(): Promise<string> {
  return allocatePeopleSequence("PERSON", "TT-P-", 4);
}
