import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { sendEmail } from "@/lib/mail";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { logPeopleAudit } from "@/lib/people/auth";

export type NotificationChannel = "EMAIL" | "SMS" | "WHATSAPP";

export type PeopleNotificationTemplate =
  | "COMPLETE_PROFILE"
  | "INTERN_SHORTLISTED"
  | "INTERN_INTERVIEW"
  | "INTERN_SELECTED"
  | "INTERN_OFFER"
  | "CLUB_APPROVED"
  | "CLUB_REJECTED"
  | "CUSTOM";

export interface NotificationPreviewInput {
  personId: string;
  channel: NotificationChannel;
  templateKey: PeopleNotificationTemplate;
  completeProfileUrl?: string;
  extraNotes?: string;
  customSubject?: string;
  customBody?: string;
}

export interface NotificationProvider {
  channel: NotificationChannel;
  send: (params: {
    to: string;
    subject?: string;
    body: string;
  }) => Promise<{
    status: "SENT" | "STUBBED" | "FAILED";
    providerMessageId?: string;
    whatsappUrl?: string;
    error?: string;
  }>;
}

const emailProvider: NotificationProvider = {
  channel: "EMAIL",
  send: async ({ to, subject, body }) => {
    const html = `<div style="font-family: Arial, sans-serif; line-height:1.6; color:#0f172a;">
      ${body.replace(/\n/g, "<br/>")}
      <hr style="margin-top:24px;border:none;border-top:1px solid #e2e8f0;" />
      <p style="font-size:12px;color:#64748b;">Tamizh Tech Private Limited, Coimbatore</p>
    </div>`;
    const res = await sendEmail({
      to,
      subject: subject || "Update from Tamizh Tech Private Limited",
      html,
    });
    if (!res.success) {
      return {
        status: "STUBBED",
        error: res.error || "Email provider not configured",
      };
    }
    return { status: "SENT", providerMessageId: res.messageId };
  },
};

const smsProvider: NotificationProvider = {
  channel: "SMS",
  send: async ({ to, body }) => {
    const webhookUrl = process.env.PEOPLE_SMS_WEBHOOK_URL;
    if (!webhookUrl) {
      return {
        status: "STUBBED",
        error: "SMS provider not configured (PEOPLE_SMS_WEBHOOK_URL unset)",
      };
    }
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, message: body }),
    });
    if (!res.ok) {
      return { status: "FAILED", error: `SMS webhook returned ${res.status}` };
    }
    return { status: "SENT" };
  },
};

const whatsappProvider: NotificationProvider = {
  channel: "WHATSAPP",
  send: async ({ to, body }) => {
    const norm = normalizeWhatsAppNumber(to);
    if (!norm.isValid || !norm.phone) {
      return { status: "FAILED", error: norm.error || "Invalid WhatsApp number" };
    }
    const waUrl = `https://wa.me/${norm.phone}?text=${encodeURIComponent(body)}`;
    const webhookUrl = process.env.PEOPLE_WHATSAPP_WEBHOOK_URL;
    if (!webhookUrl) {
      return {
        status: "STUBBED",
        whatsappUrl: waUrl,
        error: "WhatsApp API not configured — share via WhatsApp Web URL",
      };
    }
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: norm.phone, message: body }),
    });
    if (!res.ok) {
      return {
        status: "FAILED",
        whatsappUrl: waUrl,
        error: `WhatsApp webhook returned ${res.status}`,
      };
    }
    return { status: "SENT", whatsappUrl: waUrl };
  },
};

function getProvider(channel: NotificationChannel): NotificationProvider {
  if (channel === "EMAIL") return emailProvider;
  if (channel === "SMS") return smsProvider;
  return whatsappProvider;
}

export async function previewPeopleNotification(
  input: NotificationPreviewInput
) {
  if (!ObjectId.isValid(input.personId)) {
    throw new Error("Invalid personId.");
  }

  const db = await getMongoDb();
  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(input.personId) });

  if (!person) throw new Error("Person not found.");

  // For minors, route contact to guardian when available
  const contactName =
    person.isMinor && person.guardian?.name
      ? `${person.guardian.name} (Parent/Guardian of ${person.name})`
      : person.name;

  const recipientEmail =
    person.isMinor && person.guardian?.email
      ? person.guardian.email
      : person.email;
  const recipientPhone =
    person.isMinor && person.guardian?.phone
      ? person.guardian.phone
      : person.whatsapp || person.mobileNormalized || person.mobile;

  const recipient =
    input.channel === "EMAIL" ? recipientEmail : recipientPhone;

  let subject = input.customSubject || "";
  let body = input.customBody || "";

  if (input.templateKey === "COMPLETE_PROFILE") {
    const missingList = (person.missingFields || []).join(", ") || "profile details & consent";
    subject =
      subject ||
      `Action Required: Complete your Tamizh Tech profile (${person.personNo})`;
    body =
      body ||
      `Hello ${contactName},\n\nPlease use the link below (valid for 14 days) to complete your missing details (${missingList}) and confirm consent:\n${input.completeProfileUrl || "[Complete Profile Link]"}\n\nRegards,\nTamizh Tech Private Limited`;
  } else if (input.templateKey === "INTERN_SHORTLISTED") {
    subject = subject || "Internship Update: Shortlisted — Tamizh Tech Private Limited";
    body =
      body ||
      `Hello ${contactName},\n\nCongratulations! Your internship application has been shortlisted. ${input.extraNotes || "Our team will share interview slot details shortly."}\n\nRegards,\nTamizh Tech Private Limited`;
  } else if (input.templateKey === "INTERN_INTERVIEW") {
    subject = subject || "Internship Interview Invitation — Tamizh Tech Private Limited";
    body =
      body ||
      `Hello ${contactName},\n\nYou are invited for an internship interview with Tamizh Tech Private Limited, Coimbatore.\n${input.extraNotes || ""}\n\nRegards,\nTamizh Tech Private Limited`;
  } else if (input.templateKey === "INTERN_SELECTED") {
    subject = subject || "Internship Selection Confirmation — Tamizh Tech Private Limited";
    body =
      body ||
      `Hello ${contactName},\n\nWe are pleased to inform you that you have been selected for the internship program at Tamizh Tech Private Limited.\n${input.extraNotes || ""}\n\nRegards,\nTamizh Tech Private Limited`;
  } else if (input.templateKey === "INTERN_OFFER") {
    subject = subject || "Internship Offer Letter — Tamizh Tech Private Limited";
    body =
      body ||
      `Hello ${contactName},\n\nYour internship offer details are ready. ${input.extraNotes || ""}\n\nRegards,\nTamizh Tech Private Limited`;
  } else if (input.templateKey === "CLUB_APPROVED") {
    subject = subject || "Welcome to Tamizh Robotics Club!";
    body =
      body ||
      `Hello ${contactName},\n\nYour Tamizh Robotics Club membership has been approved! ${input.extraNotes || ""}\n\nRegards,\nTamizh Tech Private Limited`;
  } else if (input.templateKey === "CLUB_REJECTED") {
    subject = subject || "Tamizh Robotics Club Application Update";
    body =
      body ||
      `Hello ${contactName},\n\nThank you for your interest in Tamizh Robotics Club. ${input.extraNotes || ""}\n\nRegards,\nTamizh Tech Private Limited`;
  } else {
    subject = subject || "Message from Tamizh Tech Private Limited";
    body = body || `Hello ${contactName},\n\n${input.extraNotes || ""}`;
  }

  return {
    personId: input.personId,
    personNo: person.personNo,
    isMinor: Boolean(person.isMinor),
    limitedMode: Boolean(person.limitedMode),
    channel: input.channel,
    templateKey: input.templateKey,
    recipient: recipient || null,
    subject,
    body,
    whatsappPreviewUrl:
      input.channel === "WHATSAPP" && recipient
        ? `https://wa.me/${normalizeWhatsAppNumber(recipient).phone || ""}?text=${encodeURIComponent(body)}`
        : null,
  };
}

export async function sendPeopleNotification(
  params: {
    personId: string;
    channel: NotificationChannel;
    templateKey: PeopleNotificationTemplate;
    subject?: string;
    body: string;
    recipientOverride?: string;
  },
  actor: { userId: string; ipAddress?: string }
) {
  // Safeguard: never send a second "application received" email
  const lowered = `${params.subject || ""} ${params.body}`.toLowerCase();
  if (
    lowered.includes("application received") &&
    params.templateKey !== "COMPLETE_PROFILE"
  ) {
    throw new Error(
      "Blocked: Do not send duplicate 'application received' emails; the existing system already sends them."
    );
  }

  const preview = await previewPeopleNotification({
    personId: params.personId,
    channel: params.channel,
    templateKey: params.templateKey,
    customSubject: params.subject,
    customBody: params.body,
  });

  const recipient = params.recipientOverride?.trim() || preview.recipient;
  if (!recipient) {
    throw new Error(`No ${params.channel} recipient found for this profile.`);
  }

  const provider = getProvider(params.channel);
  const dispatchRes = await provider.send({
    to: recipient,
    subject: params.subject || preview.subject,
    body: params.body,
  });

  const db = await getMongoDb();
  const now = new Date();
  await db.collection(PEOPLE_COLLECTIONS.NOTIFICATION_LOGS).insertOne({
    personId: params.personId,
    personNo: preview.personNo,
    channel: params.channel,
    templateKey: params.templateKey,
    recipient,
    subject: params.subject || preview.subject,
    body: params.body,
    status: dispatchRes.status,
    providerMessageId: dispatchRes.providerMessageId || null,
    whatsappUrl: dispatchRes.whatsappUrl || null,
    error: dispatchRes.error || null,
    sentBy: actor.userId,
    createdAt: now,
  });

  await logPeopleAudit({
    userId: actor.userId,
    action: "PEOPLE_NOTIFICATION_DISPATCH",
    entityId: params.personId,
    newData: {
      channel: params.channel,
      templateKey: params.templateKey,
      status: dispatchRes.status,
    },
    ipAddress: actor.ipAddress,
  });

  return {
    ...dispatchRes,
    recipient,
  };
}
