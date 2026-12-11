import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { exportPersonDataPackage } from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.EXPORT, params.id);
  if (!auth.success) return auth.response;

  try {
    const pkg = await exportPersonDataPackage(params.id, {
      ...auth.context,
      ipAddress: extractPublicClientIp(req),
    });

    return new NextResponse(JSON.stringify(pkg, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${pkg.profile?.personNo || params.id}-dpdp-export.json"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Export failed" },
      { status: 404 }
    );
  }
}
