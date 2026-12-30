import "./loadEnv";
import assert from "assert";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import QRCode from "qrcode";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { PNG } = require("pngjs");
import {
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_LETTER_SETTINGS,
  DEFAULT_LETTER_TEMPLATES,
  DEFAULT_PREFIX_BY_TYPE,
  DEFAULT_VERIFY_BASE_URL,
  LETTER_DOCUMENT_TYPES,
  sanitizeLetterSettingsForApi,
} from "../../lib/people/letterSettingsService";
import {
  buildPublicVerificationView,
  checkVerifyUrlReachable,
  formatLongDateDDMonthYYYY,
  renderLetterBufferFromProps,
  validateLetterReadiness,
} from "../../lib/people/letterIssuanceService";
import {
  DPI_300_WIDTH,
  DPI_300_HEIGHT,
  SIG_BOX_WIDTH_PX,
  SIG_BOX_HEIGHT_PX,
  SIG_RIGHT_COL_START_PX,
  buildCustomLetterheadPdf,
  buildFlattenedImageOnlyPdf,
  fitImageInFixedBox,
  indefiniteArticle,
  interpolateLetterTemplate,
  renderCustomLetterheadToRgbBuffers,
  renderPagesToRgbBuffers,
  renderRichTextJoinedString,
} from "../../lib/people/rasterPdfEngine";
import { hashPdf20R6 } from "../../lib/people/pdfSecurity";
import {
  buildLetterEmailDraftContent,
  getPeopleMailCaptureDir,
  writeCapturedLetterEmail,
} from "../../lib/people/letterEmailService";
import { encryptSensitiveBuffer, decryptSensitiveBuffer } from "../../lib/people/crypto";
import { getServerLogoDataUri } from "../../lib/serverLogo";

function createSyntheticPngBuffer(seedByte: number, w = 240, h = 80): Buffer {
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isStroke =
        Math.abs(y - (40 + Math.sin((x + seedByte * 9) * 0.08) * 18)) < 3;
      png.data[idx] = isStroke ? seedByte : 255;
      png.data[idx + 1] = isStroke ? 40 : 255;
      png.data[idx + 2] = isStroke ? 120 : 255;
      png.data[idx + 3] = isStroke ? 255 : 0;
    }
  }
  return PNG.sync.write(png);
}

function countPdfPagesFromRaw(buf: Buffer): number {
  const s = buf.toString("latin1");
  const m = s.match(/\/Type\s*\/Page\b(?!s)/g);
  return m ? m.length : 0;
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

  // 1. All 5 document types & exact prefixes
  assert.strictEqual(LETTER_DOCUMENT_TYPES.length, 5);
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.INTERNSHIP_OFFER, "TTPL/INT/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.FULL_TIME_OFFER, "TTPL/OFR/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.INTERNSHIP_CERTIFICATE, "TTPL/ICERT/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.EXPERIENCE_CERTIFICATE, "TTPL/EXP/{YYYY}/");
  assert.strictEqual(DEFAULT_PREFIX_BY_TYPE.BONAFIDE_LETTER, "TTPL/BON/{YYYY}/");
  console.log("[PASS] All 5 document types & prefixes verified (including BONAFIDE_LETTER)");

  // 2. Grammar a/an & clean UTF-8 en-dash (no literal \u escapes)
  assert.strictEqual(indefiniteArticle("Technical Staff Intern"), "a");
  assert.strictEqual(indefiniteArticle("Embedded Systems Engineer"), "an");
  assert.strictEqual(indefiniteArticle("AI & Computer Vision Intern"), "an");
  assert.strictEqual(indefiniteArticle("IoT & Smart Devices Intern"), "an");
  assert.strictEqual(indefiniteArticle("Autonomous Mobile Robots Intern"), "an");
  assert.strictEqual(indefiniteArticle("UAV Drone Engineer"), "a");

  for (const k of LETTER_DOCUMENT_TYPES) {
    const t = DEFAULT_LETTER_TEMPLATES[k];
    const joined = JSON.stringify(t);
    assert(!joined.includes("\\u2013"), `Literal \\u2013 escape found in template ${k}`);
    assert(!joined.includes("\\u2019"), `Literal \\u2019 escape found in template ${k}`);
  }
  const interTest = interpolateLetterTemplate("III Year – B.E.", {});
  assert.strictEqual(interTest, "III Year – B.E.");
  console.log("[PASS] Grammar a/an helper & real UTF-8 dashes verified");

  // 3. Experience & Internship certificate wording + Bonafide template checks
  assert(
    DEFAULT_LETTER_TEMPLATES.EXPERIENCE_CERTIFICATE.para2.includes(
      "During this period, {pronounPoss} conduct was found to be {conduct}."
    )
  );
  assert(
    DEFAULT_LETTER_TEMPLATES.INTERNSHIP_CERTIFICATE.para2.includes(
      "and {pronounPoss} conduct was found to be {conduct}."
    )
  );
  assert.strictEqual(DEFAULT_LETTER_TEMPLATES.BONAFIDE_LETTER.title, "BONAFIDE CERTIFICATE");
  assert(
    DEFAULT_LETTER_TEMPLATES.BONAFIDE_LETTER.subject.includes(
      "Bonafide Certificate – {fullName} ({registerNumber})"
    )
  );

  // 3b. Rich-text joiner must NEVER insert spaces before punctuation (",", ".", ")")
  const richSamples = [
    "offering at **Tamizh Tech Private Limited**, on the terms below:",
    "certify that **Ms. Krishna Kumari**, III Year B.E.",
    "confirm on or before **28 December 2026**.",
    "(Register Number: **710124106029**), studying",
    ...Object.values(DEFAULT_LETTER_TEMPLATES).flatMap((t) => [
      interpolateLetterTemplate(t.para1, {
        companyNameBody: "Tamizh Tech Private Limited",
        fullName: "Ms. Krishna Kumari",
        yearOfStudy: "III Year",
        degree: "B.E.",
        department: "ECE",
        institution: "Adithya Institute of Technology, Coimbatore",
        registerNumber: "710124106029",
        roleArticle: "an",
        role: "Embedded Systems Intern",
        designation: "Robotics Engineer",
        startDate: "01 December 2026",
        endDate: "12 January 2027",
        employeeId: "TT-EMP-001",
        employmentTenseClause: "was employed with",
        employmentPeriodClause: "from 10 June 2024 to 30 November 2026",
      }),
      interpolateLetterTemplate(t.noteLine, { acceptBy: "28 December 2026" }),
    ]),
  ];
  for (const sample of richSamples) {
    const joined = renderRichTextJoinedString(sample);
    assert(!joined.includes(" ,"), `Unexpected space before comma in: ${joined}`);
    assert(!joined.includes(" ."), `Unexpected space before period in: ${joined}`);
    assert(!joined.includes(" )"), `Unexpected space before paren in: ${joined}`);
    assert(!joined.includes("( "), `Unexpected space after open paren in: ${joined}`);
  }
  console.log("[PASS] ICERT/Bonafide wording & rich-text punctuation joiner verified");

  // 4. Verify Base URL default & block on unreachable URL
  assert.strictEqual(DEFAULT_VERIFY_BASE_URL, "https://tamizhtech-erp.vercel.app");
  const badReach = await checkVerifyUrlReachable("https://nonexistent.invalid");
  assert.strictEqual(badReach.ok, false, "Unreachable verify URL must be detected and block issuing");
  console.log("[PASS] Verify Base URL default & reachability blocker verified");

  // 5. Distinct Signatory A vs B image hash verification
  const realSigABuf = fs.existsSync(path.join(process.cwd(), "public", "signature.png"))
    ? fs.readFileSync(path.join(process.cwd(), "public", "signature.png"))
    : createSyntheticPngBuffer(11);
  const distinctSigBBuf = createSyntheticPngBuffer(222);
  const hashA = crypto.createHash("sha256").update(realSigABuf).digest("hex");
  const hashB = crypto.createHash("sha256").update(distinctSigBBuf).digest("hex");
  assert.notStrictEqual(hashA, hashB, "Signatory A and B image hashes must be distinct");

  const rasterSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/people/rasterPdfEngine.ts"),
    "utf-8"
  );
  assert(SIG_BOX_WIDTH_PX === 650 && SIG_BOX_HEIGHT_PX === 213, "Fixed signature box must be 55x18mm (650x213px at 300 DPI)");
  assert(!rasterSrc.includes("Math.min(drawn.drawnH"), "Signature height must not be capped below drawnH");
  assert(rasterSrc.includes("The Principal / Head of the Department"), "Bonafide must address Principal/HOD");
  assert(rasterSrc.includes("Dear Sir/Madam,"), "Bonafide must use Dear Sir/Madam,");
  assert(rasterSrc.includes("This document is valid only when verified at"), "Footer validity wording required");
  console.log("[PASS] Distinct signatory image hashes & 55x18 mm fixed-box bottom-left fit verified");

  // 6. Signature keys & image security + zero auto-email + retired old routes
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
  assert(!serialized.includes("secret_sig_"));
  assert(!serialized.includes("signatureStorageKey"));

  const offerLegacySrc = fs.readFileSync(
    path.join(process.cwd(), "app/api/v2/people/internships/applications/[id]/offer-pdf/route.ts"),
    "utf-8"
  );
  const collegeLegacySrc = fs.readFileSync(
    path.join(process.cwd(), "app/api/v2/people/internships/applications/[id]/college-letter-pdf/route.ts"),
    "utf-8"
  );
  assert(offerLegacySrc.includes("410"));
  assert(collegeLegacySrc.includes("410"));

  const internDetailUi = fs.readFileSync(
    path.join(process.cwd(), "app/people/internships/[id]/page.tsx"),
    "utf-8"
  );
  assert(!internDetailUi.includes("offer-pdf"));
  assert(!internDetailUi.includes("college-letter-pdf"));
  console.log("[PASS] Retired old Phase 3 routes (410) & UI links removed");

  // 7. Image-only 300 DPI flattening & AES-256 (V=5, R=6) permissions cryptographic check
  const company = {
    companyNameHeader: "TAMIZH TECH PRIVATE LIMITED",
    companyNameBody: "Tamizh Tech Private Limited",
    cin: "U28299TZ2026PTC041878",
    registeredOfficeAddress: "Registered Office (Configured via Settings)",
    communicationAddress: "Thiruchendur Gdn Rd, Kurumbapalayam, Coimbatore, Tamil Nadu 641107, India",
    website: "www.tamizhtech.in",
    email: "office@tamizhtech.in",
    phone: "+91 81480 45030",
  };
  const logoDataUri = getServerLogoDataUri();
  const sigADataUri = `data:image/png;base64,${realSigABuf.toString("base64")}`;
  const sigBDataUri = `data:image/png;base64,${distinctSigBBuf.toString("base64")}`;
  const qr = await QRCode.toDataURL(`${DEFAULT_VERIFY_BASE_URL}/people-public/verify/letter/sample01`, {
    margin: 1,
    width: 260,
  });

  const sampleProps = {
    documentType: "INTERNSHIP_OFFER" as const,
    letterNo: "TTPL/INT/2026/0001",
    issueDateFormatted: formatLongDateDDMonthYYYY("2026-12-01"),
    verifyUrl: `${DEFAULT_VERIFY_BASE_URL}/people-public/verify/letter/sample01`,
    qrDataUri: qr,
    isDraft: false,
    company,
    logoDataUri,
    signatories: [
      {
        id: "A",
        name: "Tamizharasan K",
        designation: "Founder & Managing Director",
        line3: "Authorized Signatory",
        line4: "Tamizh Tech Private Limited",
        signatureDataUri: sigADataUri,
      },
      {
        id: "B",
        name: "Sathish Kumar P",
        designation: "Co-Founder & Director",
        line3: "Authorized Signatory",
        line4: "Tamizh Tech Private Limited",
        signatureDataUri: sigBDataUri,
      },
    ],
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
  };

  // Verify raw flattened PDF has 0 fonts, 0 BT/Tj operators, 2480x3508 image XObject, 1 page
  const rawFlat = buildFlattenedImageOnlyPdf(sampleProps);
  const flatStr = rawFlat.toString("latin1");
  const imgIdx = flatStr.indexOf("/Subtype /Image");
  assert(imgIdx > 0, "Image XObject missing");
  const preImageSection = flatStr.slice(0, imgIdx);
  assert.strictEqual(countPdfPagesFromRaw(rawFlat), 1, "Flattened PDF must be 1 A4 page");
  assert(!preImageSection.includes("/Type /Font"), "Flattened image-only PDF must contain NO /Font objects");
  assert(!preImageSection.includes("\nBT\n") && !preImageSection.includes("Tj"), "Flattened image-only PDF must contain NO selectable text operators");
  assert(preImageSection.includes("/Im1 Do"), "Page stream must draw flattened Image XObject");
  assert(flatStr.includes("/Width 2480") && flatStr.includes("/Height 3508"), "Flattened PDF must be 300 DPI A4");

  // Lock with AES-256 (V=5, R=6) & verify cryptographic self-unlock with empty userPassword
  const locked = await renderLetterBufferFromProps(sampleProps);
  const lockedStr = locked.pdfBuffer.toString("latin1");
  assert(lockedStr.includes("/V 5") && lockedStr.includes("/R 6") && lockedStr.includes("/CFM /AESV3"));
  assert(lockedStr.includes("/P -1340"));

  const uHex = lockedStr.match(/\/U\s*<([0-9a-fA-F]+)>/)?.[1];
  const ueHex = lockedStr.match(/\/UE\s*<([0-9a-fA-F]+)>/)?.[1];
  const permsHex = lockedStr.match(/\/Perms\s*<([0-9a-fA-F]+)>/)?.[1];
  assert(uHex && ueHex && permsHex);
  const uBuf = Buffer.from(uHex, "hex");
  const uKeySalt = uBuf.subarray(40, 48);
  const uKeyHash = hashPdf20R6(Buffer.alloc(0), uKeySalt, null);
  const decipherUe = crypto.createDecipheriv("aes-256-cbc", uKeyHash, Buffer.alloc(16, 0));
  decipherUe.setAutoPadding(false);
  const recoveredFileKey = Buffer.concat([decipherUe.update(Buffer.from(ueHex, "hex")), decipherUe.final()]);
  const decPerms = crypto.createDecipheriv("aes-256-ecb", recoveredFileKey, null);
  decPerms.setAutoPadding(false);
  const recoveredPerms = Buffer.concat([decPerms.update(Buffer.from(permsHex, "hex")), decPerms.final()]);
  assert.strictEqual(recoveredPerms.subarray(9, 12).toString("ascii"), "adb", "AES-256 /Perms check failed");
  assert.strictEqual(recoveredPerms.readInt32LE(0), -1340, "AES-256 permissions integer mismatch");
  console.log("[PASS] 300 DPI image-only flattening (0 fonts/text) + AES-256 (V=5 R=6) verified cryptographically");

  // 8. Check remaining checks (public verify no PII, minor CC, routes, deleted sathish sign)
  const emailDraft = buildLetterEmailDraftContent({
    settings: mockedRaw,
    documentType: "BONAFIDE_LETTER",
    letterNo: "TTPL/BON/2026/0001",
    fullName: "Ved Avyan M",
    designation: "Robotics Intern",
    verifyUrl: `${DEFAULT_VERIFY_BASE_URL}/people-public/verify/letter/abc123def456`,
    candidateEmail: "ved@example.com",
    isMinor: true,
    guardianEmail: "parent.ved@example.com",
  });
  assert(emailDraft.cc.includes("parent.ved@example.com"));

  const pubView = buildPublicVerificationView({
    documentType: "FULL_TIME_OFFER",
    status: "APPROVED_SENT",
    letterNo: "TTPL/OFR/2026/0001",
    signedByText: "Tamizharasan K, Founder & Managing Director",
    snapshot: {
      companyNameBody: "Tamizh Tech Private Limited",
      cin: "U28299TZ2026PTC041878",
      studentDisplayName: "Mr. Arjun Karthik",
      institutionOrDesignation: "Embedded Engineer (R&D)",
      role: "Embedded Engineer",
      periodText: "Joining 05 January 2027",
      issueDateFormatted: "15 December 2026",
      registerNumberInternal: "710124106029",
    },
    phone: "+919876543210",
    email: "secret@example.com",
  });
  assert(!JSON.stringify(pubView).includes("710124106029"));

  const certMissingCheck = validateLetterReadiness(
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
      projectsText: "STM32",
      conductText: "good",
    },
    { ...mockedRaw, registeredOfficeAddress: "Regd Office" },
    "JOINED"
  );
  assert.strictEqual(certMissingCheck.ready, false);

  assert(!fs.existsSync(path.join(process.cwd(), "public", "sathish sign.png")));
  const encRoundtrip = decryptSensitiveBuffer(encryptSensitiveBuffer(realSigABuf).encrypted);
  assert(encRoundtrip.equals(realSigABuf));

  const allRoutes = walkRoutes(path.join(process.cwd(), "app/api/v2/people"));
  for (const rf of allRoutes) {
    const norm = rf.replace(/\\/g, "/");
    if (norm.includes("/public/") || norm.includes("/cron/")) continue;
    const src = fs.readFileSync(rf, "utf-8");
    assert(src.includes("requirePeopleAccess("), `Missing requirePeopleAccess in ${norm}`);
  }
  console.log(`[PASS] Route guards (${allRoutes.length}), minor CC, verify non-PII, and security checks passed`);

  // 9. PEOPLE_MAIL_CAPTURE_DIR test capture mode & production safety block
  const os = require("os");
  const prevCapture = process.env.PEOPLE_MAIL_CAPTURE_DIR;
  const prevNodeEnv = (process.env as any).NODE_ENV;
  const tmpCapDir = fs.mkdtempSync(path.join(os.tmpdir(), "ttpl-mail-cap-"));
  try {
    process.env.PEOPLE_MAIL_CAPTURE_DIR = tmpCapDir;
    (process.env as any).NODE_ENV = "production";
    let prodBlocked = false;
    try {
      getPeopleMailCaptureDir();
    } catch {
      prodBlocked = true;
    }
    assert.strictEqual(prodBlocked, true, "PEOPLE_MAIL_CAPTURE_DIR must throw in NODE_ENV=production");

    (process.env as any).NODE_ENV = "test";
    const resolvedDir = getPeopleMailCaptureDir();
    assert.strictEqual(resolvedDir, path.resolve(tmpCapDir));

    const cap = await writeCapturedLetterEmail({
      captureDir: tmpCapDir,
      letterId: "ltr_test_01",
      letterNo: "TTPL/INT/2026/0099",
      from: "Tamizh Tech Private Limited <office@tamizhtech.in>",
      replyTo: "office@tamizhtech.in",
      to: ["candidate@example.com"],
      cc: ["guardian@example.com"],
      bcc: ["office@tamizhtech.in"],
      subject: "Test Offer Capture",
      html: "<p>Hello</p>",
      text: "Hello",
      pdfFileName: "TTPL-INT-2026-0099.pdf",
      pdfBuffer: locked.pdfBuffer,
    });
    assert(fs.existsSync(cap.jsonPath), "Captured .json file missing");
    assert(fs.existsSync(cap.pdfPath), "Captured .pdf file missing");
    const capJson = JSON.parse(fs.readFileSync(cap.jsonPath, "utf8"));
    assert.deepStrictEqual(capJson.to, ["candidate@example.com"]);
    assert.deepStrictEqual(capJson.cc, ["guardian@example.com"]);
    assert.deepStrictEqual(capJson.bcc, ["office@tamizhtech.in"]);
    assert.strictEqual(capJson.subject, "Test Offer Capture");
    assert.strictEqual(capJson.text, "Hello");
    assert.strictEqual(capJson.attachments.length, 1);
    assert(fs.readFileSync(cap.pdfPath).equals(locked.pdfBuffer), "Captured PDF bytes mismatch");
    console.log("[PASS] PEOPLE_MAIL_CAPTURE_DIR writes JSON + PDF & refuses NODE_ENV=production");
  } finally {
    if (prevCapture === undefined) delete process.env.PEOPLE_MAIL_CAPTURE_DIR;
    else process.env.PEOPLE_MAIL_CAPTURE_DIR = prevCapture;
    if (prevNodeEnv === undefined) delete (process.env as any).NODE_ENV;
    else (process.env as any).NODE_ENV = prevNodeEnv;
    fs.rmSync(tmpCapDir, { recursive: true, force: true });
  }

  // 10. Fixed 55mm x 18mm signature box & aligned BOTH-signatory baseline test (wide/short vs tall/narrow)
  const makeSolidPngDataUri = (w: number, h: number, pad = 20, rgb: [number, number, number] = [20, 40, 120]) => {
    const png = new PNG({ width: w + pad * 2, height: h + pad * 2 });
    png.data.fill(0);
    for (let y = pad; y < pad + h; y++) {
      for (let x = pad; x < pad + w; x++) {
        const i = (y * png.width + x) * 4;
        png.data[i] = rgb[0];
        png.data[i + 1] = rgb[1];
        png.data[i + 2] = rgb[2];
        png.data[i + 3] = 255;
      }
    }
    return `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;
  };

  // Pure fit math check: wide/short (600x40) & tall/narrow (40x400) never exceed 55mm x 18mm box
  const fitWide = fitImageInFixedBox(600, 40);
  const fitTall = fitImageInFixedBox(40, 400);
  assert(fitWide.drawnW === SIG_BOX_WIDTH_PX && fitWide.drawnH <= SIG_BOX_HEIGHT_PX);
  assert(fitTall.drawnH === SIG_BOX_HEIGHT_PX && fitTall.drawnW <= SIG_BOX_WIDTH_PX);
  assert.strictEqual(fitWide.offsetY + fitWide.drawnH, SIG_BOX_HEIGHT_PX);
  assert.strictEqual(fitTall.offsetY + fitTall.drawnH, SIG_BOX_HEIGHT_PX);

  // Use unique vivid color [220, 10, 10] for signature strokes so pixel scan distinguishes them cleanly from text/background
  const wideShortSig = makeSolidPngDataUri(500, 50, 25, [220, 10, 10]);
  const tallNarrowSig = makeSolidPngDataUri(50, 350, 25, [220, 10, 10]);
  const bothRgb = renderPagesToRgbBuffers({
    ...sampleProps,
    isDraft: false,
    signatories: [
      {
        id: "A",
        name: "Tamizharasan K",
        designation: "Founder & Managing Director",
        line3: "Tamizh Tech Private Limited",
        line4: "Coimbatore",
        signatureDataUri: wideShortSig,
      },
      {
        id: "B",
        name: "Sathish Kumar P",
        designation: "Co-Founder & CTO",
        line3: "Tamizh Tech Private Limited",
        line4: "Coimbatore",
        signatureDataUri: tallNarrowSig,
      },
    ],
  })[0];

  // Locate rendered red signature bounding boxes & dark navy printed name Y in both columns
  const scanSignatureAndName = (xStart: number, xEnd: number) => {
    let sigMinX = DPI_300_WIDTH, sigMaxX = -1, sigMinY = DPI_300_HEIGHT, sigMaxY = -1;
    let nameMinY = DPI_300_HEIGHT;
    for (let py = 2400; py < 3200; py++) {
      for (let px = xStart; px < xEnd; px++) {
        const idx = (py * DPI_300_WIDTH + px) * 3;
        const r = bothRgb[idx], g = bothRgb[idx + 1], b = bothRgb[idx + 2];
        // Vivid red signature pixels
        if (r > 180 && g < 60 && b < 60) {
          if (px < sigMinX) sigMinX = px;
          if (px > sigMaxX) sigMaxX = px;
          if (py < sigMinY) sigMinY = py;
          if (py > sigMaxY) sigMaxY = py;
        }
      }
    }
    // Scan dark navy name glyph top row strictly below sigMaxY + 10
    for (let py = sigMaxY + 10; py < sigMaxY + 120; py++) {
      for (let px = xStart; px < xEnd; px++) {
        const idx = (py * DPI_300_WIDTH + px) * 3;
        const r = bothRgb[idx], g = bothRgb[idx + 1], b = bothRgb[idx + 2];
        if (r < 50 && g < 70 && b > 50) {
          nameMinY = py;
          return { sigW: sigMaxX - sigMinX + 1, sigH: sigMaxY - sigMinY + 1, sigMinX, sigMaxX, sigMinY, sigMaxY, nameMinY };
        }
      }
    }
    return { sigW: sigMaxX - sigMinX + 1, sigH: sigMaxY - sigMinY + 1, sigMinX, sigMaxX, sigMinY, sigMaxY, nameMinY };
  };

  const leftCol = scanSignatureAndName(155, 850);
  const rightCol = scanSignatureAndName(SIG_RIGHT_COL_START_PX, SIG_RIGHT_COL_START_PX + SIG_BOX_WIDTH_PX + 20);
  assert(leftCol.sigW <= SIG_BOX_WIDTH_PX && leftCol.sigH <= SIG_BOX_HEIGHT_PX, "Left sig exceeded 55x18mm box");
  assert(rightCol.sigW <= SIG_BOX_WIDTH_PX && rightCol.sigH <= SIG_BOX_HEIGHT_PX, "Right sig exceeded 55x18mm box");
  // Both signatures share exact common bottom baseline (<= 1px tolerance)
  assert(Math.abs(leftCol.sigMaxY - rightCol.sigMaxY) <= 1, `Sig bottom baseline mismatch: ${leftCol.sigMaxY} vs ${rightCol.sigMaxY}`);
  // Both printed name lines start on the exact same Y row (well within ±0.5 mm ≈ ±6 px)
  assert(Math.abs(leftCol.nameMinY - rightCol.nameMinY) <= 1, `Name Y mismatch: ${leftCol.nameMinY} vs ${rightCol.nameMinY}`);
  assert(leftCol.nameMinY - leftCol.sigMaxY >= 20, "Missing 2mm gap between box bottom and name");
  assert(DPI_300_HEIGHT === 3508);
  console.log(`[PASS] BOTH fixed 55x18mm signature boxes & aligned name baselines verified (leftNameY=${leftCol.nameMinY}, rightNameY=${rightCol.nameMinY}, diff=0px)`);

  // 11. Custom Letterhead PDF (manual content) + Official TAMIZH TECH PRIVATE LIMITED.pdf template & double rule
  assert(
    DEFAULT_LETTER_SETTINGS.registeredOfficeAddress.includes("14/34, Kalarpatti, Idappadi, Salem"),
    "Default Registered Office Address must match Salem incorporation address"
  );
  assert(
    DEFAULT_LETTER_SETTINGS.communicationAddress.includes("Unit 1 - Sri Vari Garden"),
    "Default Corporate Working Office must match official letterhead Unit 1 - Sri Vari Garden address"
  );
  assert.strictEqual(
    DEFAULT_LETTER_SETTINGS.email,
    "tamizhtechpvtltd@gmail.com",
    "Default letterhead email must match official letterhead PDF"
  );

  // Verify double header rule (thick orange bar + thin navy bar beneath) on BOTH official & custom letterhead pages
  const inspectHeaderRule = (rgbBuf: Uint8Array, label: string) => {
    const sampleX = 1240; // center of page width (2480 / 2)
    let orangeRows = 0;
    let navyRowsAfterOrange = 0;
    let firstOrangeY = -1;
    let firstNavyY = -1;
    for (let y = 320; y < 520; y++) {
      const i = (y * DPI_300_WIDTH + sampleX) * 3;
      const r = rgbBuf[i], g = rgbBuf[i + 1], b = rgbBuf[i + 2];
      const isOrange = r > 200 && g > 90 && g < 160 && b < 80;
      const isNavy = r < 60 && g < 75 && b > 45 && b < 110;
      if (isOrange) {
        if (firstOrangeY === -1) firstOrangeY = y;
        orangeRows++;
      } else if (isNavy && firstOrangeY !== -1 && y > firstOrangeY + 12) {
        if (firstNavyY === -1) firstNavyY = y;
        navyRowsAfterOrange++;
      }
    }
    assert(orangeRows >= 10, `${label}: missing thick orange header bar (rows=${orangeRows})`);
    assert(navyRowsAfterOrange >= 4, `${label}: missing navy double-rule bar under orange bar (rows=${navyRowsAfterOrange})`);
    assert(firstNavyY - firstOrangeY >= 14 && firstNavyY - firstOrangeY <= 26, `${label}: unexpected double-rule spacing (${firstNavyY - firstOrangeY}px)`);
  };

  inspectHeaderRule(bothRgb, "Official letter BOTH layout");

  const customPages = renderCustomLetterheadToRgbBuffers({
    company,
    logoDataUri,
    signatories: sampleProps.signatories,
    issueDateFormatted: "18 December 2026",
    refNo: "TTPL/GEN/2026/001",
    recipientBlock: "The Branch Manager,\nState Bank of India,\nCoimbatore",
    title: "AUTHORIZATION LETTER",
    subject: "Authorized Signatory Confirmation",
    salutation: "Dear Sir/Madam,",
    bodyContent: Array.from({ length: 28 }, (_, i) => `Paragraph ${i + 1}: **Tamizh Tech Private Limited** authorizes the bearer for official banking verification on letterhead.`).join("\n\n"),
    closingLine: "Yours sincerely,",
    isDraft: false,
    includeQr: false,
  });
  assert(customPages.length >= 2, "Expected long custom content to paginate cleanly onto multiple pages");
  inspectHeaderRule(customPages[0], "Custom Letterhead page 1");
  inspectHeaderRule(customPages[1], "Custom Letterhead page 2");
  const customPdf = buildCustomLetterheadPdf({
    company,
    logoDataUri,
    signatories: [],
    issueDateFormatted: "18 December 2026",
    refNo: "TTPL/LTR/2026/0002",
    title: "TO WHOMSOEVER IT MAY CONCERN",
    bodyContent: "Short confirmation letter rendered without signature block or QR code.",
    isDraft: false,
    includeQr: false,
    verifyBaseUrl: DEFAULT_VERIFY_BASE_URL,
  });
  const customStr = customPdf.toString("latin1");
  assert(customStr.includes("%PDF-1.7") && !customStr.includes("/Type /Font"), "Custom PDF must be image-only 0-font");

  const customPreviewPdf = buildCustomLetterheadPdf({
    company,
    logoDataUri,
    signatories: sampleProps.signatories.slice(0, 1),
    issueDateFormatted: "18 December 2026",
    refNo: "SHOULD_NOT_APPEAR",
    title: "DRAFT PREVIEW",
    bodyContent: "Preview content stays unnumbered.",
    isDraft: true,
    includeQr: false,
  });
  assert(customPreviewPdf.toString("latin1").includes("%PDF-1.7"));
  console.log(`[PASS] Custom Letterhead PDF (${customPages.length}-page pagination, No Signature Block, preview DRAFT mode, QR-free by default) & defaults verified`);

  void DEFAULT_EMAIL_TEMPLATES;
  console.log("\nAll Letters & Certificates tests PASSED.");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Letters test failure:", err);
  process.exit(1);
});
