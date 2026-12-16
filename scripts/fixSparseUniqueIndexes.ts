/**
 * One-time maintenance script to ensure optional unique MongoDB indexes
 * (`Lead_externalId_key` and `Employee_userId_key`) are `{ unique: true, sparse: true }`.
 *
 * Why: `prisma db push` creates non-sparse unique indexes that treat omitted fields as
 * `null`, blocking a second Lead without `externalId` or second Employee without `userId`.
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/fixSparseUniqueIndexes.ts [--dry-run | --apply]
 */
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

function loadDotEnvIfUnset(filePath = path.join(process.cwd(), ".env")) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

interface TargetIndexSpec {
  collection: "Lead" | "Employee";
  field: "externalId" | "userId";
  indexName: string;
}

const TARGETS: TargetIndexSpec[] = [
  { collection: "Lead", field: "externalId", indexName: "Lead_externalId_key" },
  { collection: "Employee", field: "userId", indexName: "Employee_userId_key" },
];

async function runCount(prisma: PrismaClient, collection: string, query: Record<string, unknown>): Promise<number> {
  const res = (await prisma.$runCommandRaw({ count: collection, query: query as any })) as any;
  return Number(res?.n ?? 0);
}

async function listIndexes(prisma: PrismaClient, collection: string): Promise<any[]> {
  const res = (await prisma.$runCommandRaw({ listIndexes: collection })) as any;
  return res?.cursor?.firstBatch ?? [];
}

async function main() {
  loadDotEnvIfUnset(process.env.DOTENV_PATH);
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const mode = apply ? "APPLY" : "DRY-RUN";

  if (!process.env.DATABASE_URL && !process.env.MONGODB_URI) {
    throw new Error("DATABASE_URL / MONGODB_URI is not set.");
  }

  const prisma = new PrismaClient();
  try {
    const nsProbe = (await prisma.$runCommandRaw({ listCollections: 1, nameOnly: true })) as any;
    const dbName = String(nsProbe?.cursor?.ns || "").split(".")[0] || "unknown";
    console.log(`[fixSparseUniqueIndexes] Mode=${mode} | Database=${dbName}`);

    for (const spec of TARGETS) {
      const indexes = await listIndexes(prisma, spec.collection);
      const current = indexes.find((idx: any) => idx.name === spec.indexName);

      const [totalDocs, missingCount, explicitNullCount] = await Promise.all([
        runCount(prisma, spec.collection, {}),
        runCount(prisma, spec.collection, { [spec.field]: { $exists: false } }),
        runCount(prisma, spec.collection, {
          $and: [{ [spec.field]: { $exists: true } }, { [spec.field]: null }],
        }),
      ]);

      console.log(`\n--- ${spec.collection}.${spec.field} (${spec.indexName}) ---`);
      console.log(`Documents: total=${totalDocs}, missingField=${missingCount}, explicitNull=${explicitNullCount}`);
      console.log(`Current index:`, current ? JSON.stringify(current) : "NOT FOUND");

      const needsChange = !current || !current.unique || !current.sparse || explicitNullCount > 0;
      if (!apply) {
        console.log(
          needsChange
            ? `Action on --apply: unset explicit nulls (if any), drop '${spec.indexName}' (if present), create { ${spec.field}: 1 } with { name: "${spec.indexName}", unique: true, sparse: true }.`
            : `Already { unique: true, sparse: true } with 0 explicit nulls — no changes needed.`
        );
        continue;
      }

      if (explicitNullCount > 0) {
        const updateRes = (await prisma.$runCommandRaw({
          update: spec.collection,
          updates: [
            {
              q: { $and: [{ [spec.field]: { $exists: true } }, { [spec.field]: null }] },
              u: { $unset: { [spec.field]: "" } },
              multi: true,
            },
          ],
        } as any)) as any;
        console.log(`Unset explicit null on ${updateRes?.nModified ?? 0} document(s).`);
      }

      if (current && (!current.unique || !current.sparse)) {
        await prisma.$runCommandRaw({
          dropIndexes: spec.collection,
          index: spec.indexName,
        } as any);
        console.log(`Dropped non-sparse index '${spec.indexName}'.`);
      }

      if (!current || !current.unique || !current.sparse) {
        await prisma.$runCommandRaw({
          createIndexes: spec.collection,
          indexes: [
            {
              key: { [spec.field]: 1 },
              name: spec.indexName,
              unique: true,
              sparse: true,
            },
          ],
        } as any);
        console.log(`Created sparse unique index '${spec.indexName}'.`);
      }

      const updatedIndexes = await listIndexes(prisma, spec.collection);
      const updated = updatedIndexes.find((idx: any) => idx.name === spec.indexName);
      console.log(`Updated index:`, updated ? JSON.stringify(updated) : "NOT FOUND");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[fixSparseUniqueIndexes] Error:", err);
  process.exit(1);
});
