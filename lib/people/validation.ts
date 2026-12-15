import { z } from "zod";
import {
  CONSENT_METHODS,
  PERSON_SOURCES,
  PERSON_TYPES,
  SKILL_LEVELS,
} from "@/lib/people/config";

export const personBankDetailsSchema = z.object({
  accountHolderName: z.string().max(120).optional().nullable(),
  bankName: z.string().max(120).optional().nullable(),
  accountNumber: z.string().max(40).optional().nullable(),
  ifscCode: z.string().max(20).optional().nullable(),
  upiId: z.string().max(100).optional().nullable(),
});

export const personGuardianSchema = z.object({
  name: z.string().max(120).optional().nullable(),
  relation: z.string().max(60).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  consentGiven: z.boolean().optional(),
  consentDate: z.string().optional().nullable(),
});

export const manualConsentInputSchema = z.object({
  obtained: z.boolean().default(false),
  purpose: z.string().max(300).default("PEOPLE_REGISTRY_AND_LEARNING"),
  method: z.enum(CONSENT_METHODS).default("PAPER"),
  date: z.string().optional().nullable(),
  proofStorageKey: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export const personInputSchema = z.object({
  isDraft: z.boolean().optional().default(false),
  salutation: z.string().max(20).optional().nullable(),
  pronoun: z.enum(["he", "she", "they"]).optional().nullable(),
  name: z.string().min(2, "Name is required (min 2 chars)").max(150),
  photoKey: z.string().optional().nullable(),
  gender: z.string().max(30).optional().nullable(),
  dob: z.string().optional().nullable(),
  mobile: z.string().min(5, "Mobile number is required").max(30),
  whatsapp: z.string().max(30).optional().nullable(),
  email: z.string().email("Valid email required").optional().nullable().or(z.literal("")),
  address: z.string().max(400).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  district: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().default("India"),
  emergencyContactName: z.string().max(120).optional().nullable(),
  emergencyContactPhone: z.string().max(30).optional().nullable(),
  bloodGroup: z.string().max(10).optional().nullable(),
  languages: z.array(z.string().max(40)).optional().default([]),
  skills: z.array(z.string().max(60)).optional().default([]),
  tags: z.array(z.string().max(60)).optional().default([]),
  skillLevel: z.enum(SKILL_LEVELS).optional().nullable(),
  resumeKey: z.string().optional().nullable(),
  resumeUrl: z.string().max(500).optional().nullable(),
  linkedinUrl: z.string().max(300).optional().nullable(),
  githubUrl: z.string().max(300).optional().nullable(),

  types: z.array(z.enum(PERSON_TYPES)).min(1).default(["STUDENT"]),
  source: z.enum(PERSON_SOURCES).default("ADMIN_MANUAL"),
  referredBy: z.string().max(150).optional().nullable(),

  // Student fields
  institution: z.string().max(200).optional().nullable(),
  degree: z.string().max(120).optional().nullable(),
  department: z.string().max(120).optional().nullable(),
  yearOrStandard: z.string().max(60).optional().nullable(),
  registerNumber: z.string().max(80).optional().nullable(),
  graduationYear: z.union([z.number().int().min(1970).max(2045), z.string()]).optional().nullable(),

  // Working professional fields
  company: z.string().max(150).optional().nullable(),
  designation: z.string().max(120).optional().nullable(),
  industry: z.string().max(120).optional().nullable(),
  yearsOfExperience: z.union([z.number().min(0).max(60), z.string()]).optional().nullable(),
  learningGoal: z.string().max(500).optional().nullable(),

  // Minor & IDs & Bank
  isMinor: z.boolean().optional().default(false),
  guardian: personGuardianSchema.optional().nullable(),
  aadhaar: z.string().max(20).optional().nullable(),
  pan: z.string().max(20).optional().nullable(),
  idDocumentKey: z.string().optional().nullable(),
  bankDetails: personBankDetailsSchema.optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),

  // Manual consent capture
  consent: manualConsentInputSchema.optional(),
});

export const personUpdateSchema = personInputSchema.partial();

export const publicCourseFormSchema = z.object({
  formType: z.enum(["COURSE_ENQUIRY", "COURSE_REGISTRATION"]),
  name: z.string().min(2).max(150),
  mobile: z.string().min(5).max(30),
  whatsapp: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  city: z.string().max(100).optional().nullable(),
  district: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  category: z.enum(["STUDENT", "WORKING_PROFESSIONAL", "CLUB_MEMBER"]).default("STUDENT"),
  institution: z.string().max(200).optional().nullable(),
  department: z.string().max(120).optional().nullable(),
  yearOrStandard: z.string().max(60).optional().nullable(),
  graduationYear: z.union([z.number().int(), z.string()]).optional().nullable(),
  company: z.string().max(150).optional().nullable(),
  designation: z.string().max(120).optional().nullable(),
  courseInterest: z.string().min(2).max(200),
  learningGoal: z.string().max(500).optional().nullable(),
  languages: z.array(z.string()).optional().default(["Tamil", "English"]),
  isMinor: z.boolean().optional().default(false),
  guardianName: z.string().max(120).optional().nullable(),
  guardianRelation: z.string().max(60).optional().nullable(),
  guardianPhone: z.string().max(30).optional().nullable(),
  guardianEmail: z.string().email().optional().nullable().or(z.literal("")),
  dpdpConsent: z.literal(true, {
    errorMap: () => ({ message: "DPDP consent is required to submit this form." }),
  }),
  resumeKey: z.string().optional().nullable(),
  // Honeypot must remain empty
  website_hp: z.string().optional().nullable(),
});

export function computeProfileCompleteness(profile: Record<string, any>): {
  score: number;
  missingFields: string[];
} {
  const checks: { field: string; label: string; ok: boolean }[] = [
    { field: "name", label: "Full Name", ok: Boolean(profile.name?.trim()) },
    { field: "mobileNormalized", label: "Mobile Number", ok: Boolean(profile.mobileNormalized) },
    { field: "email", label: "Email Address", ok: Boolean(profile.email?.trim()) },
    { field: "dob", label: "Date of Birth", ok: Boolean(profile.dob) },
    { field: "city", label: "City", ok: Boolean(profile.city?.trim()) },
    { field: "address", label: "Address", ok: Boolean(profile.address?.trim()) },
    {
      field: "resume",
      label: "Resume / CV",
      ok: Boolean(profile.resumeKey || (profile.resumeUrl && !profile.invalidResumeLink)),
    },
    ...(profile.invalidLinkedinLink
      ? [{ field: "linkedinUrl", label: "Valid LinkedIn URL", ok: false }]
      : []),
    {
      field: "consent",
      label: "DPDP Consent",
      ok: profile.consentStatus === "GRANTED",
    },
  ];

  const types: string[] = Array.isArray(profile.types) ? profile.types : [];
  if (types.includes("STUDENT") || types.includes("INTERN")) {
    checks.push(
      { field: "institution", label: "College / School", ok: Boolean(profile.institution?.trim()) },
      { field: "graduationYear", label: "Graduation Year", ok: Boolean(profile.graduationYear) }
    );
  }
  if (types.includes("WORKING_PROFESSIONAL")) {
    checks.push({
      field: "company",
      label: "Company / Organization",
      ok: Boolean(profile.company?.trim()),
    });
  }
  if (profile.isMinor) {
    checks.push({
      field: "guardian",
      label: "Guardian Name, Phone & Consent",
      ok: Boolean(
        profile.guardian?.name?.trim() &&
          profile.guardian?.phone?.trim() &&
          profile.guardian?.consentGiven
      ),
    });
  }

  const passed = checks.filter((c) => c.ok).length;
  const score = checks.length > 0 ? Math.round((passed / checks.length) * 100) : 0;
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.label);

  return { score, missingFields };
}

export interface FieldChangeEntry {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export function computeFieldChanges(
  before: Record<string, any>,
  after: Record<string, any>,
  trackedFields: string[]
): FieldChangeEntry[] {
  const changes: FieldChangeEntry[] = [];
  for (const field of trackedFields) {
    const oldVal = before[field] ?? null;
    const newVal = after[field] ?? null;
    if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
      changes.push({
        field,
        oldValue: field === "panEncrypted" || field === "bankDetails" ? "[REDACTED]" : oldVal,
        newValue: field === "panEncrypted" || field === "bankDetails" ? "[REDACTED]" : newVal,
      });
    }
  }
  return changes;
}
