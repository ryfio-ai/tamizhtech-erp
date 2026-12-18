import { CompanySettings, DEFAULT_COMPANY_SETTINGS } from "@/lib/companyProfile";
import { getSystemSettings, SystemSettingsMap } from "@/lib/settings";

export * from "@/lib/companyProfile";

export function toIstDateString(date?: Date | string | null): string {
  const d = date ? (typeof date === "string" ? new Date(date) : date) : new Date();
  if (isNaN(d.getTime())) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  }
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

export function isGstApplicableForDate(
  settings: Pick<SystemSettingsMap, "COMPANY_GST_REGISTERED" | "COMPANY_GST_REGISTERED_FROM"> | CompanySettings,
  documentDate?: Date | string | null
): boolean {
  const registered =
    "COMPANY_GST_REGISTERED" in settings
      ? Boolean(settings.COMPANY_GST_REGISTERED)
      : Boolean(settings.gstRegistered);
  if (!registered) return false;

  const regFrom = (
    "COMPANY_GST_REGISTERED_FROM" in settings
      ? settings.COMPANY_GST_REGISTERED_FROM
      : settings.gstRegisteredFrom || ""
  ).trim();
  if (!regFrom) return true;

  return toIstDateString(documentDate) >= regFrom;
}

export function addressLinesFromString(rawAddress: string) {
  const cleaned = (rawAddress || "").trim();
  if (!cleaned) {
    return {
      addressLine1: DEFAULT_COMPANY_SETTINGS.addressLine1,
      addressLine2: DEFAULT_COMPANY_SETTINGS.addressLine2,
      city: DEFAULT_COMPANY_SETTINGS.city,
      state: DEFAULT_COMPANY_SETTINGS.state,
      pincode: DEFAULT_COMPANY_SETTINGS.pincode,
    };
  }
  // When using the standard corporate billing address, keep structured multi-part formatting
  if (/Sri Vari Garden/i.test(cleaned) && /641107/.test(cleaned)) {
    return {
      addressLine1: DEFAULT_COMPANY_SETTINGS.addressLine1,
      addressLine2: DEFAULT_COMPANY_SETTINGS.addressLine2,
      city: DEFAULT_COMPANY_SETTINGS.city,
      state: DEFAULT_COMPANY_SETTINGS.state,
      pincode: DEFAULT_COMPANY_SETTINGS.pincode,
    };
  }
  return {
    addressLine1: cleaned,
    addressLine2: "",
    city: "",
    state: "",
    pincode: "",
  };
}

/**
 * Server-side service to retrieve company details purely from saved Settings (`SystemSetting`).
 * Zero hard-coded company name or CIN overrides.
 */
export async function getCompanySettings(): Promise<CompanySettings> {
  const sys = await getSystemSettings();
  const displayOrLegal = (sys.COMPANY_LEGAL_NAME || sys.COMPANY_NAME || DEFAULT_COMPANY_SETTINGS.companyName).trim();
  const addr = addressLinesFromString(sys.COMPANY_ADDRESS);

  return {
    ...DEFAULT_COMPANY_SETTINGS,
    companyName: sys.COMPANY_NAME?.trim() || displayOrLegal,
    legalName: displayOrLegal,
    cin: (sys.COMPANY_CIN || "").trim(),
    pan: (sys.COMPANY_PAN || "").trim(),
    gstRegistered: Boolean(sys.COMPANY_GST_REGISTERED),
    gstRegisteredFrom: (sys.COMPANY_GST_REGISTERED_FROM || "").trim(),
    entityEffectiveFrom: (sys.COMPANY_ENTITY_EFFECTIVE_FROM || "").trim(),
    defaultGstRate: Number(sys.DEFAULT_GST_RATE) || 18,
    tagline: (sys.COMPANY_TAGLINE || DEFAULT_COMPANY_SETTINGS.tagline).trim(),
    address: (sys.COMPANY_ADDRESS || "").trim(),
    addressLine1: addr.addressLine1,
    addressLine2: addr.addressLine2,
    city: addr.city,
    state: addr.state,
    pincode: addr.pincode,
    phone: (sys.COMPANY_PHONE || "").trim(),
    email: (sys.COMPANY_EMAIL || "").trim(),
    website: (sys.COMPANY_WEBSITE || "").trim(),
    gstin: (sys.COMPANY_GSTIN || "").trim(),
    bankName: (sys.BANK_NAME || "").trim(),
    bankAccountName: (sys.BANK_ACCOUNT_NAME || "").trim(),
    bankAccountNo: (sys.BANK_ACCOUNT_NO || "").trim(),
    bankIfsc: (sys.BANK_IFSC || "").trim(),
    bankBranch: (sys.BANK_BRANCH || "").trim(),
    upiId: (sys.UPI_ID || "").trim(),
  };
}
