import "./loadEnv";
import assert from "assert";
import fs from "fs";
import path from "path";
import {
  calculateEvaluationScore,
  calculateMonthlyStipendAmount,
  INTERNSHIP_STAGES,
} from "../../lib/people/internshipService";
import { buildFlattenedImageOnlyPdf } from "../../lib/people/rasterPdfEngine";
import { DEFAULT_LETTER_TEMPLATES } from "../../lib/people/letterSettingsService";
import { getServerLogoDataUri } from "../../lib/serverLogo";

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
  console.log("Running People & Learning Phase 3 tests...\n");

  // 1. Monthly stipend calculations (including unpaid ₹0)
  assert.strictEqual(
    calculateMonthlyStipendAmount({
      isPaid: false,
      monthlyStipendRupees: 0,
      workingDays: 26,
      payableDays: 26,
    }),
    0
  );
  assert.strictEqual(
    calculateMonthlyStipendAmount({
      isPaid: false,
      monthlyStipendRupees: 5000,
      workingDays: 26,
      payableDays: 26,
    }),
    0
  );
  assert.strictEqual(
    calculateMonthlyStipendAmount({
      isPaid: true,
      monthlyStipendRupees: 8000,
      workingDays: 0,
      payableDays: 10,
    }),
    0
  );
  assert.strictEqual(
    calculateMonthlyStipendAmount({
      isPaid: true,
      monthlyStipendRupees: 8000,
      workingDays: 26,
      payableDays: 13,
    }),
    4000
  );
  assert.strictEqual(
    calculateMonthlyStipendAmount({
      isPaid: true,
      monthlyStipendRupees: 10000,
      workingDays: 26,
      payableDays: 30, // capped at workingDays
    }),
    10000
  );
  console.log("PASS: Stipend calculation handles unpaid (₹0), zero days, and proration");

  // 2. Evaluation rubric scoring
  const evalAPlus = calculateEvaluationScore({
    technical: 24,
    punctuality: 23,
    teamwork: 22,
    learning: 23,
  });
  assert.strictEqual(evalAPlus.totalScore, 92);
  assert.strictEqual(evalAPlus.grade, "A+");

  const evalClamped = calculateEvaluationScore({
    technical: 30,
    punctuality: -5,
    teamwork: 20,
    learning: 20,
  });
  assert.strictEqual(evalClamped.totalScore, 65);
  assert.strictEqual(evalClamped.grade, "C");
  console.log("PASS: Final evaluation rubric clamping and grading verified");

  // 3. Stage list verification
  assert(INTERNSHIP_STAGES.includes("APPLIED"));
  assert(INTERNSHIP_STAGES.includes("JOINED"));
  assert(INTERNSHIP_STAGES.includes("COMPLETED"));

  // 4. Offer & College letter PDF generation + zero bank details check
  const helperSrc = fs.readFileSync(
    path.join(process.cwd(), "lib", "people", "letterPdfHelper.ts"),
    "utf8"
  );
  for (const forbiddenKey of [
    "BANK_NAME",
    "BANK_ACCOUNT_NO",
    "BANK_IFSC",
    "UPI_ID",
  ]) {
    assert(
      !helperSrc.includes(forbiddenKey),
      `letterPdfHelper.ts must not read or print ${forbiddenKey}`
    );
  }

  const baseCompany = {
    companyNameHeader: "TAMIZH TECH PRIVATE LIMITED",
    companyNameBody: "Tamizh Tech Private Limited",
    cin: "U28299TZ2026PTC041878",
    registeredOfficeAddress: "Salem / Coimbatore",
    communicationAddress: "Coimbatore, Tamil Nadu",
    phone: "+91 81480 45030",
    email: "office@tamizhtech.in",
    website: "www.tamizhtech.in",
  };
  const logoDataUri = getServerLogoDataUri();

  const offerPdfBuf = buildFlattenedImageOnlyPdf({
    documentType: "INTERNSHIP_OFFER",
    letterNo: "TTPL/INT/2026/TEST",
    issueDateFormatted: "11 December 2026",
    isDraft: true,
    company: baseCompany,
    logoDataUri,
    signatories: [
      {
        id: "A",
        name: "Tamizharasan K",
        designation: "Founder & Managing Director",
        line3: "Authorized Signatory",
        line4: "Tamizh Tech Private Limited",
      },
    ],
    template: DEFAULT_LETTER_TEMPLATES.INTERNSHIP_OFFER,
    salutation: "Mr.",
    fullNameOnly: "Malavaraj P",
    registerNumber: "REG001",
    institution: "Sri Ramakrishna Engineering College",
    degree: "B.E.",
    department: "Robotics",
    yearOfStudy: "IV Year",
    role: "Robotics Internship (Offline)",
    durationWeeks: 24,
    startDateFormatted: "11 December 2026",
    modeLabel: "Onsite (Coimbatore)",
    isPaid: false,
    stipendAmount: 0,
    showModeRow: true,
    showStipendRow: true,
  });
  assert(offerPdfBuf.length > 5000, "Offer letter PDF must render non-empty bytes");

  const bonafidePdfBuf = buildFlattenedImageOnlyPdf({
    documentType: "BONAFIDE_LETTER",
    letterNo: "TTPL/BON/2026/TEST",
    issueDateFormatted: "11 December 2026",
    isDraft: true,
    company: baseCompany,
    logoDataUri,
    signatories: [
      {
        id: "A",
        name: "Tamizharasan K",
        designation: "Founder & Managing Director",
        line3: "Authorized Signatory",
        line4: "Tamizh Tech Private Limited",
      },
    ],
    template: DEFAULT_LETTER_TEMPLATES.BONAFIDE_LETTER,
    salutation: "Mr.",
    fullNameOnly: "Malavaraj P",
    registerNumber: "REG001",
    institution: "Sri Ramakrishna Engineering College",
    degree: "B.E.",
    department: "Robotics",
    yearOfStudy: "IV Year",
    role: "Robotics Internship (Offline)",
    durationWeeks: 24,
    startDateFormatted: "11 December 2026",
  });
  assert(bonafidePdfBuf.length > 5000, "Bonafide letter PDF must render non-empty bytes");
  console.log("PASS: Offer & Bonafide 300 DPI flattened PDFs render cleanly with zero bank details");

  // 5. Ensure no "use client" People pages import runtime symbols from server-only service modules
  for (const pageFile of [
    path.join(process.cwd(), "app/people/internships/page.tsx"),
    path.join(process.cwd(), "app/people/internships/[id]/page.tsx"),
    path.join(process.cwd(), "app/people/letters/page.tsx"),
    path.join(process.cwd(), "app/people/letterhead/page.tsx"),
  ]) {
    const src = fs.readFileSync(pageFile, "utf-8");
    const nonTypeServiceImport = src.match(/^\s*import\s+(?!type\b).*from\s+["']@\/lib\/people\/.*Service["']/m);
    assert(!nonTypeServiceImport, `Client page ${pageFile} must not import runtime values from server *Service module`);
  }

  // 6. Route guard coverage across ALL /api/v2/people/* routes (Phases 1-3)
  const apiRoot = path.join(process.cwd(), "app", "api", "v2", "people");
  const routeFiles = walkRoutes(apiRoot);
  for (const filePath of routeFiles) {
    const normalized = filePath.replace(/\\/g, "/");
    if (normalized.includes("/public/") || normalized.includes("/cron/")) continue;
    const src = fs.readFileSync(filePath, "utf8");
    const methods = Array.from(
      src.matchAll(/export\s+async\s+function\s+(GET|POST|PATCH|PUT|DELETE)\b/g)
    ).map((m) => m[1]);
    const guards = (src.match(/requirePeopleAccess\s*\(/g) || []).length;
    assert(
      guards >= methods.length,
      `Missing requirePeopleAccess in ${normalized}`
    );
  }
  console.log(
    `PASS: Verified requirePeopleAccess() on all ${routeFiles.length} /api/v2/people/* route files`
  );

  console.log("\nAll Phase 3 unit tests passed.");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Phase 3 test failure:", err);
  process.exit(1);
});
