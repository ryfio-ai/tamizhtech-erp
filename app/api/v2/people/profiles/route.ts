import { NextRequest, NextResponse } from "next/server";
import { logPeopleAudit, requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import {
  createPersonProfile,
  listPersonProfiles,
} from "@/lib/people/registryService";
import { extractPublicClientIp } from "@/lib/people/publicSecurity";
import { getMongoDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const type = searchParams.get("type") || undefined;
    const source = searchParams.get("source") || undefined;
    const consentStatus = searchParams.get("consentStatus") || undefined;
    const includeArchived = searchParams.get("includeArchived") === "true";
    const exportFormat = searchParams.get("export");
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const skip = parseInt(searchParams.get("skip") || "0", 10);

    if (exportFormat === "xlsx" || exportFormat === "csv") {
      const exportAuth = await requirePeopleAccess(PEOPLE_ACTIONS.EXPORT);
      if (!exportAuth.success) return exportAuth.response;

      const { profiles } = await listPersonProfiles({
        search,
        type,
        source,
        consentStatus,
        includeArchived: false,
        limit: 200,
        skip: 0,
      });

      // DPDP rule: profiles without consent ("limitedMode") are NOT exportable
      const exportable = profiles.filter((p) => p && !p.limitedMode);
      const rows = exportable.map((p: any) => ({
        "Person No": p.personNo,
        Name: p.name,
        Types: (p.types || []).join(", "),
        Mobile: p.mobileNormalized,
        Email: p.email || "",
        City: p.city || "",
        Institution: p.institution || "",
        Company: p.company || "",
        Source: p.source,
        "Consent Status": p.consentStatus,
        "Completeness %": p.completenessScore,
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "People Registry");

      await logPeopleAudit({
        userId: auth.context.userId,
        action: "PEOPLE_LIST_EXPORT",
        newData: { count: exportable.length, format: exportFormat },
        ipAddress: extractPublicClientIp(req),
      });

      if (exportFormat === "csv") {
        const csv = XLSX.utils.sheet_to_csv(ws);
        return new NextResponse(csv, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="people-registry.csv"',
          },
        });
      }

      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
      return new NextResponse(buf, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="people-registry.xlsx"',
        },
      });
    }

    const result = await listPersonProfiles({
      search,
      type,
      source,
      consentStatus,
      includeArchived,
      limit: Number.isNaN(limit) ? 50 : limit,
      skip: Number.isNaN(skip) ? 0 : skip,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to load people profiles" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CREATE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();

    // Bulk action support on selected profile IDs
    if (body?.bulkAction === "ARCHIVE" && Array.isArray(body?.ids)) {
      const delAuth = await requirePeopleAccess(PEOPLE_ACTIONS.DELETE);
      if (!delAuth.success) return delAuth.response;

      const validIds = body.ids
        .filter((id: string) => ObjectId.isValid(id))
        .map((id: string) => new ObjectId(id));
      const db = await getMongoDb();
      const now = new Date();
      const res = await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .updateMany(
          { _id: { $in: validIds }, softDeletedAt: null },
          { $set: { softDeletedAt: now, updatedBy: auth.context.userId, updatedAt: now } }
        );

      await logPeopleAudit({
        userId: auth.context.userId,
        action: "PEOPLE_BULK_ARCHIVE",
        newData: { count: res.modifiedCount },
        ipAddress: extractPublicClientIp(req),
      });

      return NextResponse.json({ success: true, modifiedCount: res.modifiedCount });
    }

    const allowDuplicateAction =
      body?.onDuplicate === "ADD_ROLES_IF_MATCH"
        ? "ADD_ROLES_IF_MATCH"
        : "ERROR";

    const created = await createPersonProfile(
      body,
      {
        userId: auth.context.userId,
        name: auth.context.name,
        ipAddress: extractPublicClientIp(req),
      },
      { allowDuplicateAction }
    );

    return NextResponse.json({ success: true, profile: created }, { status: 201 });
  } catch (error: any) {
    if (error?.code === "DUPLICATE_PERSON") {
      return NextResponse.json(
        {
          success: false,
          code: "DUPLICATE_PERSON",
          error: error.message,
          existingPerson: error.existingPerson,
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create person" },
      { status: 400 }
    );
  }
}
