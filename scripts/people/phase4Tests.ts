import "./loadEnv";
import assert from "assert";
import fs from "fs";
import path from "path";
import {
  checkMinorApprovalEligibility,
  groupClubMembershipsByPerson,
  TRC_STATUSES,
  TRC_CATEGORIES,
} from "../../lib/people/clubService";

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
  console.log("Running People & Learning Phase 4 tests...\n");

  // 1. Constants check
  assert(TRC_STATUSES.includes("PENDING_APPROVAL"));
  assert(TRC_STATUSES.includes("ACTIVE"));
  assert(TRC_CATEGORIES.includes("SCHOOL_STUDENT"));
  assert(TRC_CATEGORIES.includes("COLLEGE_STUDENT"));
  console.log("[PASS] Club statuses & categories defined");

  // 2. Minor guardian approval lock (both explicit flag and DOB < 18)
  const missingGuardian = checkMinorApprovalEligibility({
    isMinor: true,
    yearOrStandard: "4th Standard",
    guardian: null,
  });
  assert.strictEqual(missingGuardian.allowed, false);
  assert.strictEqual(missingGuardian.isMinor, true);

  const missingConsent = checkMinorApprovalEligibility({
    isMinor: true,
    guardian: {
      name: "Magesh",
      phone: "+919876543210",
      consentGiven: false,
    },
  });
  assert.strictEqual(missingConsent.allowed, false);

  const minorUnder18ByDob = checkMinorApprovalEligibility({
    isMinor: false,
    dob: "2012-05-10",
    guardian: { name: "Parent", phone: "+919876543210", consentGiven: false },
  });
  assert.strictEqual(minorUnder18ByDob.isMinor, true);
  assert.strictEqual(minorUnder18ByDob.allowed, false);

  const minorApproved = checkMinorApprovalEligibility({
    isMinor: true,
    guardian: {
      name: "Magesh",
      phone: "+919876543210",
      consentGiven: true,
    },
  });
  assert.strictEqual(minorApproved.isMinor, true);
  assert.strictEqual(minorApproved.allowed, true);

  const adult = checkMinorApprovalEligibility({
    isMinor: false,
    dob: "2002-04-15",
  });
  assert.strictEqual(adult.isMinor, false);
  assert.strictEqual(adult.allowed, true);
  console.log("[PASS] Minor & guardian consent eligibility enforcement");

  // 3. Grouping repeat club registrations per person (e.g., Shivaprasad x2)
  const personMap = new Map<string, Record<string, any>>([
    [
      "p_shiva",
      {
        id: "p_shiva",
        personNo: "TT-P-0005",
        name: "Shivaprasad B N",
        isMinor: false,
      },
    ],
    [
      "p_ved",
      {
        id: "p_ved",
        personNo: "TT-P-0006",
        name: "Ved Avyan M",
        isMinor: true,
        yearOrStandard: "4th Standard",
        guardian: null,
      },
    ],
  ]);

  const docs = [
    {
      _id: "c_1",
      personId: "p_shiva",
      personNo: "TT-P-0005",
      submissionNo: "TTRC-CLUB-2026-0009",
      category: "COLLEGE_STUDENT",
      status: "PENDING_APPROVAL",
      interests: ["ROS2", "Drones"],
      source: "WEBSITE_CLUB",
      createdAt: new Date("2026-10-02T10:00:00Z"),
    },
    {
      _id: "c_2",
      personId: "p_shiva",
      personNo: "TT-P-0005",
      submissionNo: "TTRC-CLUB-2026-0002",
      category: "COLLEGE_STUDENT",
      status: "PENDING_APPROVAL",
      interests: ["Embedded", "ROS2"],
      source: "WEBSITE_CLUB",
      createdAt: new Date("2026-10-01T10:00:00Z"),
    },
    {
      _id: "c_3",
      personId: "p_ved",
      personNo: "TT-P-0006",
      submissionNo: "TTRC-CLUB-2026-0008",
      category: "SCHOOL_STUDENT",
      status: "PENDING_APPROVAL",
      interests: ["Robotics"],
      isMinor: true,
      source: "WEBSITE_CLUB",
      createdAt: new Date("2026-10-03T10:00:00Z"),
    },
  ];

  const grouped = await groupClubMembershipsByPerson(docs, personMap);
  assert.strictEqual(grouped.length, 2, "3 registrations across 2 people should group into 2 entries");
  const shivaEntry = grouped.find((g) => g.personId === "p_shiva");
  assert(shivaEntry);
  assert.strictEqual(shivaEntry.registrationCount, 2);
  assert.strictEqual(shivaEntry.submissionNos.length, 2);
  assert(shivaEntry.submissionNos.includes("TTRC-CLUB-2026-0002"));
  assert(shivaEntry.submissionNos.includes("TTRC-CLUB-2026-0009"));
  assert.strictEqual(shivaEntry.membershipNo, null);

  const vedEntry = grouped.find((g) => g.personId === "p_ved");
  assert(vedEntry);
  assert.strictEqual(vedEntry.isMinor, true);
  assert.strictEqual(vedEntry.approvalAllowed, false);
  console.log("[PASS] Repeat club registrations grouped per person & minor lock flagged");

  // 4. Verify TRC Member ID sequence is only allocated on approval / active
  const clubServiceSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/people/clubService.ts"),
    "utf-8"
  );
  const rejectBlockMatch = clubServiceSrc.match(
    /if\s*\(input\.action === "REJECT"\)[\s\S]*?return \{ status: "REJECTED", membershipNo: null \};/
  );
  assert(rejectBlockMatch, "REJECT block should exist");
  assert(
    !rejectBlockMatch[0].includes("allocatePeopleSequence"),
    "REJECT must never allocate a TRC member ID"
  );
  console.log("[PASS] TRC Member ID sequence only allocated on approval");

  // 5. Verify all non-public/non-cron /api/v2/people/* routes call requirePeopleAccess
  const routesRoot = path.join(process.cwd(), "app/api/v2/people");
  const allRoutes = walkRoutes(routesRoot);
  const clubRoutes = allRoutes.filter((r) =>
    r.includes(`${path.sep}club${path.sep}`)
  );
  assert(clubRoutes.length >= 8, `Expected >= 8 club routes, found ${clubRoutes.length}`);

  for (const routeFile of allRoutes) {
    const normalized = routeFile.replace(/\\/g, "/");
    if (normalized.includes("/public/") || normalized.includes("/cron/")) continue;
    const src = fs.readFileSync(routeFile, "utf-8");
    assert(
      src.includes("requirePeopleAccess("),
      `Missing requirePeopleAccess guard in ${normalized}`
    );
  }
  console.log(
    `[PASS] requirePeopleAccess guard verified across all ${allRoutes.length} routes (${clubRoutes.length} club routes)`
  );

  // 6. Verify club UI page disables approve button when !m.approvalAllowed
  const clubUiSrc = fs.readFileSync(
    path.join(process.cwd(), "app/people/club/page.tsx"),
    "utf-8"
  );
  assert(clubUiSrc.includes("disabled={!m.approvalAllowed"));
  console.log("[PASS] Club UI enforces minor guardian approval disable state");

  console.log("\nAll Phase 4 assertions PASSED.");
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("Phase 4 test failure:", err);
    process.exit(1);
  });
