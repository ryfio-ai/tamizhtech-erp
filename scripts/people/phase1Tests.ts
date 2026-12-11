import assert from "assert";
import fs from "fs";
import path from "path";
import {
  PEOPLE_ACTIONS,
  isPeopleModuleEnabled,
} from "../../lib/people/config";
import { canPeople, requirePeopleAccess } from "../../lib/people/auth";
import {
  decryptSensitiveBuffer,
  decryptSensitiveText,
  encryptSensitiveBuffer,
  encryptSensitiveText,
  maskAadhaar,
  maskBankAccount,
} from "../../lib/people/crypto";
import {
  computeFieldChanges,
  computeProfileCompleteness,
  personInputSchema,
  publicCourseFormSchema,
} from "../../lib/people/validation";
import {
  MAX_PEOPLE_UPLOAD_BYTES,
  validatePeopleUploadFile,
} from "../../lib/people/storage";
import { isHoneypotTriggered } from "../../lib/people/publicSecurity";

function walkRoutes(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRoutes(full));
    } else if (entry.name === "route.ts") {
      results.push(full);
    }
  }
  return results;
}

async function runTests() {
  console.log("Running People & Learning Phase 1 tests...\n");

  // 1. Access helper: SUPER_ADMIN only
  const roles = [
    "SUPER_ADMIN",
    "ADMIN",
    "MANAGER",
    "SALES",
    "FINANCE",
    "ENGINEERING",
    "OPERATIONS",
    "VIEWER",
  ];
  for (const action of Object.values(PEOPLE_ACTIONS)) {
    assert.strictEqual(
      canPeople({ id: "u1", role: "SUPER_ADMIN" }, action),
      true,
      `SUPER_ADMIN must be allowed for ${action}`
    );
    for (const role of roles.filter((r) => r !== "SUPER_ADMIN")) {
      assert.strictEqual(
        canPeople({ id: "u2", role }, action),
        false,
        `${role} must be denied for ${action}`
      );
    }
    assert.strictEqual(canPeople(null, action), false);
    assert.strictEqual(canPeople(undefined, action), false);
  }
  console.log("PASS: canPeople() restricts all actions strictly to SUPER_ADMIN");

  // 2. Feature flag enforcement
  const prevFlag = process.env.PEOPLE_MODULE_ENABLED;
  process.env.PEOPLE_MODULE_ENABLED = "false";
  assert.strictEqual(isPeopleModuleEnabled(), false);
  const disabledRes = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  assert.strictEqual(disabledRes.success, false);
  if (!disabledRes.success) {
    assert.strictEqual(disabledRes.response.status, 404);
  }
  process.env.PEOPLE_MODULE_ENABLED = "true";
  assert.strictEqual(isPeopleModuleEnabled(), true);
  if (prevFlag === undefined) delete process.env.PEOPLE_MODULE_ENABLED;
  else process.env.PEOPLE_MODULE_ENABLED = prevFlag;
  console.log("PASS: Feature flag PEOPLE_MODULE_ENABLED enforced");

  // 3. Route guard coverage for every non-public / non-cron /api/v2/people/* route
  const apiRoot = path.join(process.cwd(), "app", "api", "v2", "people");
  const routeFiles = walkRoutes(apiRoot);
  assert(routeFiles.length >= 10, "Expected Phase 1 API routes to exist");
  for (const filePath of routeFiles) {
    const normalized = filePath.replace(/\\/g, "/");
    if (normalized.includes("/public/") || normalized.includes("/cron/")) {
      continue;
    }
    const src = fs.readFileSync(filePath, "utf8");
    const exportedMethods = Array.from(
      src.matchAll(/export\s+async\s+function\s+(GET|POST|PATCH|PUT|DELETE)\b/g)
    ).map((m) => m[1]);
    assert(
      exportedMethods.length > 0,
      `No HTTP handlers found in ${normalized}`
    );
    const guardCalls = (src.match(/requirePeopleAccess\s*\(/g) || []).length;
    assert(
      guardCalls >= exportedMethods.length,
      `Route ${normalized} has ${exportedMethods.length} handlers (${exportedMethods.join(
        ", "
      )}) but only ${guardCalls} requirePeopleAccess() calls`
    );
  }
  console.log(
    `PASS: Verified requirePeopleAccess() guard on all ${routeFiles.length} /api/v2/people/* route files`
  );

  // 4. App-level encryption & Aadhaar masking
  process.env.PEOPLE_ENCRYPTION_KEY = "unit-test-encryption-key-material";
  const rawPan = "ABCDE1234F";
  const encPan = encryptSensitiveText(rawPan);
  assert(encPan && encPan.startsWith("enc:v2:") && !encPan.includes(rawPan));
  assert.strictEqual(decryptSensitiveText(encPan), rawPan);

  const rawAcct = "50200012345678";
  const encAcct = encryptSensitiveText(rawAcct);
  assert(encAcct && !encAcct.includes("12345678"));
  assert.strictEqual(decryptSensitiveText(encAcct), rawAcct);
  assert.strictEqual(maskBankAccount(rawAcct), "XXXXXXXXXX5678");

  const buf = Buffer.from("Confidential Resume PDF Bytes");
  const { encrypted: encBuf, keyVersion } = encryptSensitiveBuffer(buf);
  assert(keyVersion.length > 0);
  assert(!encBuf.toString("utf8").includes("Confidential"));
  assert.deepStrictEqual(decryptSensitiveBuffer(encBuf), buf);

  const aadhaar = maskAadhaar("1234 5678 9012");
  assert.strictEqual(aadhaar.masked, "XXXX-XXXX-9012");
  assert.strictEqual(aadhaar.last4, "9012");
  assert.throws(() => maskAadhaar("12345"), /12 digits/);
  console.log("PASS: App-level encryption (PAN/bank/files) and Aadhaar masking verified");

  // 5. Upload validation & honeypot
  validatePeopleUploadFile("resume.pdf", "application/pdf", 1024);
  validatePeopleUploadFile(
    "cv.docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    2048
  );
  validatePeopleUploadFile("photo.jpg", "image/jpeg", 4096);
  validatePeopleUploadFile("id.png", "image/png", 4096);
  assert.throws(
    () => validatePeopleUploadFile("big.pdf", "application/pdf", MAX_PEOPLE_UPLOAD_BYTES + 1),
    /5 MB/
  );
  assert.throws(
    () => validatePeopleUploadFile("script.js", "application/javascript", 100),
    /Invalid file extension/
  );
  assert.strictEqual(isHoneypotTriggered({ website_hp: "http://spam.example" }), true);
  assert.strictEqual(isHoneypotTriggered({ website_hp: "" }), false);
  console.log("PASS: Public upload size/type rules and honeypot verified");

  // 6. Schema, completeness & change diff
  const parsedPerson = personInputSchema.parse({
    name: "Priya R",
    mobile: "9876543210",
    types: ["STUDENT"],
    source: "ADMIN_MANUAL",
    institution: "PSG Tech",
  });
  assert.strictEqual(parsedPerson.name, "Priya R");

  const completeness = computeProfileCompleteness({
    name: "Priya R",
    mobileNormalized: "+919876543210",
    types: ["STUDENT"],
    institution: "PSG Tech",
    consentStatus: "PENDING",
  });
  assert(completeness.score < 100);
  assert(completeness.missingFields.includes("DPDP Consent"));
  assert(completeness.missingFields.includes("Graduation Year"));

  const changes = computeFieldChanges(
    { name: "Priya", city: "Salem", panEncrypted: "enc:v1:a" },
    { name: "Priya R", city: "Coimbatore", panEncrypted: "enc:v1:b" },
    ["name", "city", "panEncrypted"]
  );
  assert.strictEqual(changes.length, 3);
  assert.strictEqual(changes[2].newValue, "[REDACTED]");

  assert.throws(() =>
    publicCourseFormSchema.parse({
      formType: "COURSE_ENQUIRY",
      name: "Karthik",
      mobile: "9876543210",
      courseInterest: "ROS2",
      dpdpConsent: false,
    })
  );
  console.log("PASS: Validation schemas, completeness score, and change history diff verified");

  console.log("\nAll Phase 1 unit tests passed.");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Phase 1 test failure:", err);
  process.exit(1);
});
