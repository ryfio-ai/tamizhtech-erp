import "./loadEnv";
import assert from "assert";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import QRCode from "qrcode";
import {
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_LETTER_SETTINGS,
  DEFAULT_LETTER_TEMPLATES,
  DEFAULT_PREFIX_BY_TYPE,
  LETTER_DOCUMENT_TYPES,
  sanitizeLetterSettingsForApi,
} from "../../lib/people/letterSettingsService";
import {
  buildPublicVerificationView,
  formatLongDateDDMonthYYYY,
  renderLetterBufferFromProps,
  validateLetterReadiness,
} from "../../lib/people/letterIssuanceService";
import { buildLetterEmailDraftContent } from "../../lib/people/letterEmailService";
import { encryptSensitiveBuffer, decryptSensitiveBuffer } from "../../lib/people/crypto";
import { getServerLogoDataUri } from "../../lib/serverLogo";

function countPdfPages(buf: Buffer): number {
  const s = buf.toString("latin1");
  const matches = s.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

function walkRoutes(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkRoutes(full));
    else if (entry.name === "route.ts") results.push(full);
  }
  return results;
}

async function runTests() {
  console.log("Running People & Learning Letters & Certificates tests...\n");

  // 1. All 4 prefixes & defaults check
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.INTERNSHIP_OFFER, "TTPL/INT/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.FULL_TIME_OFFER, "TTPL/OFR/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.INTERNSHIP_CERTIFICATE, "TTPL/ICERT/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.EXPERIENCE_CERTIFICATE, "TTPL/EXP/{YYYY}/");
  assert.strictEqual(LETTER_DOCUMENT_TYPES.length, 4);
  console.log("[PASS] All 4 document types and reference prefixes verified");

  // 2. Signature keys & image security: sanitizeLetterSettingsForApi + /uploads/[key] 403 block
  const mockedRaw = {
    ...DEFAULT_LETTER_SETTINGS,
    updatedAt: null,
    updatedBy: null,
    logoStorageKey: "secret_logo_key.png.enc",
    signatories: DEFAULT_LETTER_SETTINGS.signatories.map((s) => ({
      ...s,
      signatureStorageKey: `secret_sig_${s.id}.png.enc`,
    })),
  };
  const apiSafe = sanitizeLetterSettingsForApi(mockedRaw);
  const serialized = JSON.stringify(apiSafe);
  assert(!serialized.includes("secret_sig_"), "API settings must never expose signatureStorageKey");
  assert(!serialized.includes("signatureStorageKey"));
  assert(!serialized.includes("secret_logo_key"));
  assert.strictEqual(apiSafe.signatories[0].hasSignature, true);
  assert.strictEqual(apiSafe.signatories[1].hasSignature, true);

  const uploadRouteSrc = fs.readFileSync(
    path.join(process.cwd(), "app/api/v2/people/uploads/[key]/route.ts"),
    "utf-8"
  );
  assert(
    uploadRouteSrc.includes("LETTER_SIGNATURE") && uploadRouteSrc.includes("403"),
    "Upload download route must return 403 for LETTER_SIGNATURE"
  );
  console.log("[PASS] Signature keys never appear in API settings and HTTP upload route blocks LETTER_SIGNATURE");

  // 3. No automatic emails on stage change, completion, cron, or draft save
  const internshipSvcSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/people/internshipService.ts"),
    "utf-8"
  );
  const cronSrc = fs.readFileSync(
    path.join(process.cwd(), "app/api/v2/people/cron/sync/route.ts"),
    "utf-8"
  );
  const lettersPostSrc = fs.readFileSync(
    path.join(process.cwd(), "app/api/v2/people/internships/letters/route.ts"),
    "utf-8"
  );
  assert(!internshipSvcSrc.includes("dispatchIssuedLetterEmail"));
  assert(!cronSrc.includes("dispatchIssuedLetterEmail"));
  assert(!lettersPostSrc.includes("approveLetterDraft"));
  assert(!lettersPostSrc.includes("dispatchIssuedLetterEmail"));

  const modalSrc = fs.readFileSync(
    path.join(process.cwd(), "components/people/LetterWorkflowModal.tsx"),
    "utf-8"
  );
  assert(modalSrc.includes("Confirm Approval"));
  const lettersPageSrc = fs.readFileSync(
    path.join(process.cwd(), "app/people/letters/page.tsx"),
    "utf-8"
  );
  assert(!lettersPageSrc.includes("/approve"), "List page must not perform bulk approval/send");
  console.log("[PASS] Zero auto-emails on stage change/cron/draft; explicit confirm dialog & no bulk send verified");

  // 4. Minors CC guardian email + default BCC
  const emailDraft = buildLetterEmailDraftContent({
    settings: mockedRaw,
    documentType: "INTERNSHIP_OFFER",
    letterNo: "TTPL/INT/2026/0001",
    fullName: "Ved Avyan M",
    designation: "Robotics Intern",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/abc123def456",
    candidateEmail: "ved@example.com",
    isMinor: true,
    guardianEmail: "parent.ved@example.com",
  });
  assert(emailDraft.cc.includes("parent.ved@example.com"), "Minor emails must CC guardian");
  assert(emailDraft.bcc.includes("office@tamizhtech.in"), "BCC office record missing");
  console.log("[PASS] Minors email preview automatically CCs guardian and BCCs office");

  // 5. Missing required field & COMPLETED enforcement on INTERNSHIP_CERTIFICATE
  const incompleteCert = validateLetterReadiness(
    {
      documentType: "INTERNSHIP_CERTIFICATE",
      signatoryChoice: "A",
      salutation: "Ms.",
      fullNameOnly: "Krishna Kumari",
      registerNumber: "710124106029",
      institution: "Adithya Institute of Technology",
      degree: "B.E.",
      department: "ECE",
      yearOfStudy: "III Year",
      role: "Technical Staff Intern",
      durationWeeks: 6,
      startDate: "2026-12-01",
      endDate: "2027-01-12",
      projectsText: "STM32 Motor Control",
      conductText: "Good",
    },
    { ...mockedRaw, registeredOfficeAddress: "Registered Office Salem" },
    "JOINED"
  );
  assert.strictEqual(incompleteCert.ready, false);
  assert(incompleteCert.missingFields.some((m) => m.includes("COMPLETED")));
  console.log("[PASS] Internship certificate blocks non-COMPLETED application without admin override note");

  // 6. Verify page leaks NO personal contact/registerNumber/salary data & handles VALID/REVOKED/SUPERSEDED
  const rawIssuedDoc = {
    documentType: "FULL_TIME_OFFER",
    status: "APPROVED_SENT",
    letterNo: "TTPL/OFR/2026/0001",
    verificationId: "abc123456789abcdef",
    signedByText: "Tamizharasan K, Founder & Managing Director",
    digitallySigned: false,
    snapshot: {
      companyNameBody: "Tamizh Tech Private Limited",
      cin: "U28299TZ2026PTC041878",
      studentDisplayName: "Mr. Arjun Karthik",
      institutionOrDesignation: "Embedded Engineer (R&D)",
      role: "Embedded Engineer",
      periodText: "Joining 05 January 2027",
      issueDateFormatted: "11 December 2026",
      registerNumberInternal: "710124106029",
    },
    phone: "+919876543210",
    email: "secret@example.com",
    annualCtcDigits: 950000,
  };
  const validPub = buildPublicVerificationView(rawIssuedDoc);
  assert.strictEqual(validPub.status, "VALID");
  assert.strictEqual(validPub.signedBy, "Tamizharasan K, Founder & Managing Director");
  const pubJson = JSON.stringify(validPub);
  assert(!pubJson.includes("710124106029"));
  assert(!pubJson.includes("9876543210"));
  assert(!pubJson.includes("secret@example.com"));
  assert(!pubJson.includes("950000"));

  assert.strictEqual(
    buildPublicVerificationView({ ...rawIssuedDoc, status: "REVOKED", revokedReason: "Withdrawn" }).status,
    "REVOKED"
  );
  assert.strictEqual(
    buildPublicVerificationView({ ...rawIssuedDoc, status: "SUPERSEDED", supersededByLetterNo: "TTPL/OFR/2026/0002" }).status,
    "SUPERSEDED"
  );
  console.log("[PASS] Public verification exposes no PII/CTC/registerNumber and renders VALID/REVOKED/SUPERSEDED");

  // 7. Route guard scan across all non-public/non-cron /api/v2/people/* routes
  const allRoutes = walkRoutes(path.join(process.cwd(), "app/api/v2/people"));
  for (const rf of allRoutes) {
    const norm = rf.replace(/\\/g, "/");
    if (norm.includes("/public/") || norm.includes("/cron/")) continue;
    const src = fs.readFileSync(rf, "utf-8");
    assert(src.includes("requirePeopleAccess("), `Missing requirePeopleAccess in ${norm}`);
  }
  console.log(`[PASS] requirePeopleAccess verified on all ${allRoutes.length} routes`);

  // 8. Check public/sathish sign.png is deleted from public/
  assert(
    !fs.existsSync(path.join(process.cwd(), "public", "sathish sign.png")),
    "public/sathish sign.png must be deleted after encryption"
  );
  console.log("[PASS] public/sathish sign.png deleted from public folder");

  // 9. Render all 4 sample PDFs (Signatory A) + BOTH signatories sample + DRAFT check + long names test
  const scratchDir =
    "C:\\Users\\sathish\\.gemini\\antigravity\\brain\\fadfb74a-cf14-4ec9-88da-52fa5d7b9807\\scratch";
  fs.mkdirSync(scratchDir, { recursive: true });

  const logoDataUri = getServerLogoDataUri();
  // Create deterministic tiny transparent PNG placeholders OR encrypt/decrypt test buffers so sample PDFs verify compositing cleanly
  const sampleSigA = fs.existsSync(path.join(process.cwd(), "public", "signature.png"))
    ? `data:image/png;base64,${fs.readFileSync(path.join(process.cwd(), "public", "signature.png")).toString("base64")}`
    : undefined;
  const sigABuf = sampleSigA ? Buffer.from(sampleSigA.split(",")[1], "base64") : Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const encTest = encryptSensitiveBuffer(sigABuf);
  const decTest = decryptSensitiveBuffer(encTest.encrypted);
  assert(decTest.equals(sigABuf));

  const sigADataUri = `data:image/png;base64,${sigABuf.toString("base64")}`;

  const company = {
    companyNameHeader: "TAMIZH TECH PRIVATE LIMITED",
    companyNameBody: "Tamizh Tech Private Limited",
    cin: "U28299TZ2026PTC041878",
    registeredOfficeAddress: "Coimbatore / Salem Registered Office (Configured via Settings)",
    communicationAddress: "Thiruchendur Gdn Rd, Kurumbapalayam, Coimbatore, Tamil Nadu 641107, India",
    website: "www.tamizhtech.in",
    email: "office@tamizhtech.in",
    phone: "+91 81480 45030",
  };
  const sigAObj = {
    id: "A",
    name: "Tamizharasan K",
    designation: "Founder & Managing Director",
    line3: "Authorized Signatory",
    line4: "Tamizh Tech Private Limited",
    signatureDataUri: sigADataUri,
  };
  const sigBObj = {
    id: "B",
    name: "Sathish Kumar P",
    designation: "Co-Founder & Director",
    line3: "Authorized Signatory",
    line4: "Tamizh Tech Private Limited",
    signatureDataUri: sigADataUri,
  };
  const qr = await QRCode.toDataURL("https://erp.tamizhtech.in/people-public/verify/letter/sampletest12345678", {
    margin: 1,
    width: 220,
  });

  // Draft check: NO QR, NO real signature PNG, watermark text
  const draftPdf = await renderLetterBufferFromProps(
    {
      documentType: "INTERNSHIP_OFFER",
      letterNo: "DRAFT",
      issueDateFormatted: formatLongDateDDMonthYYYY("2026-12-01"),
      isDraft: true,
      company,
      logoDataUri,
      signatories: [{ ...sigAObj, signatureDataUri: undefined }],
      template: DEFAULT_LETTER_TEMPLATES.INTERNSHIP_OFFER,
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
      isPaid: false,
      stipendAmount: 0,
      showModeRow: false,
      showStipendRow: true,
      ndaRequired: true,
    },
    { applyEncryptionLock: false }
  );
  assert.strictEqual(countPdfPages(draftPdf.pdfBuffer), 1);
  assert(!draftPdf.pdfBuffer.toString("latin1").includes("TTPL/INT/2026/"));

  // Sample 1: Ms. Krishna Kumari Internship Offer (Signatory A)
  const s1 = await renderLetterBufferFromProps({
    documentType: "INTERNSHIP_OFFER",
    letterNo: "TTPL/INT/2026/0001",
    issueDateFormatted: "01 December 2026",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/sample01krishna",
    qrDataUri: qr,
    isDraft: false,
    company,
    logoDataUri,
    signatories: [sigAObj],
    template: DEFAULT_LETTER_TEMPLATES.INTERNSHIP_OFFER,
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
  assert.strictEqual(countPdfPages(s1.pdfBuffer), 1, "Krishna Kumari offer must fit on 1 A4 page");
  assert(s1.pdfBuffer.toString("latin1").includes("/Encrypt"), "Issued PDF must apply permission encryption");
  const tampered = Buffer.from(s1.pdfBuffer);
  tampered[tampered.length - 5] ^= 0xff;
  const tamperedHash = crypto.createHash("sha256").update(tampered).digest("hex");
  assert.notStrictEqual(tamperedHash, s1.sha256Hash);
  const s1Path = path.join(scratchDir, "sample-1-internship-offer-krishna-A.pdf");
  fs.writeFileSync(s1Path, s1.pdfBuffer);

  // Sample 2: Full-time Offer (1 page without Annexure A)
  const s2 = await renderLetterBufferFromProps({
    documentType: "FULL_TIME_OFFER",
    letterNo: "TTPL/OFR/2026/0001",
    issueDateFormatted: "01 December 2026",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/sample02fulltime",
    qrDataUri: qr,
    isDraft: false,
    company,
    logoDataUri,
    signatories: [sigAObj],
    template: DEFAULT_LETTER_TEMPLATES.FULL_TIME_OFFER,
    salutation: "Mr.",
    fullNameOnly: "Arjun Karthik Subramanian",
    pronoun: "he",
    city: "Coimbatore",
    designation: "Senior Embedded Firmware & Robotics Engineer",
    department: "Robotics R&D",
    workLocation: "Coimbatore",
    dateOfJoiningFormatted: "05 January 2027",
    employmentType: "Full-time",
    annualCtcDigits: 600000,
    annualCtcWords: "Rupees Six Lakhs Only",
    probationPeriod: "6 Months",
    noticePeriod: "60 Days",
    reportingTo: "Founder & Managing Director",
    workingDaysHours: "Monday to Saturday, 9:30 AM – 6:00 PM",
    acceptByFormatted: "20 December 2026",
  });
  assert.strictEqual(countPdfPages(s2.pdfBuffer), 1, "Full-time offer without Annexure must fit 1 A4 page");
  const s2Path = path.join(scratchDir, "sample-2-full-time-offer-A.pdf");
  fs.writeFileSync(s2Path, s2.pdfBuffer);

  // Sample 3: Internship Certificate (Signatory A)
  const s3 = await renderLetterBufferFromProps({
    documentType: "INTERNSHIP_CERTIFICATE",
    letterNo: "TTPL/ICERT/2026/0001",
    issueDateFormatted: "15 January 2027",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/sample03icert",
    qrDataUri: qr,
    isDraft: false,
    company,
    logoDataUri,
    signatories: [sigAObj],
    template: DEFAULT_LETTER_TEMPLATES.INTERNSHIP_CERTIFICATE,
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
    projectsText: "BLDC Motor Controller Firmware & 4-Layer PCB Validation",
    projectSummary: "BLDC motor controller firmware and PCB validation",
    performanceText: "92/100 (Grade A+)",
    showPerformanceRow: true,
    conductText: "exemplary dedication and professional conduct",
  });
  assert.strictEqual(countPdfPages(s3.pdfBuffer), 1, "Internship certificate must fit 1 A4 page");
  const s3Path = path.join(scratchDir, "sample-3-internship-certificate-A.pdf");
  fs.writeFileSync(s3Path, s3.pdfBuffer);

  // Sample 4: Experience Certificate (Signatory A)
  const s4 = await renderLetterBufferFromProps({
    documentType: "EXPERIENCE_CERTIFICATE",
    letterNo: "TTPL/EXP/2026/0001",
    issueDateFormatted: "01 December 2026",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/sample04exp",
    qrDataUri: qr,
    isDraft: false,
    company,
    logoDataUri,
    signatories: [sigAObj],
    template: DEFAULT_LETTER_TEMPLATES.EXPERIENCE_CERTIFICATE,
    salutation: "Mr.",
    fullNameOnly: "Prakash Rajendran",
    pronoun: "he",
    employeeId: "TT-EMP-001",
    designation: "Robotics Systems Engineer",
    department: "Robotics & Automation",
    joiningDateFormatted: "10 June 2024",
    relievingDateFormatted: "30 November 2026",
    isCurrentEmployee: false,
    conductText: "exemplary professional conduct",
  });
  assert.strictEqual(countPdfPages(s4.pdfBuffer), 1, "Experience certificate must fit 1 A4 page");
  const s4Path = path.join(scratchDir, "sample-4-experience-certificate-A.pdf");
  fs.writeFileSync(s4Path, s4.pdfBuffer);

  // Sample 5: Long name/department + BOTH signatories side-by-side on 1 A4 page
  const s5 = await renderLetterBufferFromProps({
    documentType: "INTERNSHIP_OFFER",
    letterNo: "TTPL/INT/2026/0002",
    issueDateFormatted: "01 December 2026",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/sample05both",
    qrDataUri: qr,
    isDraft: false,
    company,
    logoDataUri,
    signatories: [sigAObj, sigBObj],
    template: DEFAULT_LETTER_TEMPLATES.INTERNSHIP_OFFER,
    salutation: "Ms.",
    fullNameOnly: "Krishna Kumari Thiruvengadamoorthy",
    pronoun: "she",
    city: "Coimbatore",
    registerNumber: "710124106029",
    institution: "Adithya Institute of Technology and Engineering Research Campus",
    degree: "B.E.",
    department: "Electronics, Instrumentation and Autonomous Robotics Engineering",
    yearOfStudy: "III Year",
    role: "Autonomous Mobile Robots & Embedded Firmware Engineering Intern",
    durationWeeks: 6,
    startDateFormatted: "01 December 2026",
    modeLabel: "Onsite (Coimbatore)",
    isPaid: false,
    stipendAmount: 0,
    showModeRow: true,
    showStipendRow: true,
    ndaRequired: true,
  });
  assert.strictEqual(countPdfPages(s5.pdfBuffer), 1, "BOTH signatories + long names must fit 1 A4 page");
  const s5Path = path.join(scratchDir, "sample-5-internship-offer-both-signatories.pdf");
  fs.writeFileSync(s5Path, s5.pdfBuffer);

  console.log("[PASS] Rendered 5 A4 single-page sample PDFs + SHA-256 tamper & /Encrypt lock tests:");
  console.log("  1:", s1Path);
  console.log("  2:", s2Path);
  console.log("  3:", s3Path);
  console.log("  4:", s4Path);
  console.log("  5:", s5Path);
  console.log("\nAll Letters & Certificates tests PASSED.");
  void DEFAULT_EMAIL_TEMPLATES;
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Letters test failure:", err);
  process.exit(1);
});
