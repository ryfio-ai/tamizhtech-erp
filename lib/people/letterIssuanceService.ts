import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { ObjectId } from "mongodb";
import { put } from "@vercel/blob";
import QRCode from "qrcode";
import prisma from "@/lib/prisma";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { logPeopleAudit } from "@/lib/people/auth";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { encryptSensitiveBuffer } from "@/lib/people/crypto";
import { allocatePeopleSequence } from "@/lib/people/sequences";
import {
  getLocalPeopleUploadDir,
  readEncryptedPeopleDocument,
} from "@/lib/people/storage";
import { getInternshipApplicationById } from "@/lib/people/internshipService";
import {
  DEFAULT_PREFIX_BY_TYPE,
  DEFAULT_VERIFY_BASE_URL,
  getRawLetterSettings,
  LETTER_DOCUMENT_TYPES,
  LetterDocumentType,
  LetterSettingsRecord,
  resolveServerLetterVisualAssets,
  SignatoryChoice,
} from "@/lib/people/letterSettingsService";
import {
  buildLetterEmailDraftContent,
  dispatchIssuedLetterEmail,
} from "@/lib/people/letterEmailService";
import {
  lockPdfDisallowEditingWithKey,
  resolveSigningCertFromEnv,
  signPdfWithPkcs12,
} from "@/lib/people/pdfSecurity";
import {
  buildCustomLetterheadPdf,
  buildFlattenedImageOnlyPdf,
  cleanTemplateEscapes,
  CustomLetterheadPdfProps,
  OfficialLetterPdfProps,
  SalaryBreakupRow,
} from "@/lib/people/rasterPdfEngine";

export type IssuedLetterStatus =
  | "DRAFT"
  | "APPROVED_SENT"
  | "APPROVED_NOT_SENT"
  | "REVOKED"
  | "SUPERSEDED";

export type OfferAcceptanceStatus = "OFFER_SENT" | "ACCEPTED" | "DECLINED" | "LAPSED";

export type ConductGrade = "good" | "very good" | "excellent" | "exemplary";

export interface LetterDraftPayload {
  documentType: LetterDocumentType;
  personId?: string | null;
  applicationId?: string | null;
  hrEmployeeId?: string | null;
  reissueOfLetterId?: string | null;
  signatoryChoice: SignatoryChoice;

  salutation: string;
  fullNameOnly: string;
  pronoun?: "he" | "she" | "they" | string | null;
  candidateEmail?: string | null;
  city?: string | null;

  // Internship offer / bonafide / certificate
  registerNumber?: string | null;
  institution?: string | null;
  degree?: string | null;
  department?: string | null;
  yearOfStudy?: string | null;
  role?: string | null;
  durationWeeks?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  modeLabel?: string | null;
  isPaid?: boolean;
  stipendAmount?: number | null;
  showModeRow?: boolean;
  showStipendRow?: boolean;
  ndaRequired?: boolean;
  bonafidePurpose?: string | null;
  projectsText?: string | null;
  projectSummary?: string | null;
  performanceText?: string | null;
  showPerformanceRow?: boolean;
  conductText?: string | null;
  completedOverrideNote?: string | null;

  // Full-time offer
  designation?: string | null;
  workLocation?: string | null;
  dateOfJoining?: string | null;
  employmentType?: string | null;
  annualCtcDigits?: number | null;
  annualCtcWords?: string | null;
  probationPeriod?: string | null;
  noticePeriod?: string | null;
  reportingTo?: string | null;
  workingDaysHours?: string | null;
  acceptBy?: string | null;
  salaryBreakupRows?: SalaryBreakupRow[];

  // Experience certificate
  employeeId?: string | null;
  joiningDate?: string | null;
  relievingDate?: string | null;
  isCurrentEmployee?: boolean;
}

const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatLongDateDDMonthYYYY(input?: string | Date | null): string {
  if (!input) return "";
  const d =
    input instanceof Date
      ? input
      : /^\d{4}-\d{2}-\d{2}$/.test(String(input).trim())
      ? new Date(`${String(input).trim()}T00:00:00Z`)
      : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input || "");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = MONTHS_FULL[d.getUTCMonth()];
  const yyyy = d.getUTCFullYear();
  return `${dd} ${mm} ${yyyy}`;
}

export function parseDurationWeeks(
  durationText?: string | null,
  explicitWeeks?: number | string | null
): number | null {
  if (explicitWeeks !== undefined && explicitWeeks !== null && String(explicitWeeks).trim() !== "") {
    const n = Number(explicitWeeks);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  const s = String(durationText || "").toLowerCase();
  const weekMatch = s.match(/(\d+)\s*-?\s*weeks?/i);
  if (weekMatch) return Number(weekMatch[1]);
  const monthMatch = s.match(/(\d+)\s*-?\s*months?/i);
  if (monthMatch) return Number(monthMatch[1]) * 4;
  return null;
}

export function formatModeDisplay(mode?: string | null): string | null {
  if (!mode) return null;
  const upper = mode.toUpperCase();
  if (upper === "ONSITE_COIMBATORE") return "Onsite (Coimbatore)";
  if (upper === "REMOTE") return "Remote";
  if (upper === "HYBRID") return "Hybrid";
  return mode;
}

export function resolveVerifyBaseUrl(
  settings?: Pick<LetterSettingsRecord, "verifyBaseUrl"> | null,
  requestOrigin?: string
): string {
  const configured = settings?.verifyBaseUrl?.trim();
  const chosen = configured || DEFAULT_VERIFY_BASE_URL || requestOrigin || "https://tamizhtech-erp.vercel.app";
  return chosen.replace(/\/+$/, "");
}

/**
 * Checks that the configured public verify base URL responds before issuing an irreversible official document.
 */
export async function checkVerifyUrlReachable(verifyBaseUrl: string): Promise<{
  ok: boolean;
  statusCode?: number;
  reason?: string;
}> {
  const probeUrl = `${verifyBaseUrl.replace(/\/+$/, "")}/api/v2/people/public/verify-letter/ping`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(probeUrl, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.status >= 500) {
      return {
        ok: false,
        statusCode: res.status,
        reason: `Verification endpoint returned HTTP ${res.status}`,
      };
    }
    return { ok: true, statusCode: res.status };
  } catch (err: any) {
    return {
      ok: false,
      reason: err?.name === "AbortError" ? "Timed out after 5s" : err?.message || "Network error",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function finalizeProtectedLetterPdf(
  rawPdf: Buffer,
  options?: { applyEncryptionLock?: boolean; applyDigitalSignature?: boolean }
): Promise<{
  pdfBuffer: Buffer;
  sha256Hash: string;
  digitallySigned: boolean;
  signerSubject: string | null;
}> {
  let working = rawPdf;
  let fileEncryptionKey: Buffer | undefined;

  if (options?.applyEncryptionLock !== false) {
    const locked = lockPdfDisallowEditingWithKey(working, process.env.PEOPLE_ENCRYPTION_KEY);
    working = locked.pdf;
    fileEncryptionKey = locked.fileEncryptionKey;
  }

  let digitallySigned = false;
  let signerSubject: string | null = null;
  if (options?.applyDigitalSignature !== false) {
    const cert = resolveSigningCertFromEnv();
    if (cert) {
      const res = signPdfWithPkcs12(
        working,
        cert.p12Buffer,
        cert.password,
        undefined,
        fileEncryptionKey
      );
      working = res.signedPdf;
      digitallySigned = true;
      signerSubject = res.signerCommonName;
    }
  }

  const sha256Hash = crypto.createHash("sha256").update(working).digest("hex");
  return { pdfBuffer: working, sha256Hash, digitallySigned, signerSubject };
}

export async function renderLetterBufferFromProps(
  props: OfficialLetterPdfProps,
  options?: { applyEncryptionLock?: boolean; applyDigitalSignature?: boolean }
): Promise<{
  pdfBuffer: Buffer;
  sha256Hash: string;
  digitallySigned: boolean;
  signerSubject: string | null;
}> {
  const raw = buildFlattenedImageOnlyPdf(props);
  return finalizeProtectedLetterPdf(raw, options);
}

export interface CustomLetterheadRequest {
  mode: "preview" | "download";
  signatoryChoice?: SignatoryChoice;
  issueDate?: string;
  externalRef?: string;
  recipientBlock?: string;
  title?: string;
  subject?: string;
  salutation?: string;
  bodyContent: string;
  closingLine?: string;
  includeQr?: boolean;
  requestOrigin?: string;
}

export async function generateCustomLetterheadDocument(
  input: CustomLetterheadRequest,
  actor: { userId: string; name?: string | null }
): Promise<{
  pdfBuffer: Buffer;
  filename: string;
  sha256Hash: string;
  letterNo: string | null;
  verificationId: string | null;
  recordId: string | null;
}> {
  const settings = await getRawLetterSettings();
  const isDraft = input.mode !== "download";
  const bodyContent = String(input.bodyContent || "").trim();
  if (!bodyContent) {
    throw new Error("Center body content is required.");
  }

  const isCertification = Boolean(input.includeQr);
  const rawIso = String(input.issueDate || "").trim();
  const issueDateIso = /^\d{4}-\d{2}-\d{2}$/.test(rawIso)
    ? rawIso
    : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const validDate = new Date(`${issueDateIso}T12:00:00+05:30`);
  const issueDateFormatted = formatLongDateDDMonthYYYY(validDate);
  const signatoryChoice = input.signatoryChoice || "A";

  const assets = await resolveServerLetterVisualAssets(
    settings,
    signatoryChoice,
    !isDraft
  );

  const baseUrl = resolveVerifyBaseUrl(settings, input.requestOrigin);
  let verificationId: string | null = null;
  let verifyUrl: string | undefined;
  let qrDataUri: string | undefined;
  let trackedLetterNo: string | null = null;

  if (!isDraft) {
    const yy = validDate.getFullYear();
    trackedLetterNo = isCertification
      ? await allocatePeopleSequence(`CUSTOM_CERT_${yy}`, `TTPL/CERT/${yy}/`, 4)
      : await allocatePeopleSequence(`CUSTOM_LTR_${yy}`, `TTPL/LTR/${yy}/`, 4);

    verificationId = crypto.randomBytes(12).toString("hex");
    if (isCertification) {
      verifyUrl = `${baseUrl}/people-public/verify/letter/${verificationId}`;
      qrDataUri = await QRCode.toDataURL(verifyUrl, {
        margin: 1,
        width: 260,
        errorCorrectionLevel: "M",
      });
    }
  }

  const customProps: CustomLetterheadPdfProps = {
    company: {
      companyNameHeader: settings.companyNameHeader,
      companyNameBody: settings.companyNameBody,
      cin: settings.cin,
      registeredOfficeAddress: settings.registeredOfficeAddress,
      communicationAddress: settings.communicationAddress,
      website: settings.website,
      email: settings.email,
      phone: settings.phone,
    },
    logoDataUri: assets.logoDataUri,
    logoSvgXml: assets.logoSvgXml,
    signatories: assets.signatories,
    issueDateFormatted,
    refNo: trackedLetterNo || "",
    recipientBlock: input.recipientBlock || "",
    title: input.title || "",
    subject: input.subject || "",
    salutation: input.salutation || "",
    bodyContent,
    closingLine: input.closingLine || "Yours sincerely,",
    isDraft,
    includeQr: isCertification,
    verifyUrl,
    verifyBaseUrl: baseUrl,
    qrDataUri,
  };

  const rawPdf = buildCustomLetterheadPdf(customProps);
  const { pdfBuffer, sha256Hash, digitallySigned, signerSubject } =
    await finalizeProtectedLetterPdf(rawPdf, {
      applyEncryptionLock: !isDraft,
      applyDigitalSignature: !isDraft,
    });

  let recordId: string | null = null;
  if (!isDraft && verificationId && trackedLetterNo) {
    await ensurePeopleIndexes();
    const db = await getMongoDb();
    const col = db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS);
    const pdfStorageKey = await saveEncryptedIssuedPdf({
      buffer: pdfBuffer,
      letterNo: trackedLetterNo,
      sha256Hash,
      actorId: actor.userId,
    });
    const recipientName =
      (input.recipientBlock || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean) ||
      input.title?.trim() ||
      input.subject?.trim() ||
      (isCertification ? "Custom Certificate Recipient" : "Official Letter Recipient");
    const signedByText =
      assets.signatories.length > 0
        ? assets.signatories.map((s) => `${s.name}, ${s.designation}`).join(" & ")
        : "No Signature Block";

    const docType = isCertification ? "CUSTOM_CERTIFICATION" : "CUSTOM_LETTER";
    const now = new Date();
    const insertRes = await col.insertOne({
      documentType: docType,
      customDocument: true,
      isCertification,
      letterNo: trackedLetterNo,
      verificationId,
      sha256Hash,
      pdfStorageKey,
      signatoryChoice,
      signedByText,
      digitallySigned,
      signerSubject,
      status: "ISSUED",
      issueDateIso,
      issuedAt: now,
      issuedBy: actor.userId,
      issuedByName: actor.name || null,
      snapshot: {
        documentType: docType,
        companyNameHeader: settings.companyNameHeader,
        companyNameBody: settings.companyNameBody,
        cin: settings.cin,
        registeredOfficeAddress: settings.registeredOfficeAddress,
        studentDisplayName: recipientName,
        institutionOrDesignation:
          input.subject?.trim() || input.title?.trim() || (isCertification ? "Certification" : "Official Letter"),
        role: input.title?.trim() || input.subject?.trim() || (isCertification ? "Custom Certification" : "Custom Letter"),
        periodText: issueDateFormatted,
        issueDateFormatted,
        issueDateIso,
        signedByText,
      },
      customSnapshot: {
        to: String(input.recipientBlock || ""),
        title: String(input.title || ""),
        subject: String(input.subject || ""),
        salutation: String(input.salutation || ""),
        body: bodyContent,
        closingLine: String(input.closingLine || "Yours sincerely,"),
        issueDateIso,
        issueDateFormatted,
        signatoryChoice,
        signedByText,
        externalRef: input.externalRef ? String(input.externalRef).trim() : null,
      },
      createdAt: now,
      updatedAt: now,
    });
    recordId = insertRes.insertedId.toString();

    await logPeopleAudit({
      userId: actor.userId,
      action: "CUSTOM_LETTERHEAD_PDF_DOWNLOADED",
      entityId: recordId,
      newData: {
        letterNo: trackedLetterNo,
        verificationId,
        documentType: docType,
        signatoryChoice,
        includeQr: isCertification,
        sha256Hash,
      },
    });
  }

  const safeRef = (trackedLetterNo || input.title || "Letterhead")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);

  return {
    pdfBuffer,
    filename: `TamizhTech_${safeRef || "Letterhead"}_${issueDateIso}.pdf`,
    sha256Hash,
    letterNo: trackedLetterNo,
    verificationId,
    recordId,
  };
}

export function validateLetterReadiness(
  payload: LetterDraftPayload,
  settings: LetterSettingsRecord,
  linkedApplicationStage?: string | null
): { ready: boolean; missingFields: string[] } {
  const missing: string[] = [];

  if (!settings.registeredOfficeAddress?.trim()) {
    missing.push("Registered Office Address (in Letterhead, Signatory & Email settings)");
  }
  if (!settings.cin?.trim()) missing.push("Company CIN");
  if (!settings.verifyBaseUrl?.trim()) missing.push("Verify Base URL in Letterhead settings");
  if (!payload.salutation?.trim()) missing.push("Salutation (Mr./Ms./Dr.)");
  if (!payload.fullNameOnly?.trim()) missing.push("Candidate / Employee Name");

  const t = payload.documentType;
  if (t === "INTERNSHIP_OFFER" || t === "BONAFIDE_LETTER") {
    if (!payload.registerNumber?.trim()) missing.push("Register Number");
    if (!payload.institution?.trim()) missing.push("Institution");
    if (!payload.degree?.trim()) missing.push("Degree");
    if (!payload.department?.trim()) missing.push("Department");
    if (!payload.yearOfStudy?.trim()) missing.push("Year of Study");
    if (!payload.role?.trim() || payload.role.startsWith("Unmapped:")) {
      missing.push("Internship Role / Mapped Program");
    }
    if (!payload.durationWeeks || Number(payload.durationWeeks) <= 0) {
      missing.push("Duration in Weeks");
    }
    if (!payload.startDate?.trim()) missing.push("Internship Start Date");
  } else if (t === "FULL_TIME_OFFER") {
    if (!payload.designation?.trim()) missing.push("Designation");
    if (!payload.department?.trim()) missing.push("Department");
    if (!payload.workLocation?.trim()) missing.push("Work Location");
    if (!payload.dateOfJoining?.trim()) missing.push("Date of Joining");
    if (!payload.employmentType?.trim()) missing.push("Employment Type");
    if (
      payload.annualCtcDigits === undefined ||
      payload.annualCtcDigits === null ||
      Number(payload.annualCtcDigits) <= 0
    ) {
      missing.push("Annual CTC (in figures)");
    }
    if (!payload.annualCtcWords?.trim()) missing.push("Annual CTC (in words)");
    if (!payload.probationPeriod?.trim()) missing.push("Probation Period");
    if (!payload.noticePeriod?.trim()) missing.push("Notice Period");
    if (!payload.reportingTo?.trim()) missing.push("Reporting To");
    if (!payload.workingDaysHours?.trim()) missing.push("Working Days/Hours");
    if (!payload.acceptBy?.trim()) missing.push("Accept By Date");
  } else if (t === "INTERNSHIP_CERTIFICATE") {
    if (!payload.registerNumber?.trim()) missing.push("Register Number");
    if (!payload.institution?.trim()) missing.push("Institution");
    if (!payload.degree?.trim()) missing.push("Degree");
    if (!payload.department?.trim()) missing.push("Department");
    if (!payload.yearOfStudy?.trim()) missing.push("Year of Study");
    if (!payload.role?.trim()) missing.push("Internship Role");
    if (!payload.durationWeeks || Number(payload.durationWeeks) <= 0) {
      missing.push("Duration in Weeks");
    }
    if (!payload.startDate?.trim()) missing.push("Start Date");
    if (!payload.endDate?.trim()) missing.push("End Date");
    if (!payload.projectsText?.trim() && !payload.projectSummary?.trim()) {
      missing.push("Project(s) Summary");
    }
    if (!payload.conductText?.trim()) missing.push("Conduct Assessment");
    if (
      linkedApplicationStage &&
      linkedApplicationStage !== "COMPLETED" &&
      !payload.completedOverrideNote?.trim()
    ) {
      missing.push(
        `Internship application is ${linkedApplicationStage} (must be COMPLETED or supply an admin override note)`
      );
    }
  } else if (t === "EXPERIENCE_CERTIFICATE") {
    if (!payload.employeeId?.trim()) missing.push("Employee ID");
    if (!payload.designation?.trim()) missing.push("Designation");
    if (!payload.department?.trim()) missing.push("Department");
    if (!payload.joiningDate?.trim()) missing.push("Date of Joining");
    if (!payload.isCurrentEmployee && !payload.relievingDate?.trim()) {
      missing.push("Date of Relieving (or mark Currently Employed)");
    }
    if (!payload.conductText?.trim()) missing.push("Conduct Assessment");
  }

  return { ready: missing.length === 0, missingFields: missing };
}

export async function prefillLetterDraftData(params: {
  documentType: LetterDocumentType;
  personId?: string | null;
  applicationId?: string | null;
  hrEmployeeId?: string | null;
}): Promise<{
  prefill: LetterDraftPayload;
  person: Record<string, any> | null;
  linkedApplicationStage: string | null;
  ready: boolean;
  missingFields: string[];
}> {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const settings = await getRawLetterSettings();

  let person: Record<string, any> | null = null;
  let app: Record<string, any> | null = null;
  let prog: Record<string, any> | null = null;
  let hrEmp: Record<string, any> | null = null;

  if (params.applicationId) {
    const detail = await getInternshipApplicationById(params.applicationId);
    if (detail) {
      app = detail.application;
      prog = detail.program;
      person = detail.person;
    }
  }

  if (!person && params.personId && ObjectId.isValid(params.personId)) {
    const pDoc = await db
      .collection(PEOPLE_COLLECTIONS.PROFILES)
      .findOne({ _id: new ObjectId(params.personId), softDeletedAt: null });
    if (pDoc) {
      person = { ...pDoc, id: pDoc._id.toString() };
    }
  }

  if (params.hrEmployeeId) {
    try {
      const emp = await prisma.employee.findFirst({
        where: ObjectId.isValid(params.hrEmployeeId)
          ? { id: params.hrEmployeeId }
          : { employeeId: params.hrEmployeeId },
        include: { user: { select: { email: true } } },
      });
      if (emp) hrEmp = emp as any;
    } catch {
      // ignore if prisma DB offline in unit test context
    }
  }

  const stipendAmount =
    app?.stipendOverride !== null && app?.stipendOverride !== undefined
      ? Number(app.stipendOverride) || 0
      : prog?.isPaid
      ? Number(prog.stipendAmount) || 0
      : 0;

  const projectNames = Array.isArray(app?.tasks)
    ? app.tasks.map((t: any) => t.title).filter(Boolean).join(", ")
    : "";

  const perfText =
    app?.evaluation?.totalScore !== undefined
      ? `${app.evaluation.totalScore}/100 (Grade ${app.evaluation.grade || "A"})`
      : "";

  const prefill: LetterDraftPayload = {
    documentType: params.documentType,
    personId: person?.id || params.personId || null,
    applicationId: app?.id || params.applicationId || null,
    hrEmployeeId: hrEmp?.employeeId || params.hrEmployeeId || null,
    reissueOfLetterId: null,
    signatoryChoice: settings.defaultSignatoryByType[params.documentType] || "A",

    salutation: person?.salutation || "",
    fullNameOnly:
      person?.name ||
      (hrEmp ? `${hrEmp.firstName} ${hrEmp.lastName}`.trim() : ""),
    pronoun: person?.pronoun || "they",
    candidateEmail: person?.email || hrEmp?.user?.email || "",
    city: person?.city || "Coimbatore",

    registerNumber: person?.registerNumber || "",
    institution: app?.institution || person?.institution || "",
    degree: person?.degree || "",
    department:
      app?.department || person?.department || hrEmp?.department || "",
    yearOfStudy: person?.yearOrStandard || "",
    role: prog?.title || app?.mappedProgramName || app?.targetRole || "",
    durationWeeks: parseDurationWeeks(prog?.duration),
    startDate: app?.startDate || "",
    endDate: app?.endDate || "",
    modeLabel: formatModeDisplay(prog?.mode || "ONSITE_COIMBATORE"),
    isPaid: stipendAmount > 0,
    stipendAmount,
    showModeRow: true,
    showStipendRow: true,
    ndaRequired: true,
    bonafidePurpose: "academic college records and permission",
    projectsText: projectNames,
    projectSummary: projectNames,
    performanceText: perfText,
    showPerformanceRow: Boolean(perfText),
    conductText: "good",
    completedOverrideNote: "",

    designation: hrEmp?.designation || person?.designation || "",
    workLocation: "Coimbatore",
    dateOfJoining: "",
    employmentType: "Full-time",
    annualCtcDigits: null,
    annualCtcWords: "",
    probationPeriod: "6 Months",
    noticePeriod: "60 Days",
    reportingTo: "Founder & Managing Director",
    workingDaysHours: "Monday to Saturday, 9:30 AM – 6:00 PM",
    acceptBy: "",
    salaryBreakupRows: [],

    employeeId: hrEmp?.employeeId || "",
    joiningDate: "",
    relievingDate: "",
    isCurrentEmployee: hrEmp?.status === "ACTIVE",
  };

  const readiness = validateLetterReadiness(prefill, settings, app?.stage || null);
  return {
    prefill,
    person,
    linkedApplicationStage: app?.stage || null,
    ready: readiness.ready,
    missingFields: readiness.missingFields,
  };
}

export async function saveLetterDraft(
  input: LetterDraftPayload & { draftId?: string },
  actor: { userId: string; name?: string | null }
) {
  await ensurePeopleIndexes();
  if (!LETTER_DOCUMENT_TYPES.includes(input.documentType)) {
    throw new Error("Invalid documentType.");
  }

  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS);
  const settings = await getRawLetterSettings();

  let linkedStage: string | null = null;
  if (input.applicationId) {
    const appDetail = await getInternshipApplicationById(input.applicationId);
    linkedStage = appDetail?.application?.stage || null;
  }

  const readiness = validateLetterReadiness(input, settings, linkedStage);
  if (!readiness.ready) {
    const err = new Error(
      `Missing required fields: ${readiness.missingFields.join("; ")}`
    );
    (err as any).missingFields = readiness.missingFields;
    throw err;
  }

  const now = new Date();
  const normalizedDraft = {
    documentType: input.documentType,
    personId: input.personId || null,
    applicationId: input.applicationId || null,
    hrEmployeeId: input.hrEmployeeId || null,
    reissueOfLetterId: input.reissueOfLetterId || null,
    signatoryChoice:
      input.signatoryChoice ||
      settings.defaultSignatoryByType[input.documentType] ||
      "A",
    draftData: {
      ...input,
      conductText: input.conductText || "good",
      signatoryChoice:
        input.signatoryChoice ||
        settings.defaultSignatoryByType[input.documentType] ||
        "A",
    },
    candidateName: [input.salutation, input.fullNameOnly].filter(Boolean).join(" "),
    updatedBy: actor.userId,
    updatedAt: now,
  };

  if (input.draftId && ObjectId.isValid(input.draftId)) {
    const existing = await col.findOne({ _id: new ObjectId(input.draftId) });
    if (!existing) throw new Error("Draft not found.");
    if (existing.status !== "DRAFT") {
      throw new Error("Only DRAFT documents can be edited.");
    }
    await col.updateOne(
      { _id: new ObjectId(input.draftId) },
      { $set: normalizedDraft }
    );
    await logPeopleAudit({
      userId: actor.userId,
      action: "LETTER_DRAFT_UPDATED",
      entityId: input.draftId,
      newData: {
        documentType: input.documentType,
        candidateName: normalizedDraft.candidateName,
      },
    });
    return { id: input.draftId, status: "DRAFT" as const, letterNo: null };
  }

  const insertDoc = {
    ...normalizedDraft,
    letterNo: null,
    verificationId: null,
    status: "DRAFT" as IssuedLetterStatus,
    offerAcceptanceStatus:
      input.documentType === "FULL_TIME_OFFER"
        ? ("OFFER_SENT" as OfferAcceptanceStatus)
        : null,
    snapshot: null,
    pdfStorageKey: null,
    sha256Hash: null,
    digitallySigned: false,
    signerSubject: null,
    signedByText: null,
    createdBy: actor.userId,
    createdByName: actor.name || null,
    createdAt: now,
    issuedBy: null,
    issuedAt: null,
  };

  const res = await col.insertOne(insertDoc);
  await logPeopleAudit({
    userId: actor.userId,
    action: "LETTER_DRAFT_CREATED",
    entityId: res.insertedId.toString(),
    newData: {
      documentType: input.documentType,
      candidateName: normalizedDraft.candidateName,
    },
  });

  return { id: res.insertedId.toString(), status: "DRAFT" as const, letterNo: null };
}

export function buildPdfPropsFromPayload(params: {
  payload: LetterDraftPayload;
  settings: LetterSettingsRecord;
  letterNo: string;
  issueDateFormatted: string;
  isDraft: boolean;
  verifyUrl?: string;
  qrDataUri?: string;
  signatories: Awaited<ReturnType<typeof resolveServerLetterVisualAssets>>["signatories"];
  logoDataUri?: string;
  logoSvgXml?: string;
}): OfficialLetterPdfProps {
  const { payload, settings } = params;
  return {
    documentType: payload.documentType,
    letterNo: params.letterNo,
    issueDateFormatted: params.issueDateFormatted,
    verifyUrl: params.verifyUrl,
    qrDataUri: params.qrDataUri,
    isDraft: params.isDraft,
    company: {
      companyNameHeader: settings.companyNameHeader,
      companyNameBody: settings.companyNameBody,
      cin: settings.cin,
      registeredOfficeAddress:
        settings.registeredOfficeAddress || "Registered Office Address Pending Entry",
      communicationAddress: settings.communicationAddress,
      website: settings.website,
      email: settings.email,
      phone: settings.phone,
    },
    logoDataUri: params.logoDataUri,
    logoSvgXml: params.logoSvgXml,
    signatories: params.signatories,
    template: settings.templates[payload.documentType],
    salutation: payload.salutation,
    fullNameOnly: payload.fullNameOnly,
    pronoun: payload.pronoun || "they",
    city: payload.city || "",
    registerNumber: payload.registerNumber || "",
    institution: payload.institution || "",
    degree: payload.degree || "",
    department: payload.department || "",
    yearOfStudy: payload.yearOfStudy || "",
    role: payload.role || "",
    durationWeeks: payload.durationWeeks || 0,
    startDateFormatted: formatLongDateDDMonthYYYY(payload.startDate),
    endDateFormatted: formatLongDateDDMonthYYYY(payload.endDate),
    modeLabel: payload.modeLabel || "",
    isPaid: Boolean(payload.isPaid),
    stipendAmount: payload.stipendAmount || 0,
    showModeRow: payload.showModeRow !== false,
    showStipendRow: payload.showStipendRow !== false,
    ndaRequired: payload.ndaRequired !== false,
    bonafidePurpose: payload.bonafidePurpose || "",
    projectsText: payload.projectsText || "",
    projectSummary: payload.projectSummary || payload.projectsText || "",
    performanceText: payload.performanceText || "",
    showPerformanceRow: Boolean(payload.showPerformanceRow && payload.performanceText),
    conductText: payload.conductText || "good",
    designation: payload.designation || "",
    workLocation: payload.workLocation || "",
    dateOfJoiningFormatted: formatLongDateDDMonthYYYY(payload.dateOfJoining),
    employmentType: payload.employmentType || "Full-time",
    annualCtcDigits: payload.annualCtcDigits ?? null,
    annualCtcWords: payload.annualCtcWords || "",
    probationPeriod: payload.probationPeriod || "",
    noticePeriod: payload.noticePeriod || "",
    reportingTo: payload.reportingTo || "",
    workingDaysHours: payload.workingDaysHours || "",
    acceptByFormatted: formatLongDateDDMonthYYYY(payload.acceptBy),
    salaryBreakupRows: payload.salaryBreakupRows || [],
    employeeId: payload.employeeId || "",
    joiningDateFormatted: formatLongDateDDMonthYYYY(payload.joiningDate),
    relievingDateFormatted: formatLongDateDDMonthYYYY(payload.relievingDate),
    isCurrentEmployee: Boolean(payload.isCurrentEmployee),
  };
}

/**
 * Generates unnumbered DRAFT – NOT VALID 300 DPI flattened PDF preview.
 * NEVER resolves real signature PNGs and NEVER assigns a letterNo or QR code.
 */
export async function renderDraftPreviewPdf(
  draftIdOrPayload: string | LetterDraftPayload
): Promise<Buffer> {
  const settings = await getRawLetterSettings();
  let payload: LetterDraftPayload;

  if (typeof draftIdOrPayload === "string") {
    if (!ObjectId.isValid(draftIdOrPayload)) throw new Error("Invalid draft ID.");
    const db = await getMongoDb();
    const doc = await db
      .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
      .findOne({ _id: new ObjectId(draftIdOrPayload) });
    if (!doc || !doc.draftData) throw new Error("Draft not found.");
    payload = doc.draftData as LetterDraftPayload;
  } else {
    payload = draftIdOrPayload;
  }

  const assets = await resolveServerLetterVisualAssets(
    settings,
    payload.signatoryChoice || "A",
    false // STRICT: draft preview NEVER composites real signature PNGs
  );

  const props = buildPdfPropsFromPayload({
    payload,
    settings,
    letterNo: "DRAFT",
    issueDateFormatted: formatLongDateDDMonthYYYY(new Date()),
    isDraft: true,
    signatories: assets.signatories,
    logoDataUri: assets.logoDataUri,
    logoSvgXml: assets.logoSvgXml,
  });

  const { pdfBuffer } = await renderLetterBufferFromProps(props, {
    applyEncryptionLock: false,
    applyDigitalSignature: false,
  });
  return pdfBuffer;
}

export async function getDraftPreviewAndEmailBundle(
  letterId: string,
  origin?: string
) {
  if (!ObjectId.isValid(letterId)) throw new Error("Invalid ID.");
  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .findOne<Record<string, any>>({ _id: new ObjectId(letterId) });
  if (!doc) throw new Error("Letter not found.");

  const settings = await getRawLetterSettings();
  let person: Record<string, any> | null = null;
  if (doc.personId && ObjectId.isValid(doc.personId)) {
    person = await db
      .collection(PEOPLE_COLLECTIONS.PROFILES)
      .findOne({ _id: new ObjectId(doc.personId) });
  }

  const emails = await db
    .collection(PEOPLE_COLLECTIONS.LETTER_EMAILS)
    .find<Record<string, any>>({ letterId })
    .sort({ sentAt: -1 })
    .toArray();

  const dData = (doc.draftData || {}) as LetterDraftPayload;
  const fullName =
    doc.snapshot?.studentDisplayName ||
    [dData.salutation, dData.fullNameOnly].filter(Boolean).join(" ") ||
    doc.candidateName ||
    "";
  const baseUrl = resolveVerifyBaseUrl(settings, origin);
  const previewVerifyUrl = doc.verificationId
    ? `${baseUrl}/people-public/verify/letter/${doc.verificationId}`
    : `${baseUrl}/people-public/verify/letter/<assigned-on-approval>`;

  const emailPreview = buildLetterEmailDraftContent({
    settings,
    documentType: doc.documentType as LetterDocumentType,
    letterNo:
      doc.letterNo ||
      `${(
        settings.prefixesByType[doc.documentType as LetterDocumentType] ||
        DEFAULT_PREFIX_BY_TYPE.INTERNSHIP_OFFER
      ).replace(/\{YYYY\}/g, String(new Date().getUTCFullYear()))}XXXX`,
    fullName,
    designation: dData.designation || dData.role || doc.snapshot?.role || "",
    verifyUrl: previewVerifyUrl,
    candidateEmail: dData.candidateEmail || person?.email || "",
    isMinor: Boolean(person?.isMinor),
    guardianEmail: person?.guardian?.email || null,
  });

  return {
    letter: {
      id: doc._id.toString(),
      documentType: doc.documentType,
      letterNo: doc.letterNo || null,
      verificationId: doc.verificationId || null,
      status: doc.status,
      offerAcceptanceStatus: doc.offerAcceptanceStatus || null,
      signatoryChoice: doc.signatoryChoice || "A",
      signedByText: doc.signedByText || null,
      draftData: doc.draftData || null,
      snapshot: doc.snapshot || null,
      sha256Hash: doc.sha256Hash || null,
      digitallySigned: Boolean(doc.digitallySigned),
      sentTo: doc.sentTo || [],
      sentAt: doc.sentAt || null,
      lastEmailError: doc.lastEmailError || null,
      revokedReason: doc.revokedReason || null,
      supersededByLetterNo: doc.supersededByLetterNo || null,
      createdAt: doc.createdAt,
      issuedAt: doc.issuedAt || null,
    },
    emailPreview,
    emailLogs: emails.map((e) => ({ ...e, id: e._id.toString(), _id: undefined })),
  };
}

export async function allocateNextLetterNumber(
  documentType: LetterDocumentType,
  prefixesByType?: Record<LetterDocumentType, string>,
  issueDate = new Date()
): Promise<string> {
  const year = String(issueDate.getUTCFullYear());
  const rawPrefix =
    prefixesByType?.[documentType] || DEFAULT_PREFIX_BY_TYPE[documentType];
  const resolvedPrefix = rawPrefix.replace(/\{YYYY\}/g, year);
  return allocatePeopleSequence(
    `LETTER_${documentType}_${year}_${resolvedPrefix}`,
    resolvedPrefix,
    4
  );
}

async function saveEncryptedIssuedPdf(params: {
  buffer: Buffer;
  letterNo: string;
  sha256Hash: string;
  actorId: string;
}): Promise<string> {
  const safeFile = params.letterNo.replace(/[^a-zA-Z0-9_-]/g, "_");
  const storageKey = `ppl_ltr_${Date.now()}_${crypto.randomBytes(10).toString("hex")}_${safeFile}.pdf.enc`;
  const { encrypted, keyVersion } = encryptSensitiveBuffer(params.buffer);

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  let storageLocation: "vercel_blob" | "local" = "local";

  if (blobToken) {
    try {
      await put(`people/${storageKey}`, encrypted, {
        access: "private",
        contentType: "application/octet-stream",
        token: blobToken,
      });
      storageLocation = "vercel_blob";
    } catch {
      const dir = getLocalPeopleUploadDir();
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, storageKey), encrypted);
    }
  } else {
    const dir = getLocalPeopleUploadDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, storageKey), encrypted);
  }

  const db = await getMongoDb();
  await db.collection(PEOPLE_COLLECTIONS.UPLOADS_META).insertOne({
    storageKey,
    fileName: `${safeFile}.pdf`,
    mimeType: "application/pdf",
    size: params.buffer.length,
    checksum: params.sha256Hash,
    category: "ISSUED_LETTER_PDF",
    encrypted: true,
    keyVersion,
    storageLocation,
    uploadedBy: params.actorId,
    createdAt: new Date().toISOString(),
  });

  return storageKey;
}

/**
 * Manual Super Admin approval ONLY.
 * 1. Validates fields & checks Verify Base URL responds before consuming a sequence number.
 * 2. Allocates unique letterNo, renders 300 DPI flattened PDF with encrypted signatory image(s),
 *    applies AES-256 permissions + optional PAdES DocMDP P=1, hashes SHA-256 & stores encrypted PDF.
 * 3. Sends email ONLY if sendEmail === true.
 */
export async function approveLetterDraft(params: {
  letterId: string;
  sendEmail: boolean;
  emailOverrides?: {
    to?: string;
    cc?: string;
    bcc?: string;
    subject?: string;
    body?: string;
  };
  requestOrigin?: string;
  skipVerifyReachabilityCheck?: boolean;
  actor: { userId: string; name?: string | null };
}) {
  await ensurePeopleIndexes();
  if (!ObjectId.isValid(params.letterId)) throw new Error("Invalid draft ID.");

  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS);
  const draftDoc = await col.findOne<Record<string, any>>({
    _id: new ObjectId(params.letterId),
  });
  if (!draftDoc) throw new Error("Draft not found.");
  if (draftDoc.status !== "DRAFT") {
    throw new Error(`Cannot approve record in status '${draftDoc.status}'.`);
  }

  const payload = draftDoc.draftData as LetterDraftPayload;
  const settings = await getRawLetterSettings();

  let linkedStage: string | null = null;
  if (payload.applicationId) {
    const detail = await getInternshipApplicationById(payload.applicationId);
    linkedStage = detail?.application?.stage || null;
  }

  const readiness = validateLetterReadiness(payload, settings, linkedStage);
  if (!readiness.ready) {
    const err = new Error(
      `Cannot approve letter. Missing required fields: ${readiness.missingFields.join("; ")}`
    );
    (err as any).missingFields = readiness.missingFields;
    throw err;
  }

  const baseUrl = resolveVerifyBaseUrl(settings, params.requestOrigin);
  if (!params.skipVerifyReachabilityCheck) {
    const reach = await checkVerifyUrlReachable(baseUrl);
    if (!reach.ok) {
      throw new Error(
        `Issuing blocked: Verify Base URL (${baseUrl}) did not respond (${reach.reason || "unreachable"}). Update Verify Base URL in Letterhead & Email settings.`
      );
    }
  }

  const issueDate = new Date();
  const issueDateFormatted = formatLongDateDDMonthYYYY(issueDate);
  const letterNo = await allocateNextLetterNumber(
    payload.documentType,
    settings.prefixesByType,
    issueDate
  );
  const verificationId = crypto.randomBytes(12).toString("hex");
  const verifyUrl = `${baseUrl}/people-public/verify/letter/${verificationId}`;
  const qrDataUri = await QRCode.toDataURL(verifyUrl, {
    margin: 1,
    width: 260,
    errorCorrectionLevel: "M",
  });

  const signatoryChoice = payload.signatoryChoice || draftDoc.signatoryChoice || "A";
  const assets = await resolveServerLetterVisualAssets(
    settings,
    signatoryChoice,
    true
  );

  const props = buildPdfPropsFromPayload({
    payload,
    settings,
    letterNo,
    issueDateFormatted,
    isDraft: false,
    verifyUrl,
    qrDataUri,
    signatories: assets.signatories,
    logoDataUri: assets.logoDataUri,
    logoSvgXml: assets.logoSvgXml,
  });

  const { pdfBuffer, sha256Hash, digitallySigned, signerSubject } =
    await renderLetterBufferFromProps(props);

  const pdfStorageKey = await saveEncryptedIssuedPdf({
    buffer: pdfBuffer,
    letterNo,
    sha256Hash,
    actorId: params.actor.userId,
  });

  const signedByText = assets.signatories
    .map((s) => `${s.name}, ${s.designation}`)
    .join(" & ");

  const fullName = [payload.salutation, payload.fullNameOnly].filter(Boolean).join(" ");
  const periodText =
    payload.documentType === "INTERNSHIP_OFFER" ||
    payload.documentType === "BONAFIDE_LETTER"
      ? `${payload.durationWeeks || 0} Weeks, commencing from ${formatLongDateDDMonthYYYY(payload.startDate)}`
      : payload.documentType === "FULL_TIME_OFFER"
      ? `Joining ${formatLongDateDDMonthYYYY(payload.dateOfJoining)}`
      : payload.documentType === "INTERNSHIP_CERTIFICATE"
      ? `${formatLongDateDDMonthYYYY(payload.startDate)} to ${formatLongDateDDMonthYYYY(payload.endDate)}`
      : payload.isCurrentEmployee
      ? `Since ${formatLongDateDDMonthYYYY(payload.joiningDate)}`
      : `${formatLongDateDDMonthYYYY(payload.joiningDate)} to ${formatLongDateDDMonthYYYY(payload.relievingDate)}`;

  const institutionOrCompany =
    payload.institution?.trim()
      ? payload.city?.trim()
        ? `${payload.institution.trim()}, ${payload.city.trim()}`
        : payload.institution.trim()
      : `${payload.department || ""} Department`;

  const snapshot = {
    documentType: payload.documentType,
    companyNameHeader: settings.companyNameHeader,
    companyNameBody: settings.companyNameBody,
    cin: settings.cin,
    registeredOfficeAddress: settings.registeredOfficeAddress,
    studentDisplayName: fullName,
    institutionOrDesignation:
      payload.documentType === "INTERNSHIP_OFFER" ||
      payload.documentType === "INTERNSHIP_CERTIFICATE" ||
      payload.documentType === "BONAFIDE_LETTER"
        ? institutionOrCompany
        : `${payload.designation || ""} (${payload.department || ""})`,
    role: payload.role || payload.designation || "",
    periodText,
    issueDateFormatted,
    signedByText,
    registerNumberInternal: payload.registerNumber || null,
  };

  if (draftDoc.reissueOfLetterId && ObjectId.isValid(draftDoc.reissueOfLetterId)) {
    const oldDoc = await col.findOne({ _id: new ObjectId(draftDoc.reissueOfLetterId) });
    if (oldDoc) {
      await col.updateOne(
        { _id: new ObjectId(draftDoc.reissueOfLetterId) },
        {
          $set: {
            status: "SUPERSEDED",
            supersededByLetterNo: letterNo,
            supersededAt: issueDate,
            supersededBy: params.actor.userId,
          },
        }
      );
      await logPeopleAudit({
        userId: params.actor.userId,
        action: "LETTER_SUPERSEDED",
        entityId: draftDoc.reissueOfLetterId,
        newData: { oldLetterNo: oldDoc.letterNo, newLetterNo: letterNo },
      });
    }
  }

  let finalStatus: IssuedLetterStatus = "APPROVED_NOT_SENT";
  let sentTo: string[] = [];
  let sentAt: Date | null = null;
  let lastEmailError: string | null = null;
  let emailMessageId: string | null = null;

  await col.updateOne(
    { _id: new ObjectId(params.letterId) },
    {
      $set: {
        letterNo,
        verificationId,
        status: finalStatus,
        snapshot,
        pdfStorageKey,
        sha256Hash,
        digitallySigned,
        signerSubject,
        signedByText,
        issuedBy: params.actor.userId,
        issuedByName: params.actor.name || null,
        issuedAt: issueDate,
      },
    }
  );

  await logPeopleAudit({
    userId: params.actor.userId,
    action: "LETTER_APPROVED",
    entityId: params.letterId,
    newData: {
      documentType: payload.documentType,
      letterNo,
      verificationId,
      signatoryChoice,
      signedByText,
      sha256Hash,
      digitallySigned,
      sendEmail: params.sendEmail,
    },
  });

  if (params.sendEmail) {
    let person: Record<string, any> | null = null;
    if (payload.personId && ObjectId.isValid(payload.personId)) {
      person = await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .findOne({ _id: new ObjectId(payload.personId) });
    }

    const defaultEmail = buildLetterEmailDraftContent({
      settings,
      documentType: payload.documentType,
      letterNo,
      fullName,
      designation: payload.designation || payload.role || "",
      verifyUrl,
      candidateEmail: payload.candidateEmail || person?.email || "",
      isMinor: Boolean(person?.isMinor),
      guardianEmail: person?.guardian?.email || null,
    });

    const to = params.emailOverrides?.to ?? defaultEmail.to;
    const cc = params.emailOverrides?.cc ?? defaultEmail.cc;
    const bcc = params.emailOverrides?.bcc ?? defaultEmail.bcc;
    const subject = params.emailOverrides?.subject || defaultEmail.subject;
    const bodyText = params.emailOverrides?.body || defaultEmail.body;
    const safeFile = `${letterNo.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;

    try {
      const dispatch = await dispatchIssuedLetterEmail({
        letterId: params.letterId,
        letterNo,
        to,
        cc,
        bcc,
        subject,
        bodyText,
        pdfBuffer,
        pdfFileName: safeFile,
        settings,
        actorId: params.actor.userId,
      });

      if (dispatch.success) {
        finalStatus = "APPROVED_SENT";
        sentTo = dispatch.to;
        sentAt = new Date();
        emailMessageId = dispatch.messageId || null;
        await logPeopleAudit({
          userId: params.actor.userId,
          action: "LETTER_EMAIL_SENT",
          entityId: params.letterId,
          newData: {
            letterNo,
            to: sentTo,
            cc: dispatch.cc,
            bcc: dispatch.bcc,
            messageId: emailMessageId,
          },
        });
      } else {
        finalStatus = "APPROVED_NOT_SENT";
        lastEmailError = dispatch.error || "Email dispatch failed";
        await logPeopleAudit({
          userId: params.actor.userId,
          action: "LETTER_EMAIL_FAILED",
          entityId: params.letterId,
          newData: { letterNo, error: lastEmailError },
        });
      }
    } catch (err: any) {
      finalStatus = "APPROVED_NOT_SENT";
      lastEmailError = err?.message || "Email dispatch failed";
    }

    await col.updateOne(
      { _id: new ObjectId(params.letterId) },
      {
        $set: {
          status: finalStatus,
          sentTo,
          sentAt,
          emailMessageId,
          lastEmailError,
        },
      }
    );
  }

  return {
    id: params.letterId,
    documentType: payload.documentType,
    letterNo,
    verificationId,
    status: finalStatus,
    sha256Hash,
    digitallySigned,
    signedByText,
    sentTo,
    sentAt,
    lastEmailError,
  };
}

export async function sendOrResendIssuedLetter(params: {
  letterId: string;
  emailOverrides?: {
    to?: string;
    cc?: string;
    bcc?: string;
    subject?: string;
    body?: string;
  };
  requestOrigin?: string;
  actor: { userId: string };
}) {
  if (!ObjectId.isValid(params.letterId)) throw new Error("Invalid letter ID.");
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS);
  const doc = await col.findOne<Record<string, any>>({
    _id: new ObjectId(params.letterId),
  });
  if (!doc) throw new Error("Letter not found.");
  if (doc.status === "DRAFT") throw new Error("Drafts must be approved before emailing.");
  if (doc.status === "REVOKED") throw new Error("Cannot email a REVOKED letter.");

  const stored = await readEncryptedPeopleDocument(doc.pdfStorageKey);
  if (!stored) throw new Error("Stored PDF not found.");
  const actualHash = crypto.createHash("sha256").update(stored.buffer).digest("hex");
  if (actualHash !== doc.sha256Hash) {
    throw new Error("Integrity error: stored PDF checksum mismatch.");
  }

  const settings = await getRawLetterSettings();
  let person: Record<string, any> | null = null;
  if (doc.personId && ObjectId.isValid(doc.personId)) {
    person = await db
      .collection(PEOPLE_COLLECTIONS.PROFILES)
      .findOne({ _id: new ObjectId(doc.personId) });
  }

  const dData = (doc.draftData || {}) as LetterDraftPayload;
  const verifyUrl = `${resolveVerifyBaseUrl(settings, params.requestOrigin)}/people-public/verify/letter/${doc.verificationId}`;
  const defaultEmail = buildLetterEmailDraftContent({
    settings,
    documentType: doc.documentType as LetterDocumentType,
    letterNo: doc.letterNo,
    fullName: doc.snapshot?.studentDisplayName || doc.candidateName || "",
    designation: dData.designation || doc.snapshot?.role || "",
    verifyUrl,
    candidateEmail: dData.candidateEmail || person?.email || "",
    isMinor: Boolean(person?.isMinor),
    guardianEmail: person?.guardian?.email || null,
  });

  const safeFile = `${doc.letterNo.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
  const dispatch = await dispatchIssuedLetterEmail({
    letterId: params.letterId,
    letterNo: doc.letterNo,
    to: params.emailOverrides?.to ?? defaultEmail.to,
    cc: params.emailOverrides?.cc ?? defaultEmail.cc,
    bcc: params.emailOverrides?.bcc ?? defaultEmail.bcc,
    subject: params.emailOverrides?.subject || defaultEmail.subject,
    bodyText: params.emailOverrides?.body || defaultEmail.body,
    pdfBuffer: stored.buffer,
    pdfFileName: safeFile,
    settings,
    actorId: params.actor.userId,
  });

  const wasSentBefore = doc.status === "APPROVED_SENT";
  if (dispatch.success) {
    await col.updateOne(
      { _id: new ObjectId(params.letterId) },
      {
        $set: {
          status: "APPROVED_SENT",
          sentTo: dispatch.to,
          sentAt: new Date(),
          emailMessageId: dispatch.messageId || null,
          lastEmailError: null,
        },
      }
    );
    await logPeopleAudit({
      userId: params.actor.userId,
      action: wasSentBefore ? "LETTER_EMAIL_RESENT" : "LETTER_EMAIL_SENT",
      entityId: params.letterId,
      newData: { letterNo: doc.letterNo, to: dispatch.to, messageId: dispatch.messageId },
    });
  } else {
    await col.updateOne(
      { _id: new ObjectId(params.letterId) },
      { $set: { lastEmailError: dispatch.error || "Email failed" } }
    );
    await logPeopleAudit({
      userId: params.actor.userId,
      action: "LETTER_EMAIL_FAILED",
      entityId: params.letterId,
      newData: { letterNo: doc.letterNo, error: dispatch.error },
    });
  }

  return {
    success: dispatch.success,
    letterNo: doc.letterNo,
    status: dispatch.success ? "APPROVED_SENT" : "APPROVED_NOT_SENT",
    error: dispatch.error || null,
  };
}

export async function listIssuedLetters(filters?: {
  documentType?: string;
  status?: string;
  personId?: string;
  applicationId?: string;
  search?: string;
}) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const query: Record<string, any> = {};
  if (filters?.documentType && filters.documentType !== "ALL") {
    query.documentType = filters.documentType;
  }
  if (filters?.status && filters.status !== "ALL") {
    query.status = filters.status;
  }
  if (filters?.personId) query.personId = filters.personId;
  if (filters?.applicationId) query.applicationId = filters.applicationId;

  let docs = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .find<Record<string, any>>(query)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    docs = docs.filter(
      (d) =>
        (d.letterNo || "").toLowerCase().includes(q) ||
        (d.candidateName || "").toLowerCase().includes(q) ||
        (d.snapshot?.studentDisplayName || "").toLowerCase().includes(q) ||
        (d.snapshot?.role || "").toLowerCase().includes(q)
    );
  }

  return docs.map((d) => ({
    id: d._id.toString(),
    documentType: d.documentType,
    customDocument: Boolean(d.customDocument),
    isCertification: Boolean(d.isCertification),
    letterNo: d.letterNo || null,
    verificationId: d.verificationId || null,
    personId: d.personId || null,
    applicationId: d.applicationId || null,
    hrEmployeeId: d.hrEmployeeId || null,
    candidateName:
      d.snapshot?.studentDisplayName || d.candidateName || d.draftData?.fullNameOnly || "",
    signatoryChoice: d.signatoryChoice || "A",
    signedByText: d.signedByText || null,
    status: d.status,
    offerAcceptanceStatus: d.offerAcceptanceStatus || null,
    sha256Hash: d.sha256Hash || null,
    digitallySigned: Boolean(d.digitallySigned),
    sentTo: d.sentTo || [],
    sentAt: d.sentAt || null,
    lastEmailError: d.lastEmailError || null,
    issuedBy: d.issuedBy || null,
    issuedByName: d.issuedByName || null,
    issuedAt: d.issuedAt || null,
    issueDateIso: d.issueDateIso || null,
    createdAt: d.createdAt,
    revokedReason: d.revokedReason || null,
    supersededByLetterNo: d.supersededByLetterNo || null,
    snapshot: d.snapshot
      ? {
          studentDisplayName: d.snapshot.studentDisplayName,
          institutionOrDesignation: d.snapshot.institutionOrDesignation,
          role: d.snapshot.role,
          periodText: d.snapshot.periodText,
          issueDateFormatted: d.snapshot.issueDateFormatted,
          signedByText: d.snapshot.signedByText,
        }
      : null,
    customSnapshot: d.customSnapshot || null,
  }));
}

export async function getStoredIssuedLetterPdf(
  letterIdOrVerificationId: string,
  actor: { userId: string }
): Promise<{ buffer: Buffer; letterNo: string; sha256Hash: string }> {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const filter = ObjectId.isValid(letterIdOrVerificationId)
    ? { _id: new ObjectId(letterIdOrVerificationId) }
    : { verificationId: letterIdOrVerificationId };
  const doc = await db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS).findOne(filter);
  if (!doc) throw new Error("Issued letter record not found.");
  if (doc.status === "DRAFT" || !doc.pdfStorageKey) {
    throw new Error("Draft letters must be approved before official download.");
  }

  const stored = await readEncryptedPeopleDocument(doc.pdfStorageKey);
  if (!stored) throw new Error("Stored encrypted letter PDF could not be located.");

  const actualHash = crypto.createHash("sha256").update(stored.buffer).digest("hex");
  if (actualHash !== doc.sha256Hash) {
    throw new Error("Integrity error: stored PDF checksum mismatch.");
  }

  await logPeopleAudit({
    userId: actor.userId,
    action: "LETTER_DOWNLOADED",
    entityId: doc._id.toString(),
    newData: { letterNo: doc.letterNo, sha256Hash: doc.sha256Hash },
  });

  return {
    buffer: stored.buffer,
    letterNo: doc.letterNo,
    sha256Hash: doc.sha256Hash,
  };
}

export async function updateOfferAcceptanceStatus(
  letterId: string,
  acceptanceStatus: OfferAcceptanceStatus,
  actor: { userId: string }
) {
  if (!ObjectId.isValid(letterId)) throw new Error("Invalid letter ID.");
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS);
  const existing = await col.findOne({ _id: new ObjectId(letterId) });
  if (!existing) throw new Error("Offer letter not found.");

  await col.updateOne(
    { _id: new ObjectId(letterId) },
    {
      $set: {
        offerAcceptanceStatus: acceptanceStatus,
        offerAcceptanceUpdatedAt: new Date(),
        offerAcceptanceUpdatedBy: actor.userId,
      },
    }
  );
  await logPeopleAudit({
    userId: actor.userId,
    action: "LETTER_OFFER_ACCEPTANCE_UPDATE",
    entityId: letterId,
    newData: { letterNo: existing.letterNo, offerAcceptanceStatus: acceptanceStatus },
  });
  return { id: letterId, offerAcceptanceStatus: acceptanceStatus };
}

export async function revokeIssuedLetter(
  letterId: string,
  reason: string,
  actor: { userId: string }
) {
  if (!ObjectId.isValid(letterId)) throw new Error("Invalid letter ID.");
  if (!reason?.trim() || reason.trim().length < 3) {
    throw new Error("A revocation reason (min 3 characters) is required.");
  }

  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS);
  const existing = await col.findOne({ _id: new ObjectId(letterId) });
  if (!existing) throw new Error("Issued letter not found.");
  if (existing.status === "DRAFT") throw new Error("Cannot revoke an unissued DRAFT.");
  if (existing.status === "REVOKED") throw new Error("Letter is already revoked.");

  const now = new Date();
  await col.updateOne(
    { _id: new ObjectId(letterId) },
    {
      $set: {
        status: "REVOKED",
        revokedReason: reason.trim(),
        revokedBy: actor.userId,
        revokedAt: now,
      },
    }
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: "LETTER_REVOKED",
    entityId: letterId,
    newData: { letterNo: existing.letterNo, reason: reason.trim() },
  });

  return { id: letterId, letterNo: existing.letterNo, status: "REVOKED" };
}

export async function createReissueDraft(
  oldLetterId: string,
  actor: { userId: string; name?: string | null }
) {
  if (!ObjectId.isValid(oldLetterId)) throw new Error("Invalid letter ID.");
  const db = await getMongoDb();
  const oldDoc = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .findOne<Record<string, any>>({ _id: new ObjectId(oldLetterId) });
  if (!oldDoc || !oldDoc.draftData) throw new Error("Original letter data not found.");

  const draft = await saveLetterDraft(
    {
      ...(oldDoc.draftData as LetterDraftPayload),
      reissueOfLetterId: oldLetterId,
    },
    actor
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: "LETTER_REISSUE_DRAFT_CREATED",
    entityId: draft.id,
    newData: { replacingLetterNo: oldDoc.letterNo },
  });

  return draft;
}

export function buildPublicVerificationView(doc: Record<string, any>) {
  const statusLabel =
    doc.status === "APPROVED_SENT" || doc.status === "APPROVED_NOT_SENT" || doc.status === "ISSUED"
      ? "VALID"
      : doc.status === "REVOKED"
      ? "REVOKED"
      : "SUPERSEDED";

  return {
    found: true,
    status: statusLabel,
    rawStatus: doc.status,
    documentType: doc.documentType,
    letterNo: doc.letterNo,
    name: doc.snapshot?.studentDisplayName || "",
    institutionOrDesignation: doc.snapshot?.institutionOrDesignation || "",
    role: doc.snapshot?.role || "",
    period: doc.snapshot?.periodText || "",
    issueDate: doc.snapshot?.issueDateFormatted || "",
    signedBy: doc.signedByText || doc.snapshot?.signedByText || "",
    companyName: doc.snapshot?.companyNameBody || "Tamizh Tech Private Limited",
    cin: doc.snapshot?.cin || "",
    digitallySigned: Boolean(doc.digitallySigned),
    signerSubject: doc.digitallySigned
      ? doc.signerSubject || doc.snapshot?.companyNameBody
      : null,
    revokedReason: doc.status === "REVOKED" ? doc.revokedReason || null : null,
    supersededByLetterNo:
      doc.status === "SUPERSEDED" ? doc.supersededByLetterNo || null : null,
  };
}

export async function verifyIssuedLetterPublic(verificationId: string) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .findOne<Record<string, any>>({ verificationId: verificationId.trim() });
  if (!doc) return null;
  return buildPublicVerificationView(doc);
}

/**
 * Public Ref No. + Issue Date lookup (returns ONLY status, type, recipient name, date, signedBy — zero content).
 * Exact date match is required; mismatched date returns null.
 */
export async function verifyLetterByRefAndDate(
  refNo: string,
  issueDateIso: string
) {
  const cleanRef = String(refNo || "").trim();
  const cleanDate = String(issueDateIso || "").trim();
  if (!cleanRef || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return null;
  }

  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const escaped = cleanRef.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .findOne<Record<string, any>>({
      letterNo: { $regex: new RegExp(`^${escaped}$`, "i") },
      status: { $ne: "DRAFT" },
    });

  if (!doc) return null;

  let storedIso: string | null =
    typeof doc.issueDateIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(doc.issueDateIso)
      ? doc.issueDateIso
      : null;

  if (!storedIso && doc.issuedAt) {
    storedIso = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date(doc.issuedAt));
  }

  if (storedIso !== cleanDate) {
    // Also check snapshot formatted long date (in case issuedAt UTC/IST differed on historical records)
    const targetFormatted = formatLongDateDDMonthYYYY(new Date(`${cleanDate}T12:00:00+05:30`));
    if (doc.snapshot?.issueDateFormatted !== targetFormatted) {
      return null;
    }
  }

  return buildPublicVerificationView(doc);
}

export async function verifyUploadedPdfHash(
  pdfBuffer: Buffer,
  expectedVerificationId?: string
) {
  await ensurePeopleIndexes();
  const sha256Hash = crypto.createHash("sha256").update(pdfBuffer).digest("hex");
  const db = await getMongoDb();
  const query: Record<string, any> = { sha256Hash };
  if (expectedVerificationId) {
    query.verificationId = expectedVerificationId.trim();
  }
  const matched = await db
    .collection(PEOPLE_COLLECTIONS.ISSUED_LETTERS)
    .findOne<Record<string, any>>(query);

  if (!matched) {
    return { matched: false, sha256Hash, letter: null };
  }

  return {
    matched: true,
    sha256Hash,
    letter: buildPublicVerificationView(matched),
  };
}

void cleanTemplateEscapes;
