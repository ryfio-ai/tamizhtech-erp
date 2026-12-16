import "./loadEnv";
import assert from "assert";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import QRCode from "qrcode";
import {
  DEFAULT_VERIFY_BASE_URL,
  getRawLetterSettings,
  resolveServerLetterVisualAssets,
} from "../../lib/people/letterSettingsService";
import { renderLetterBufferFromProps } from "../../lib/people/letterIssuanceService";

async function main() {
  const outFlagIdx = process.argv.indexOf("--out");
  const outArg =
    outFlagIdx >= 0 && process.argv[outFlagIdx + 1]
      ? process.argv[outFlagIdx + 1]
      : null;
  const scratchDir = path.resolve(
    outArg || path.join(process.cwd(), "qa", "samples")
  );
  fs.mkdirSync(scratchDir, { recursive: true });

  // Retire legacy Phase 3 samples if present
  for (const oldFile of ["sample-offer-letter.pdf", "sample-bonafide-letter.pdf"]) {
    const p = path.join(scratchDir, oldFile);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log(`Removed legacy Phase 3 sample: ${oldFile}`);
    }
  }

  const raw = await getRawLetterSettings();
  const baseUrl = raw.verifyBaseUrl || DEFAULT_VERIFY_BASE_URL;

  const assetsBoth = await resolveServerLetterVisualAssets(raw, "BOTH", true);
  assert.strictEqual(assetsBoth.signatories.length, 2, "Expected both Signatory A and Signatory B");

  const sigA = assetsBoth.signatories[0];
  const sigB = assetsBoth.signatories[1];
  assert(sigA.signatureDataUri, "Missing decrypted Signatory A image");
  assert(sigB.signatureDataUri, "Missing decrypted Signatory B image");

  const bufA = Buffer.from(sigA.signatureDataUri.split(",")[1], "base64");
  const bufB = Buffer.from(sigB.signatureDataUri.split(",")[1], "base64");
  const hashA = crypto.createHash("sha256").update(bufA).digest("hex");
  const hashB = crypto.createHash("sha256").update(bufB).digest("hex");
  assert.notStrictEqual(
    hashA,
    hashB,
    "Signatory A and Signatory B encrypted PNG hashes MUST differ!"
  );
  console.log(`Verified distinct decrypted signature hashes:`);
  console.log(`  Signatory A (${sigA.name}): ${hashA} (${bufA.length} bytes)`);
  console.log(`  Signatory B (${sigB.name}): ${hashB} (${bufB.length} bytes)`);

  const company = {
    companyNameHeader: raw.companyNameHeader,
    companyNameBody: raw.companyNameBody,
    cin: raw.cin,
    registeredOfficeAddress:
      raw.registeredOfficeAddress || "Salem Registered Office (Enter in Settings)",
    communicationAddress: raw.communicationAddress,
    website: raw.website,
    email: raw.email,
    phone: raw.phone,
  };

  const makeQr = (code: string) =>
    QRCode.toDataURL(`${baseUrl}/people-public/verify/letter/${code}`, {
      margin: 1,
      width: 260,
    });

  // 1. INTERNSHIP_OFFER (Krishna Kumari, Signatory A)
  const s1 = await renderLetterBufferFromProps({
    documentType: "INTERNSHIP_OFFER",
    letterNo: "TTPL/INT/2026/0001",
    issueDateFormatted: "01 December 2026",
    verifyUrl: `${baseUrl}/people-public/verify/letter/sample01krishna`,
    qrDataUri: await makeQr("sample01krishna"),
    isDraft: false,
    company,
    logoDataUri: assetsBoth.logoDataUri,
    signatories: [sigA],
    template: raw.templates.INTERNSHIP_OFFER,
    salutation: "Ms.",
    fullNameOnly: "Krishna Kumari",
    pronoun: "she",
    city: "Coimbatore",
    registerNumber: "710124106029",
    institution: "Adithya Institute of Technology",
    degree: "B.E.",
    department: "Electronics and Communication Engineering",
    yearOfStudy: "III Year",
    role: "Technical Staff Intern",
    durationWeeks: 6,
    startDateFormatted: "01 December 2026",
    modeLabel: "Onsite (Coimbatore)",
    isPaid: false,
    stipendAmount: 0,
    showModeRow: true,
    showStipendRow: true,
    ndaRequired: true,
  });
  const p1 = path.join(scratchDir, "sample-1-internship-offer-krishna-A.pdf");
  fs.writeFileSync(p1, s1.pdfBuffer);

  // 2. FULL_TIME_OFFER (Signatory A)
  const s2 = await renderLetterBufferFromProps({
    documentType: "FULL_TIME_OFFER",
    letterNo: "TTPL/OFR/2026/0001",
    issueDateFormatted: "15 December 2026",
    verifyUrl: `${baseUrl}/people-public/verify/letter/sample02fulltime`,
    qrDataUri: await makeQr("sample02fulltime"),
    isDraft: false,
    company,
    logoDataUri: assetsBoth.logoDataUri,
    signatories: [sigA],
    template: raw.templates.FULL_TIME_OFFER,
    salutation: "Mr.",
    fullNameOnly: "Arjun Karthik Subramanian",
    pronoun: "he",
    city: "Coimbatore",
    designation: "Embedded Firmware Engineer",
    department: "R&D Engineering",
    workLocation: "Coimbatore",
    dateOfJoiningFormatted: "05 January 2027",
    employmentType: "Full-time",
    annualCtcDigits: 600000,
    annualCtcWords: "Rupees Six Lakhs Only",
    probationPeriod: "6 Months",
    noticePeriod: "60 Days",
    reportingTo: "Founder & Managing Director",
    workingDaysHours: "Monday to Saturday, 9:30 AM – 6:00 PM",
    acceptByFormatted: "28 December 2026",
  });
  const p2 = path.join(scratchDir, "sample-2-full-time-offer-A.pdf");
  fs.writeFileSync(p2, s2.pdfBuffer);

  // 3. INTERNSHIP_CERTIFICATE (Signatory A)
  const s3 = await renderLetterBufferFromProps({
    documentType: "INTERNSHIP_CERTIFICATE",
    letterNo: "TTPL/ICERT/2026/0001",
    issueDateFormatted: "15 January 2027",
    verifyUrl: `${baseUrl}/people-public/verify/letter/sample03icert`,
    qrDataUri: await makeQr("sample03icert"),
    isDraft: false,
    company,
    logoDataUri: assetsBoth.logoDataUri,
    signatories: [sigA],
    template: raw.templates.INTERNSHIP_CERTIFICATE,
    salutation: "Ms.",
    fullNameOnly: "Krishna Kumari",
    pronoun: "she",
    city: "Coimbatore",
    registerNumber: "710124106029",
    institution: "Adithya Institute of Technology",
    degree: "B.E.",
    department: "Electronics and Communication Engineering",
    yearOfStudy: "III Year",
    role: "Technical Staff Intern",
    durationWeeks: 6,
    startDateFormatted: "01 December 2026",
    endDateFormatted: "12 January 2027",
    projectsText: "STM32 Motor Control Firmware & 4-Layer PCB Validation",
    projectSummary: "STM32 motor controller firmware and PCB validation",
    performanceText: "92/100 (Grade A+)",
    showPerformanceRow: true,
    conductText: "exemplary",
  });
  const p3 = path.join(scratchDir, "sample-3-internship-certificate-A.pdf");
  fs.writeFileSync(p3, s3.pdfBuffer);

  // 4. EXPERIENCE_CERTIFICATE (Signatory A, default conduct = "good")
  const s4 = await renderLetterBufferFromProps({
    documentType: "EXPERIENCE_CERTIFICATE",
    letterNo: "TTPL/EXP/2026/0001",
    issueDateFormatted: "15 December 2026",
    verifyUrl: `${baseUrl}/people-public/verify/letter/sample04exp`,
    qrDataUri: await makeQr("sample04exp"),
    isDraft: false,
    company,
    logoDataUri: assetsBoth.logoDataUri,
    signatories: [sigA],
    template: raw.templates.EXPERIENCE_CERTIFICATE,
    salutation: "Mr.",
    fullNameOnly: "Prakash Rajendran",
    pronoun: "he",
    employeeId: "TT-EMP-001",
    designation: "Robotics Systems Engineer",
    department: "Robotics & Automation",
    joiningDateFormatted: "10 June 2024",
    relievingDateFormatted: "30 November 2026",
    isCurrentEmployee: false,
    conductText: "good",
  });
  const p4 = path.join(scratchDir, "sample-4-experience-certificate-A.pdf");
  fs.writeFileSync(p4, s4.pdfBuffer);

  // 5. BONAFIDE_LETTER (Signatory A)
  const s5 = await renderLetterBufferFromProps({
    documentType: "BONAFIDE_LETTER",
    letterNo: "TTPL/BON/2026/0001",
    issueDateFormatted: "01 December 2026",
    verifyUrl: `${baseUrl}/people-public/verify/letter/sample05bonafide`,
    qrDataUri: await makeQr("sample05bonafide"),
    isDraft: false,
    company,
    logoDataUri: assetsBoth.logoDataUri,
    signatories: [sigA],
    template: raw.templates.BONAFIDE_LETTER,
    salutation: "Ms.",
    fullNameOnly: "Krishna Kumari",
    pronoun: "she",
    city: "Coimbatore",
    registerNumber: "710124106029",
    institution: "Adithya Institute of Technology",
    degree: "B.E.",
    department: "Electronics and Communication Engineering",
    yearOfStudy: "III Year",
    role: "Technical Staff Intern",
    durationWeeks: 6,
    startDateFormatted: "01 December 2026",
    modeLabel: "Onsite (Coimbatore)",
    isPaid: false,
    stipendAmount: 0,
    showModeRow: true,
    showStipendRow: true,
    ndaRequired: true,
    bonafidePurpose: "academic college records and permission",
  });
  const p5 = path.join(scratchDir, "sample-5-bonafide-letter-A.pdf");
  fs.writeFileSync(p5, s5.pdfBuffer);

  // 6. BOTH Signatories A & B (real distinct encrypted signatures A left, B right + long role starting with vowel for "an")
  const s6 = await renderLetterBufferFromProps({
    documentType: "INTERNSHIP_OFFER",
    letterNo: "TTPL/INT/2026/0002",
    issueDateFormatted: "01 December 2026",
    verifyUrl: `${baseUrl}/people-public/verify/letter/sample06both`,
    qrDataUri: await makeQr("sample06both"),
    isDraft: false,
    company,
    logoDataUri: assetsBoth.logoDataUri,
    signatories: [sigA, sigB],
    template: raw.templates.INTERNSHIP_OFFER,
    salutation: "Ms.",
    fullNameOnly: "Krishna Kumari",
    pronoun: "she",
    city: "Coimbatore",
    registerNumber: "710124106029",
    institution: "Adithya Institute of Technology",
    degree: "B.E.",
    department: "Electronics and Communication Engineering",
    yearOfStudy: "III Year",
    role: "Embedded Systems & IoT Intern",
    durationWeeks: 6,
    startDateFormatted: "01 December 2026",
    modeLabel: "Onsite (Coimbatore)",
    isPaid: false,
    stipendAmount: 0,
    showModeRow: true,
    showStipendRow: true,
    ndaRequired: true,
  });
  const p6 = path.join(scratchDir, "sample-6-internship-offer-both-signatories.pdf");
  fs.writeFileSync(p6, s6.pdfBuffer);

  console.log("\nRendered all 6 300-DPI flattened & AES-256 locked sample PDFs:");
  for (const p of [p1, p2, p3, p4, p5, p6]) {
    console.log(`  - ${p} (${fs.statSync(p).size} bytes)`);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("renderAllSamples failed:", err);
  process.exit(1);
});
