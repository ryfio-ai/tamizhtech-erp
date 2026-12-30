import { NextRequest, NextResponse } from "next/server";
import { processFixedExpenseReminders } from "@/lib/fixedExpenseService";

export const revalidate = 0;

/**
 * Scheduled Internal Cron Endpoint: /api/cron/fixed-expenses
 * Runs ONLY internal fixed-expense reminders (never emails customers).
 * Protected strictly by CRON_SECRET; reachable without a login session.
 */
export async function GET(req: NextRequest) {
  return handleCronRequest(req);
}

export async function POST(req: NextRequest) {
  return handleCronRequest(req);
}

async function handleCronRequest(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const providedSecret = authHeader
    ? authHeader.replace(/^Bearer\s+/i, "").trim()
    : req.nextUrl.searchParams.get("key")?.trim();

  if (!cronSecret || !providedSecret || providedSecret !== cronSecret) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: Invalid or missing CRON_SECRET" },
      { status: 401 }
    );
  }

  try {
    const summary = await processFixedExpenseReminders();
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      summary,
    });
  } catch (error: any) {
    console.error("[Cron Fixed Expenses Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process fixed expense reminders" },
      { status: 500 }
    );
  }
}
