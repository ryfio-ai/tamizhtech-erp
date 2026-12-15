import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import prisma from "@/lib/prisma";
import { normalizeMobile } from "@/lib/phone";
import {
  DPDP_POLICY_VERSION,
  PEOPLE_COLLECTIONS,
  PersonSource,
  PersonType,
} from "@/lib/people/config";
import {
  logPeopleAccessView,
  logPeopleAudit,
  PeopleAuthContext,
} from "@/lib/people/auth";
import {
  decryptSensitiveText,
  encryptSensitiveText,
  getActiveEncryptionKeyVersion,
  maskAadhaar,
  maskBankAccount,
} from "@/lib/people/crypto";
import { deleteEncryptedPeopleDocument } from "@/lib/people/storage";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { generatePersonNo } from "@/lib/people/sequences";
import {
  computeFieldChanges,
  computeProfileCompleteness,
  personInputSchema,
  personUpdateSchema,
} from "@/lib/people/validation";

const TRACKED_HISTORY_FIELDS = [
  "salutation",
  "pronoun",
  "name",
  "gender",
  "dob",
  "mobile",
  "mobileNormalized",
  "whatsapp",
  "email",
  "address",
  "city",
  "district",
  "state",
  "country",
  "types",
  "source",
  "referredBy",
  "institution",
  "degree",
  "department",
  "yearOrStandard",
  "registerNumber",
  "graduationYear",
  "company",
  "designation",
  "industry",
  "yearsOfExperience",
  "learningGoal",
  "skills",
  "tags",
  "skillLevel",
  "languages",
  "resumeKey",
  "resumeUrl",
  "linkedinUrl",
  "githubUrl",
  "isMinor",
  "guardian",
  "aadhaarMasked",
  "panEncrypted",
  "bankDetails",
  "consentStatus",
  "limitedMode",
  "isDraft",
  "notes",
];

function sanitizeProfileForView(doc: any, decryptSensitive = true) {
  if (!doc) return null;
  let panDecrypted: string | null = null;
  let accountDecrypted: string | null = null;
  let decryptionError: string | null = null;

  if (decryptSensitive) {
    try {
      panDecrypted = decryptSensitiveText(doc.panEncrypted);
    } catch (e: any) {
      decryptionError = e?.message || "Failed to decrypt PAN";
    }
    try {
      accountDecrypted = decryptSensitiveText(
        doc.bankDetails?.accountNumberEncrypted
      );
    } catch (e: any) {
      decryptionError =
        decryptionError || e?.message || "Failed to decrypt bank account";
    }
  }

  return {
    id: doc._id.toString(),
    personNo: doc.personNo,
    isDraft: Boolean(doc.isDraft),
    salutation: doc.salutation || null,
    pronoun: doc.pronoun || null,
    name: doc.name,
    photoKey: doc.photoKey || null,
    gender: doc.gender || null,
    dob: doc.dob || null,
    mobile: doc.mobile,
    mobileNormalized: doc.mobileNormalized,
    whatsapp: doc.whatsapp || null,
    whatsappNormalized: doc.whatsappNormalized || null,
    email: doc.email || null,
    address: doc.address || null,
    city: doc.city || null,
    district: doc.district || null,
    state: doc.state || null,
    country: doc.country || "India",
    emergencyContactName: doc.emergencyContactName || null,
    emergencyContactPhone: doc.emergencyContactPhone || null,
    bloodGroup: doc.bloodGroup || null,
    languages: doc.languages || [],
    skills: doc.skills || [],
    tags: doc.tags || [],
    skillLevel: doc.skillLevel || null,
    resumeKey: doc.resumeKey || null,
    resumeUrl: doc.resumeUrl || null,
    resumeLinkOnly: Boolean(doc.resumeLinkOnly),
    invalidResumeLink: Boolean(doc.invalidResumeLink),
    invalidResumeReason: doc.invalidResumeReason || null,
    linkedinUrl: doc.linkedinUrl || null,
    invalidLinkedinLink: Boolean(doc.invalidLinkedinLink),
    invalidLinkedinReason: doc.invalidLinkedinReason || null,
    githubUrl: doc.githubUrl || null,
    types: doc.types || [],
    source: doc.source,
    referredBy: doc.referredBy || null,
    institution: doc.institution || null,
    degree: doc.degree || null,
    department: doc.department || null,
    yearOrStandard: doc.yearOrStandard || null,
    registerNumber: doc.registerNumber || null,
    graduationYear: doc.graduationYear || null,
    company: doc.company || null,
    designation: doc.designation || null,
    industry: doc.industry || null,
    yearsOfExperience: doc.yearsOfExperience ?? null,
    learningGoal: doc.learningGoal || null,
    isMinor: Boolean(doc.isMinor),
    guardian: doc.guardian || null,
    aadhaarMasked: doc.aadhaarMasked || null,
    pan: panDecrypted,
    idDocumentKey: doc.idDocumentKey || null,
    bankDetails: doc.bankDetails
      ? {
          accountHolderName: doc.bankDetails.accountHolderName || null,
          bankName: doc.bankDetails.bankName || null,
          accountNumber: accountDecrypted,
          accountNumberMasked: maskBankAccount(accountDecrypted),
          ifscCode: doc.bankDetails.ifscCode || null,
          upiId: doc.bankDetails.upiId || null,
        }
      : null,
    linkedExistingIds: doc.linkedExistingIds || {
      employeeIds: [],
      applicationIds: [],
      clientIds: [],
      submissionIds: [],
    },
    consentStatus: doc.consentStatus || "PENDING",
    limitedMode: Boolean(doc.limitedMode),
    completenessScore: doc.completenessScore ?? 0,
    missingFields: doc.missingFields || [],
    encryptionKeyVersion: doc.encryptionKeyVersion || null,
    decryptionError,
    notes: doc.notes || null,
    softDeletedAt: doc.softDeletedAt || null,
    erasedAt: doc.erasedAt || null,
    erasedReason: doc.erasedReason || null,
    createdBy: doc.createdBy || null,
    updatedBy: doc.updatedBy || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function checkDuplicatePerson(params: {
  mobile?: string | null;
  email?: string | null;
  name?: string | null;
  excludeId?: string;
}) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.PROFILES);

  const mobileNorm = params.mobile ? normalizeMobile(params.mobile) : "";
  const emailLower = params.email ? params.email.trim().toLowerCase() : "";
  const excludeFilter =
    params.excludeId && ObjectId.isValid(params.excludeId)
      ? { _id: { $ne: new ObjectId(params.excludeId) } }
      : {};

  let exactMatch: any = null;
  let matchedBy: "MOBILE" | "EMAIL" | null = null;

  if (mobileNorm) {
    exactMatch = await col.findOne({
      mobileNormalized: mobileNorm,
      softDeletedAt: null,
      ...excludeFilter,
    });
    if (exactMatch) matchedBy = "MOBILE";
  }

  if (!exactMatch && emailLower) {
    exactMatch = await col.findOne({
      email: emailLower,
      softDeletedAt: null,
      ...excludeFilter,
    });
    if (exactMatch) matchedBy = "EMAIL";
  }

  let uncertainNameMatches: any[] = [];
  if (!exactMatch && params.name && params.name.trim().length >= 3) {
    const safeName = params.name
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    uncertainNameMatches = await col
      .find({
        name: { $regex: `^${safeName}$`, $options: "i" },
        softDeletedAt: null,
        ...excludeFilter,
      })
      .limit(5)
      .toArray();
  }

  return {
    hasExactMatch: Boolean(exactMatch),
    matchedBy,
    exactMatch: exactMatch ? sanitizeProfileForView(exactMatch, false) : null,
    uncertainMatches: uncertainNameMatches.map((m) =>
      sanitizeProfileForView(m, false)
    ),
  };
}

export async function findMatchingExistingErpRecords(params: {
  mobileNormalized?: string | null;
  email?: string | null;
  linkedExistingIds?: {
    employeeIds?: string[];
    applicationIds?: string[];
    clientIds?: string[];
    submissionIds?: string[];
  };
}) {
  const mobile = params.mobileNormalized || "";
  const email = params.email?.trim().toLowerCase() || "";

  const [employees, clients, submissions] = await Promise.all([
    email || params.linkedExistingIds?.employeeIds?.length
      ? prisma.employee.findMany({
          where: {
            OR: [
              ...(params.linkedExistingIds?.employeeIds?.length
                ? [{ id: { in: params.linkedExistingIds.employeeIds } }]
                : []),
              ...(email
                ? [{ user: { email: { equals: email, mode: "insensitive" as const } } }]
                : []),
            ],
          },
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            department: true,
            status: true,
            user: { select: { email: true } },
          },
          take: 5,
        })
      : Promise.resolve([]),
    mobile || email || params.linkedExistingIds?.clientIds?.length
      ? prisma.client.findMany({
          where: {
            OR: [
              ...(params.linkedExistingIds?.clientIds?.length
                ? [{ id: { in: params.linkedExistingIds.clientIds } }]
                : []),
              ...(mobile ? [{ mobileNormalized: mobile }] : []),
              ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
            ],
          },
          select: {
            id: true,
            clientCode: true,
            name: true,
            company: true,
            phone: true,
            email: true,
            status: true,
          },
          take: 5,
        })
      : Promise.resolve([]),
    mobile || email || params.linkedExistingIds?.submissionIds?.length
      ? prisma.inboundSubmission.findMany({
          where: {
            OR: [
              ...(params.linkedExistingIds?.submissionIds?.length
                ? [{ id: { in: params.linkedExistingIds.submissionIds } }]
                : []),
              ...(mobile ? [{ mobileNormalized: mobile }] : []),
              ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
            ],
          },
          select: {
            id: true,
            submissionNo: true,
            type: true,
            status: true,
            name: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        })
      : Promise.resolve([]),
  ]);

  const clientIds = clients.map((c) => c.id);
  const applications =
    clientIds.length || params.linkedExistingIds?.applicationIds?.length
      ? await prisma.application.findMany({
          where: {
            OR: [
              ...(params.linkedExistingIds?.applicationIds?.length
                ? [{ id: { in: params.linkedExistingIds.applicationIds } }]
                : []),
              ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
            ],
          },
          select: {
            id: true,
            appNo: true,
            course: true,
            status: true,
            clientId: true,
            createdAt: true,
          },
          take: 10,
        })
      : [];

  return {
    employees,
    applications,
    clients,
    submissions,
  };
}

export async function createPersonProfile(
  rawInput: unknown,
  actor: { userId: string; name?: string; ipAddress?: string },
  options?: { allowDuplicateAction?: "ERROR" | "ADD_ROLES_IF_MATCH" }
) {
  await ensurePeopleIndexes();
  const parsed = personInputSchema.parse(rawInput);

  const mobileNormalized = normalizeMobile(parsed.mobile);
  if (!mobileNormalized) {
    throw new Error("Unable to normalize mobile number to E.164 format.");
  }
  const whatsappNormalized = parsed.whatsapp
    ? normalizeMobile(parsed.whatsapp)
    : mobileNormalized;
  const emailLower = parsed.email?.trim()
    ? parsed.email.trim().toLowerCase()
    : null;

  const dup = await checkDuplicatePerson({
    mobile: mobileNormalized,
    email: emailLower,
    name: parsed.name,
  });

  if (dup.hasExactMatch && dup.exactMatch) {
    if (options?.allowDuplicateAction === "ADD_ROLES_IF_MATCH") {
      const mergedTypes = Array.from(
        new Set([...(dup.exactMatch.types || []), ...parsed.types])
      ) as PersonType[];
      return await updatePersonProfile(
        dup.exactMatch.id,
        { types: mergedTypes },
        actor
      );
    }
    const err: any = new Error(
      `Duplicate person found (${dup.exactMatch.personNo} - ${dup.exactMatch.name}) matched by ${dup.matchedBy}.`
    );
    err.code = "DUPLICATE_PERSON";
    err.existingPerson = dup.exactMatch;
    throw err;
  }

  const { masked: aadhaarMasked } = maskAadhaar(parsed.aadhaar);
  const panEncrypted = encryptSensitiveText(parsed.pan);

  const bankDetails = parsed.bankDetails
    ? {
        accountHolderName: parsed.bankDetails.accountHolderName?.trim() || null,
        bankName: parsed.bankDetails.bankName?.trim() || null,
        accountNumberEncrypted: encryptSensitiveText(
          parsed.bankDetails.accountNumber
        ),
        ifscCode: parsed.bankDetails.ifscCode?.trim().toUpperCase() || null,
        upiId: parsed.bankDetails.upiId?.trim() || null,
      }
    : null;

  const consentGranted = Boolean(parsed.consent?.obtained);
  const minorActiveConsent =
    !parsed.isMinor || Boolean(parsed.guardian?.consentGiven);
  const consentStatus =
    consentGranted && minorActiveConsent ? "GRANTED" : "PENDING";
  const limitedMode = consentStatus !== "GRANTED";

  const linkedExisting = await findMatchingExistingErpRecords({
    mobileNormalized,
    email: emailLower,
  });

  const personNo = await generatePersonNo();
  const now = new Date();

  const docToInsert: Record<string, any> = {
    personNo,
    isDraft: Boolean(parsed.isDraft),
    salutation: parsed.salutation?.trim() || null,
    pronoun: parsed.pronoun || null,
    name: parsed.name.trim(),
    photoKey: parsed.photoKey || null,
    gender: parsed.gender || null,
    dob: parsed.dob || null,
    mobile: parsed.mobile.trim(),
    mobileNormalized,
    whatsapp: parsed.whatsapp?.trim() || parsed.mobile.trim(),
    whatsappNormalized,
    email: emailLower,
    address: parsed.address?.trim() || null,
    city: parsed.city?.trim() || null,
    district: parsed.district?.trim() || null,
    state: parsed.state?.trim() || null,
    country: parsed.country?.trim() || "India",
    emergencyContactName: parsed.emergencyContactName?.trim() || null,
    emergencyContactPhone: parsed.emergencyContactPhone?.trim() || null,
    bloodGroup: parsed.bloodGroup?.trim() || null,
    languages: parsed.languages || [],
    skills: parsed.skills || [],
    tags: parsed.tags || [],
    skillLevel: parsed.skillLevel || null,
    resumeKey: parsed.resumeKey || null,
    resumeUrl: parsed.resumeUrl?.trim() || null,
    resumeLinkOnly: Boolean(!parsed.resumeKey && parsed.resumeUrl),
    invalidResumeLink: false,
    linkedinUrl: parsed.linkedinUrl?.trim() || null,
    githubUrl: parsed.githubUrl?.trim() || null,
    types: parsed.types,
    source: parsed.source,
    referredBy: parsed.referredBy?.trim() || null,
    institution: parsed.institution?.trim() || null,
    degree: parsed.degree?.trim() || null,
    department: parsed.department?.trim() || null,
    yearOrStandard: parsed.yearOrStandard?.trim() || null,
    registerNumber: parsed.registerNumber?.trim() || null,
    graduationYear: parsed.graduationYear
      ? Number(parsed.graduationYear) || String(parsed.graduationYear)
      : null,
    company: parsed.company?.trim() || null,
    designation: parsed.designation?.trim() || null,
    industry: parsed.industry?.trim() || null,
    yearsOfExperience:
      parsed.yearsOfExperience !== undefined &&
      parsed.yearsOfExperience !== null &&
      parsed.yearsOfExperience !== ""
        ? Number(parsed.yearsOfExperience)
        : null,
    learningGoal: parsed.learningGoal?.trim() || null,
    isMinor: Boolean(parsed.isMinor),
    guardian: parsed.guardian || null,
    aadhaarMasked,
    panEncrypted,
    idDocumentKey: parsed.idDocumentKey || null,
    bankDetails,
    encryptionKeyVersion:
      panEncrypted || bankDetails?.accountNumberEncrypted
        ? getActiveEncryptionKeyVersion()
        : null,
    linkedExistingIds: {
      employeeIds: linkedExisting.employees.map((e) => e.id),
      applicationIds: linkedExisting.applications.map((a) => a.id),
      clientIds: linkedExisting.clients.map((c) => c.id),
      submissionIds: linkedExisting.submissions.map((s) => s.id),
    },
    consentStatus,
    limitedMode,
    notes: parsed.notes?.trim() || null,
    softDeletedAt: null,
    createdBy: actor.userId,
    updatedBy: actor.userId,
    createdAt: now,
    updatedAt: now,
  };

  const completeness = computeProfileCompleteness(docToInsert);
  docToInsert.completenessScore = completeness.score;
  docToInsert.missingFields = completeness.missingFields;

  const db = await getMongoDb();
  const res = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .insertOne(docToInsert);
  const personId = res.insertedId.toString();

  if (consentGranted && parsed.consent) {
    await db.collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS).insertOne({
      personId,
      purpose: parsed.consent.purpose || "PEOPLE_REGISTRY_AND_LEARNING",
      policyVersion: DPDP_POLICY_VERSION,
      method: parsed.consent.method,
      proofStorageKey: parsed.consent.proofStorageKey || null,
      notes: parsed.consent.notes || null,
      ipAddress: actor.ipAddress || null,
      recordedBy: actor.userId,
      grantedAt: parsed.consent.date ? new Date(parsed.consent.date) : now,
      withdrawnAt: null,
    });
  }

  // Flag uncertain same-name match in Review Duplicates queue
  const firstUncertain = dup.uncertainMatches[0];
  if (firstUncertain) {
    await db.collection(PEOPLE_COLLECTIONS.DUPLICATE_QUEUE).insertOne({
      sourcePersonId: personId,
      candidatePersonId: firstUncertain.id,
      matchedOn: "NAME_SIMILAR_PHONE_DIFFERENT",
      incomingSnapshot: {
        personNo,
        name: docToInsert.name,
        mobileNormalized,
        email: emailLower,
      },
      status: "PENDING",
      createdAt: now,
    });
  }

  await db.collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY).insertOne({
    recordType: "PERSON",
    recordId: personId,
    action: "CREATED",
    changes: [{ field: "personNo", oldValue: null, newValue: personNo }],
    actorId: actor.userId,
    actorName: actor.name || "System",
    createdAt: now,
  });

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_CREATE",
    entityId: personId,
    newData: { personNo, name: docToInsert.name, source: docToInsert.source },
    ipAddress: actor.ipAddress,
  });

  return sanitizeProfileForView({ ...docToInsert, _id: res.insertedId });
}

export async function listPersonProfiles(params: {
  search?: string;
  type?: string;
  source?: string;
  consentStatus?: string;
  includeArchived?: boolean;
  limit?: number;
  skip?: number;
}) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.PROFILES);

  const filter: Record<string, any> = {};
  if (!params.includeArchived) {
    filter.softDeletedAt = null;
  }
  if (params.type && params.type !== "ALL") {
    filter.types = params.type;
  }
  if (params.source && params.source !== "ALL") {
    filter.source = params.source;
  }
  if (params.consentStatus && params.consentStatus !== "ALL") {
    filter.consentStatus = params.consentStatus;
  }
  if (params.search?.trim()) {
    const q = params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const norm = normalizeMobile(params.search);
    filter.$or = [
      { personNo: { $regex: q, $options: "i" } },
      { name: { $regex: q, $options: "i" } },
      { email: { $regex: q, $options: "i" } },
      { mobile: { $regex: q, $options: "i" } },
      { institution: { $regex: q, $options: "i" } },
      { company: { $regex: q, $options: "i" } },
      ...(norm ? [{ mobileNormalized: norm }] : []),
    ];
  }

  const limit = Math.max(1, Math.min(200, params.limit ?? 50));
  const skip = Math.max(0, params.skip ?? 0);

  const [docs, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    col.countDocuments(filter),
  ]);

  return {
    total,
    profiles: docs.map((d) => sanitizeProfileForView(d, false)),
  };
}

export async function getPersonProfileById(
  id: string,
  actor?: PeopleAuthContext & { ipAddress?: string }
) {
  if (!ObjectId.isValid(id)) return null;
  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(id) });
  if (!doc) return null;

  const [consents, history, linkedExisting] = await Promise.all([
    db
      .collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS)
      .find({ personId: id })
      .sort({ grantedAt: -1 })
      .toArray(),
    db
      .collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY)
      .find({ recordType: "PERSON", recordId: id })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    findMatchingExistingErpRecords({
      mobileNormalized: doc.mobileNormalized,
      email: doc.email,
      linkedExistingIds: doc.linkedExistingIds,
    }),
  ]);

  if (actor) {
    await logPeopleAccessView({
      userId: actor.userId,
      action: "PEOPLE_VIEW",
      personId: id,
      entityId: id,
      details: { personNo: doc.personNo },
      ipAddress: actor.ipAddress,
    });
  }

  return {
    profile: sanitizeProfileForView(doc, true),
    consents: consents.map((c) => ({ ...c, id: c._id.toString(), _id: undefined })),
    history: history.map((h) => ({ ...h, id: h._id.toString(), _id: undefined })),
    linkedExisting,
  };
}

export async function updatePersonProfile(
  id: string,
  rawPatch: unknown,
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(id)) {
    throw new Error("Invalid person ID.");
  }
  const parsed = personUpdateSchema.parse(rawPatch);
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.PROFILES);
  const existing = await col.findOne({ _id: new ObjectId(id) });
  if (!existing) {
    throw new Error("Person profile not found.");
  }

  const updateData: Record<string, any> = {
    updatedBy: actor.userId,
    updatedAt: new Date(),
  };

  const simpleFields = [
    "isDraft",
    "salutation",
    "pronoun",
    "name",
    "photoKey",
    "gender",
    "dob",
    "address",
    "city",
    "district",
    "state",
    "country",
    "emergencyContactName",
    "emergencyContactPhone",
    "bloodGroup",
    "languages",
    "skills",
    "tags",
    "skillLevel",
    "resumeKey",
    "resumeUrl",
    "linkedinUrl",
    "githubUrl",
    "types",
    "source",
    "referredBy",
    "institution",
    "degree",
    "department",
    "yearOrStandard",
    "registerNumber",
    "company",
    "designation",
    "industry",
    "learningGoal",
    "isMinor",
    "guardian",
    "idDocumentKey",
    "notes",
  ] as const;

  for (const field of simpleFields) {
    if ((parsed as any)[field] !== undefined) {
      updateData[field] = (parsed as any)[field];
    }
  }

  if (parsed.mobile !== undefined) {
    const mobileNormalized = normalizeMobile(parsed.mobile);
    if (!mobileNormalized) throw new Error("Invalid mobile number.");
    updateData.mobile = parsed.mobile.trim();
    updateData.mobileNormalized = mobileNormalized;
  }

  if (parsed.whatsapp !== undefined) {
    updateData.whatsapp = parsed.whatsapp?.trim() || null;
    updateData.whatsappNormalized = parsed.whatsapp
      ? normalizeMobile(parsed.whatsapp)
      : null;
  }

  if (parsed.email !== undefined) {
    updateData.email = parsed.email?.trim()
      ? parsed.email.trim().toLowerCase()
      : null;
  }

  if (parsed.graduationYear !== undefined) {
    updateData.graduationYear = parsed.graduationYear
      ? Number(parsed.graduationYear) || String(parsed.graduationYear)
      : null;
  }

  if (parsed.yearsOfExperience !== undefined) {
    updateData.yearsOfExperience =
      parsed.yearsOfExperience !== null && parsed.yearsOfExperience !== ""
        ? Number(parsed.yearsOfExperience)
        : null;
  }

  if (parsed.aadhaar !== undefined) {
    const { masked } = maskAadhaar(parsed.aadhaar);
    updateData.aadhaarMasked = masked;
  }

  if (parsed.pan !== undefined) {
    updateData.panEncrypted = encryptSensitiveText(parsed.pan);
    if (updateData.panEncrypted) {
      updateData.encryptionKeyVersion = getActiveEncryptionKeyVersion();
    }
  }

  if (parsed.bankDetails !== undefined) {
    updateData.bankDetails = parsed.bankDetails
      ? {
          accountHolderName:
            parsed.bankDetails.accountHolderName?.trim() || null,
          bankName: parsed.bankDetails.bankName?.trim() || null,
          accountNumberEncrypted: encryptSensitiveText(
            parsed.bankDetails.accountNumber
          ),
          ifscCode: parsed.bankDetails.ifscCode?.trim().toUpperCase() || null,
          upiId: parsed.bankDetails.upiId?.trim() || null,
        }
      : null;
    if (updateData.bankDetails?.accountNumberEncrypted) {
      updateData.encryptionKeyVersion = getActiveEncryptionKeyVersion();
    }
  }

  const mergedCandidate = { ...existing, ...updateData };
  const isMinor = Boolean(mergedCandidate.isMinor);
  const guardianOk = !isMinor || Boolean(mergedCandidate.guardian?.consentGiven);
  if (mergedCandidate.consentStatus === "GRANTED" && !guardianOk) {
    updateData.consentStatus = "PENDING";
    updateData.limitedMode = true;
  }

  const completeness = computeProfileCompleteness({
    ...mergedCandidate,
    ...updateData,
  });
  updateData.completenessScore = completeness.score;
  updateData.missingFields = completeness.missingFields;

  await col.updateOne({ _id: new ObjectId(id) }, { $set: updateData });
  const updated = await col.findOne({ _id: new ObjectId(id) });

  const changes = computeFieldChanges(
    existing,
    updated || mergedCandidate,
    TRACKED_HISTORY_FIELDS
  );

  if (changes.length > 0) {
    await db.collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY).insertOne({
      recordType: "PERSON",
      recordId: id,
      action: "UPDATED",
      changes,
      actorId: actor.userId,
      actorName: actor.name || "System",
      createdAt: new Date(),
    });
  }

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_UPDATE",
    entityId: id,
    newData: { personNo: existing.personNo, changedFields: changes.map((c) => c.field) },
    ipAddress: actor.ipAddress,
  });

  return sanitizeProfileForView(updated);
}

export async function softDeletePersonProfile(
  id: string,
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid person ID.");
  const db = await getMongoDb();
  const now = new Date();
  const res = await db.collection(PEOPLE_COLLECTIONS.PROFILES).findOneAndUpdate(
    { _id: new ObjectId(id), softDeletedAt: null },
    { $set: { softDeletedAt: now, updatedBy: actor.userId, updatedAt: now } },
    { returnDocument: "after" }
  );
  if (!res) throw new Error("Person not found or already archived.");

  await db.collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY).insertOne({
    recordType: "PERSON",
    recordId: id,
    action: "SOFT_DELETED",
    changes: [{ field: "softDeletedAt", oldValue: null, newValue: now.toISOString() }],
    actorId: actor.userId,
    actorName: actor.name || "System",
    createdAt: now,
  });

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_ARCHIVE",
    entityId: id,
    newData: { personNo: (res as any).personNo },
    ipAddress: actor.ipAddress,
  });

  return sanitizeProfileForView(res, false);
}

export async function restorePersonProfile(
  id: string,
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid person ID.");
  const db = await getMongoDb();
  const now = new Date();
  const res = await db.collection(PEOPLE_COLLECTIONS.PROFILES).findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: { softDeletedAt: null, updatedBy: actor.userId, updatedAt: now } },
    { returnDocument: "after" }
  );
  if (!res) throw new Error("Person not found.");

  await db.collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY).insertOne({
    recordType: "PERSON",
    recordId: id,
    action: "RESTORED",
    changes: [{ field: "softDeletedAt", oldValue: "archived", newValue: null }],
    actorId: actor.userId,
    actorName: actor.name || "System",
    createdAt: now,
  });

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_RESTORE",
    entityId: id,
    newData: { personNo: (res as any).personNo },
    ipAddress: actor.ipAddress,
  });

  return sanitizeProfileForView(res, false);
}

export async function recordConsent(
  personId: string,
  input: {
    purpose: string;
    method: string;
    proofStorageKey?: string | null;
    notes?: string | null;
    guardianConsentGiven?: boolean;
  },
  actor: { userId?: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(personId)) throw new Error("Invalid person ID.");
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.PROFILES);
  const person = await col.findOne({ _id: new ObjectId(personId) });
  if (!person) throw new Error("Person not found.");

  const now = new Date();
  const guardianOk =
    !person.isMinor ||
    Boolean(input.guardianConsentGiven || person.guardian?.consentGiven);

  const consentStatus = guardianOk ? "GRANTED" : "PENDING";
  const limitedMode = consentStatus !== "GRANTED";

  await db.collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS).insertOne({
    personId,
    purpose: input.purpose || "PEOPLE_REGISTRY_AND_LEARNING",
    policyVersion: DPDP_POLICY_VERSION,
    method: input.method || "PAPER",
    proofStorageKey: input.proofStorageKey || null,
    notes: input.notes || null,
    ipAddress: actor.ipAddress || null,
    recordedBy: actor.userId || "PUBLIC",
    grantedAt: now,
    withdrawnAt: null,
  });

  const updatedGuardian =
    person.isMinor && input.guardianConsentGiven
      ? {
          ...(person.guardian || {}),
          consentGiven: true,
          consentDate: now.toISOString(),
        }
      : person.guardian;

  const completeness = computeProfileCompleteness({
    ...person,
    guardian: updatedGuardian,
    consentStatus,
  });

  await col.updateOne(
    { _id: new ObjectId(personId) },
    {
      $set: {
        consentStatus,
        limitedMode,
        guardian: updatedGuardian,
        completenessScore: completeness.score,
        missingFields: completeness.missingFields,
        updatedBy: actor.userId || "PUBLIC",
        updatedAt: now,
      },
    }
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_CONSENT_GRANTED",
    entityId: personId,
    newData: { purpose: input.purpose, method: input.method, consentStatus },
    ipAddress: actor.ipAddress,
  });

  return { consentStatus, limitedMode };
}

export async function withdrawConsent(
  personId: string,
  reason: string,
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(personId)) throw new Error("Invalid person ID.");
  const db = await getMongoDb();
  const now = new Date();

  await db.collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS).updateMany(
    { personId, withdrawnAt: null },
    { $set: { withdrawnAt: now, withdrawReason: reason || "Requested by user" } }
  );

  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(personId) });
  if (!person) throw new Error("Person not found.");

  const completeness = computeProfileCompleteness({
    ...person,
    consentStatus: "WITHDRAWN",
  });

  await db.collection(PEOPLE_COLLECTIONS.PROFILES).updateOne(
    { _id: new ObjectId(personId) },
    {
      $set: {
        consentStatus: "WITHDRAWN",
        limitedMode: true,
        completenessScore: completeness.score,
        missingFields: completeness.missingFields,
        updatedBy: actor.userId,
        updatedAt: now,
      },
    }
  );

  await db.collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY).insertOne({
    recordType: "PERSON",
    recordId: personId,
    action: "CONSENT_WITHDRAWN",
    changes: [{ field: "consentStatus", oldValue: person.consentStatus, newValue: "WITHDRAWN" }],
    actorId: actor.userId,
    actorName: actor.name || "System",
    createdAt: now,
  });

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_CONSENT_WITHDRAWN",
    entityId: personId,
    newData: { reason },
    ipAddress: actor.ipAddress,
  });

  return { consentStatus: "WITHDRAWN", limitedMode: true };
}

export async function exportPersonDataPackage(
  personId: string,
  actor: PeopleAuthContext & { ipAddress?: string }
) {
  const details = await getPersonProfileById(personId, actor);
  if (!details) throw new Error("Person not found.");

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_DPDP_EXPORT",
    entityId: personId,
    newData: { personNo: details.profile?.personNo },
    ipAddress: actor.ipAddress,
  });

  return {
    exportedAt: new Date().toISOString(),
    dpdpPolicyVersion: DPDP_POLICY_VERSION,
    ...details,
  };
}

export async function dpdpErasePersonProfile(
  personId: string,
  reason: string,
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(personId)) throw new Error("Invalid person ID.");
  const db = await getMongoDb();
  const now = new Date();
  const existing = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(personId) });
  if (!existing) throw new Error("Person not found.");

  // Delete encrypted files from Vercel Blob / private disk
  const consentDocs = await db
    .collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS)
    .find({ personId })
    .toArray();
  const keysToDelete = new Set<string>(
    [
      existing.resumeKey,
      existing.photoKey,
      existing.idDocumentKey,
      ...consentDocs.map((c: any) => c.proofStorageKey),
    ].filter((k): k is string => typeof k === "string" && k.length > 0)
  );
  await Promise.all(
    Array.from(keysToDelete).map((k) => deleteEncryptedPeopleDocument(k))
  );

  await db.collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS).updateMany(
    { personId },
    { $set: { proofStorageKey: null } }
  );

  // Keep minimal tombstone (personNo, erasedAt, erasedReason) for audit trail validity
  await db.collection(PEOPLE_COLLECTIONS.PROFILES).updateOne(
    { _id: new ObjectId(personId) },
    {
      $set: {
        name: `Redacted (${existing.personNo})`,
        mobile: "REDACTED",
        mobileNormalized: `REDACTED-${existing.personNo}`,
        whatsapp: null,
        whatsappNormalized: null,
        email: null,
        address: null,
        city: null,
        district: null,
        state: null,
        dob: null,
        gender: null,
        bloodGroup: null,
        emergencyContactName: null,
        emergencyContactPhone: null,
        institution: null,
        degree: null,
        department: null,
        yearOrStandard: null,
        registerNumber: null,
        company: null,
        designation: null,
        industry: null,
        learningGoal: null,
        linkedinUrl: null,
        githubUrl: null,
        aadhaarMasked: null,
        panEncrypted: null,
        bankDetails: null,
        guardian: null,
        resumeKey: null,
        resumeUrl: null,
        photoKey: null,
        idDocumentKey: null,
        notes: null,
        consentStatus: "ERASED",
        limitedMode: true,
        softDeletedAt: now,
        erasedAt: now,
        erasedReason: reason || "DPDP erasure request",
        updatedBy: actor.userId,
        updatedAt: now,
      },
    }
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_DPDP_ERASURE",
    entityId: personId,
    newData: { personNo: existing.personNo, reason },
    ipAddress: actor.ipAddress,
  });

  return { erased: true, personNo: existing.personNo };
}

export async function mergeDuplicateProfiles(
  primaryId: string,
  duplicateId: string,
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  if (!ObjectId.isValid(primaryId) || !ObjectId.isValid(duplicateId)) {
    throw new Error("Invalid person IDs for merge.");
  }
  if (primaryId === duplicateId) {
    throw new Error("Cannot merge a profile into itself.");
  }

  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.PROFILES);
  const [primary, dup] = await Promise.all([
    col.findOne({ _id: new ObjectId(primaryId) }),
    col.findOne({ _id: new ObjectId(duplicateId) }),
  ]);

  if (!primary || !dup) {
    throw new Error("Both primary and duplicate profiles must exist.");
  }

  const mergedTypes = Array.from(
    new Set([...(primary.types || []), ...(dup.types || [])])
  );
  const mergedSkills = Array.from(
    new Set([...(primary.skills || []), ...(dup.skills || [])])
  );
  const mergedLanguages = Array.from(
    new Set([...(primary.languages || []), ...(dup.languages || [])])
  );

  const fillIfEmpty = (field: string) =>
    primary[field] !== null && primary[field] !== undefined && primary[field] !== ""
      ? primary[field]
      : dup[field] ?? null;

  const now = new Date();
  const patch: Record<string, any> = {
    types: mergedTypes,
    skills: mergedSkills,
    languages: mergedLanguages,
    email: fillIfEmpty("email"),
    address: fillIfEmpty("address"),
    city: fillIfEmpty("city"),
    district: fillIfEmpty("district"),
    state: fillIfEmpty("state"),
    institution: fillIfEmpty("institution"),
    degree: fillIfEmpty("degree"),
    department: fillIfEmpty("department"),
    graduationYear: fillIfEmpty("graduationYear"),
    company: fillIfEmpty("company"),
    designation: fillIfEmpty("designation"),
    resumeKey: fillIfEmpty("resumeKey"),
    resumeUrl: fillIfEmpty("resumeUrl"),
    linkedinUrl: fillIfEmpty("linkedinUrl"),
    githubUrl: fillIfEmpty("githubUrl"),
    aadhaarMasked: fillIfEmpty("aadhaarMasked"),
    panEncrypted: fillIfEmpty("panEncrypted"),
    bankDetails: primary.bankDetails || dup.bankDetails || null,
    linkedExistingIds: {
      employeeIds: Array.from(
        new Set([
          ...(primary.linkedExistingIds?.employeeIds || []),
          ...(dup.linkedExistingIds?.employeeIds || []),
        ])
      ),
      applicationIds: Array.from(
        new Set([
          ...(primary.linkedExistingIds?.applicationIds || []),
          ...(dup.linkedExistingIds?.applicationIds || []),
        ])
      ),
      clientIds: Array.from(
        new Set([
          ...(primary.linkedExistingIds?.clientIds || []),
          ...(dup.linkedExistingIds?.clientIds || []),
        ])
      ),
      submissionIds: Array.from(
        new Set([
          ...(primary.linkedExistingIds?.submissionIds || []),
          ...(dup.linkedExistingIds?.submissionIds || []),
        ])
      ),
    },
    updatedBy: actor.userId,
    updatedAt: now,
  };

  const completeness = computeProfileCompleteness({ ...primary, ...patch });
  patch.completenessScore = completeness.score;
  patch.missingFields = completeness.missingFields;

  await Promise.all([
    col.updateOne({ _id: new ObjectId(primaryId) }, { $set: patch }),
    col.updateOne(
      { _id: new ObjectId(duplicateId) },
      {
        $set: {
          softDeletedAt: now,
          mergedIntoId: primaryId,
          updatedBy: actor.userId,
          updatedAt: now,
        },
      }
    ),
    db
      .collection(PEOPLE_COLLECTIONS.CONSENT_RECORDS)
      .updateMany({ personId: duplicateId }, { $set: { personId: primaryId } }),
    db.collection(PEOPLE_COLLECTIONS.DUPLICATE_QUEUE).updateMany(
      {
        $or: [
          { sourcePersonId: duplicateId },
          { candidatePersonId: duplicateId },
        ],
        status: "PENDING",
      },
      { $set: { status: "MERGED", resolvedAt: now, resolvedBy: actor.userId } }
    ),
    db.collection(PEOPLE_COLLECTIONS.CHANGE_HISTORY).insertOne({
      recordType: "PERSON",
      recordId: primaryId,
      action: "MERGED_PROFILE",
      changes: [
        {
          field: "mergedFrom",
          oldValue: dup.personNo,
          newValue: primary.personNo,
        },
      ],
      actorId: actor.userId,
      actorName: actor.name || "System",
      createdAt: now,
    }),
  ]);

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_MERGE",
    entityId: primaryId,
    newData: { primaryNo: primary.personNo, mergedNo: dup.personNo },
    ipAddress: actor.ipAddress,
  });

  const mergedDoc = await col.findOne({ _id: new ObjectId(primaryId) });
  return sanitizeProfileForView(mergedDoc);
}

export async function bulkImportProfiles(
  rows: Array<Record<string, any>>,
  options: {
    defaultSource?: PersonSource;
    defaultTypes?: PersonType[];
    dryRun?: boolean;
    onDuplicate?: "SKIP" | "MERGE_ROLES";
  },
  actor: { userId: string; name?: string; ipAddress?: string }
) {
  const report = {
    totalRows: rows.length,
    validCount: 0,
    createdCount: 0,
    mergedCount: 0,
    skippedDuplicatesCount: 0,
    errorCount: 0,
    rows: [] as Array<{
      rowIndex: number;
      name: string;
      mobile: string;
      status: "VALID" | "CREATED" | "MERGED" | "DUPLICATE_SKIP" | "ERROR";
      personNo?: string;
      message?: string;
    }>,
  };

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const rowIndex = i + 1;
    const name = String(raw.name || "").trim();
    const mobile = String(raw.mobile || "").trim();

    try {
      const candidateInput = {
        name,
        mobile,
        whatsapp: raw.whatsapp ? String(raw.whatsapp).trim() : undefined,
        email: raw.email ? String(raw.email).trim() : undefined,
        city: raw.city ? String(raw.city).trim() : undefined,
        district: raw.district ? String(raw.district).trim() : undefined,
        state: raw.state ? String(raw.state).trim() : undefined,
        institution: raw.institution ? String(raw.institution).trim() : undefined,
        degree: raw.degree ? String(raw.degree).trim() : undefined,
        department: raw.department ? String(raw.department).trim() : undefined,
        graduationYear: raw.graduationYear || undefined,
        company: raw.company ? String(raw.company).trim() : undefined,
        designation: raw.designation ? String(raw.designation).trim() : undefined,
        skills: Array.isArray(raw.skills)
          ? raw.skills
          : typeof raw.skills === "string" && raw.skills.trim()
          ? raw.skills.split(",").map((s: string) => s.trim()).filter(Boolean)
          : [],
        types:
          Array.isArray(raw.types) && raw.types.length > 0
            ? raw.types
            : options.defaultTypes || ["STUDENT"],
        source: raw.source || options.defaultSource || "IMPORT",
        referredBy: raw.referredBy ? String(raw.referredBy).trim() : undefined,
        notes: raw.notes ? String(raw.notes).trim() : undefined,
        consent: raw.consentObtained
          ? {
              obtained: true,
              method: "PAPER",
              purpose: "PEOPLE_REGISTRY_AND_LEARNING",
            }
          : undefined,
      };

      const validated = personInputSchema.parse(candidateInput);
      const mobileNorm = normalizeMobile(validated.mobile);
      const dup = await checkDuplicatePerson({
        mobile: mobileNorm,
        email: validated.email,
        name: validated.name,
      });

      if (options.dryRun) {
        if (dup.hasExactMatch) {
          report.skippedDuplicatesCount++;
          report.rows.push({
            rowIndex,
            name,
            mobile,
            status: "DUPLICATE_SKIP",
            personNo: dup.exactMatch?.personNo,
            message: `Matches existing ${dup.exactMatch?.personNo} by ${dup.matchedBy}`,
          });
        } else {
          report.validCount++;
          report.rows.push({
            rowIndex,
            name,
            mobile,
            status: "VALID",
            message: "Ready to import",
          });
        }
        continue;
      }

      if (dup.hasExactMatch && options.onDuplicate !== "MERGE_ROLES") {
        report.skippedDuplicatesCount++;
        report.rows.push({
          rowIndex,
          name,
          mobile,
          status: "DUPLICATE_SKIP",
          personNo: dup.exactMatch?.personNo,
          message: `Skipped duplicate (${dup.exactMatch?.personNo})`,
        });
        continue;
      }

      const saved = await createPersonProfile(validated, actor, {
        allowDuplicateAction:
          options.onDuplicate === "MERGE_ROLES"
            ? "ADD_ROLES_IF_MATCH"
            : "ERROR",
      });

      if (dup.hasExactMatch) {
        report.mergedCount++;
        report.rows.push({
          rowIndex,
          name,
          mobile,
          status: "MERGED",
          personNo: saved?.personNo,
          message: "Added new role to existing profile",
        });
      } else {
        report.createdCount++;
        report.rows.push({
          rowIndex,
          name,
          mobile,
          status: "CREATED",
          personNo: saved?.personNo,
        });
      }
    } catch (err: any) {
      report.errorCount++;
      report.rows.push({
        rowIndex,
        name: name || "(empty)",
        mobile: mobile || "(empty)",
        status: "ERROR",
        message: err?.message || "Validation failed",
      });
    }
  }

  return report;
}
