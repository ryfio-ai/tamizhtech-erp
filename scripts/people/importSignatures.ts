import "./loadEnv";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import QRCode from "qrcode";
import {
  getRawLetterSettings,
  LETTER_DOCUMENT_TYPES,
  resolveServerLetterVisualAssets,
  sanitizeLetterSettingsForApi,
  saveLetterAsset,
} from "../../lib/people/letterSettingsService";
import { renderLetterBufferFromProps } from "../../lib/people/letterIssuanceService";

async function main() {
  const sigAPath = path.join(process.cwd(), "public", "signature.png");
  const sigBPath = path.join(process.cwd(), "public", "sathish sign.png");

  if (!fs.existsSync(sigAPath)) {
    throw new Error(`Signatory A image missing at ${sigAPath}`);
  }
  if (!fs.existsSync(sigBPath)) {
    throw new Error(`Signatory B image missing at ${sigBPath}`);
  }

  const bufA = fs.readFileSync(sigAPath);
  const bufB = fs.readFileSync(sigBPath);

  console.log(`Encrypting & storing Signatory A (${bufA.length} bytes)...`);
  await saveLetterAsset({
    kind: "SIGNATURE",
    signatoryId: "A",
    buffer: bufA,
    fileName: "signature.png",
    mimeType: "image/png",
    actorId: "IMPORT_SIGNATURES_SCRIPT",
  });

  console.log(`Encrypting & storing Signatory B (${bufB.length} bytes)...`);
  await saveLetterAsset({
    kind: "SIGNATURE",
    signatoryId: "B",
    buffer: bufB,
    fileName: "sathish_sign.png",
    mimeType: "image/png",
    actorId: "IMPORT_SIGNATURES_SCRIPT",
  });

  const raw = await getRawLetterSettings();
  const apiSafe = sanitizeLetterSettingsForApi(raw);
  for (const s of apiSafe.signatories) {
    if ("signatureStorageKey" in s) {
      throw new Error(`SECURITY VIOLATION: signatureStorageKey exposed for ${s.id}`);
    }
    console.log(`Signatory ${s.id} (${s.name}): hasSignature=${s.hasSignature}`);
  }

  const resolved = await resolveServerLetterVisualAssets(raw, "BOTH", true);
  if (resolved.signatories.length !== 2 || !resolved.signatories[0].signatureDataUri || !resolved.signatories[1].signatureDataUri) {
    throw new Error("Failed to decrypt both signatory images server-side.");
  }

  const qr = await QRCode.toDataURL("https://erp.tamizhtech.in/people-public/verify/letter/testimport", {
    margin: 1,
    width: 220,
  });

  const { pdfBuffer } = await renderLetterBufferFromProps({
    documentType: LETTER_DOCUMENT_TYPES[0],
    letterNo: "TTPL/INT/2026/TEST",
    issueDateFormatted: "01 December 2026",
    verifyUrl: "https://erp.tamizhtech.in/people-public/verify/letter/testimport",
    qrDataUri: qr,
    isDraft: false,
    company: {
      companyNameHeader: raw.companyNameHeader,
      companyNameBody: raw.companyNameBody,
      cin: raw.cin,
      registeredOfficeAddress:
        raw.registeredOfficeAddress || "Salem Registered Office (Sample Verification)",
      communicationAddress: raw.communicationAddress,
      website: raw.website,
      email: raw.email,
      phone: raw.phone,
    },
    logoDataUri: resolved.logoDataUri,
    logoSvgXml: resolved.logoSvgXml,
    signatories: resolved.signatories,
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

  const sha = crypto.createHash("sha256").update(pdfBuffer).digest("hex");
  console.log(`Rendered verification sample PDF with BOTH encrypted signatories (${pdfBuffer.length} bytes, SHA-256: ${sha})`);
  process.exit(0);
}

main().catch((err) => {
  console.error("importSignatures failed:", err);
  process.exit(1);
});
