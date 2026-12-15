import { sendEmail, resend } from "@/lib/mail";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import {
  LetterDocumentType,
  LetterSettingsRecord,
} from "@/lib/people/letterSettingsService";

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function interpolateEmailTemplate(tpl: string, vars: Record<string, string>): string {
  return String(tpl || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) =>
    vars[k] !== undefined ? vars[k] : `{${k}}`
  );
}

function splitEmailList(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(/[,;]+/);
  return Array.from(
    new Set(
      list
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes("@"))
    )
  );
}

export function buildLetterEmailDraftContent(params: {
  settings: LetterSettingsRecord;
  documentType: LetterDocumentType;
  letterNo: string;
  fullName: string;
  designation?: string;
  verifyUrl: string;
  candidateEmail?: string | null;
  isMinor?: boolean;
  guardianEmail?: string | null;
}) {
  const {
    settings,
    documentType,
    letterNo,
    fullName,
    designation,
    verifyUrl,
    candidateEmail,
    isMinor,
    guardianEmail,
  } = params;

  const firstSig = settings.signatories[0];
  const signatoryBlock = firstSig
    ? `${firstSig.name}\n${firstSig.designation}\n${settings.companyNameBody}`
    : settings.companyNameBody;

  const tpl = settings.emailTemplates[documentType];
  const vars: Record<string, string> = {
    fullName,
    letterNo,
    designation: designation || "",
    verifyUrl,
    email: settings.email,
    phone: settings.phone,
    signatoryBlock,
  };

  const ccList = splitEmailList(settings.emailSettings.defaultCc);
  if (isMinor && guardianEmail?.trim()) {
    ccList.push(...splitEmailList(guardianEmail));
  }

  return {
    to: candidateEmail?.trim() || "",
    cc: Array.from(new Set(ccList)).join(", "),
    bcc: splitEmailList(settings.emailSettings.bccOffice).join(", "),
    subject: interpolateEmailTemplate(tpl.subject, vars),
    body: interpolateEmailTemplate(tpl.body, vars),
  };
}

/**
 * Sends an approved letter PDF manually via existing lib/mail.ts (without editing lib/mail.ts).
 * Records full delivery metadata / error into people_letter_emails.
 */
export async function dispatchIssuedLetterEmail(params: {
  letterId: string;
  letterNo: string;
  to: string;
  cc?: string | null;
  bcc?: string | null;
  subject: string;
  bodyText: string;
  pdfBuffer: Buffer;
  pdfFileName: string;
  settings: LetterSettingsRecord;
  actorId: string;
}): Promise<{
  success: boolean;
  messageId?: string | null;
  error?: string;
  to: string[];
  cc: string[];
  bcc: string[];
}> {
  const db = await getMongoDb();
  const toList = splitEmailList(params.to);
  if (toList.length === 0) {
    throw new Error("Recipient email address (To) is required to send this letter.");
  }

  const ccList = splitEmailList(params.cc);
  const bccList = splitEmailList(params.bcc);

  const fromHeader = `${params.settings.emailSettings.fromName || params.settings.companyNameBody} <${params.settings.emailSettings.fromEmail || params.settings.email}>`;
  const replyTo = params.settings.emailSettings.replyTo || params.settings.email;

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #1F2A44; max-width: 640px; line-height: 1.6;">
      ${params.bodyText
        .split("\n")
        .map((line) => (line.trim() ? `<p style="margin: 0 0 10px 0;">${escapeHtml(line)}</p>` : `<br/>`))
        .join("")}
      <div style="border-top: 1px solid #E2E8F0; padding-top: 12px; margin-top: 20px; font-size: 11px; color: #64748B;">
        <strong>${escapeHtml(params.settings.companyNameHeader)}</strong> &bull; CIN: ${escapeHtml(params.settings.cin)}<br/>
        Regd. Office: ${escapeHtml(params.settings.registeredOfficeAddress)}<br/>
        ${escapeHtml(params.settings.website)} | ${escapeHtml(params.settings.email)} | ${escapeHtml(params.settings.phone)}
      </div>
    </div>
  `;

  let success = false;
  let messageId: string | null = null;
  let errorMsg: string | undefined;

  try {
    if (ccList.length === 0 && bccList.length === 0) {
      const res = await sendEmail({
        from: fromHeader,
        to: toList,
        replyTo,
        subject: params.subject,
        html,
        attachments: [
          {
            filename: params.pdfFileName,
            content: params.pdfBuffer,
            contentType: "application/pdf",
          },
        ],
      });
      if (res.success) {
        success = true;
        messageId = (res as any).messageId || null;
      } else {
        errorMsg = (res as any).error || "Email dispatch skipped";
      }
    } else if (!resend) {
      errorMsg = "RESEND_API_KEY not configured";
    } else {
      const { data, error } = await resend.emails.send({
        from: fromHeader,
        to: toList,
        cc: ccList,
        bcc: bccList,
        replyTo,
        subject: params.subject,
        html,
        attachments: [
          {
            filename: params.pdfFileName,
            content: params.pdfBuffer,
            contentType: "application/pdf",
          },
        ],
      });
      if (error) {
        errorMsg = error.message || "Resend delivery failed";
      } else {
        success = true;
        messageId = data?.id || null;
      }
    }
  } catch (err: any) {
    errorMsg = err?.message || "Unexpected email dispatch error";
  }

  await db.collection(PEOPLE_COLLECTIONS.LETTER_EMAILS).insertOne({
    letterId: params.letterId,
    letterNo: params.letterNo,
    to: toList,
    cc: ccList,
    bcc: bccList,
    subject: params.subject,
    messageId,
    status: success ? "SENT" : "FAILED",
    error: errorMsg || null,
    sentBy: params.actorId,
    sentAt: new Date(),
  });

  return {
    success,
    messageId,
    error: errorMsg,
    to: toList,
    cc: ccList,
    bcc: bccList,
  };
}
