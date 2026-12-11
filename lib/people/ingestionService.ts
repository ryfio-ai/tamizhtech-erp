import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import prisma from "@/lib/prisma";
import { normalizeMobile } from "@/lib/phone";
import {
  DPDP_POLICY_VERSION,
  PEOPLE_COLLECTIONS,
  PersonType,
  SkillLevel,
} from "@/lib/people/config";
import { logPeopleAudit } from "@/lib/people/auth";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { allocatePeopleSequence, generatePersonNo } from "@/lib/people/sequences";
import { computeProfileCompleteness } from "@/lib/people/validation";
import {
  ensureSeededInternshipPrograms,
  matchInternshipProgramByRole,
} from "@/lib/people/internshipPrograms";

export interface ParsedCoverMessage {
  format?: string | null;
  college?: string | null;
  branch?: string | null;
  experience?: string | null;
  linkedin?: string | null;
  resume?: string | null;
  originalText: string;
}

export function parseCareerCoverMessage(
  raw?: string | null
): ParsedCoverMessage {
  const originalText = (raw || "").trim();
  const result: ParsedCoverMessage = { originalText };
  if (!originalText) return result;

  // Support pipe-delimited ("Format: ... | College: ... | Branch: ...") and newline-delimited
  const segments = originalText
    .split(/\s*\|\s*|\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    const colonIdx = seg.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = seg.slice(0, colonIdx).trim().toLowerCase();
    const val = seg.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (key === "format" || key === "internship format" || key === "mode") {
      result.format = val;
    } else if (key === "college" || key === "institution") {
      result.college = val;
    } else if (key === "branch" || key === "department" || key === "dept") {
      result.branch = val;
    } else if (key === "experience" || key === "skill level") {
      result.experience = val;
    } else if (key === "linkedin") {
      result.linkedin = val;
    } else if (key === "resume" || key === "cv") {
      result.resume = val;
    }
  }

  return result;
}

export function validateResumeUrl(url?: string | null): {
  isValid: boolean;
  reason?: string;
} {
  if (!url || !url.trim()) return { isValid: false, reason: "Missing resume URL" };
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();

  if (
    lower.startsWith("chrome-extension://") ||
    lower.startsWith("file://") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("blob:")
  ) {
    return { isValid: false, reason: `Invalid browser/local scheme (${trimmed.split(":")[0]}://)` };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { isValid: false, reason: "Malformed URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { isValid: false, reason: `Unsupported protocol ${parsed.protocol}` };
  }

  if (
    parsed.hostname.includes("linkedin.com") &&
    (parsed.pathname.startsWith("/feed") ||
      parsed.pathname === "/" ||
      parsed.pathname.startsWith("/jobs"))
  ) {
    return { isValid: false, reason: "LinkedIn feed/home URL instead of resume" };
  }

  return { isValid: true };
}

export function validateLinkedinUrl(url?: string | null): {
  isValid: boolean;
  reason?: string;
} {
  if (!url || !url.trim()) return { isValid: true };
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();

  if (
    lower.startsWith("chrome-extension://") ||
    lower.startsWith("file://") ||
    lower.startsWith("javascript:")
  ) {
    return { isValid: false, reason: "Invalid browser/local URL scheme" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { isValid: false, reason: "Malformed LinkedIn URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { isValid: false, reason: `Unsupported protocol ${parsed.protocol}` };
  }

  if (parsed.hostname.includes("linkedin.com")) {
    const p = parsed.pathname.toLowerCase();
    if (p.startsWith("/feed") || p === "/" || p.startsWith("/jobs")) {
      return {
        isValid: false,
        reason: "Generic LinkedIn feed/home URL instead of profile (/in/...)",
      };
    }
    if (!p.startsWith("/in/") && !p.startsWith("/pub/") && !p.startsWith("/company/")) {
      return {
        isValid: false,
        reason: "LinkedIn URL must point to a profile (/in/...)",
      };
    }
  }

  return { isValid: true };
}

export function normalizeSkillLevel(raw?: string | null): SkillLevel | null {
  if (!raw) return null;
  const low = raw.toLowerCase();
  if (low.includes("adv")) return "ADVANCED";
  if (low.includes("inter")) return "INTERMEDIATE";
  if (low.includes("beg") || low.includes("fresher") || low.includes("0")) {
    return "BEGINNER";
  }
  return null;
}

export function parseClubMessage(raw?: string | null): {
  applicantStatus: string | null;
  purposeNotes: string | null;
} {
  const text = (raw || "").trim();
  if (!text) return { applicantStatus: null, purposeNotes: null };

  let applicantStatus: string | null = null;
  let purposeNotes: string | null = null;

  const lines = text.split(/\r?\n|\s*\|\s*/).map((l) => l.trim()).filter(Boolean);
  const leftover: string[] = [];

  for (const line of lines) {
    const mStatus = line.match(/^Applicant\s*Status\s*:\s*(.+)$/i);
    if (mStatus) {
      applicantStatus = mStatus[1].trim().toLowerCase();
      continue;
    }
    const mPurpose = line.match(/^(?:Purpose(?:\s*\/\s*Notes)?|Notes)\s*:\s*(.+)$/i);
    if (mPurpose) {
      purposeNotes = mPurpose[1].trim();
      continue;
    }
    leftover.push(line);
  }

  if (!purposeNotes && leftover.length > 0) {
    purposeNotes = leftover.join(" | ");
  }

  return { applicantStatus, purposeNotes };
}

export function detectMinorStatus(params: {
  isMinorFlag?: boolean;
  applicantStatus?: string | null;
  yearOrStandard?: string | null;
  message?: string | null;
  dob?: string | null;
}): boolean {
  if (params.isMinorFlag) return true;
  if (params.applicantStatus?.toLowerCase().includes("school")) return true;

  const year = (params.yearOrStandard || "").toLowerCase();
  const msg = (params.message || "").toLowerCase();
  const stdRegex = /\b(\d{1,2}(st|nd|rd|th)?\s*(standard|std)|class\s*\d{1,2}|school\s*student)\b/i;
  if (stdRegex.test(year) || stdRegex.test(msg)) return true;

  if (params.dob) {
    const birth = new Date(params.dob);
    if (!Number.isNaN(birth.getTime())) {
      const ageMs = Date.now() - birth.getTime();
      const ageYears = ageMs / (365.25 * 24 * 60 * 60 * 1000);
      if (ageYears < 18) return true;
    }
  }

  return false;
}

export function mapClubCategory(
  applicantStatus?: string | null,
  isMinor?: boolean
): {
  category: "SCHOOL_STUDENT" | "COLLEGE_STUDENT" | "WORKING_PROFESSIONAL" | "OTHER";
  personType: PersonType;
} {
  const s = (applicantStatus || "").toLowerCase();
  if (isMinor || s.includes("school")) {
    return { category: "SCHOOL_STUDENT", personType: "STUDENT" };
  }
  if (s.includes("work") || s.includes("prof")) {
    return { category: "WORKING_PROFESSIONAL", personType: "WORKING_PROFESSIONAL" };
  }
  if (s.includes("college") || s.includes("student")) {
    return { category: "COLLEGE_STUDENT", personType: "STUDENT" };
  }
  return { category: "OTHER", personType: "CLUB_MEMBER" };
}

export function extractMappedSubmissionData(
  submission: any,
  programs: Array<{ id?: string; slug: string; title: string; aliases?: string[] }>
) {
  const payload = (submission.payload || {}) as Record<string, any>;
  const rawMobile = payload.mobile || submission.mobile || "";
  const mobileNormalized =
    submission.mobileNormalized || (rawMobile ? normalizeMobile(rawMobile) : "");
  const email = (payload.email || submission.email || "")
    .trim()
    .toLowerCase() || null;
  const name = (payload.name || submission.name || "").trim();

  // Website updated payload optional keys (matching submissionConsentSchema & submissionGuardianSchema)
  const consentInput =
    payload.consent && typeof payload.consent === "object"
      ? payload.consent
      : null;
  const consentGranted = Boolean(
    consentInput?.accepted === true || consentInput?.granted === true
  );
  const dob = payload.dob || null;
  const rawGuardian =
    payload.guardian && typeof payload.guardian === "object"
      ? payload.guardian
      : null;
  const guardianInput = rawGuardian
    ? {
        name: rawGuardian.name || "",
        relation: rawGuardian.relation || "Parent",
        phone: rawGuardian.mobile || rawGuardian.phone || "",
        email: rawGuardian.email || "",
        consentGiven: Boolean(
          rawGuardian.consentAccepted === true || rawGuardian.consentGiven === true
        ),
        consentDate: rawGuardian.acceptedAt || rawGuardian.consentDate || null,
      }
    : null;

  if (submission.type === "CAREER") {
    const coverParsed = parseCareerCoverMessage(payload.coverMessage || submission.message);
    const institution =
      payload.college ||
      coverParsed.college ||
      payload.location ||
      null;
    const department =
      payload.branch ||
      coverParsed.branch ||
      payload.qualification ||
      null;
    const degree = payload.qualification || null;
    const experienceText = payload.experience || coverParsed.experience || null;
    const skillLevel = normalizeSkillLevel(experienceText);
    const linkedinUrl = payload.linkedinUrl || coverParsed.linkedin || null;
    const linkedinCheck = linkedinUrl
      ? validateLinkedinUrl(linkedinUrl)
      : { isValid: true };
    const githubUrl = payload.githubUrl || null;
    const graduationYear = payload.graduationYear
      ? Number(payload.graduationYear) || String(payload.graduationYear)
      : null;

    const attachmentMeta =
      submission.attachmentMetadata || payload.attachmentMetadata || null;
    const resumeUrl = payload.resumeLink || payload.resumeUrl || coverParsed.resume || null;
    const hasFileAttachment = Boolean(attachmentMeta?.storageKey);
    const resumeLinkOnly = Boolean(!hasFileAttachment && resumeUrl);
    const urlCheck = resumeLinkOnly ? validateResumeUrl(resumeUrl) : { isValid: true };

    const targetRole = payload.position || submission.subject || "";
    const roleMatch = matchInternshipProgramByRole(targetRole, programs);

    const isMinor = detectMinorStatus({
      isMinorFlag: Boolean(payload.isMinor),
      dob,
    });

    const primaryType: PersonType = institution
      ? "STUDENT"
      : "WORKING_PROFESSIONAL";

    return {
      kind: "CAREER" as const,
      submissionId: submission.id,
      submissionNo: submission.submissionNo,
      payloadHash: submission.payloadHash || null,
      personData: {
        name,
        mobile: rawMobile,
        mobileNormalized,
        email,
        dob,
        city: payload.city || submission.city || null,
        state: payload.state || submission.state || null,
        country: payload.country || submission.country || "India",
        institution,
        degree,
        department,
        graduationYear,
        skillLevel,
        linkedinUrl,
        invalidLinkedinLink: Boolean(linkedinUrl && !linkedinCheck.isValid),
        invalidLinkedinReason:
          linkedinUrl && !linkedinCheck.isValid ? linkedinCheck.reason : null,
        githubUrl,
        resumeUrl,
        resumeLinkOnly,
        invalidResumeLink: resumeLinkOnly ? !urlCheck.isValid : false,
        invalidResumeReason: resumeLinkOnly && !urlCheck.isValid ? urlCheck.reason : null,
        existingSubmissionAttachment: hasFileAttachment ? attachmentMeta : null,
        types: Array.from(new Set<PersonType>([primaryType, "INTERN"])),
        source: "WEBSITE_CAREERS" as const,
        isMinor,
        guardian: guardianInput,
        consentGranted,
        consentAcceptedAt: consentInput?.acceptedAt || null,
        marketingOptIn: Boolean(consentInput?.marketingOptIn),
        consentLanguage: consentInput?.language || null,
        consentPurpose: consentInput?.purpose || "INTERNSHIP_APPLICATION",
        consentVersion: consentInput?.version || DPDP_POLICY_VERSION,
      },
      careerApplication: {
        targetRole,
        programId: roleMatch.programId,
        mappedProgramName: roleMatch.mappedProgramName,
        isUnmappedRole: roleMatch.isUnmappedRole,
        format: coverParsed.format || null,
        experienceText,
        skillLevel,
        coverMessageParsed: coverParsed,
        coverMessageOriginal: coverParsed.originalText,
      },
    };
  }

  // CLUB_REGISTRATION
  const clubMsgParsed = parseClubMessage(payload.message || submission.message);
  const applicantStatus =
    payload.applicantStatus || clubMsgParsed.applicantStatus || null;
  const yearOrStandard = payload.year || null;
  const isMinor = detectMinorStatus({
    isMinorFlag: Boolean(payload.isMinor),
    applicantStatus,
    yearOrStandard,
    message: payload.message || submission.message,
    dob,
  });
  const cat = mapClubCategory(applicantStatus, isMinor);

  const interests = Array.isArray(payload.interests)
    ? payload.interests.map((x: any) => String(x).trim()).filter(Boolean)
    : typeof payload.interests === "string" && payload.interests.trim()
    ? payload.interests.split(",").map((x: string) => x.trim()).filter(Boolean)
    : [];

  return {
    kind: "CLUB_REGISTRATION" as const,
    submissionId: submission.id,
    submissionNo: submission.submissionNo,
    payloadHash: submission.payloadHash || null,
    personData: {
      name,
      mobile: rawMobile,
      mobileNormalized,
      email,
      dob,
      city: payload.city || submission.city || null,
      state: payload.state || submission.state || null,
      country: payload.country || submission.country || "India",
      institution: payload.institution || null,
      department: payload.department || null,
      yearOrStandard,
      graduationYear: payload.graduationYear || null,
      types: Array.from(new Set<PersonType>([cat.personType, "CLUB_MEMBER"])),
      source: "WEBSITE_CLUB" as const,
      isMinor,
      guardian: guardianInput,
      resumeUrl: payload.resumeLink || payload.resumeUrl || null,
      skills: interests,
      consentGranted,
      consentAcceptedAt: consentInput?.acceptedAt || null,
      marketingOptIn: Boolean(consentInput?.marketingOptIn),
      consentLanguage: consentInput?.language || null,
      consentPurpose: consentInput?.purpose || "ROBOTICS_CLUB_MEMBERSHIP",
      consentVersion: consentInput?.version || DPDP_POLICY_VERSION,
      notes: clubMsgParsed.purposeNotes,
    },
    clubMembership: {
      category: cat.category,
      interests,
      purposeNotes: clubMsgParsed.purposeNotes,
      isMinor,
    },
  };
}

export async function syncWebsiteSubmissions(options: {
  dryRun?: boolean;
  backfillAll?: boolean;
  actorId?: string;
}) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const programs = await ensureSeededInternshipPrograms();

  const ingestCol = db.collection(PEOPLE_COLLECTIONS.INGEST_LOG);
  const profilesCol = db.collection(PEOPLE_COLLECTIONS.PROFILES);
  const appsCol = db.collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS);
  const clubCol = db.collection(PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS);
  const dupQueueCol = db.collection(PEOPLE_COLLECTIONS.DUPLICATE_QUEUE);

  const checkpointDoc = await ingestCol.findOne({ _id: "CHECKPOINT_STATE" as any });
  const lastCheckpointDate: Date | null =
    !options.backfillAll && checkpointDoc?.lastSyncedCreatedAt
      ? new Date(checkpointDoc.lastSyncedCreatedAt)
      : null;

  const submissions = await prisma.inboundSubmission.findMany({
    where: {
      type: { in: ["CAREER", "CLUB_REGISTRATION"] },
      ...(lastCheckpointDate ? { createdAt: { gt: lastCheckpointDate } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });

  const existingLogs = await ingestCol
    .find({ submissionId: { $type: "string" } })
    .toArray();
  const processedMap = new Map<string, any>(
    existingLogs.map((l) => [l.submissionId, l])
  );

  // Load existing profiles for dedupe matching (in-memory simulation supports dryRun accurately)
  const existingProfiles = await profilesCol
    .find({ softDeletedAt: null })
    .toArray();

  // Preload existing Training Applications & Clients for cross-linking display in dry-run
  const [existingClients, existingTrainingApps] = await Promise.all([
    prisma.client.findMany({
      select: { id: true, clientCode: true, name: true, mobileNormalized: true, email: true },
    }),
    prisma.application.findMany({
      select: { id: true, appNo: true, course: true, clientId: true },
    }),
  ]);

  const appsByClientId = new Map<string, any[]>();
  for (const app of existingTrainingApps) {
    const arr = appsByClientId.get(app.clientId) || [];
    arr.push(app);
    appsByClientId.set(app.clientId, arr);
  }

  // Track virtual profiles created during a dryRun batch so repeat submissions in the same batch also dedupe!
  const virtualProfiles: any[] = existingProfiles.map((p) => ({
    ...p,
    id: p._id.toString(),
  }));

  const report = {
    dryRun: Boolean(options.dryRun),
    backfillAll: Boolean(options.backfillAll),
    scannedCount: submissions.length,
    alreadyProcessedCount: 0,
    toProcessCount: 0,
    peopleToCreate: [] as any[],
    existingMatches: [] as any[],
    uncertainDuplicatesForReview: [] as any[],
    unmappedRoles: [] as any[],
    brokenResumeLinks: [] as any[],
    brokenLinkedinLinks: [] as any[],
    minorFlags: [] as any[],
    failures: [] as any[],
    committedCount: 0,
  };

  let maxCreatedAt: Date | null = lastCheckpointDate;

  for (const sub of submissions) {
    if (!maxCreatedAt || sub.createdAt > maxCreatedAt) {
      maxCreatedAt = sub.createdAt;
    }

    const prevLog = processedMap.get(sub.id);
    if (
      prevLog &&
      prevLog.status === "PROCESSED" &&
      prevLog.payloadHash === (sub.payloadHash || null)
    ) {
      report.alreadyProcessedCount++;
      continue;
    }

    report.toProcessCount++;

    try {
      const mapped = extractMappedSubmissionData(sub, programs);
      const { personData } = mapped;

      // Cross-reference existing CRM Client + Training Applications (read-only)
      const matchedClients = existingClients.filter(
        (c) =>
          (personData.mobileNormalized &&
            c.mobileNormalized === personData.mobileNormalized) ||
          (personData.email &&
            c.email?.toLowerCase() === personData.email.toLowerCase())
      );
      const matchedTrainingApps = matchedClients.flatMap(
        (c) => appsByClientId.get(c.id) || []
      );

      // Dedupe against virtualProfiles (existing + earlier in this batch)
      let matchedPerson =
        (personData.mobileNormalized &&
          virtualProfiles.find(
            (p) => p.mobileNormalized === personData.mobileNormalized
          )) ||
        (personData.email &&
          virtualProfiles.find((p) => p.email === personData.email)) ||
        null;

      const nameLower = personData.name.toLowerCase();
      const uncertainSameName =
        !matchedPerson && nameLower.length >= 3
          ? virtualProfiles.find(
              (p) => (p.name || "").trim().toLowerCase() === nameLower
            )
          : null;

      if (mapped.kind === "CAREER") {
        if (mapped.careerApplication.isUnmappedRole) {
          report.unmappedRoles.push({
            submissionNo: sub.submissionNo,
            name: personData.name,
            rawRole: mapped.careerApplication.targetRole,
            mappedAs: mapped.careerApplication.mappedProgramName,
          });
        }
        if (personData.invalidResumeLink) {
          report.brokenResumeLinks.push({
            submissionNo: sub.submissionNo,
            name: personData.name,
            resumeUrl: personData.resumeUrl,
            reason: personData.invalidResumeReason,
          });
        }
        if ((personData as any).invalidLinkedinLink) {
          report.brokenLinkedinLinks.push({
            submissionNo: sub.submissionNo,
            name: personData.name,
            linkedinUrl: (personData as any).linkedinUrl,
            reason: (personData as any).invalidLinkedinReason,
          });
        }
      }

      if (personData.isMinor) {
        report.minorFlags.push({
          submissionNo: sub.submissionNo,
          name: personData.name,
          type: sub.type,
          yearOrStandard: (personData as any).yearOrStandard || null,
        });
      }

      if (uncertainSameName) {
        report.uncertainDuplicatesForReview.push({
          submissionNo: sub.submissionNo,
          incomingName: personData.name,
          incomingMobile: personData.mobileNormalized,
          candidatePersonNo: uncertainSameName.personNo || "(new-in-batch)",
          candidateMobile: uncertainSameName.mobileNormalized,
        });
      }

      if (matchedPerson) {
        report.existingMatches.push({
          submissionNo: sub.submissionNo,
          type: sub.type,
          incomingName: personData.name,
          matchedPersonNo: matchedPerson.personNo || "(new-in-batch)",
          matchedPersonName: matchedPerson.name,
          matchedBy:
            matchedPerson.mobileNormalized === personData.mobileNormalized
              ? "MOBILE"
              : "EMAIL",
          linkedTrainingApps: matchedTrainingApps.map((a) => a.appNo),
          linkedClients: matchedClients.map((c) => c.clientCode),
        });
      } else {
        report.peopleToCreate.push({
          submissionNo: sub.submissionNo,
          type: sub.type,
          name: personData.name,
          mobileNormalized: personData.mobileNormalized,
          email: personData.email,
          institution: personData.institution,
          isMinor: personData.isMinor,
          linkedTrainingApps: matchedTrainingApps.map((a) => a.appNo),
          linkedClients: matchedClients.map((c) => c.clientCode),
        });
      }

      if (options.dryRun) {
        if (!matchedPerson) {
          virtualProfiles.push({
            id: `virtual_${sub.id}`,
            personNo: `(new:${sub.submissionNo})`,
            ...personData,
          });
        }
        continue;
      }

      // ─── COMMIT MODE ───────────────────────────────────────────
      const now = new Date();
      let personId: string;
      let personNo: string;

      if (!matchedPerson) {
        personNo = await generatePersonNo();
        const consentStatus =
          personData.consentGranted &&
          (!personData.isMinor || Boolean(personData.guardian?.consentGiven))
            ? "GRANTED"
            : "PENDING";

        const doc: Record<string, any> = {
          personNo,
          isDraft: false,
          name: personData.name,
          mobile: personData.mobile,
          mobileNormalized: personData.mobileNormalized,
          whatsapp: personData.mobile,
          whatsappNormalized: personData.mobileNormalized,
          email: personData.email,
          dob: personData.dob || null,
          city: personData.city,
          state: personData.state,
          country: personData.country,
          institution: personData.institution,
          degree: (personData as any).degree || null,
          department: personData.department,
          yearOrStandard: (personData as any).yearOrStandard || null,
          graduationYear: personData.graduationYear || null,
          skillLevel: (personData as any).skillLevel || null,
          skills: (personData as any).skills || [],
          tags: [],
          linkedinUrl: (personData as any).linkedinUrl || null,
          invalidLinkedinLink: Boolean((personData as any).invalidLinkedinLink),
          invalidLinkedinReason: (personData as any).invalidLinkedinReason || null,
          githubUrl: (personData as any).githubUrl || null,
          resumeUrl: (personData as any).resumeUrl || null,
          resumeLinkOnly: Boolean((personData as any).resumeLinkOnly),
          invalidResumeLink: Boolean((personData as any).invalidResumeLink),
          invalidResumeReason: (personData as any).invalidResumeReason || null,
          existingSubmissionAttachment:
            (personData as any).existingSubmissionAttachment || null,
          types: personData.types,
          source: personData.source,
          isMinor: personData.isMinor,
          guardian: personData.guardian || null,
          linkedExistingIds: {
            employeeIds: [],
            applicationIds: matchedTrainingApps.map((a) => a.id),
            clientIds: matchedClients.map((c) => c.id),
            submissionIds: [sub.id],
          },
          consentStatus,
          limitedMode: consentStatus !== "GRANTED",
          notes: (personData as any).notes || null,
          softDeletedAt: null,
          createdBy: options.actorId || "WEBSITE_SYNC",
          updatedBy: options.actorId || "WEBSITE_SYNC",
          createdAt: now,
          updatedAt: now,
        };

        const completeness = computeProfileCompleteness(doc);
        doc.completenessScore = completeness.score;
        doc.missingFields = completeness.missingFields;

        const inserted = await profilesCol.insertOne(doc);
        personId = inserted.insertedId.toString();

        if (personData.consentGranted) {
          await db.collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS).insertOne({
            personId,
            purpose: personData.consentPurpose,
            policyVersion: personData.consentVersion,
            method: "PUBLIC_FORM",
            marketingOptIn: Boolean((personData as any).marketingOptIn),
            language: (personData as any).consentLanguage || null,
            grantedAt: (personData as any).consentAcceptedAt
              ? new Date((personData as any).consentAcceptedAt)
              : now,
            withdrawnAt: null,
          });
        }

        if (uncertainSameName && uncertainSameName.id && !String(uncertainSameName.id).startsWith("virtual_")) {
          await dupQueueCol.insertOne({
            sourcePersonId: personId,
            candidatePersonId: uncertainSameName.id,
            matchedOn: "NAME_SIMILAR_PHONE_DIFFERENT",
            incomingSnapshot: {
              personNo,
              name: personData.name,
              mobileNormalized: personData.mobileNormalized,
              email: personData.email,
              submissionNo: sub.submissionNo,
            },
            status: "PENDING",
            createdAt: now,
          });
        }

        const newVirtual = { ...doc, _id: inserted.insertedId, id: personId };
        virtualProfiles.push(newVirtual);
        matchedPerson = newVirtual;
      } else {
        personId = matchedPerson.id || matchedPerson._id.toString();
        personNo = matchedPerson.personNo;

        const mergedTypes = Array.from(
          new Set([...(matchedPerson.types || []), ...personData.types])
        );
        const mergedSubmissions = Array.from(
          new Set([
            ...(matchedPerson.linkedExistingIds?.submissionIds || []),
            sub.id,
          ])
        );
        const mergedClientIds = Array.from(
          new Set([
            ...(matchedPerson.linkedExistingIds?.clientIds || []),
            ...matchedClients.map((c) => c.id),
          ])
        );
        const mergedAppIds = Array.from(
          new Set([
            ...(matchedPerson.linkedExistingIds?.applicationIds || []),
            ...matchedTrainingApps.map((a) => a.id),
          ])
        );

        const updateSet: Record<string, any> = {
          types: mergedTypes,
          isMinor: matchedPerson.isMinor || personData.isMinor,
          "linkedExistingIds.submissionIds": mergedSubmissions,
          "linkedExistingIds.clientIds": mergedClientIds,
          "linkedExistingIds.applicationIds": mergedAppIds,
          updatedAt: now,
        };
        if (!matchedPerson.dob && personData.dob) {
          updateSet.dob = personData.dob;
        }
        if (
          personData.guardian &&
          (!matchedPerson.guardian ||
            (!matchedPerson.guardian.consentGiven && personData.guardian.consentGiven))
        ) {
          updateSet.guardian = personData.guardian;
          if (personData.guardian.consentGiven && personData.consentGranted) {
            updateSet.consentStatus = "GRANTED";
            updateSet.limitedMode = false;
          }
        }

        await profilesCol.updateOne(
          { _id: new ObjectId(personId) },
          {
            $set: updateSet,
          }
        );
        matchedPerson.types = mergedTypes;
        if (updateSet.guardian) matchedPerson.guardian = updateSet.guardian;
        if (updateSet.dob) matchedPerson.dob = updateSet.dob;
      }

      let createdChildId: string | null = null;
      if (mapped.kind === "CAREER") {
        const existingApp = await appsCol.findOne({ submissionId: sub.id });
        if (!existingApp) {
          const applicationNo = await allocatePeopleSequence(
            "INTERN_APP",
            "TT-INT-APP-",
            4
          );
          const appRes = await appsCol.insertOne({
            applicationNo,
            personId,
            personNo,
            submissionId: sub.id,
            submissionNo: sub.submissionNo,
            targetRole: mapped.careerApplication.targetRole,
            programId: mapped.careerApplication.programId,
            mappedProgramName: mapped.careerApplication.mappedProgramName,
            isUnmappedRole: mapped.careerApplication.isUnmappedRole,
            format: mapped.careerApplication.format,
            skillLevel: mapped.careerApplication.skillLevel,
            institution: personData.institution,
            department: personData.department,
            resumeUrl: (personData as any).resumeUrl || null,
            resumeLinkOnly: Boolean((personData as any).resumeLinkOnly),
            invalidResumeLink: Boolean((personData as any).invalidResumeLink),
            existingSubmissionAttachment:
              (personData as any).existingSubmissionAttachment || null,
            coverMessageParsed: mapped.careerApplication.coverMessageParsed,
            coverMessageOriginal: mapped.careerApplication.coverMessageOriginal,
            stage: "APPLIED",
            source: "WEBSITE_CAREERS",
            createdAt: sub.createdAt || now,
            updatedAt: now,
          });
          createdChildId = appRes.insertedId.toString();
        } else {
          createdChildId = existingApp._id.toString();
        }
      } else {
        const existingClub = await clubCol.findOne({ submissionId: sub.id });
        if (!existingClub) {
          const clubRes = await clubCol.insertOne({
            membershipNo: null,
            personId,
            personNo,
            submissionId: sub.id,
            submissionNo: sub.submissionNo,
            category: mapped.clubMembership.category,
            interests: mapped.clubMembership.interests,
            purposeNotes: mapped.clubMembership.purposeNotes,
            isMinor: mapped.clubMembership.isMinor,
            status: "PENDING_APPROVAL",
            source: "WEBSITE_CLUB",
            createdAt: sub.createdAt || now,
            updatedAt: now,
          });
          createdChildId = clubRes.insertedId.toString();
        } else {
          createdChildId = existingClub._id.toString();
        }
      }

      await ingestCol.updateOne(
        { submissionId: sub.id },
        {
          $set: {
            submissionId: sub.id,
            submissionNo: sub.submissionNo,
            type: sub.type,
            payloadHash: sub.payloadHash || null,
            status: "PROCESSED",
            personId,
            personNo,
            applicationOrMemberId: createdChildId,
            error: null,
            syncedAt: now,
          },
        },
        { upsert: true }
      );
      report.committedCount++;
    } catch (err: any) {
      report.failures.push({
        submissionId: sub.id,
        submissionNo: sub.submissionNo,
        type: sub.type,
        error: err?.message || "Ingestion failed",
      });

      if (!options.dryRun) {
        await ingestCol.updateOne(
          { submissionId: sub.id },
          {
            $set: {
              submissionId: sub.id,
              submissionNo: sub.submissionNo,
              type: sub.type,
              payloadHash: sub.payloadHash || null,
              status: "FAILED",
              error: err?.message || "Ingestion failed",
              syncedAt: new Date(),
            },
          },
          { upsert: true }
        );
      }
    }
  }

  if (!options.dryRun) {
    const now = new Date();
    await ingestCol.updateOne(
      { _id: "CHECKPOINT_STATE" as any },
      {
        $set: {
          lastSyncedCreatedAt: maxCreatedAt || now,
          lastSyncRunAt: now,
          lastRunSummary: {
            scannedCount: report.scannedCount,
            committedCount: report.committedCount,
            failuresCount: report.failures.length,
          },
        },
      },
      { upsert: true }
    );

    if (options.actorId && ObjectId.isValid(options.actorId)) {
      await logPeopleAudit({
        userId: options.actorId,
        action: "PEOPLE_WEBSITE_SYNC",
        newData: {
          scannedCount: report.scannedCount,
          committedCount: report.committedCount,
          failuresCount: report.failures.length,
        },
      });
    }
  }

  return report;
}

export async function getIngestionHealth() {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const ingestCol = db.collection(PEOPLE_COLLECTIONS.INGEST_LOG);

  const [checkpoint, processedCount, failedCount, recentLogs] = await Promise.all([
    ingestCol.findOne({ _id: "CHECKPOINT_STATE" as any }),
    ingestCol.countDocuments({ submissionId: { $type: "string" }, status: "PROCESSED" }),
    ingestCol.countDocuments({ submissionId: { $type: "string" }, status: "FAILED" }),
    ingestCol
      .find({ submissionId: { $type: "string" } })
      .sort({ syncedAt: -1 })
      .limit(50)
      .toArray(),
  ]);

  return {
    lastSyncRunAt: checkpoint?.lastSyncRunAt || null,
    lastSyncedCreatedAt: checkpoint?.lastSyncedCreatedAt || null,
    lastRunSummary: checkpoint?.lastRunSummary || null,
    processedCount,
    failedCount,
    recentLogs: recentLogs.map((l) => ({
      ...l,
      id: l._id.toString(),
      _id: undefined,
    })),
  };
}
