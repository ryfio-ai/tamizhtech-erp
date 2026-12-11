import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import { bulkImportProfiles } from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";

export const dynamic = "force-dynamic";

const TEMPLATE_CSV = [
  "name,mobile,whatsapp,email,city,district,state,institution,degree,department,graduationYear,company,designation,skills,referredBy,consentObtained,notes",
  '"Arun Kumar","9876543210","9876543210","arun@example.com","Coimbatore","Coimbatore","Tamil Nadu","PSG Tech","B.E.","ECE","2026","","","Embedded C,STM32,PCB","College Placement","true","Walk-in enquiry"',
].join("\n");

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  return new NextResponse(TEMPLATE_CSV, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="people-import-template.csv"',
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CREATE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const rows = Array.isArray(body?.rows) ? body.rows : [];
    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "No rows provided for import." },
        { status: 400 }
      );
    }
    if (rows.length > 500) {
      return NextResponse.json(
        { success: false, error: "Maximum 500 rows per import batch." },
        { status: 400 }
      );
    }

    const report = await bulkImportProfiles(
      rows,
      {
        defaultSource: body?.defaultSource || "IMPORT",
        defaultTypes: Array.isArray(body?.defaultTypes)
          ? body.defaultTypes
          : ["STUDENT"],
        dryRun: Boolean(body?.dryRun),
        onDuplicate:
          body?.onDuplicate === "MERGE_ROLES" ? "MERGE_ROLES" : "SKIP",
      },
      {
        userId: auth.context.userId,
        name: auth.context.name,
        ipAddress: extractPublicClientIp(req),
      }
    );

    return NextResponse.json({ success: true, report });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Import failed" },
      { status: 400 }
    );
  }
}
