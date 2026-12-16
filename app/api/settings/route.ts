import { NextRequest, NextResponse } from "next/server";
import { getSystemSettings, updateSystemSettings } from "@/lib/settings";
import { requireAuth } from "@/lib/rbac";

async function requireSuperAdmin() {
  const auth = await requireAuth();
  if (!auth.success) return auth.response;
  if (auth.context.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { success: false, error: "Forbidden: SUPER_ADMIN access required" },
      { status: 403 }
    );
  }
  return null;
}

export async function GET() {
  try {
    const forbidden = await requireSuperAdmin();
    if (forbidden) return forbidden;

    const settings = await getSystemSettings();
    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const forbidden = await requireSuperAdmin();
    if (forbidden) return forbidden;

    const body = await req.json();
    await updateSystemSettings(body);
    const updated = await getSystemSettings();
    return NextResponse.json({ success: true, settings: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update settings" },
      { status: 500 }
    );
  }
}
