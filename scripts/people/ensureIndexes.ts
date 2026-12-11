import "./loadEnv";
import { ensurePeopleIndexes, resetPeopleIndexesCache } from "../../lib/people/indexes";

async function main() {
  console.log("Ensuring MongoDB indexes for People & Learning collections...");
  resetPeopleIndexesCache();
  await ensurePeopleIndexes();
  console.log("People & Learning indexes ensured successfully.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to ensure People & Learning indexes:", err);
  process.exit(1);
});
