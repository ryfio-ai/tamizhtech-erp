import "./loadEnv";
import { getMongoClient, getMongoDb } from "../../lib/mongodb";
import {
  PEOPLE_INDEX_SPECS,
  ensurePeopleIndexes,
  resetPeopleIndexesCache,
} from "../../lib/people/indexes";

async function main() {
  const apply = process.argv.includes("--apply");
  const mode = apply ? "APPLY" : "DRY-RUN";

  const db = await getMongoDb();
  console.log(`=== People & Learning MongoDB Indexes ===`);
  console.log(`Database: ${db.databaseName}`);
  console.log(`Mode    : ${mode}\n`);

  const existingCols = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  let totalDesired = 0;
  let totalExisting = 0;
  let totalMissing = 0;

  for (const spec of PEOPLE_INDEX_SPECS) {
    const colExists = existingCols.has(spec.collection);
    const currentNames = new Set<string>();
    if (colExists) {
      const idxList = await db.collection(spec.collection).listIndexes().toArray();
      for (const idx of idxList) {
        if (idx.name) currentNames.add(String(idx.name));
      }
    }

    const desiredNames = spec.indexes.map((i) => String(i.name));
    const missing = desiredNames.filter((n) => !currentNames.has(n));
    totalDesired += desiredNames.length;
    totalExisting += desiredNames.length - missing.length;
    totalMissing += missing.length;

    console.log(
      `${spec.collection.padEnd(32)} -> collection=${colExists ? "exists " : "missing"} existing=${
        desiredNames.length - missing.length
      }/${desiredNames.length}${missing.length ? ` missing=[${missing.join(", ")}]` : ""}`
    );
  }

  console.log(
    `\nSUMMARY: desired=${totalDesired}, alreadyPresent=${totalExisting}, missing=${totalMissing}`
  );

  if (apply) {
    console.log("\nApplying People & Learning indexes...");
    resetPeopleIndexesCache();
    await ensurePeopleIndexes();
    console.log("People & Learning indexes ensured successfully.");
  } else if (totalMissing > 0) {
    console.log("\nRe-run with --apply to create the missing indexes above.");
  }

  const client = await getMongoClient();
  await client.close();
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to ensure People & Learning indexes:", err);
  process.exit(1);
});
