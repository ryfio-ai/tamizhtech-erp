import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  listIssuedLetters,
  prefillLetterDraftData,
  saveLetterDraft,
} from "@/lib/people/letterIssuanceService";
import {
  LETTER_DOCUMENT_TYPES,
  LetterDocumentType,
} from "@/lib/people/letterSettingsService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const { searchParams } = new URL(req.url);
  if (searchParams.get("prefill") === "1") {
    const rawType = String(searchParams.get("documentType") || "INTERNSHIP_OFFER").toUpperCase();
    const documentType: LetterDocumentType = LETTER_DOCUMENT_TYPES.includes(
      rawType as LetterDocumentType
    )
      ? (rawType as LetterDocumentType)
      : "INTERNSHIP_OFFER";

    const data = await prefillLetterDraftData({
      documentType,
      personId: searchParams.get("personId"),
      applicationId: searchParams.get("applicationId"),
      hrEmployeeId: searchParams.get("hrEmployeeId"),
    });
    return NextResponse.json({ success: true, ...data });
  }

  const letters = await listIssuedLetters({
    documentType: searchParams.get("documentType") || undefined,
    status: searchParams.get("status") || undefined,
    personId: searchParams.get("personId") || undefined,
    applicationId: searchParams.get("applicationId") || undefined,
    search: searchParams.get("search") || undefined,
  });

  return NextResponse.json({ success: true, letters });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.INTERN_MANAGE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const draft = await saveLetterDraft(body, {
      userId: auth.context.userId,
      name: auth.context.name,
    });
    return NextResponse.json({ success: true, draft }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to save draft",
        missingFields: error?.missingFields || undefined,
      },
      { status: 400 }
    );
  }
}
