import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { logPeopleAudit } from "@/lib/people/auth";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { allocatePeopleSequence } from "@/lib/people/sequences";
import { detectMinorStatus } from "@/lib/people/ingestionService";
import { previewPeopleNotification } from "@/lib/people/notifications";

export const TRC_STATUSES = [
  "PENDING_APPROVAL",
  "ACTIVE",
  "EXPIRED",
  "SUSPENDED",
  "REJECTED",
] as const;

export type TrcStatus = (typeof TRC_STATUSES)[number];

export const TRC_CATEGORIES = [
  "SCHOOL_STUDENT",
  "COLLEGE_STUDENT",
  "WORKING_PROFESSIONAL",
  "OTHER",
] as const;

export type TrcCategory = (typeof TRC_CATEGORIES)[number];

export const DEFAULT_TRC_SETTINGS = {
  whatsappGroupLink: "https://chat.whatsapp.com/TRC-COIMBATORE-INVITE",
  communityGuidelines:
    "1. Respect lab equipment, tools, and fellow makers.\n2. Return borrowed tools and arena keys on time.\n3. Follow ESD and workshop safety protocols.\n4. Do not share confidential project/client files externally.",
  defaultPlanName: "TRC Community Membership (Free)",
};

export function checkMinorApprovalEligibility(
  person: Record<string, any> | null | undefined,
  membership?: Record<string, any> | null
): {
  allowed: boolean;
  isMinor: boolean;
  missingReason?: string;
} {
  const isMinor = Boolean(
    membership?.isMinor ||
      person?.isMinor ||
      detectMinorStatus({
        dob: person?.dob,
        yearOrStandard: person?.yearOrStandard,
      })
  );

  if (!isMinor) {
    return { allowed: true, isMinor: false };
  }

  const g = person?.guardian;
  const gPhone = g?.phone || g?.mobile;
  const hasName = Boolean(g?.name && String(g.name).trim().length >= 2);
  const hasPhone = Boolean(gPhone && String(gPhone).trim().length >= 5);
  const hasConsent = Boolean(g?.consentGiven === true || g?.consentAccepted === true);

  if (!hasName || !hasPhone || !hasConsent) {
    return {
      allowed: false,
      isMinor: true,
      missingReason:
        "Minor requires parent/guardian name, phone, and guardian consent before approval.",
    };
  }

  return { allowed: true, isMinor: true };
}

export async function getTrcSettings() {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const doc = await db
    .collection(PEOPLE_COLLECTIONS.TRC_SETTINGS)
    .findOne({ _id: "DEFAULT" as any });

  return {
    whatsappGroupLink:
      doc?.whatsappGroupLink || DEFAULT_TRC_SETTINGS.whatsappGroupLink,
    communityGuidelines:
      doc?.communityGuidelines || DEFAULT_TRC_SETTINGS.communityGuidelines,
    defaultPlanName:
      doc?.defaultPlanName || DEFAULT_TRC_SETTINGS.defaultPlanName,
    updatedAt: doc?.updatedAt || null,
  };
}

export async function updateTrcSettings(
  input: {
    whatsappGroupLink?: string;
    communityGuidelines?: string;
    defaultPlanName?: string;
  },
  actorId: string
) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const now = new Date();
  const updateData: Record<string, any> = {
    updatedBy: actorId,
    updatedAt: now,
  };
  if (input.whatsappGroupLink !== undefined) {
    updateData.whatsappGroupLink = input.whatsappGroupLink.trim();
  }
  if (input.communityGuidelines !== undefined) {
    updateData.communityGuidelines = input.communityGuidelines.trim();
  }
  if (input.defaultPlanName !== undefined) {
    updateData.defaultPlanName = input.defaultPlanName.trim();
  }

  await db
    .collection(PEOPLE_COLLECTIONS.TRC_SETTINGS)
    .updateOne({ _id: "DEFAULT" as any }, { $set: updateData }, { upsert: true });

  await logPeopleAudit({
    userId: actorId,
    action: "TRC_SETTINGS_UPDATE",
    entityId: "DEFAULT",
    newData: updateData,
  });

  return getTrcSettings();
}

export async function listTrcPlans() {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.TRC_PLANS);
  const existing = await col.find<Record<string, any>>({}).sort({ createdAt: 1 }).toArray();
  if (existing.length === 0) {
    const now = new Date();
    await col.insertOne({
      name: DEFAULT_TRC_SETTINGS.defaultPlanName,
      feeRupees: 0,
      durationMonths: 12,
      description: "Default free community membership for Tamizh Robotics Club",
      status: "ACTIVE",
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    });
  }
  const plans = await col.find<Record<string, any>>({}).sort({ createdAt: 1 }).toArray();
  return plans.map((p) => ({ ...p, id: p._id.toString(), _id: undefined }));
}

export async function createTrcPlan(
  input: {
    name: string;
    feeRupees?: number;
    durationMonths?: number;
    description?: string;
  },
  actorId: string
) {
  const name = (input.name || "").trim();
  if (name.length < 2) throw new Error("Plan name is required.");
  const db = await getMongoDb();
  const now = new Date();
  const doc = {
    name,
    feeRupees: Math.max(0, Number(input.feeRupees) || 0),
    durationMonths: Math.max(1, Number(input.durationMonths) || 12),
    description: input.description?.trim() || "",
    status: "ACTIVE",
    isDefault: false,
    createdBy: actorId,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection(PEOPLE_COLLECTIONS.TRC_PLANS).insertOne(doc);
  return { ...doc, id: res.insertedId.toString() };
}

export async function groupClubMembershipsByPerson(
  rawDocs: Array<Record<string, any>>,
  personMap: Map<string, Record<string, any>>
) {
  // Group registrations with the same personId + status so repeat registrations
  // (e.g. Shivaprasad B N TTRC-CLUB-2026-0002 & 0009) show as one queue entry
  const grouped = new Map<string, Record<string, any>>();

  for (const doc of rawDocs) {
    const person = personMap.get(doc.personId) || null;
    if (!person) continue;

    const key = `${doc.personId}:${doc.status}`;
    const eligibility = checkMinorApprovalEligibility(person, doc);

    const existing = grouped.get(key);
    if (existing) {
      existing.registrationCount += 1;
      existing.registrationIds.push(doc._id.toString());
      if (doc.submissionNo) existing.submissionNos.push(doc.submissionNo);
      existing.interests = Array.from(
        new Set([...(existing.interests || []), ...(doc.interests || [])])
      );
      if (!existing.membershipNo && doc.membershipNo) {
        existing.membershipNo = doc.membershipNo;
      }
    } else {
      grouped.set(key, {
        id: doc._id.toString(),
        registrationIds: [doc._id.toString()],
        registrationCount: 1,
        membershipNo: doc.membershipNo || null,
        personId: doc.personId,
        personNo: person.personNo,
        person,
        submissionNos: doc.submissionNo ? [doc.submissionNo] : [],
        category: doc.category,
        status: doc.status,
        interests: doc.interests || [],
        purposeNotes: doc.purposeNotes || null,
        source: doc.source,
        isMinor: eligibility.isMinor,
        approvalAllowed: eligibility.allowed,
        approvalBlockedReason: eligibility.missingReason || null,
        rejectionReason: doc.rejectionReason || null,
        approvedAt: doc.approvedAt || null,
        createdAt: doc.createdAt,
      });
    }
  }

  return Array.from(grouped.values());
}

export async function listClubMemberships(filters?: {
  status?: string;
  category?: string;
  search?: string;
}) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const query: Record<string, any> = {};
  if (filters?.status && filters.status !== "ALL") query.status = filters.status;
  if (filters?.category && filters.category !== "ALL") {
    query.category = filters.category;
  }

  const docs = await db
    .collection(PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS)
    .find<Record<string, any>>(query)
    .sort({ createdAt: -1 })
    .toArray();

  const personIds = Array.from(
    new Set(docs.map((d) => d.personId).filter((id) => ObjectId.isValid(id)))
  ).map((id) => new ObjectId(id));

  const people = personIds.length
    ? await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .find<Record<string, any>>({ _id: { $in: personIds }, softDeletedAt: null })
        .project({
          personNo: 1,
          name: 1,
          mobileNormalized: 1,
          email: 1,
          dob: 1,
          city: 1,
          institution: 1,
          department: 1,
          yearOrStandard: 1,
          isMinor: 1,
          guardian: 1,
          consentStatus: 1,
        })
        .toArray()
    : [];

  const personMap = new Map<string, Record<string, any>>(
    people.map((p) => [p._id.toString(), { ...p, id: p._id.toString(), _id: undefined }])
  );

  let grouped = await groupClubMembershipsByPerson(docs, personMap);

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    grouped = grouped.filter(
      (g) =>
        (g.membershipNo || "").toLowerCase().includes(q) ||
        (g.person?.name || "").toLowerCase().includes(q) ||
        (g.person?.personNo || "").toLowerCase().includes(q) ||
        (g.person?.mobileNormalized || "").toLowerCase().includes(q) ||
        (g.person?.institution || "").toLowerCase().includes(q) ||
        (g.submissionNos || []).some((s: string) => s.toLowerCase().includes(q))
    );
  }

  return grouped;
}

export async function createClubMembershipManual(
  input: {
    personId: string;
    category: TrcCategory;
    status?: TrcStatus;
    note?: string;
    interests?: string[];
    purposeNotes?: string;
    planName?: string;
  },
  actor: { userId: string }
) {
  await ensurePeopleIndexes();
  if (!ObjectId.isValid(input.personId)) throw new Error("Valid personId required.");

  const db = await getMongoDb();
  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(input.personId), softDeletedAt: null });
  if (!person) throw new Error("Person profile not found.");

  const status: TrcStatus = input.status || "PENDING_APPROVAL";
  if (status === "ACTIVE") {
    if (!input.note?.trim()) {
      throw new Error("A note is required when adding a club member directly as ACTIVE.");
    }
    const elig = checkMinorApprovalEligibility(person, null);
    if (!elig.allowed) {
      throw new Error(elig.missingReason || "Minor guardian consent required.");
    }
  }

  const now = new Date();
  let membershipNo: string | null = null;
  if (status === "ACTIVE") {
    const existingActive = await db
      .collection(PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS)
      .findOne({ personId: input.personId, membershipNo: { $type: "string" } });
    membershipNo =
      existingActive?.membershipNo ||
      (await allocatePeopleSequence("TRC_MEMBER", "TRC-", 4));
  }

  const doc = {
    membershipNo,
    personId: input.personId,
    personNo: person.personNo,
    submissionId: null,
    submissionNo: null,
    category: input.category || "COLLEGE_STUDENT",
    status,
    planName: input.planName || DEFAULT_TRC_SETTINGS.defaultPlanName,
    interests: input.interests || [],
    purposeNotes: input.purposeNotes?.trim() || input.note?.trim() || null,
    isMinor: Boolean(
      person.isMinor ||
        detectMinorStatus({ dob: person.dob, yearOrStandard: person.yearOrStandard })
    ),
    source: "ADMIN_MANUAL",
    approvedAt: status === "ACTIVE" ? now : null,
    approvedBy: status === "ACTIVE" ? actor.userId : null,
    createdBy: actor.userId,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db
    .collection(PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS)
    .insertOne(doc);

  await db.collection(PEOPLE_COLLECTIONS.PROFILES).updateOne(
    { _id: new ObjectId(input.personId) },
    { $addToSet: { types: "CLUB_MEMBER" }, $set: { updatedAt: now } }
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: "TRC_MEMBER_CREATE",
    entityId: res.insertedId.toString(),
    newData: { personNo: person.personNo, status, membershipNo },
  });

  return { ...doc, id: res.insertedId.toString() };
}

export async function updateClubMembershipStatus(
  id: string,
  input: {
    action: "APPROVE" | "REJECT" | "SUSPEND" | "EXPIRE" | "REACTIVATE";
    reason?: string;
  },
  actor: { userId: string }
) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid membership ID.");
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS);
  const existing = await col.findOne({ _id: new ObjectId(id) });
  if (!existing) throw new Error("Club membership record not found.");

  const person = ObjectId.isValid(existing.personId)
    ? await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .findOne({ _id: new ObjectId(existing.personId) })
    : null;
  if (!person) throw new Error("Linked person profile not found.");

  const now = new Date();

  if (input.action === "APPROVE") {
    const elig = checkMinorApprovalEligibility(person, existing);
    if (!elig.allowed) {
      throw new Error(
        elig.missingReason ||
          "Minor cannot be approved until guardian details and guardian consent exist."
      );
    }

    const existingWithId = await col.findOne({
      personId: existing.personId,
      membershipNo: { $type: "string" },
    });
    const membershipNo: string =
      existing.membershipNo ||
      existingWithId?.membershipNo ||
      (await allocatePeopleSequence("TRC_MEMBER", "TRC-", 4));

    // Update all PENDING_APPROVAL records for this person cleanly
    await col.updateMany(
      {
        $or: [
          { _id: new ObjectId(id) },
          { personId: existing.personId, status: "PENDING_APPROVAL" },
        ],
      },
      {
        $set: {
          status: "ACTIVE",
          membershipNo,
          approvedAt: now,
          approvedBy: actor.userId,
          updatedAt: now,
        },
      }
    );

    await db.collection(PEOPLE_COLLECTIONS.PROFILES).updateOne(
      { _id: new ObjectId(existing.personId) },
      { $addToSet: { types: "CLUB_MEMBER" }, $set: { updatedAt: now } }
    );

    await logPeopleAudit({
      userId: actor.userId,
      action: "TRC_MEMBER_APPROVE",
      entityId: id,
      newData: { personNo: person.personNo, membershipNo },
    });

    const welcomePreview = await getClubWelcomeMessagePreview(
      existing.personId,
      membershipNo,
      "EMAIL"
    );

    return {
      status: "ACTIVE",
      membershipNo,
      welcomePreview,
    };
  }

  if (input.action === "REJECT") {
    if (!input.reason?.trim()) {
      throw new Error("Rejection reason is required.");
    }
    await col.updateMany(
      {
        $or: [
          { _id: new ObjectId(id) },
          { personId: existing.personId, status: "PENDING_APPROVAL" },
        ],
      },
      {
        $set: {
          status: "REJECTED",
          rejectionReason: input.reason.trim(),
          rejectedAt: now,
          rejectedBy: actor.userId,
          updatedAt: now,
        },
      }
    );

    await logPeopleAudit({
      userId: actor.userId,
      action: "TRC_MEMBER_REJECT",
      entityId: id,
      newData: { personNo: person.personNo, reason: input.reason.trim() },
    });

    return { status: "REJECTED", membershipNo: null };
  }

  const statusMap: Record<string, TrcStatus> = {
    SUSPEND: "SUSPENDED",
    EXPIRE: "EXPIRED",
    REACTIVATE: "ACTIVE",
  };
  const nextStatus = statusMap[input.action];
  if (!nextStatus) throw new Error("Unsupported club action.");

  if (nextStatus === "ACTIVE") {
    const elig = checkMinorApprovalEligibility(person, existing);
    if (!elig.allowed) throw new Error(elig.missingReason);
  }

  await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: nextStatus, updatedAt: now, updatedBy: actor.userId } }
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: `TRC_MEMBER_${input.action}`,
    entityId: id,
    newData: { personNo: person.personNo, status: nextStatus },
  });

  return { status: nextStatus, membershipNo: existing.membershipNo || null };
}

export async function getClubWelcomeMessagePreview(
  personId: string,
  membershipNo: string | null,
  channel: "EMAIL" | "WHATSAPP" | "SMS" = "EMAIL"
) {
  const settings = await getTrcSettings();
  const extraNotes = `\nMember ID: ${membershipNo || "Pending"}\nWhatsApp Group: ${settings.whatsappGroupLink}\n\nCommunity Guidelines:\n${settings.communityGuidelines}`;

  return previewPeopleNotification({
    personId,
    channel,
    templateKey: "CLUB_APPROVED",
    extraNotes,
  });
}

// ─── Teams, Competitions & Arena/Tool Bookings ───────────────────

export async function listTrcTeams() {
  const db = await getMongoDb();
  const docs = await db
    .collection(PEOPLE_COLLECTIONS.TRC_TEAMS)
    .find<Record<string, any>>({})
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map((d) => ({ ...d, id: d._id.toString(), _id: undefined }));
}

export async function createTrcTeam(
  input: {
    name: string;
    domain: string;
    leadName?: string;
    memberNos?: string[];
  },
  actorId: string
) {
  const name = (input.name || "").trim();
  if (name.length < 2) throw new Error("Team name is required.");
  const db = await getMongoDb();
  const now = new Date();
  const doc = {
    name,
    domain: input.domain?.trim() || "Robotics",
    leadName: input.leadName?.trim() || "",
    memberNos: input.memberNos || [],
    status: "ACTIVE",
    createdBy: actorId,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection(PEOPLE_COLLECTIONS.TRC_TEAMS).insertOne(doc);
  return { ...doc, id: res.insertedId.toString() };
}

export async function listTrcCompetitions() {
  const db = await getMongoDb();
  const docs = await db
    .collection(PEOPLE_COLLECTIONS.TRC_COMPETITIONS)
    .find<Record<string, any>>({})
    .sort({ eventDate: -1 })
    .toArray();
  return docs.map((d) => ({ ...d, id: d._id.toString(), _id: undefined }));
}

export async function createTrcCompetition(
  input: {
    eventName: string;
    eventDate: string;
    venue?: string;
    teamName?: string;
    result?: string;
  },
  actorId: string
) {
  if (!input.eventName?.trim()) throw new Error("Event name is required.");
  const db = await getMongoDb();
  const now = new Date();
  const doc = {
    eventName: input.eventName.trim(),
    eventDate: input.eventDate,
    venue: input.venue?.trim() || "Coimbatore",
    teamName: input.teamName?.trim() || "",
    result: input.result?.trim() || "PARTICIPATED",
    createdBy: actorId,
    createdAt: now,
  };
  const res = await db
    .collection(PEOPLE_COLLECTIONS.TRC_COMPETITIONS)
    .insertOne(doc);
  return { ...doc, id: res.insertedId.toString() };
}

export async function listTrcBookings() {
  const db = await getMongoDb();
  const docs = await db
    .collection(PEOPLE_COLLECTIONS.TRC_BOOKINGS)
    .find<Record<string, any>>({})
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map((d) => ({ ...d, id: d._id.toString(), _id: undefined }));
}

export async function createTrcBooking(
  input: {
    bookingType: "ARENA_SLOT" | "TOOL_LENDING";
    itemOrArenaName: string;
    borrowerName: string;
    membershipNo?: string;
    scheduledDate: string;
    dueReturnDate?: string;
    notes?: string;
  },
  actorId: string
) {
  if (!input.itemOrArenaName?.trim() || !input.borrowerName?.trim()) {
    throw new Error("Item/arena name and borrower name are required.");
  }
  const db = await getMongoDb();
  const now = new Date();
  const doc = {
    bookingType: input.bookingType || "ARENA_SLOT",
    itemOrArenaName: input.itemOrArenaName.trim(),
    borrowerName: input.borrowerName.trim(),
    membershipNo: input.membershipNo?.trim() || null,
    scheduledDate: input.scheduledDate,
    dueReturnDate: input.dueReturnDate || null,
    status: input.bookingType === "TOOL_LENDING" ? "CHECKED_OUT" : "BOOKED",
    returnedAt: null,
    notes: input.notes?.trim() || null,
    createdBy: actorId,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection(PEOPLE_COLLECTIONS.TRC_BOOKINGS).insertOne(doc);
  return { ...doc, id: res.insertedId.toString() };
}

export async function updateTrcBookingStatus(
  id: string,
  status: "RETURNED" | "COMPLETED" | "CANCELLED",
  actorId: string
) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid booking ID.");
  const db = await getMongoDb();
  const now = new Date();
  const res = await db.collection(PEOPLE_COLLECTIONS.TRC_BOOKINGS).findOneAndUpdate(
    { _id: new ObjectId(id) },
    {
      $set: {
        status,
        returnedAt: status === "RETURNED" ? now : null,
        updatedBy: actorId,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );
  if (!res) throw new Error("Booking not found.");
  return { ...res, id: (res as any)._id.toString(), _id: undefined };
}
