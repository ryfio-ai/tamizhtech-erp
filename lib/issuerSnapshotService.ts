import { getMongoDb } from "@/lib/mongodb";
import {
  CompanySettings,
  DEFAULT_COMPANY_SETTINGS,
  getCompanySettings,
  isGstApplicableForDate,
  toIstDateString,
} from "@/lib/company";
import prisma from "@/lib/prisma";

export const DOCUMENT_ISSUER_COLLECTION = "fin2_document_issuer";

export type IssuerDocType = "INVOICE" | "QUOTATION" | "CHALLAN";

export interface DocumentIdentitySnapshot {
  companyName: string;
  legalName: string;
  cin: string;
  gstin: string;
  pan: string;
  address: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string;
  website: string;
  gstRegistered: boolean;
  gstRate: number;
  documentTitle: string;
}

export interface DocumentPaymentSnapshot {
  bankName: string;
  bankAccountName: string;
  bankAccountNo: string;
  bankIfsc: string;
  bankBranch: string;
  upiId: string;
  lockedAt?: Date;
}

export interface StoredDocumentIssuerRecord {
  docType: IssuerDocType;
  documentId: string;
  documentNo: string;
  documentDate: Date;
  issuedAt: Date;
  source: "SETTINGS_AT_ISSUE" | "LEGACY_BACKFILL";
  identity: DocumentIdentitySnapshot;
  payment?: DocumentPaymentSnapshot;
  createdAt: Date;
  updatedAt?: Date;
}

declare global {
  var _fin2IssuerIndexPromise: Promise<void> | undefined;
}

export async function ensureIssuerSnapshotIndexes() {
  if (!global._fin2IssuerIndexPromise) {
    global._fin2IssuerIndexPromise = (async () => {
      const db = await getMongoDb();
      await db
        .collection(DOCUMENT_ISSUER_COLLECTION)
        .createIndex({ docType: 1, documentId: 1 }, { unique: true, name: "docType_documentId_unique" });
    })().catch((err) => {
      global._fin2IssuerIndexPromise = undefined;
      console.warn("[IssuerSnapshot] Index ensure note:", err);
    });
  }
  await global._fin2IssuerIndexPromise;
}

export function getDocumentTitle(docType: IssuerDocType, gstRegistered: boolean): string {
  if (docType === "INVOICE") return gstRegistered ? "TAX INVOICE" : "INVOICE";
  if (docType === "QUOTATION") return "QUOTATION";
  return "DELIVERY CHALLAN";
}

export function buildLegacyIdentitySnapshot(
  docType: IssuerDocType,
  opts?: { gstRegistered?: boolean; gstRate?: number }
): DocumentIdentitySnapshot {
  const gstRegistered = Boolean(opts?.gstRegistered);
  const gstRate = gstRegistered ? Number(opts?.gstRate ?? 18) : 0;
  return {
    companyName: DEFAULT_COMPANY_SETTINGS.companyName,
    legalName: DEFAULT_COMPANY_SETTINGS.companyName,
    cin: "",
    gstin: "",
    pan: "",
    address:
      DEFAULT_COMPANY_SETTINGS.address ||
      "Sri Vari Garden, 22, 3rd Cross, Kurumbapalayam, SSKulam, Sarcarsamakulam, Coimbatore, Tamil Nadu, 641107",
    addressLine1: DEFAULT_COMPANY_SETTINGS.addressLine1,
    addressLine2: DEFAULT_COMPANY_SETTINGS.addressLine2,
    city: DEFAULT_COMPANY_SETTINGS.city,
    state: DEFAULT_COMPANY_SETTINGS.state,
    pincode: DEFAULT_COMPANY_SETTINGS.pincode,
    phone: DEFAULT_COMPANY_SETTINGS.phone,
    email: DEFAULT_COMPANY_SETTINGS.email,
    website: DEFAULT_COMPANY_SETTINGS.website,
    gstRegistered,
    gstRate,
    documentTitle: getDocumentTitle(docType, gstRegistered),
  };
}

export function extractCurrentPaymentDetails(settings: CompanySettings): DocumentPaymentSnapshot {
  return {
    bankName: settings.bankName || "",
    bankAccountName: settings.bankAccountName || settings.companyName || "",
    bankAccountNo: settings.bankAccountNo || "",
    bankIfsc: settings.bankIfsc || "",
    bankBranch: settings.bankBranch || "",
    upiId: settings.upiId || "",
  };
}

/**
 * Computes effective identity from Settings for a given document date (IST).
 * If `COMPANY_ENTITY_EFFECTIVE_FROM` is configured and docDate < effectiveFrom,
 * uses the legacy pre-incorporation identity (never hard-coded Pvt Ltd/CIN).
 */
export function buildEffectiveIdentityFromSettings(
  settings: CompanySettings,
  docType: IssuerDocType,
  documentDate?: Date | string | null,
  explicitGstRate?: number
): DocumentIdentitySnapshot {
  const docDateIst = toIstDateString(documentDate);
  const effectiveFrom = (settings.entityEffectiveFrom || "").trim();
  const useLegacyEntity = Boolean(effectiveFrom && docDateIst < effectiveFrom);
  const gstRegistered = isGstApplicableForDate(settings, documentDate);
  const gstRate = gstRegistered
    ? Number(explicitGstRate ?? settings.defaultGstRate ?? 18)
    : 0;

  if (useLegacyEntity) {
    return buildLegacyIdentitySnapshot(docType, { gstRegistered, gstRate });
  }

  return {
    companyName: settings.companyName,
    legalName: settings.legalName || settings.companyName,
    cin: settings.cin || "",
    gstin: gstRegistered ? settings.gstin || "" : "",
    pan: settings.pan || "",
    address: settings.address || [settings.addressLine1, settings.addressLine2, settings.city, settings.state, settings.pincode].filter(Boolean).join(", "),
    addressLine1: settings.addressLine1,
    addressLine2: settings.addressLine2,
    city: settings.city,
    state: settings.state,
    pincode: settings.pincode,
    phone: settings.phone,
    email: settings.email,
    website: settings.website,
    gstRegistered,
    gstRate,
    documentTitle: getDocumentTitle(docType, gstRegistered),
  };
}

/**
 * Idempotently freezes identity snapshot at the moment a document is issued.
 */
export async function captureIssuerIdentityOnIssue(params: {
  docType: IssuerDocType;
  documentId: string;
  documentNo: string;
  documentDate?: Date | string | null;
  explicitGstRate?: number;
}) {
  await ensureIssuerSnapshotIndexes();
  const settings = await getCompanySettings();
  const docDateObj = params.documentDate ? new Date(params.documentDate) : new Date();
  const identity = buildEffectiveIdentityFromSettings(
    settings,
    params.docType,
    docDateObj,
    params.explicitGstRate
  );

  const db = await getMongoDb();
  const now = new Date();
  await db.collection(DOCUMENT_ISSUER_COLLECTION).updateOne(
    { docType: params.docType, documentId: params.documentId },
    {
      $setOnInsert: {
        docType: params.docType,
        documentId: params.documentId,
        documentNo: params.documentNo,
        documentDate: docDateObj,
        issuedAt: now,
        source: "SETTINGS_AT_ISSUE",
        identity,
        createdAt: now,
      },
    },
    { upsert: true }
  );
}

/**
 * Freezes current Settings payment details onto an INVOICE snapshot once it becomes PAID or CANCELLED.
 * Never overwrites an already-frozen payment snapshot.
 */
export async function freezeInvoicePaymentSnapshotIfNeeded(invoiceId: string) {
  await ensureIssuerSnapshotIndexes();
  const db = await getMongoDb();
  const col = db.collection<StoredDocumentIssuerRecord>(DOCUMENT_ISSUER_COLLECTION);
  const existing = await col.findOne({ docType: "INVOICE", documentId: invoiceId });

  if (existing?.payment) {
    return;
  }

  const settings = await getCompanySettings();
  const now = new Date();
  const paymentSnapshot: DocumentPaymentSnapshot = {
    ...extractCurrentPaymentDetails(settings),
    lockedAt: now,
  };

  if (!existing) {
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: { invoiceNo: true, date: true, issuedAt: true, gstAmount: true, gstPercent: true },
    });
    if (!invoice) return;

    const legacyIdentity = buildLegacyIdentitySnapshot("INVOICE", {
      gstRegistered: (invoice.gstAmount || 0) > 0 || (invoice.gstPercent || 0) > 0,
      gstRate: invoice.gstPercent || 0,
    });

    await col.updateOne(
      { docType: "INVOICE", documentId: invoiceId },
      {
        $setOnInsert: {
          docType: "INVOICE",
          documentId: invoiceId,
          documentNo: invoice.invoiceNo,
          documentDate: invoice.issuedAt || invoice.date,
          issuedAt: invoice.issuedAt || invoice.date,
          source: "LEGACY_BACKFILL",
          identity: legacyIdentity,
          createdAt: now,
        },
      },
      { upsert: true }
    );
  }

  await col.updateOne(
    { docType: "INVOICE", documentId: invoiceId, payment: { $exists: false } },
    {
      $set: {
        payment: paymentSnapshot,
        updatedAt: now,
      },
    }
  );
}

export interface ResolvedIssuerDetails {
  company: CompanySettings;
  identity: DocumentIdentitySnapshot;
  payment: DocumentPaymentSnapshot;
  isPaymentFrozen: boolean;
  source: "DRAFT_SETTINGS" | "SETTINGS_AT_ISSUE" | "LEGACY_BACKFILL" | "LEGACY_FALLBACK";
}

export async function resolveDocumentIssuer(params: {
  docType: IssuerDocType;
  documentId: string;
  documentDate?: Date | string | null;
  isDraft: boolean;
  fallbackGstRegistered?: boolean;
  fallbackGstRate?: number;
  invoiceStatus?: string;
  invoiceBalancePaise?: number;
}): Promise<ResolvedIssuerDetails> {
  const settings = await getCompanySettings();
  const currentPayment = extractCurrentPaymentDetails(settings);

  if (params.isDraft) {
    const identity = buildEffectiveIdentityFromSettings(
      settings,
      params.docType,
      params.documentDate
    );
    return {
      company: {
        ...DEFAULT_COMPANY_SETTINGS,
        ...settings,
        ...identity,
      },
      identity,
      payment: currentPayment,
      isPaymentFrozen: false,
      source: "DRAFT_SETTINGS",
    };
  }

  const db = await getMongoDb();
  const stored = await db
    .collection<StoredDocumentIssuerRecord>(DOCUMENT_ISSUER_COLLECTION)
    .findOne({ docType: params.docType, documentId: params.documentId });

  const identity =
    stored?.identity ||
    buildLegacyIdentitySnapshot(params.docType, {
      gstRegistered: params.fallbackGstRegistered,
      gstRate: params.fallbackGstRate,
    });

  const isSettledInvoice =
    params.docType === "INVOICE" &&
    (params.invoiceStatus === "PAID" ||
      params.invoiceStatus === "CANCELLED" ||
      (params.invoiceBalancePaise !== undefined && params.invoiceBalancePaise <= 0));

  const useFrozenPayment = Boolean(isSettledInvoice && stored?.payment);
  const payment = useFrozenPayment && stored?.payment ? stored.payment : currentPayment;

  return {
    company: {
      ...DEFAULT_COMPANY_SETTINGS,
      ...identity,
      bankName: payment.bankName,
      bankAccountName: payment.bankAccountName,
      bankAccountNo: payment.bankAccountNo,
      bankIfsc: payment.bankIfsc,
      bankBranch: payment.bankBranch,
      upiId: payment.upiId,
      tagline: settings.tagline || DEFAULT_COMPANY_SETTINGS.tagline,
    },
    identity,
    payment,
    isPaymentFrozen: useFrozenPayment,
    source: stored ? stored.source : "LEGACY_FALLBACK",
  };
}
