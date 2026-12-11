import assert from "assert";
import { validateAndParseSubmission } from "../lib/validations/submissions";

function runSchemaCompatibilityTests() {
  // 1. Legacy CAREER payload (without new optional fields)
  const legacyCareer = validateAndParseSubmission("CAREER", {
    name: "Anand Kumar",
    mobile: "+91 9876543210",
    email: "anand@example.com",
    position: "PCB Design Development Intern (6-Month Unpaid)",
    qualification: "ECE",
    experience: "Class of 2026",
    location: "PSG College of Technology",
    coverMessage: "Built line follower robot",
    attachmentMetadata: null,
  }) as any;
  assert.strictEqual(legacyCareer.name, "Anand Kumar");
  assert.strictEqual(legacyCareer.dob, undefined);
  assert.strictEqual(legacyCareer.consent, undefined);

  // 2. Legacy CLUB_REGISTRATION payload (without new optional fields)
  const legacyClub = validateAndParseSubmission("CLUB_REGISTRATION", {
    name: "Praveen Kumar",
    mobile: "+91 9123456780",
    email: "praveen@example.com",
    institution: "PSG College of Technology",
    department: "Robotics and Automation",
    year: "3rd Year",
    city: "Coimbatore",
    interests: ["Combat Robotics"],
    message: "Applicant Status: college | Purpose / Notes: Combat bots",
  }) as any;
  assert.strictEqual(legacyClub.institution, "PSG College of Technology");
  assert.strictEqual(legacyClub.dob, undefined);
  assert.strictEqual(legacyClub.guardian, undefined);

  // 3. New CAREER payload preserves explicit optional fields and strips unknown junk
  const newCareer = validateAndParseSubmission("CAREER", {
    name: "Priya Darshini",
    mobile: "+91 9876543211",
    email: "priya@example.com",
    position: "Embedded Systems & Firmware Engineer (STM32 / ESP32)",
    dob: "2004-05-14",
    isMinor: false,
    resumeLink: "https://drive.google.com/file/d/example/view",
    consent: {
      accepted: true,
      version: "2026-12-v1",
      acceptedAt: "2026-12-11T09:00:00.000Z",
      marketingOptIn: true,
      language: "en+ta",
    },
    unknownJunkField: "should_be_stripped",
  }) as any;
  assert.strictEqual(newCareer.dob, "2004-05-14");
  assert.strictEqual(newCareer.isMinor, false);
  assert.strictEqual(newCareer.resumeLink, "https://drive.google.com/file/d/example/view");
  assert.strictEqual(newCareer.consent.version, "2026-12-v1");
  assert.strictEqual(newCareer.consent.language, "en+ta");
  assert.strictEqual(newCareer.unknownJunkField, undefined);

  // 4. New minor CLUB_REGISTRATION payload preserves guardian + dob + consent and strips unknown junk
  const newMinorClub = validateAndParseSubmission("CLUB_REGISTRATION", {
    name: "Karthik Subramanian",
    mobile: "+91 9876543212",
    email: "karthik@example.com",
    institution: "KV School",
    year: "10th Standard",
    city: "Coimbatore",
    dob: "2011-08-20",
    isMinor: true,
    guardian: {
      name: "Subramanian R",
      relation: "Father",
      mobile: "+91 9876500001",
      email: "subramanian@example.com",
      consentAccepted: true,
      acceptedAt: "2026-12-11T09:05:00.000Z",
    },
    consent: {
      accepted: true,
      version: "2026-12-v1",
      acceptedAt: "2026-12-11T09:05:00.000Z",
      marketingOptIn: false,
      language: "en+ta",
    },
    unexpectedField: 123,
  }) as any;
  assert.strictEqual(newMinorClub.dob, "2011-08-20");
  assert.strictEqual(newMinorClub.isMinor, true);
  assert.strictEqual(newMinorClub.guardian.name, "Subramanian R");
  assert.strictEqual(newMinorClub.guardian.consentAccepted, true);
  assert.strictEqual(newMinorClub.consent.marketingOptIn, false);
  assert.strictEqual(newMinorClub.unexpectedField, undefined);

  // 5. Reject invalid resumeLink (non-https) & invalid consent
  assert.throws(() =>
    validateAndParseSubmission("CAREER", {
      name: "Test User",
      mobile: "+91 9876543210",
      email: "test@example.com",
      position: "Intern",
      resumeLink: "chrome-extension://abcdef/resume.pdf",
    })
  );
  assert.throws(() =>
    validateAndParseSubmission("CLUB_REGISTRATION", {
      name: "Test User",
      mobile: "+91 9876543210",
      email: "test@example.com",
      institution: "Test School",
      consent: {
        accepted: false,
        version: "2026-12-v1",
        acceptedAt: "2026-12-11T09:05:00.000Z",
        marketingOptIn: false,
        language: "en+ta",
      },
    })
  );

  console.log("ALL ERP SUBMISSION SCHEMA COMPATIBILITY TESTS PASSED!");
}

runSchemaCompatibilityTests();
