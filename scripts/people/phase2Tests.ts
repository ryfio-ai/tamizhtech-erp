import assert from "assert";
import fs from "fs";
import path from "path";
import {
  decryptSensitiveText,
  encryptSensitiveText,
} from "../../lib/people/crypto";
import {
  DEFAULT_INTERNSHIP_PROGRAMS,
  matchInternshipProgramByRole,
} from "../../lib/people/internshipPrograms";
import {
  detectMinorStatus,
  extractMappedSubmissionData,
  parseCareerCoverMessage,
  parseClubMessage,
  validateLinkedinUrl,
  validateResumeUrl,
} from "../../lib/people/ingestionService";
import { computeProfileCompleteness } from "../../lib/people/validation";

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
  console.log("Running People & Learning Phase 2 tests...\n");

  // 1. Encryption key missing / wrong / key-rotation check
  const prevKey = process.env.PEOPLE_ENCRYPTION_KEY;
  const prevVer = process.env.PEOPLE_ENCRYPTION_KEY_VERSION;
  const prevMap = process.env.PEOPLE_ENCRYPTION_KEYS_PREVIOUS;

  delete process.env.PEOPLE_ENCRYPTION_KEY;
  assert.throws(
    () => encryptSensitiveText("ABCDE1234F"),
    /PEOPLE_ENCRYPTION_KEY is not configured/
  );

  process.env.PEOPLE_ENCRYPTION_KEY = "key-v1-secret-material";
  process.env.PEOPLE_ENCRYPTION_KEY_VERSION = "k1";
  const cipherV1 = encryptSensitiveText("ABCDE1234F");
  assert(cipherV1 && cipherV1.startsWith("enc:v2:k1:"));
  assert.strictEqual(decryptSensitiveText(cipherV1), "ABCDE1234F");

  // Wrong active key must fail safely
  process.env.PEOPLE_ENCRYPTION_KEY = "wrong-secret-key";
  assert.throws(
    () => decryptSensitiveText(cipherV1),
    /Failed to decrypt sensitive value/
  );

  // Key rotation via PEOPLE_ENCRYPTION_KEYS_PREVIOUS
  process.env.PEOPLE_ENCRYPTION_KEY = "key-v2-new-secret";
  process.env.PEOPLE_ENCRYPTION_KEY_VERSION = "k2";
  process.env.PEOPLE_ENCRYPTION_KEYS_PREVIOUS = JSON.stringify({
    k1: "key-v1-secret-material",
  });
  assert.strictEqual(decryptSensitiveText(cipherV1), "ABCDE1234F");
  const cipherV2 = encryptSensitiveText("50200099887766");
  assert(cipherV2 && cipherV2.startsWith("enc:v2:k2:"));
  assert.strictEqual(decryptSensitiveText(cipherV2), "50200099887766");

  // Restore env
  if (prevKey === undefined) delete process.env.PEOPLE_ENCRYPTION_KEY;
  else process.env.PEOPLE_ENCRYPTION_KEY = prevKey;
  if (prevVer === undefined) delete process.env.PEOPLE_ENCRYPTION_KEY_VERSION;
  else process.env.PEOPLE_ENCRYPTION_KEY_VERSION = prevVer;
  if (prevMap === undefined) delete process.env.PEOPLE_ENCRYPTION_KEYS_PREVIOUS;
  else process.env.PEOPLE_ENCRYPTION_KEYS_PREVIOUS = prevMap;
  console.log("PASS: Missing/wrong key fails safely + key-version rotation works");

  // 2. coverMessage parser
  const parsedPipe = parseCareerCoverMessage(
    "Format: Onsite | College: PSG Tech | Branch: ECE | Experience: Intermediate | LinkedIn: https://linkedin.com/in/arun | Resume: https://drive.google.com/file/d/123"
  );
  assert.strictEqual(parsedPipe.format, "Onsite");
  assert.strictEqual(parsedPipe.college, "PSG Tech");
  assert.strictEqual(parsedPipe.branch, "ECE");
  assert.strictEqual(parsedPipe.experience, "Intermediate");
  assert.strictEqual(parsedPipe.linkedin, "https://linkedin.com/in/arun");
  assert.strictEqual(parsedPipe.resume, "https://drive.google.com/file/d/123");
  assert(parsedPipe.originalText.includes("PSG Tech"));
  console.log("PASS: coverMessage pipe parser verified");

  // 3. Resume link validation
  assert.strictEqual(
    validateResumeUrl("chrome-extension://abcdef/resume.pdf").isValid,
    false
  );
  assert.strictEqual(
    validateResumeUrl("https://www.linkedin.com/feed/").isValid,
    false
  );
  assert.strictEqual(
    validateResumeUrl("https://drive.google.com/file/d/abc/view").isValid,
    true
  );
  assert.strictEqual(
    validateLinkedinUrl("https://www.linkedin.com/feed/").isValid,
    false
  );
  assert.strictEqual(
    validateLinkedinUrl("https://www.linkedin.com/in/malavaraj-p").isValid,
    true
  );
  assert.strictEqual(detectMinorStatus({ dob: "2009-06-15" }), true);
  assert.strictEqual(detectMinorStatus({ dob: "2002-06-15" }), false);
  const compCheck = computeProfileCompleteness({
    name: "Test",
    mobileNormalized: "+919876543210",
    invalidLinkedinLink: true,
    consentStatus: "GRANTED",
  });
  assert(compCheck.missingFields.includes("Date of Birth"));
  assert(compCheck.missingFields.includes("Valid LinkedIn URL"));
  console.log("PASS: Resume/LinkedIn URL validation & DOB minor/missing-info checks verified");

  // 4. Role mapping
  const matched = matchInternshipProgramByRole(
    "Embedded Systems & Firmware (STM32/ESP32)",
    DEFAULT_INTERNSHIP_PROGRAMS
  );
  assert.strictEqual(matched.isUnmappedRole, false);
  const unmapped = matchInternshipProgramByRole(
    "Quantum Underwater Basket Weaving",
    DEFAULT_INTERNSHIP_PROGRAMS
  );
  assert.strictEqual(unmapped.isUnmappedRole, true);
  assert.strictEqual(
    unmapped.mappedProgramName,
    "Unmapped: Quantum Underwater Basket Weaving"
  );
  console.log("PASS: Internship program role matching & Unmapped fallback verified");

  // 5. CAREER payload mapping (legacy fallback + new payload keys)
  const legacyCareer = extractMappedSubmissionData(
    {
      id: "sub1",
      submissionNo: "TTRC-CAR-2026-0001",
      type: "CAREER",
      payloadHash: "h1",
      name: "Karthik",
      mobile: "9876543210",
      mobileNormalized: "+919876543210",
      email: "karthik@example.com",
      payload: {
        name: "Karthik",
        mobile: "9876543210",
        email: "karthik@example.com",
        position: "PCB Design & Hardware Architecture",
        qualification: "B.E.",
        location: "Kumaraguru College",
        coverMessage:
          "Format: Offline | College: KCT Coimbatore | Branch: EEE | Experience: Beginner | Resume: chrome-extension://xyz/cv.pdf",
      },
    },
    DEFAULT_INTERNSHIP_PROGRAMS
  );
  assert.strictEqual(legacyCareer.kind, "CAREER");
  assert.strictEqual(legacyCareer.personData.institution, "KCT Coimbatore");
  assert.strictEqual(legacyCareer.personData.department, "EEE");
  assert.strictEqual(legacyCareer.personData.skillLevel, "BEGINNER");
  assert.strictEqual(legacyCareer.personData.invalidResumeLink, true);
  assert.strictEqual(legacyCareer.personData.consentGranted, false);

  const modernCareer = extractMappedSubmissionData(
    {
      id: "sub2",
      submissionNo: "TTRC-CAR-2026-0002",
      type: "CAREER",
      payloadHash: "h2",
      name: "Divya",
      mobile: "9876543211",
      mobileNormalized: "+919876543211",
      email: "divya@example.com",
      attachmentMetadata: {
        storageKey: "resume_123.pdf",
        fileName: "divya.pdf",
        mimeType: "application/pdf",
        size: 12000,
      },
      payload: {
        name: "Divya",
        mobile: "9876543211",
        email: "divya@example.com",
        position: "AI & Computer Vision",
        graduationYear: 2026,
        dob: "2004-05-10",
        consent: {
          accepted: true,
          version: "DPDP-2023-V1.0",
          acceptedAt: "2026-12-10T10:00:00Z",
          marketingOptIn: true,
          language: "en+ta",
        },
        guardian: {
          name: "Ramesh",
          relation: "Father",
          mobile: "9876543000",
          email: "ramesh@example.com",
          consentAccepted: true,
          acceptedAt: "2026-12-10T10:00:00Z",
        },
      },
    },
    DEFAULT_INTERNSHIP_PROGRAMS
  );
  assert.strictEqual(modernCareer.personData.graduationYear, 2026);
  assert.strictEqual(modernCareer.personData.consentGranted, true);
  assert.strictEqual(modernCareer.personData.guardian?.phone, "9876543000");
  assert.strictEqual(modernCareer.personData.guardian?.consentGiven, true);
  assert.strictEqual(modernCareer.personData.resumeLinkOnly, false);
  console.log("PASS: CAREER legacy fallback + modern payload mapping verified");

  // 6. CLUB_REGISTRATION mapping & minor detection
  const clubParsed = parseClubMessage(
    "Applicant Status: school\nPurpose / Notes: Interested in line follower robots"
  );
  assert.strictEqual(clubParsed.applicantStatus, "school");
  assert.strictEqual(
    detectMinorStatus({ yearOrStandard: "4th Standard", message: "" }),
    true
  );
  const clubMapped = extractMappedSubmissionData(
    {
      id: "sub3",
      submissionNo: "TTRC-CLUB-2026-0009",
      type: "CLUB_REGISTRATION",
      payloadHash: "h3",
      name: "Aarav",
      mobile: "9876500001",
      mobileNormalized: "+919876500001",
      email: "aarav@example.com",
      city: "Coimbatore",
      payload: {
        name: "Aarav",
        mobile: "9876500001",
        email: "aarav@example.com",
        institution: "National Model School",
        year: "4th Standard",
        interests: ["Robotics", "Arduino"],
        message: "Applicant Status: school | Purpose: Learn robotics",
      },
    },
    DEFAULT_INTERNSHIP_PROGRAMS
  );
  assert.strictEqual(clubMapped.kind, "CLUB_REGISTRATION");
  assert.strictEqual(clubMapped.personData.isMinor, true);
  assert.strictEqual(clubMapped.clubMembership.category, "SCHOOL_STUDENT");
  console.log("PASS: CLUB_REGISTRATION mapping & minor flag detection verified");

  // 7. Route guard coverage across ALL Phase 1 + Phase 2 routes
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

  console.log("\nAll Phase 2 unit tests passed.");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Phase 2 test failure:", err);
  process.exit(1);
});
