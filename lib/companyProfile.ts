export interface CompanySettings {
  companyName: string;
  legalName?: string;
  cin?: string;
  pan?: string;
  gstRegistered?: boolean;
  gstRegisteredFrom?: string;
  entityEffectiveFrom?: string;
  defaultGstRate?: number;
  tagline: string;
  address?: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  gstin?: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankBranch?: string;
  upiId?: string;
  logoUrl: string;
  invoicePrefix: string;
  quotationPrefix: string;
  currency: string;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: "TAMIZH TECH PRIVATE LIMITED",
  legalName: "TAMIZH TECH PRIVATE LIMITED",
  cin: "U28299TZ2026PTC041878",
  pan: "",
  gstRegistered: false,
  gstRegisteredFrom: "",
  entityEffectiveFrom: "",
  defaultGstRate: 18,
  tagline: "Robotics & Industrial Automation",
  address: "Sri Vari Garden, 22, 3rd Cross, Kurumbapalayam, SSKulam, Sarcarsamakulam, Coimbatore, Tamil Nadu, 641107",
  addressLine1: "Sri Vari Garden, 22, 3rd Cross, Kurumbapalayam",
  addressLine2: "SSKulam, Sarcarsamakulam",
  city: "Coimbatore",
  state: "Tamil Nadu",
  pincode: "641107",
  country: "India",
  phone: "+91 81480 45030",
  email: "contact@tamizhtech.in",
  website: "https://www.tamizhtech.in/",
  gstin: "",
  logoUrl: "/assets/ttrc-logo.png",
  invoicePrefix: "TT-INV",
  quotationPrefix: "TT-QUO",
  currency: "INR",
};
