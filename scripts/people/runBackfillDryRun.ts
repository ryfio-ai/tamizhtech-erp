import "./loadEnv";
import { syncWebsiteSubmissions } from "../../lib/people/ingestionService";

async function main() {
  console.log("Running People & Learning Website Ingestion Dry-Run Backfill...\n");
  const report = await syncWebsiteSubmissions({
    dryRun: true,
    backfillAll: true,
    actorId: "CLI_DRY_RUN",
  });

  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error("Dry-run backfill failed:", err);
  process.exit(1);
});
