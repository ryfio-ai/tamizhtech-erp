import crypto from "crypto";
import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { DPDP_POLICY_VERSION, PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { computeProfileCompleteness } from "@/lib/people/validation";
import { logPeopleAudit } from "@/lib/people/auth";
import {
  detectMinorStatus,
  validateLinkedinUrl,
} from "@/lib/people/ingestionService";

export async function createCompleteProfileToken(
  personId: string,
  actorId: string
): Promise<{ token: string; expiresAt: Date; relativeUrl: string }> {
  await ensurePeopleIndexes();
  if (!ObjectId.isValid(personId)) throw new Error("Invalid person ID.");

  const db = await getMongoDb();
  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(personId) });
  if (!person) throw new Error("Person not found.");

  const token = crypto.randomBytes(24).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000); // 14 days

  await db.collection(PEOPLE_COLLECTIONS.PROFILE_TOKENS).insertOne({
    token,
    personId,
    personNo: person.personNo,
    expiresAt,
    usedAt: null,
    createdBy: actorId,
    createdAt: now,
  });

  return {
    token,
    expiresAt,
    relativeUrl: `/people-public/complete/${token}`,
  };
}

export async function getCompleteProfileTokenContext(token: string) {
  await ensurePeopleIndexes();
  if (!token) return null;

  const db = await getMongoDb();
  const tokenDoc = await db
    .collection(PEOPLE_COLLECTIONS.PROFILE_TOKENS)
    .findOne({ token });

  if (!tokenDoc) return { valid: false, reason: "Invalid link" };
  if (new Date(tokenDoc.expiresAt).getTime() < Date.now()) {
    return { valid: false, reason: "This link has expired (14-day validity)." };
  }

  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(tokenDoc.personId) });

  if (!person || person.softDeletedAt) {
    return { valid: false, reason: "Profile no longer available." };
  }

  const needsDob = !person.dob;
  const needsGraduationYear =
    (person.types?.includes("STUDENT") || person.types?.includes("INTERN")) &&
    !person.graduationYear;
  const needsResumeFile =
    !person.resumeKey && (!person.resumeUrl || person.invalidResumeLink);
  const needsLinkedinUrl = Boolean(person.invalidLinkedinLink);
  const needsAddress = !person.address?.trim();
  const needsGuardian =
    Boolean(person.isMinor) &&
    (!person.guardian?.name?.trim() ||
      !person.guardian?.phone?.trim() ||
      !person.guardian?.consentGiven);
  const needsDpdpConsent = person.consentStatus !== "GRANTED";

  return {
    valid: true,
    alreadyCompleted:
      Boolean(tokenDoc.usedAt) &&
      !needsDob &&
      !needsDpdpConsent &&
      !needsGraduationYear &&
      !needsResumeFile &&
      !needsLinkedinUrl &&
      !needsAddress &&
      !needsGuardian,
    expiresAt: tokenDoc.expiresAt,
    personNo: person.personNo,
    firstName: String(person.name || "").split(" ")[0] || "Applicant",
    isMinor: Boolean(person.isMinor),
    missing: {
      dob: needsDob,
      graduationYear: needsGraduationYear,
      resumeFile: needsResumeFile,
      linkedinUrl: needsLinkedinUrl,
      address: needsAddress,
      guardianDetails: needsGuardian,
      dpdpConsent: needsDpdpConsent,
    },
  };
}

export async function submitCompleteProfileToken(
  token: string,
  input: {
    dob?: string | null;
    graduationYear?: number | string | null;
    resumeKey?: string | null;
    linkedinUrl?: string | null;
    address?: string | null;
    guardianName?: string | null;
    guardianRelation?: string | null;
    guardianPhone?: string | null;
    guardianEmail?: string | null;
    guardianConsentGiven?: boolean;
    dpdpConsent?: boolean;
  },
  ipAddress?: string
) {
  const ctx = await getCompleteProfileTokenContext(token);
  if (!ctx || !ctx.valid) {
    throw new Error((ctx as any)?.reason || "Invalid or expired link.");
  }

  const db = await getMongoDb();
  const tokenDoc = await db
    .collection(PEOPLE_COLLECTIONS.PROFILE_TOKENS)
    .findOne({ token });
  if (!tokenDoc) throw new Error("Invalid link.");

  const personId = tokenDoc.personId;
  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(personId) });
  if (!person) throw new Error("Profile not found.");

  const effectiveDob = input.dob?.trim() || person.dob || null;
  if (ctx.missing?.dob && !effectiveDob) {
    throw new Error("Date of birth is required.");
  }

  const effectiveIsMinor = detectMinorStatus({
    isMinorFlag: Boolean(person.isMinor),
    dob: effectiveDob,
  });

  if (ctx.missing?.dpdpConsent && !input.dpdpConsent) {
    throw new Error("DPDP consent is required.");
  }

  const now = new Date();
  const updateData: Record<string, any> = {
    updatedBy: "PUBLIC_COMPLETE_TOKEN",
    updatedAt: now,
  };

  if (input.dob?.trim()) {
    updateData.dob = input.dob.trim();
  }
  if (effectiveIsMinor && !person.isMinor) {
    updateData.isMinor = true;
  }

  if (input.graduationYear) {
    updateData.graduationYear =
      Number(input.graduationYear) || String(input.graduationYear);
  }
  if (input.resumeKey) {
    updateData.resumeKey = input.resumeKey;
    updateData.resumeLinkOnly = false;
    updateData.invalidResumeLink = false;
    updateData.invalidResumeReason = null;
  }
  if (input.linkedinUrl?.trim()) {
    const check = validateLinkedinUrl(input.linkedinUrl);
    if (!check.isValid) {
      throw new Error(check.reason || "Please enter a valid LinkedIn profile URL (/in/...).");
    }
    updateData.linkedinUrl = input.linkedinUrl.trim();
    updateData.invalidLinkedinLink = false;
    updateData.invalidLinkedinReason = null;
  }
  if (input.address?.trim()) {
    updateData.address = input.address.trim();
  }

  if (effectiveIsMinor) {
    const gName = input.guardianName?.trim() || person.guardian?.name || "";
    const gPhone = input.guardianPhone?.trim() || person.guardian?.phone || "";
    const gConsent = Boolean(
      input.guardianConsentGiven || person.guardian?.consentGiven
    );
    if (!gName || !gPhone || !gConsent) {
      throw new Error(
        "Because the applicant is under 18, parent/guardian name, phone, and guardian consent are required before activation."
      );
    }
    updateData.guardian = {
      name: gName,
      relation:
        input.guardianRelation?.trim() || person.guardian?.relation || "Parent",
      phone: gPhone,
      email: input.guardianEmail?.trim() || person.guardian?.email || null,
      consentGiven: true,
      consentDate: now.toISOString(),
    };
  }

  if (input.dpdpConsent) {
    const guardianOk = !effectiveIsMinor || Boolean(updateData.guardian?.consentGiven || person.guardian?.consentGiven);
    updateData.consentStatus = guardianOk ? "GRANTED" : "PENDING";
    updateData.limitedMode = !guardianOk;

    await db.collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS).insertOne({
      personId,
      purpose: "COMPLETE_PROFILE_AND_LEARNING",
      policyVersion: DPDP_POLICY_VERSION,
      method: "PUBLIC_FORM",
      ipAddress: ipAddress || null,
      recordedBy: "PUBLIC_COMPLETE_TOKEN",
      grantedAt: now,
      withdrawnAt: null,
    });
  }

  const merged = { ...person, ...updateData };
  const completeness = computeProfileCompleteness(merged);
  updateData.completenessScore = completeness.score;
  updateData.missingFields = completeness.missingFields;

  await Promise.all([
    db
      .collection(PEOPLE_COLLECTIONS.PROFILES)
      .updateOne({ _id: new ObjectId(personId) }, { $set: updateData }),
    db
      .collection(PEOPLE_COLLECTIONS.PROFILE_TOKENS)
      .updateOne({ _id: tokenDoc._id }, { $set: { usedAt: now } }),
  ]);

  await logPeopleAudit({
    userId: "PUBLIC_COMPLETE_TOKEN",
    action: "PEOPLE_COMPLETE_PROFILE_SUBMITTED",
    entityId: personId,
    newData: {
      personNo: person.personNo,
      isMinor: effectiveIsMinor,
      completenessScore: completeness.score,
    },
    ipAddress,
  });

  return {
    success: true,
    personNo: person.personNo,
    isMinor: effectiveIsMinor,
    completenessScore: completeness.score,
  };
}
