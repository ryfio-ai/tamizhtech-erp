import prisma from "@/lib/prisma";
import { CompanySettings, DEFAULT_COMPANY_SETTINGS } from "@/lib/companyProfile";

export * from "@/lib/companyProfile";

const LEGACY_COMPANY_NAME_RE = /^tamizh\s*tech\s*robotics\s*company$/i;

function pickModernCompanyName(value?: string | null): string | undefined {
  const trimmed = (value || "").trim();
  if (!trimmed || LEGACY_COMPANY_NAME_RE.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

/**
 * Server-side service to retrieve centralized company settings from the database (SystemSetting),
 * falling back gracefully to the authoritative company defaults.
 */
export async function getCompanySettings(): Promise<CompanySettings> {
  try {
    const keys = [
      "COMPANY_PROFILE",
      "COMPANY_LEGAL_NAME",
      "COMPANY_NAME",
      "COMPANY_CIN",
      "COMPANY_PHONE",
      "COMPANY_EMAIL",
      "COMPANY_GSTIN",
      "COMPANY_WEBSITE",
    ];
    const rows = await prisma.systemSetting.findMany({
      where: { key: { in: keys } },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));

    let result: CompanySettings = { ...DEFAULT_COMPANY_SETTINGS };
    const profileRaw = map.get("COMPANY_PROFILE");
    if (profileRaw) {
      const parsed = typeof profileRaw === "string" ? JSON.parse(profileRaw) : profileRaw;
      result = {
        ...result,
        ...parsed,
        companyName:
          pickModernCompanyName(parsed?.companyName) || DEFAULT_COMPANY_SETTINGS.companyName,
        cin: (parsed?.cin || "").trim() || DEFAULT_COMPANY_SETTINGS.cin,
      };
    }

    const modernLegalOrDisplay =
      pickModernCompanyName(map.get("COMPANY_LEGAL_NAME")) ||
      pickModernCompanyName(map.get("COMPANY_NAME"));
    if (modernLegalOrDisplay) {
      result.companyName = modernLegalOrDisplay;
    }

    const cinVal = (map.get("COMPANY_CIN") || "").trim();
    if (cinVal) result.cin = cinVal;

    const phoneVal = (map.get("COMPANY_PHONE") || "").trim();
    if (phoneVal) result.phone = phoneVal;

    const emailVal = (map.get("COMPANY_EMAIL") || "").trim();
    if (emailVal) result.email = emailVal;

    const gstinVal = (map.get("COMPANY_GSTIN") || "").trim();
    if (gstinVal) result.gstin = gstinVal;

    const websiteVal = (map.get("COMPANY_WEBSITE") || "").trim();
    if (websiteVal) result.website = websiteVal;

    return result;
  } catch (error) {
    console.warn("[CompanySettings] Using default company profile:", error);
  }

  return DEFAULT_COMPANY_SETTINGS;
}
