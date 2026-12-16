import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  DEFAULT_LETTER_TEMPLATES,
  getRawLetterSettings,
  LETTER_DOCUMENT_TYPES,
  LetterDocumentType,
  resolveServerLetterVisualAssets,
} from "@/lib/people/letterSettingsService";
import { renderLetterBufferFromProps } from "@/lib/people/letterIssuanceService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const rawSettings = await getRawLetterSettings();
    const rawDocType = String(body.documentType || body.letterType || "INTERNSHIP_OFFER").toUpperCase();
    const documentType: LetterDocumentType = LETTER_DOCUMENT_TYPES.includes(rawDocType as LetterDocumentType)
      ? (rawDocType as LetterDocumentType)
      : "INTERNSHIP_OFFER";

    const signatoryChoice =
      body.signatoryChoice ||
      rawSettings.defaultSignatoryByType[documentType] ||
      "A";

    // Strictly DRAFT preview: includeRealSignatures = false so raw signatures never leak into preview
    const assets = await resolveServerLetterVisualAssets(
      rawSettings,
      signatoryChoice,
      false
    );

    const sampleByType: Record<LetterDocumentType, Record<string, any>> = {
      INTERNSHIP_OFFER: {
        salutation: "Ms.",
        fullNameOnly: "Krishna Kumari",
        pronoun: "she",
        city: "Coimbatore",
        registerNumber: "710124106029",
        institution: "Adithya Institute of Technology",
        degree: "B.E.",
        department: "Electronics and Communication Engineering",
        yearOfStudy: "III Year",
        role: "Technical Staff Intern",
        durationWeeks: 6,
        startDateFormatted: "01 December 2026",
        modeLabel: "Onsite (Coimbatore)",
        isPaid: false,
        stipendAmount: 0,
        showModeRow: true,
        showStipendRow: true,
        ndaRequired: true,
      },
      FULL_TIME_OFFER: {
        salutation: "Mr.",
        fullNameOnly: "Arjun Karthik",
        pronoun: "he",
        city: "Coimbatore",
        designation: "Embedded Firmware Engineer",
        department: "R&D Engineering",
        workLocation: "Coimbatore",
        dateOfJoiningFormatted: "05 January 2027",
        employmentType: "Full-time",
        annualCtcDigits: 600000,
        annualCtcWords: "Rupees Six Lakhs Only",
        probationPeriod: "6 Months",
        noticePeriod: "60 Days",
        reportingTo: "Founder & Managing Director",
        workingDaysHours: "Monday to Saturday, 9:30 AM – 6:00 PM",
        acceptByFormatted: "20 December 2026",
      },
      INTERNSHIP_CERTIFICATE: {
        salutation: "Ms.",
        fullNameOnly: "Krishna Kumari",
        pronoun: "she",
        city: "Coimbatore",
        registerNumber: "710124106029",
        institution: "Adithya Institute of Technology",
        degree: "B.E.",
        department: "Electronics and Communication Engineering",
        yearOfStudy: "III Year",
        role: "Technical Staff Intern",
        durationWeeks: 6,
        startDateFormatted: "01 December 2026",
        endDateFormatted: "12 January 2027",
        projectsText: "STM32 Motor Controller Firmware & PCB Bring-up",
        projectSummary: "STM32 motor controller firmware validation and PCB testing",
        performanceText: "92/100 (Grade A+)",
        showPerformanceRow: true,
        conductText: "exemplary dedication and professional conduct",
      },
      EXPERIENCE_CERTIFICATE: {
        salutation: "Mr.",
        fullNameOnly: "Prakash Raj",
        pronoun: "he",
        employeeId: "TT-EMP-001",
        designation: "Robotics Systems Engineer",
        department: "Robotics & Automation",
        joiningDateFormatted: "10 June 2024",
        relievingDateFormatted: "30 November 2026",
        isCurrentEmployee: false,
        conductText: "good",
      },
      BONAFIDE_LETTER: {
        salutation: "Ms.",
        fullNameOnly: "Krishna Kumari",
        pronoun: "she",
        city: "Coimbatore",
        registerNumber: "710124106029",
        institution: "Adithya Institute of Technology",
        degree: "B.E.",
        department: "Electronics and Communication Engineering",
        yearOfStudy: "III Year",
        role: "Technical Staff Intern",
        durationWeeks: 6,
        startDateFormatted: "01 December 2026",
        modeLabel: "Onsite (Coimbatore)",
        isPaid: false,
        stipendAmount: 0,
        showModeRow: true,
        showStipendRow: true,
        ndaRequired: true,
        bonafidePurpose: "academic college records",
      },
    };

    const { pdfBuffer } = await renderLetterBufferFromProps(
      {
        documentType,
        letterNo: "DRAFT",
        issueDateFormatted: "01 December 2026",
        isDraft: true,
        company: {
          companyNameHeader: body.companyNameHeader || rawSettings.companyNameHeader,
          companyNameBody: body.companyNameBody || rawSettings.companyNameBody,
          cin: body.cin || rawSettings.cin,
          registeredOfficeAddress:
            body.registeredOfficeAddress ||
            rawSettings.registeredOfficeAddress ||
            "Salem Registered Office (Enter in Settings)",
          communicationAddress:
            body.communicationAddress || rawSettings.communicationAddress,
          website: body.website || rawSettings.website,
          email: body.email || rawSettings.email,
          phone: body.phone || rawSettings.phone,
        },
        logoDataUri: assets.logoDataUri,
        logoSvgXml: assets.logoSvgXml,
        signatories: assets.signatories,
        template:
          body.templates?.[documentType] ||
          rawSettings.templates?.[documentType] ||
          DEFAULT_LETTER_TEMPLATES[documentType],
        ...(sampleByType[documentType] as any),
      },
      { applyEncryptionLock: false, applyDigitalSignature: false }
    );

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="letterhead-preview-${documentType}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to generate preview PDF" },
      { status: 400 }
    );
  }
}
