import { NextRequest, NextResponse } from "next/server";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import {
  checkPeoplePublicRateLimit,
  extractPublicClientIp,
  isHoneypotTriggered,
} from "@/lib/people/publicSecurity";
import { publicCourseFormSchema } from "@/lib/people/validation";
import { createPersonProfile } from "@/lib/people/registryService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isPeopleModuleEnabled()) {
    return NextResponse.json(
      { success: false, error: "Module disabled" },
      { status: 404 }
    );
  }

  const ip = extractPublicClientIp(req);
  const rate = await checkPeoplePublicRateLimit(ip, "public_form", 12, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many submissions from this IP. Please try again shortly.",
      },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    if (isHoneypotTriggered(body)) {
      return NextResponse.json(
        { success: false, error: "Invalid submission" },
        { status: 400 }
      );
    }

    const parsed = publicCourseFormSchema.parse(body);

    if (parsed.isMinor && (!parsed.guardianName?.trim() || !parsed.guardianPhone?.trim())) {
      return NextResponse.json(
        {
          success: false,
          error: "Guardian name and phone are required for minor applicants.",
        },
        { status: 400 }
      );
    }

    const person = await createPersonProfile(
      {
        name: parsed.name,
        mobile: parsed.mobile,
        whatsapp: parsed.whatsapp || parsed.mobile,
        email: parsed.email || undefined,
        city: parsed.city || undefined,
        district: parsed.district || undefined,
        state: parsed.state || undefined,
        institution: parsed.institution || undefined,
        department: parsed.department || undefined,
        yearOrStandard: parsed.yearOrStandard || undefined,
        graduationYear: parsed.graduationYear || undefined,
        company: parsed.company || undefined,
        designation: parsed.designation || undefined,
        learningGoal: `[${parsed.formType}] ${parsed.courseInterest}${
          parsed.learningGoal ? ` — ${parsed.learningGoal}` : ""
        }`,
        languages: parsed.languages,
        tags: [
          parsed.formType === "COURSE_REGISTRATION"
            ? "Course registration"
            : "Course enquiry",
        ],
        types: [parsed.category],
        source: "PUBLIC_FORM",
        resumeKey: parsed.resumeKey || undefined,
        isMinor: parsed.isMinor,
        guardian: parsed.isMinor
          ? {
              name: parsed.guardianName || "",
              relation: parsed.guardianRelation || "Parent",
              phone: parsed.guardianPhone || "",
              email: parsed.guardianEmail || "",
              consentGiven: true,
              consentDate: new Date().toISOString(),
            }
          : undefined,
        consent: {
          obtained: true,
          purpose:
            parsed.formType === "COURSE_REGISTRATION"
              ? "COURSE_REGISTRATION_AND_TRAINING"
              : "COURSE_ENQUIRY_AND_CALLBACK",
          method: "PUBLIC_FORM",
        },
      },
      { userId: "PUBLIC_FORM", name: parsed.name, ipAddress: ip },
      { allowDuplicateAction: "ADD_ROLES_IF_MATCH" }
    );

    return NextResponse.json(
      {
        success: true,
        personNo: person?.personNo,
        message: "Thank you! Your details have been recorded successfully.",
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Invalid form submission" },
      { status: 400 }
    );
  }
}
