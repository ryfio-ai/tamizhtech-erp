import clientPromise from "@/lib/mongodb";

const sparseCheckCache = new Map<string, Promise<void>>();

/**
 * Ensures optional `@unique` MongoDB fields (`Lead.externalId`, `Employee.userId`)
 * use a `{ unique: true, sparse: true }` index. Prisma's `db push` creates non-sparse
 * unique indexes that treat omitted fields as `null`, rejecting a second record without
 * that optional field.
 */
export async function ensureSparseUniqueField(
  collectionName: "Lead" | "Employee",
  fieldName: "externalId" | "userId",
  indexName: string
): Promise<void> {
  const cacheKey = `${collectionName}:${indexName}`;
  const existing = sparseCheckCache.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const client = await clientPromise;
      const collection = client.db().collection(collectionName);
      const indexes = await collection.listIndexes().toArray();
      const target = indexes.find((idx) => idx.name === indexName);

      if (target && target.unique && !target.sparse) {
        // Remove explicit nulls (at most 1 can exist under a non-sparse unique index) so sparse uniqueness works cleanly.
        await collection.updateMany(
          { [fieldName]: null },
          { $unset: { [fieldName]: "" } }
        );
        await collection.dropIndex(indexName);
        await collection.createIndex(
          { [fieldName]: 1 },
          { name: indexName, unique: true, sparse: true }
        );
      }
    } catch (err) {
      // Allow retry on next request if a transient error occurred
      sparseCheckCache.delete(cacheKey);
      throw err;
    }
  })();

  sparseCheckCache.set(cacheKey, task);
  return task;
}
