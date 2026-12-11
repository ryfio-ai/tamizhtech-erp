import { NextRequest, NextResponse } from "next/server";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import { syncWebsiteSubmissions } from "@/lib/people/ingestionService";

export const dynamic = "force-dynamic";

async function handleCron(req: NextRequest) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json(
      { success: false, error: "People & Learning module disabled" },
      { status: 404 }
    );
  }

  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  const provided = authHeader
    ? authHeader.replace(/^Bearer\s+/i, "").trim()
    : req.headers.get("x-cron-secret")?.trim() || "";

  if (!cronSecret || !provided || provided !== cronSecret) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: Invalid or missing CRON_SECRET" },
      { status: 401 }
    );
  }

  try {
    const report = await syncWebsiteSubmissions({
      dryRun: false,
      backfillAll: false,
      actorId: "CRON_SYNC",
    });

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      report: {
        scannedCount: report.scannedCount,
        alreadyProcessedCount: report.alreadyProcessedCount,
        committedCount: report.committedCount,
        failuresCount: report.failures.length,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Cron sync failed" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
