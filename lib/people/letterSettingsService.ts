import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { put } from "@vercel/blob";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { logPeopleAudit } from "@/lib/people/auth";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { encryptSensitiveBuffer } from "@/lib/people/crypto";
import {
  getLocalPeopleUploadDir,
  readEncryptedPeopleDocument,
  saveEncryptedPeopleDocument,
} from "@/lib/people/storage";
import { getServerLogoDataUri } from "@/lib/serverLogo";

export const LETTER_DOCUMENT_TYPES = [
  "INTERNSHIP_OFFER",
  "FULL_TIME_OFFER",
  "INTERNSHIP_CERTIFICATE",
  "EXPERIENCE_CERTIFICATE",
  "BONAFIDE_LETTER",
] as const;

export type LetterDocumentType = (typeof LETTER_DOCUMENT_TYPES)[number];
export type SignatoryChoice = string; // "A" | "B" | "BOTH" | custom signatory id

export const DEFAULT_PREFIX_BY_TYPE: Record<LetterDocumentType, string> = {
  INTERNSHIP_OFFER: "TTPL/INT/{YYYY}/",
  FULL_TIME_OFFER: "TTPL/OFR/{YYYY}/",
  INTERNSHIP_CERTIFICATE: "TTPL/ICERT/{YYYY}/",
  EXPERIENCE_CERTIFICATE: "TTPL/EXP/{YYYY}/",
  BONAFIDE_LETTER: "TTPL/BON/{YYYY}/",
};

export interface LetterSignatoryRecord {
  id: string;
  name: string;
  designation: string;
  line3: string;
  line4: string;
  signatureStorageKey: string | null;
  signatureUpdatedAt: string | null;
  active: boolean;
}

export type PublicLetterSignatory = Omit<LetterSignatoryRecord, "signatureStorageKey"> & {
  hasSignature: boolean;
};

export interface LetterBodyTemplate {
  title: string;
  subject: string;
  para1: string;
  para2: string;
  confidentialityLine: string;
  noteLine: string;
  closingLine: string;
}

export interface EmailTemplateConfig {
  subject: string;
  body: string;
}

export interface LetterEmailSettings {
  fromName: string;
  fromEmail: string;
  replyTo: string;
  defaultCc: string;
  bccOffice: string;
}

export interface LetterSettingsRecord {
  companyNameHeader: string;
  companyNameBody: string;
  cin: string;
  registeredOfficeAddress: string;
  communicationAddress: string;
  website: string;
  email: string;
  phone: string;
  verifyBaseUrl: string;
  prefixesByType: Record<LetterDocumentType, string>;
  signatories: LetterSignatoryRecord[];
  defaultSignatoryByType: Record<LetterDocumentType, SignatoryChoice>;
  emailSettings: LetterEmailSettings;
  emailTemplates: Record<LetterDocumentType, EmailTemplateConfig>;
  logoStorageKey: string | null;
  logoMimeType: string | null;
  templates: Record<LetterDocumentType, LetterBodyTemplate>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export type PublicLetterSettings = Omit<
  LetterSettingsRecord,
  "signatories" | "logoStorageKey"
> & {
  signatories: PublicLetterSignatory[];
  hasLogo: boolean;
};

export const DEFAULT_SIGNATORIES: LetterSignatoryRecord[] = [
  {
    id: "A",
    name: "Tamizharasan K",
    designation: "Founder & Managing Director",
    line3: "Authorized Signatory",
    line4: "Tamizh Tech Private Limited",
    signatureStorageKey: null,
    signatureUpdatedAt: null,
    active: true,
  },
  {
    id: "B",
    name: "Sathish Kumar P",
    designation: "Co-Founder & Director",
    line3: "Authorized Signatory",
    line4: "Tamizh Tech Private Limited",
    signatureStorageKey: null,
    signatureUpdatedAt: null,
    active: true,
  },
];

export const DEFAULT_LETTER_TEMPLATES: Record<LetterDocumentType, LetterBodyTemplate> = {
  INTERNSHIP_OFFER: {
    title: "INTERNSHIP OFFER LETTER",
    subject: "Subject: Offer of Internship Training – {role}",
    para1:
      "We are pleased to inform you that your request for internship training at **{companyNameBody}** has been approved. You are hereby offered an internship training opportunity in our organization as {roleArticle} **{role}** under the following details:",
    para2:
      "During the internship, you will have the opportunity to gain hands-on technical exposure and to work on projects undertaken for the company’s major clients, enabling you to develop practical skills in a professional environment. You are expected to maintain professional conduct and comply with the organization’s applicable guidelines and instructions.",
    confidentialityLine:
      "You are required to keep all client designs, files and company information strictly confidential during and after the internship.",
    noteLine:
      "**Note:** This internship is purely for the student’s academic learning, industry exposure, and technology awareness. It does not constitute employment or a job offer from our organization.",
    closingLine:
      "We wish you a productive and valuable learning experience with {companyNameBody}.",
  },
  FULL_TIME_OFFER: {
    title: "OFFER OF EMPLOYMENT",
    subject: "Subject: Offer of Employment – {designation}",
    para1:
      "We are pleased to offer you the position of **{designation}** in the {department} department at **{companyNameBody}**, on the terms below:",
    para2:
      "{annexureSentence}This offer is subject to verification of your documents and credentials. Upon joining, you shall devote your full working time and professional efforts to the duties assigned by the company.",
    confidentialityLine:
      "Confidentiality & IP Clause: All inventions, source code, designs, hardware architectures, client deliverables, and business records created or accessed during your employment are the exclusive intellectual property of **{companyNameBody}** and must be kept strictly confidential during and after employment.",
    noteLine:
      "**Acceptance:** Please confirm your acceptance by replying to this email on or before **{acceptBy}**. This offer lapses if not accepted by that date.",
    closingLine:
      "We look forward to welcoming you to {companyNameBody}.",
  },
  INTERNSHIP_CERTIFICATE: {
    title: "INTERNSHIP CERTIFICATE",
    subject: "Subject: To Whom It May Concern – Internship Completion",
    para1:
      "This is to certify that **{fullName}**, {yearOfStudy} {degree} – {department}, {institution}, Register No. {registerNumber}, has successfully completed an internship at **{companyNameBody}** as {roleArticle} **{role}** from {startDate} to {endDate}.",
    para2:
      "During the internship, {pronounSubj} worked on {projectSummary} and {pronounPoss} conduct was found to be {conduct}. We wish {pronounObj} success in future endeavours.",
    confidentialityLine:
      "Post-internship confidentiality obligations concerning client designs, engineering schematics, and proprietary records remain binding.",
    noteLine: "",
    closingLine:
      "Issued in good faith for academic and professional records.",
  },
  EXPERIENCE_CERTIFICATE: {
    title: "EXPERIENCE CERTIFICATE",
    subject: "Subject: To Whom It May Concern – Service & Experience",
    para1:
      "This is to certify that **{fullName}** (Employee ID {employeeId}) {employmentTenseClause} **{companyNameBody}** as **{designation}** in the {department} department {employmentPeriodClause}.",
    para2:
      "During this period, {pronounPoss} conduct was found to be {conduct}. We wish {pronounObj} success.",
    confidentialityLine: "",
    noteLine: "",
    closingLine:
      "Issued at the request of the employee for official records.",
  },
  BONAFIDE_LETTER: {
    title: "BONAFIDE CERTIFICATE",
    subject: "Subject: Bonafide Certificate – {fullName} ({registerNumber})",
    para1:
      "This is to certify that **{fullName}** (Register Number: **{registerNumber}**), studying **{yearOfStudy} – {degree}, {department}** at **{institution}**, has been accepted for internship training at **{companyNameBody}** as {roleArticle} **{role}** under the following details:",
    para2:
      "This bonafide letter is issued for {bonafidePurpose}. The trainee is expected to maintain discipline, regular attendance, and adhere to all organizational and safety protocols during the internship period.",
    confidentialityLine:
      "All client design files, schematics, source code, and proprietary records accessed during training must remain strictly confidential.",
    noteLine:
      "**Note:** This internship is purely for the student’s academic learning, industry exposure, and technology awareness. It does not constitute employment or a job offer from our organization.",
    closingLine:
      "We wish {fullName} a productive learning tenure with {companyNameBody}.",
  },
};

export const DEFAULT_EMAIL_TEMPLATES: Record<LetterDocumentType, EmailTemplateConfig> = {
  INTERNSHIP_OFFER: {
    subject: "Internship Offer – Tamizh Tech Private Limited ({letterNo})",
    body:
      "Dear {fullName},\n\nPlease find your Internship Offer Letter ({letterNo}) attached.\n\nVerify authenticity: {verifyUrl}\nContact: {email} | {phone}\n\nWarm regards,\n{signatoryBlock}",
  },
  FULL_TIME_OFFER: {
    subject: "Offer of Employment – {designation} – Tamizh Tech Private Limited",
    body:
      "Dear {fullName},\n\nPlease find your Offer of Employment ({letterNo}) attached.\n\nVerify authenticity: {verifyUrl}\nContact: {email} | {phone}\n\nWarm regards,\n{signatoryBlock}",
  },
  INTERNSHIP_CERTIFICATE: {
    subject: "Internship Certificate – Tamizh Tech Private Limited ({letterNo})",
    body:
      "Dear {fullName},\n\nPlease find your Internship Certificate ({letterNo}) attached.\n\nVerify authenticity: {verifyUrl}\nContact: {email} | {phone}\n\nWarm regards,\n{signatoryBlock}",
  },
  EXPERIENCE_CERTIFICATE: {
    subject: "Experience Certificate – Tamizh Tech Private Limited ({letterNo})",
    body:
      "Dear {fullName},\n\nPlease find your Experience Certificate ({letterNo}) attached.\n\nVerify authenticity: {verifyUrl}\nContact: {email} | {phone}\n\nWarm regards,\n{signatoryBlock}",
  },
  BONAFIDE_LETTER: {
    subject: "Internship Bonafide Letter – Tamizh Tech Private Limited ({letterNo})",
    body:
      "Dear {fullName},\n\nPlease find your Internship Bonafide Certificate ({letterNo}) attached.\n\nVerify authenticity: {verifyUrl}\nContact: {email} | {phone}\n\nWarm regards,\n{signatoryBlock}",
  },
};

export const DEFAULT_VERIFY_BASE_URL = "https://tamizhtech-erp.vercel.app";

export const DEFAULT_LETTER_SETTINGS: Omit<
  LetterSettingsRecord,
  "updatedAt" | "updatedBy"
> = {
  companyNameHeader: "TAMIZH TECH PRIVATE LIMITED",
  companyNameBody: "Tamizh Tech Private Limited",
  cin: "U28299TZ2026PTC041878",
  registeredOfficeAddress:
    "DNo 14/34, Kalarpatti, Idappadi, Salem, Tamil Nadu 637101, India",
  communicationAddress:
    "Unit 1 - Sri Vari Garden, 18, 3rd Cross, Kurumbapalayam, Coimbatore, Tamil Nadu 641107",
  website: "www.tamizhtech.in",
  email: "tamizhtechpvtltd@gmail.com",
  phone: "+91 81480 45030",
  verifyBaseUrl: DEFAULT_VERIFY_BASE_URL,
  prefixesByType: { ...DEFAULT_PREFIX_BY_TYPE },
  signatories: DEFAULT_SIGNATORIES.map((s) => ({ ...s })),
  defaultSignatoryByType: {
    INTERNSHIP_OFFER: "A",
    FULL_TIME_OFFER: "A",
    INTERNSHIP_CERTIFICATE: "A",
    EXPERIENCE_CERTIFICATE: "A",
    BONAFIDE_LETTER: "A",
  },
  emailSettings: {
    fromName: "Tamizh Tech Private Limited",
    fromEmail: "office@tamizhtech.in",
    replyTo: "office@tamizhtech.in",
    defaultCc: "",
    bccOffice: "office@tamizhtech.in",
  },
  emailTemplates: {
    INTERNSHIP_OFFER: { ...DEFAULT_EMAIL_TEMPLATES.INTERNSHIP_OFFER },
    FULL_TIME_OFFER: { ...DEFAULT_EMAIL_TEMPLATES.FULL_TIME_OFFER },
    INTERNSHIP_CERTIFICATE: { ...DEFAULT_EMAIL_TEMPLATES.INTERNSHIP_CERTIFICATE },
    EXPERIENCE_CERTIFICATE: { ...DEFAULT_EMAIL_TEMPLATES.EXPERIENCE_CERTIFICATE },
    BONAFIDE_LETTER: { ...DEFAULT_EMAIL_TEMPLATES.BONAFIDE_LETTER },
  },
  logoStorageKey: null,
  logoMimeType: null,
  templates: DEFAULT_LETTER_TEMPLATES,
};

function mergeTemplates(
  stored?: Partial<Record<LetterDocumentType, Partial<LetterBodyTemplate>>> | null
): Record<LetterDocumentType, LetterBodyTemplate> {
  const out = {} as Record<LetterDocumentType, LetterBodyTemplate>;
  for (const k of LETTER_DOCUMENT_TYPES) {
    out[k] = { ...DEFAULT_LETTER_TEMPLATES[k], ...(stored?.[k] || {}) };
  }
  return out;
}

function mergeEmailTemplates(
  stored?: Partial<Record<LetterDocumentType, Partial<EmailTemplateConfig>>> | null
): Record<LetterDocumentType, EmailTemplateConfig> {
  const out = {} as Record<LetterDocumentType, EmailTemplateConfig>;
  for (const k of LETTER_DOCUMENT_TYPES) {
    out[k] = { ...DEFAULT_EMAIL_TEMPLATES[k], ...(stored?.[k] || {}) };
  }
  return out;
}

function mergeSignatories(
  stored?: Array<Partial<LetterSignatoryRecord>> | null,
  existingList?: LetterSignatoryRecord[]
): LetterSignatoryRecord[] {
  const source =
    Array.isArray(stored) && stored.length > 0
      ? stored
      : DEFAULT_SIGNATORIES;

  return source
    .filter((s) => s && (s.id || s.name))
    .map((s, idx) => {
      const id = String(s.id || `S${idx + 1}`).trim();
      const prev =
        existingList?.find((e) => e.id === id) ||
        DEFAULT_SIGNATORIES.find((d) => d.id === id);
      return {
        id,
        name: String(s.name ?? prev?.name ?? "").trim(),
        designation: String(s.designation ?? prev?.designation ?? "").trim(),
        line3: String(s.line3 ?? prev?.line3 ?? "Authorized Signatory").trim(),
        line4: String(s.line4 ?? prev?.line4 ?? "Tamizh Tech Private Limited").trim(),
        signatureStorageKey:
          s.signatureStorageKey !== undefined
            ? s.signatureStorageKey
            : prev?.signatureStorageKey ?? null,
        signatureUpdatedAt:
          s.signatureUpdatedAt !== undefined
            ? s.signatureUpdatedAt
            : prev?.signatureUpdatedAt ?? null,
        active: s.active !== undefined ? Boolean(s.active) : true,
      };
    });
}

export async function getRawLetterSettings(): Promise<LetterSettingsRecord> {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.LETTER_SETTINGS)
    .findOne({ _id: "DEFAULT" as any });

  let signatories = mergeSignatories(doc?.signatories);
  if (doc?.signatureStorageKey && signatories[0] && !signatories[0].signatureStorageKey) {
    signatories = signatories.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            signatureStorageKey: doc.signatureStorageKey,
            signatureUpdatedAt: doc.signatureUpdatedAt || null,
          }
        : s
    );
  }

  return {
    companyNameHeader:
      doc?.companyNameHeader || DEFAULT_LETTER_SETTINGS.companyNameHeader,
    companyNameBody:
      doc?.companyNameBody || DEFAULT_LETTER_SETTINGS.companyNameBody,
    cin: doc?.cin || DEFAULT_LETTER_SETTINGS.cin,
    registeredOfficeAddress:
      doc?.registeredOfficeAddress?.trim() ||
      DEFAULT_LETTER_SETTINGS.registeredOfficeAddress,
    communicationAddress:
      doc?.communicationAddress?.trim() ||
      DEFAULT_LETTER_SETTINGS.communicationAddress,
    website: doc?.website || DEFAULT_LETTER_SETTINGS.website,
    email: doc?.email || DEFAULT_LETTER_SETTINGS.email,
    phone: doc?.phone || DEFAULT_LETTER_SETTINGS.phone,
    verifyBaseUrl:
      doc?.verifyBaseUrl?.trim() || DEFAULT_LETTER_SETTINGS.verifyBaseUrl,
    prefixesByType: {
      ...DEFAULT_PREFIX_BY_TYPE,
      ...(doc?.prefixesByType || {}),
    },
    signatories,
    defaultSignatoryByType: {
      ...DEFAULT_LETTER_SETTINGS.defaultSignatoryByType,
      ...(doc?.defaultSignatoryByType || {}),
    },
    emailSettings: {
      ...DEFAULT_LETTER_SETTINGS.emailSettings,
      ...(doc?.emailSettings || {}),
    },
    emailTemplates: mergeEmailTemplates(doc?.emailTemplates),
    logoStorageKey: doc?.logoStorageKey || null,
    logoMimeType: doc?.logoMimeType || null,
    templates: mergeTemplates(doc?.templates),
    updatedAt: doc?.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    updatedBy: doc?.updatedBy || null,
  };
}

/**
 * Strips ALL encrypted signature keys and internal logo storage keys before returning to UI/APIs.
 */
export function sanitizeLetterSettingsForApi(
  raw: LetterSettingsRecord
): PublicLetterSettings {
  const { logoStorageKey: _logoKey, signatories, ...rest } = raw;
  return {
    ...rest,
    hasLogo: Boolean(raw.logoStorageKey),
    signatories: signatories.map(({ signatureStorageKey, ...sig }) => ({
      ...sig,
      hasSignature: Boolean(signatureStorageKey),
    })),
  };
}

export async function getPublicLetterSettings(): Promise<PublicLetterSettings> {
  const raw = await getRawLetterSettings();
  return sanitizeLetterSettingsForApi(raw);
}

export async function updateLetterSettings(
  input: Omit<Partial<PublicLetterSettings>, "signatories"> & {
    signatories?: Array<Partial<LetterSignatoryRecord>>;
  },
  actorId: string
): Promise<PublicLetterSettings> {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const existing = await getRawLetterSettings();
  const now = new Date();

  const regAddr =
    input.registeredOfficeAddress !== undefined
      ? String(input.registeredOfficeAddress).trim()
      : existing.registeredOfficeAddress;

  const cleanedSignatoriesInput = Array.isArray(input.signatories)
    ? input.signatories.map(({ signatureStorageKey: _ignored, ...rest }) => rest)
    : undefined;

  const updateDoc = {
    companyNameHeader:
      input.companyNameHeader?.trim() || existing.companyNameHeader,
    companyNameBody: input.companyNameBody?.trim() || existing.companyNameBody,
    cin: input.cin?.trim() || existing.cin,
    registeredOfficeAddress: regAddr,
    communicationAddress:
      input.communicationAddress?.trim() || existing.communicationAddress,
    website: input.website?.trim() || existing.website,
    email: input.email?.trim() || existing.email,
    phone: input.phone?.trim() || existing.phone,
    verifyBaseUrl:
      (input.verifyBaseUrl?.trim() || existing.verifyBaseUrl).replace(/\/+$/, ""),
    prefixesByType: {
      ...existing.prefixesByType,
      ...(input.prefixesByType || {}),
    },
    signatories: cleanedSignatoriesInput
      ? mergeSignatories(cleanedSignatoriesInput, existing.signatories)
      : existing.signatories,
    defaultSignatoryByType: {
      ...existing.defaultSignatoryByType,
      ...(input.defaultSignatoryByType || {}),
    },
    emailSettings: {
      ...existing.emailSettings,
      ...(input.emailSettings || {}),
    },
    emailTemplates: mergeEmailTemplates({
      ...existing.emailTemplates,
      ...(input.emailTemplates || {}),
    }),
    templates: mergeTemplates({
      ...existing.templates,
      ...(input.templates || {}),
    }),
    updatedBy: actorId,
    updatedAt: now,
  };

  await db
    .collection(PEOPLE_COLLECTIONS.LETTER_SETTINGS)
    .updateOne({ _id: "DEFAULT" as any }, { $set: updateDoc }, { upsert: true });

  await logPeopleAudit({
    userId: actorId,
    action: "LETTER_SETTINGS_UPDATE",
    entityId: "DEFAULT",
    newData: {
      companyNameHeader: updateDoc.companyNameHeader,
      cin: updateDoc.cin,
      verifyBaseUrl: updateDoc.verifyBaseUrl,
      signatoryCount: updateDoc.signatories.length,
    },
  });

  return getPublicLetterSettings();
}

export async function saveLetterAsset(params: {
  kind: "LOGO" | "SIGNATURE";
  signatoryId?: string;
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  actorId: string;
}): Promise<PublicLetterSettings> {
  const { kind, buffer, fileName, mimeType, actorId } = params;
  const signatoryId = (params.signatoryId || "A").trim();

  if (!buffer || buffer.length === 0) throw new Error("Uploaded image is empty.");
  if (buffer.length > 5 * 1024 * 1024) throw new Error("Image exceeds 5 MB limit.");

  const ext = path.extname(fileName || "").toLowerCase();
  const normalizedMime = (mimeType || "").toLowerCase();

  let storageKey: string;
  let storedMime: string;

  if (kind === "SIGNATURE") {
    if (ext !== ".png" && normalizedMime !== "image/png") {
      throw new Error("Signatory image must be a transparent PNG (.png).");
    }
    const stored = await saveEncryptedPeopleDocument({
      buffer,
      originalName: fileName || `signature_${signatoryId}.png`,
      mimeType: "image/png",
      category: "LETTER_SIGNATURE",
      uploadedBy: actorId,
    });
    storageKey = stored.storageKey;
    storedMime = "image/png";
  } else {
    const isPng = ext === ".png" || normalizedMime === "image/png";
    const isSvg = ext === ".svg" || normalizedMime === "image/svg+xml";
    if (!isPng && !isSvg) {
      throw new Error("Logo upload must be PNG (.png) or SVG (.svg).");
    }

    if (isPng) {
      const stored = await saveEncryptedPeopleDocument({
        buffer,
        originalName: fileName || "logo.png",
        mimeType: "image/png",
        category: "LETTER_LOGO",
        uploadedBy: actorId,
      });
      storageKey = stored.storageKey;
      storedMime = "image/png";
    } else {
      const keyName = `ppl_${Date.now()}_${crypto.randomBytes(12).toString("hex")}.svg.enc`;
      const checksum = crypto.createHash("sha256").update(buffer).digest("hex");
      const { encrypted, keyVersion } = encryptSensitiveBuffer(buffer);
      const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
      let storageLocation: "vercel_blob" | "local" = "local";

      if (blobToken) {
        try {
          await put(`people/${keyName}`, encrypted, {
            access: "private",
            contentType: "application/octet-stream",
            token: blobToken,
          });
          storageLocation = "vercel_blob";
        } catch {
          const dir = getLocalPeopleUploadDir();
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(path.join(dir, keyName), encrypted);
        }
      } else {
        const dir = getLocalPeopleUploadDir();
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, keyName), encrypted);
      }

      const db = await getMongoDb();
      await db.collection(PEOPLE_COLLECTIONS.UPLOADS_META).insertOne({
        storageKey: keyName,
        fileName: path.basename(fileName || "logo.svg"),
        mimeType: "image/svg+xml",
        size: buffer.length,
        checksum,
        category: "LETTER_LOGO",
        encrypted: true,
        keyVersion,
        storageLocation,
        uploadedBy: actorId,
        createdAt: new Date().toISOString(),
      });
      storageKey = keyName;
      storedMime = "image/svg+xml";
    }
  }

  const db = await getMongoDb();
  const existing = await getRawLetterSettings();
  const now = new Date();

  if (kind === "SIGNATURE") {
    let found = false;
    const nextSignatories = existing.signatories.map((s) => {
      if (s.id === signatoryId) {
        found = true;
        return {
          ...s,
          signatureStorageKey: storageKey,
          signatureUpdatedAt: now.toISOString(),
        };
      }
      return s;
    });
    if (!found) {
      throw new Error(`Signatory '${signatoryId}' not found in settings.`);
    }
    await db
      .collection(PEOPLE_COLLECTIONS.LETTER_SETTINGS)
      .updateOne(
        { _id: "DEFAULT" as any },
        { $set: { signatories: nextSignatories, updatedBy: actorId, updatedAt: now } },
        { upsert: true }
      );
  } else {
    await db
      .collection(PEOPLE_COLLECTIONS.LETTER_SETTINGS)
      .updateOne(
        { _id: "DEFAULT" as any },
        {
          $set: {
            logoStorageKey: storageKey,
            logoMimeType: storedMime,
            updatedBy: actorId,
            updatedAt: now,
          },
        },
        { upsert: true }
      );
  }

  await logPeopleAudit({
    userId: actorId,
    action: kind === "SIGNATURE" ? "LETTER_SIGNATURE_UPLOAD" : "LETTER_LOGO_UPLOAD",
    entityId: kind === "SIGNATURE" ? signatoryId : "DEFAULT",
    newData: { mimeType: storedMime },
  });

  return getPublicLetterSettings();
}

export interface ResolvedPdfSignatory {
  id: string;
  name: string;
  designation: string;
  line3: string;
  line4: string;
  signatureDataUri?: string;
}

/**
 * Server-only helper to resolve logo and signatory images ONLY when includeRealSignatures === true.
 * Drafts MUST pass includeRealSignatures = false so real signatures never enter unapproved drafts.
 */
export async function resolveServerLetterVisualAssets(
  settings: LetterSettingsRecord,
  signatoryChoice: SignatoryChoice,
  includeRealSignatures: boolean
): Promise<{
  logoDataUri?: string;
  logoSvgXml?: string;
  signatories: ResolvedPdfSignatory[];
}> {
  let logoDataUri: string | undefined;
  let logoSvgXml: string | undefined;

  if (settings.logoStorageKey) {
    try {
      const logoDoc = await readEncryptedPeopleDocument(settings.logoStorageKey);
      if (logoDoc) {
        if (
          settings.logoMimeType === "image/svg+xml" ||
          logoDoc.meta?.mimeType === "image/svg+xml"
        ) {
          logoSvgXml = logoDoc.buffer.toString("utf8");
        } else {
          logoDataUri = `data:${logoDoc.meta?.mimeType || "image/png"};base64,${logoDoc.buffer.toString("base64")}`;
        }
      }
    } catch (e) {
      console.warn("[LetterAssets] Failed to read custom logo:", e);
    }
  }

  if (!logoDataUri && !logoSvgXml) {
    const fallback = getServerLogoDataUri();
    if (fallback.startsWith("data:")) {
      logoDataUri = fallback;
    }
  }

  const activeSignatories = settings.signatories.filter((s) => s.active !== false);
  const chosenList: LetterSignatoryRecord[] =
    signatoryChoice === "NONE"
      ? []
      : signatoryChoice === "BOTH"
      ? [
          activeSignatories.find((s) => s.id === "A") || settings.signatories[0],
          activeSignatories.find((s) => s.id === "B") || settings.signatories[1],
        ].filter(Boolean) as LetterSignatoryRecord[]
      : [
          settings.signatories.find((s) => s.id === signatoryChoice) ||
            activeSignatories[0] ||
            settings.signatories[0],
        ].filter(Boolean) as LetterSignatoryRecord[];

  const resolvedSignatories: ResolvedPdfSignatory[] = [];
  for (const sig of chosenList) {
    let signatureDataUri: string | undefined;
    if (includeRealSignatures && sig.signatureStorageKey) {
      try {
        const sigDoc = await readEncryptedPeopleDocument(sig.signatureStorageKey);
        if (sigDoc) {
          signatureDataUri = `data:image/png;base64,${sigDoc.buffer.toString("base64")}`;
        }
      } catch (e) {
        console.warn(`[LetterAssets] Failed to decrypt signature for ${sig.id}:`, e);
      }
    }
    resolvedSignatories.push({
      id: sig.id,
      name: sig.name,
      designation: sig.designation,
      line3: sig.line3,
      line4: sig.line4,
      signatureDataUri,
    });
  }

  return { logoDataUri, logoSvgXml, signatories: resolvedSignatories };
}
