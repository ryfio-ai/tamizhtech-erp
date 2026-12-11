import React from "react";
import { renderToStream } from "@react-pdf/renderer";
import { NextResponse } from "next/server";
import { getSystemSettings } from "@/lib/settings";
import { getServerLogoDataUri, getServerSignatureDataUri } from "@/lib/serverLogo";
import { getInternshipApplicationById } from "@/lib/people/internshipService";
import {
  InternshipLetterPDFTemplate,
  InternshipLetterType,
} from "@/components/people/InternshipLetterPDFTemplate";

export async function renderInternshipLetterPdfResponse(
  applicationId: string,
  letterType: InternshipLetterType
): Promise<NextResponse> {
  const detail = await getInternshipApplicationById(applicationId);
  if (!detail || !detail.application || !detail.person) {
    return NextResponse.json(
      { success: false, error: "Internship application or person not found" },
      { status: 404 }
    );
  }

  const settings = await getSystemSettings();
  const logoSrc = getServerLogoDataUri();
  const signatureSrc = getServerSignatureDataUri();

  const { application, person, program, attendance } = detail;

  let presentDays = 0;
  let halfDays = 0;
  let leaveDays = 0;
  for (const a of attendance || []) {
    if (a.status === "PRESENT") presentDays += 1;
    else if (a.status === "HALF_DAY") halfDays += 1;
    else if (a.status === "ON_LEAVE" || a.status === "HOLIDAY") leaveDays += 1;
  }

  const stipendAmount =
    application.stipendOverride !== null && application.stipendOverride !== undefined
      ? Number(application.stipendOverride) || 0
      : program?.isPaid
      ? Number(program.stipendAmount) || 0
      : 0;

  // Explicitly pass ONLY company identity fields (never bank/UPI fields)
  const element = React.createElement(InternshipLetterPDFTemplate, {
    letterType,
    company: {
      name: settings.COMPANY_LEGAL_NAME || settings.COMPANY_NAME,
      tagline: settings.COMPANY_TAGLINE,
      address: settings.COMPANY_ADDRESS,
      phone: settings.COMPANY_PHONE,
      email: settings.COMPANY_EMAIL,
      website: settings.COMPANY_WEBSITE,
      gstin: settings.COMPANY_GSTIN?.trim() || undefined,
      pan: settings.COMPANY_PAN?.trim() || undefined,
    },
    logoSrc,
    signatureSrc,
    issueDate: new Date().toLocaleDateString("en-IN"),
    applicationNo: application.applicationNo,
    candidateName: person.name,
    personNo: person.personNo,
    institution: application.institution || person.institution,
    degree: person.degree,
    department: application.department || person.department,
    registerNumber: person.registerNumber,
    programTitle:
      program?.title || application.mappedProgramName || application.targetRole,
    duration: program?.duration || "3-6 Months",
    mode: program?.mode || "ONSITE_COIMBATORE",
    isPaid: stipendAmount > 0,
    stipendAmount,
    startDate: application.startDate,
    endDate: application.endDate,
    mentorName: application.mentorName,
    attendanceSummary: {
      totalLogged: attendance?.length || 0,
      presentDays,
      halfDays,
      leaveDays,
    },
    evaluation: application.evaluation || null,
  });

  const stream = await renderToStream(element as any);
  const res = new NextResponse(stream as any);
  res.headers.set("Content-Type", "application/pdf");
  res.headers.set(
    "Content-Disposition",
    `inline; filename="${letterType}-${application.applicationNo}.pdf"`
  );
  res.headers.set("Cache-Control", "no-store");
  return res;
}
