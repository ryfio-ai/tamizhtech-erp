import { ObjectId } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import prisma from "@/lib/prisma";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { logPeopleAudit } from "@/lib/people/auth";
import { decryptSensitiveText, maskBankAccount } from "@/lib/people/crypto";
import { ensurePeopleIndexes } from "@/lib/people/indexes";
import { allocatePeopleSequence } from "@/lib/people/sequences";
import { ensureSeededInternshipPrograms } from "@/lib/people/internshipPrograms";
import { roundMoney } from "@/lib/money";

export const INTERNSHIP_STAGES = [
  "APPLIED",
  "SHORTLISTED",
  "INTERVIEW",
  "SELECTED",
  "OFFERED",
  "JOINED",
  "COMPLETED",
  "DROPPED",
  "REJECTED",
] as const;

export type InternshipStage = (typeof INTERNSHIP_STAGES)[number];

export interface EvaluationRubricInput {
  technical: number; // 0-25
  punctuality: number; // 0-25
  teamwork: number; // 0-25
  learning: number; // 0-25
  remarks?: string;
}

export function calculateEvaluationScore(rubric: EvaluationRubricInput): {
  technical: number;
  punctuality: number;
  teamwork: number;
  learning: number;
  totalScore: number;
  grade: "A+" | "A" | "B" | "C";
} {
  const clamp25 = (n: number) => Math.max(0, Math.min(25, Number(n) || 0));
  const technical = clamp25(rubric.technical);
  const punctuality = clamp25(rubric.punctuality);
  const teamwork = clamp25(rubric.teamwork);
  const learning = clamp25(rubric.learning);
  const totalScore = Math.round(technical + punctuality + teamwork + learning);
  const grade =
    totalScore >= 90 ? "A+" : totalScore >= 80 ? "A" : totalScore >= 70 ? "B" : "C";

  return { technical, punctuality, teamwork, learning, totalScore, grade };
}

export function calculateMonthlyStipendAmount(params: {
  isPaid: boolean;
  monthlyStipendRupees: number;
  workingDays: number;
  payableDays: number;
}): number {
  if (!params.isPaid || !params.monthlyStipendRupees || params.monthlyStipendRupees <= 0) {
    return 0;
  }
  const workingDays = Math.max(0, Number(params.workingDays) || 0);
  const payableDays = Math.max(0, Math.min(workingDays, Number(params.payableDays) || 0));
  if (workingDays === 0 || payableDays === 0) {
    return 0;
  }
  return roundMoney((params.monthlyStipendRupees * payableDays) / workingDays);
}

// ─── Programs ────────────────────────────────────────────────────

export async function listInternshipPrograms() {
  await ensurePeopleIndexes();
  return ensureSeededInternshipPrograms();
}

export async function createInternshipProgram(
  input: {
    title: string;
    domain: string;
    duration: string;
    mode: "ONSITE_COIMBATORE" | "REMOTE" | "HYBRID";
    isPaid: boolean;
    stipendAmount?: number;
    seats?: number;
    description?: string;
  },
  actorId: string
) {
  await ensurePeopleIndexes();
  const title = (input.title || "").trim();
  if (title.length < 2) throw new Error("Program title is required.");

  const slug = `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}-${Date.now().toString().slice(-4)}`;

  const now = new Date();
  const db = await getMongoDb();
  const doc = {
    slug,
    title,
    domain: input.domain?.trim() || "Robotics",
    duration: input.duration?.trim() || "3 Months",
    mode: input.mode || "ONSITE_COIMBATORE",
    isPaid: Boolean(input.isPaid),
    stipendAmount: input.isPaid ? Math.max(0, Number(input.stipendAmount) || 0) : 0,
    seats: Math.max(1, Number(input.seats) || 5),
    description: input.description?.trim() || "",
    aliases: [title.toLowerCase()],
    status: "ACTIVE",
    createdBy: actorId,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db
    .collection(PEOPLE_COLLECTIONS.INTERNSHIP_PROGRAMS)
    .insertOne(doc);

  await logPeopleAudit({
    userId: actorId,
    action: "INTERN_PROGRAM_CREATE",
    entityId: res.insertedId.toString(),
    newData: { title: doc.title, isPaid: doc.isPaid, stipendAmount: doc.stipendAmount },
  });

  return { ...doc, id: res.insertedId.toString() };
}

export async function updateInternshipProgram(
  id: string,
  patch: Partial<{
    title: string;
    domain: string;
    duration: string;
    mode: "ONSITE_COIMBATORE" | "REMOTE" | "HYBRID";
    isPaid: boolean;
    stipendAmount: number;
    seats: number;
    description: string;
    status: "ACTIVE" | "ARCHIVED";
  }>,
  actorId: string
) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid program ID.");
  const db = await getMongoDb();
  const updateData: Record<string, any> = { updatedAt: new Date() };

  if (patch.title !== undefined) updateData.title = patch.title.trim();
  if (patch.domain !== undefined) updateData.domain = patch.domain.trim();
  if (patch.duration !== undefined) updateData.duration = patch.duration.trim();
  if (patch.mode !== undefined) updateData.mode = patch.mode;
  if (patch.isPaid !== undefined) updateData.isPaid = Boolean(patch.isPaid);
  if (patch.stipendAmount !== undefined || patch.isPaid === false) {
    updateData.stipendAmount =
      patch.isPaid === false ? 0 : Math.max(0, Number(patch.stipendAmount) || 0);
  }
  if (patch.seats !== undefined) updateData.seats = Math.max(1, Number(patch.seats) || 1);
  if (patch.description !== undefined) updateData.description = patch.description;
  if (patch.status !== undefined) updateData.status = patch.status;

  const res = await db
    .collection(PEOPLE_COLLECTIONS.INTERNSHIP_PROGRAMS)
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: updateData },
      { returnDocument: "after" }
    );
  if (!res) throw new Error("Program not found.");

  await logPeopleAudit({
    userId: actorId,
    action: "INTERN_PROGRAM_UPDATE",
    entityId: id,
    newData: updateData,
  });

  return { ...res, id: (res as any)._id.toString(), _id: undefined };
}

// ─── Applications & Pipeline ─────────────────────────────────────

export async function listInternshipApplications(filters?: {
  stage?: string;
  programId?: string;
  source?: string;
  college?: string;
  search?: string;
  unmappedOnly?: boolean;
}) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const appsCol = db.collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS);
  const profilesCol = db.collection(PEOPLE_COLLECTIONS.PROFILES);

  const query: Record<string, any> = {};
  if (filters?.stage && filters.stage !== "ALL") query.stage = filters.stage;
  if (filters?.programId && filters.programId !== "ALL") {
    query.programId = filters.programId;
  }
  if (filters?.source && filters.source !== "ALL") query.source = filters.source;
  if (filters?.unmappedOnly) query.isUnmappedRole = true;

  const docs = await appsCol.find<Record<string, any>>(query).sort({ createdAt: -1 }).toArray();
  const allAppsForCounts = await appsCol
    .find({})
    .project({ personId: 1 })
    .toArray();

  const personTotalAppsMap = new Map<string, number>();
  for (const a of allAppsForCounts) {
    if (a.personId) {
      personTotalAppsMap.set(
        a.personId,
        (personTotalAppsMap.get(a.personId) || 0) + 1
      );
    }
  }

  const personObjectIds = Array.from(
    new Set(docs.map((d) => d.personId).filter((id) => ObjectId.isValid(id)))
  ).map((id) => new ObjectId(id));

  const people = personObjectIds.length
    ? await profilesCol
        .find<Record<string, any>>({ _id: { $in: personObjectIds }, softDeletedAt: null })
        .project({
          personNo: 1,
          name: 1,
          mobileNormalized: 1,
          email: 1,
          city: 1,
          institution: 1,
          department: 1,
          graduationYear: 1,
          isMinor: 1,
          consentStatus: 1,
          limitedMode: 1,
          resumeKey: 1,
          resumeUrl: 1,
          invalidResumeLink: 1,
          linkedinUrl: 1,
          invalidLinkedinLink: 1,
        })
        .toArray()
    : [];

  const personMap = new Map<string, Record<string, any>>(
    people.map((p) => [
      p._id.toString(),
      { ...p, id: p._id.toString(), _id: undefined },
    ])
  );

  let enriched: Array<Record<string, any>> = docs
    .map((d) => {
      const person = personMap.get(d.personId) || null;
      if (!person) return null; // skip archived profiles
      return {
        ...d,
        id: d._id.toString(),
        _id: undefined,
        person,
        personTotalApplications: personTotalAppsMap.get(d.personId) || 1,
      } as Record<string, any>;
    })
    .filter((x): x is Record<string, any> => Boolean(x));

  if (filters?.college?.trim()) {
    const colLow = filters.college.trim().toLowerCase();
    enriched = enriched.filter((a) =>
      String(a.institution || a.person?.institution || "")
        .toLowerCase()
        .includes(colLow)
    );
  }

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    enriched = enriched.filter(
      (a) =>
        a.applicationNo?.toLowerCase().includes(q) ||
        a.targetRole?.toLowerCase().includes(q) ||
        a.mappedProgramName?.toLowerCase().includes(q) ||
        a.person?.name?.toLowerCase().includes(q) ||
        a.person?.personNo?.toLowerCase().includes(q) ||
        a.person?.mobileNormalized?.toLowerCase().includes(q) ||
        (a.person?.institution || "").toLowerCase().includes(q)
    );
  }

  return enriched;
}

export async function createInternshipApplication(
  input: {
    personId: string;
    programId?: string | null;
    targetRole?: string;
    stage?: InternshipStage;
    stageNote?: string;
    source?: string;
    startDate?: string | null;
    endDate?: string | null;
    mentorName?: string | null;
    mentorEmployeeId?: string | null;
    stipendOverride?: number | null;
  },
  actor: { userId: string; name?: string }
) {
  await ensurePeopleIndexes();
  if (!ObjectId.isValid(input.personId)) {
    throw new Error("Valid personId is required.");
  }

  const db = await getMongoDb();
  const person = await db
    .collection(PEOPLE_COLLECTIONS.PROFILES)
    .findOne({ _id: new ObjectId(input.personId), softDeletedAt: null });
  if (!person) throw new Error("Person profile not found.");

  const stage: InternshipStage = input.stage || "APPLIED";
  if (stage !== "APPLIED" && !input.stageNote?.trim()) {
    throw new Error(
      `A note is required when creating an application directly at stage '${stage}'.`
    );
  }

  const programs = await ensureSeededInternshipPrograms();
  const matchedProgram = input.programId
    ? programs.find((p) => p.id === input.programId)
    : null;

  const targetRole =
    input.targetRole?.trim() || matchedProgram?.title || "Internship";

  const applicationNo = await allocatePeopleSequence(
    "INTERN_APP",
    "TT-INT-APP-",
    4
  );
  const now = new Date();

  const doc = {
    applicationNo,
    personId: input.personId,
    personNo: person.personNo,
    submissionId: null,
    submissionNo: null,
    targetRole,
    programId: matchedProgram?.id || null,
    mappedProgramName: matchedProgram?.title || targetRole,
    isUnmappedRole: !matchedProgram,
    institution: person.institution || null,
    department: person.department || null,
    stage,
    stageHistory: [
      {
        stage,
        note: input.stageNote?.trim() || "Created manually",
        actorId: actor.userId,
        actorName: actor.name || "Super Admin",
        changedAt: now,
      },
    ],
    source: input.source || "ADMIN_MANUAL",
    startDate: input.startDate || null,
    endDate: input.endDate || null,
    mentorName: input.mentorName?.trim() || null,
    mentorEmployeeId: input.mentorEmployeeId || null,
    stipendOverride:
      input.stipendOverride !== undefined && input.stipendOverride !== null
        ? Math.max(0, Number(input.stipendOverride) || 0)
        : null,
    interview: null,
    joiningChecklist: {
      idProofVerified: false,
      photoReceived: false,
      collegeLetterReceived: false,
      safetyBriefingDone: false,
    },
    ndaAccepted: false,
    ndaAcceptedAt: null,
    tasks: [],
    weeklyReports: [],
    evaluation: null,
    createdBy: actor.userId,
    createdAt: now,
    updatedAt: now,
  };

  const res = await db
    .collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS)
    .insertOne(doc);

  // Ensure person has INTERN in types[]
  if (!Array.isArray(person.types) || !person.types.includes("INTERN")) {
    await db.collection(PEOPLE_COLLECTIONS.PROFILES).updateOne(
      { _id: new ObjectId(input.personId) },
      { $addToSet: { types: "INTERN" }, $set: { updatedAt: now } }
    );
  }

  await logPeopleAudit({
    userId: actor.userId,
    action: "INTERN_APPLICATION_CREATE",
    entityId: res.insertedId.toString(),
    newData: { applicationNo, personNo: person.personNo, stage, targetRole },
  });

  return { ...doc, id: res.insertedId.toString() };
}

export async function getInternshipApplicationById(id: string) {
  if (!ObjectId.isValid(id)) return null;
  const db = await getMongoDb();
  const app = await db
    .collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS)
    .findOne({ _id: new ObjectId(id) });
  if (!app) return null;

  const [person, program, attendance, leaves, employees, siblingApps] =
    await Promise.all([
      ObjectId.isValid(app.personId)
        ? db
            .collection(PEOPLE_COLLECTIONS.PROFILES)
            .findOne({ _id: new ObjectId(app.personId) })
        : Promise.resolve(null),
      app.programId && ObjectId.isValid(app.programId)
        ? db
            .collection(PEOPLE_COLLECTIONS.INTERNSHIP_PROGRAMS)
            .findOne({ _id: new ObjectId(app.programId) })
        : Promise.resolve(null),
      db
        .collection(PEOPLE_COLLECTIONS.INTERN_ATTENDANCE)
        .find({ applicationId: id })
        .sort({ date: -1 })
        .limit(90)
        .toArray(),
      db
        .collection(PEOPLE_COLLECTIONS.INTERN_LEAVES)
        .find({ applicationId: id })
        .sort({ startDate: -1 })
        .toArray(),
      prisma.employee.findMany({
        where: { status: "ACTIVE" },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          designation: true,
        },
        orderBy: { employeeId: "asc" },
      }),
      db
        .collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS)
        .find({ personId: app.personId })
        .project({ applicationNo: 1, targetRole: 1, stage: 1, createdAt: 1 })
        .toArray(),
    ]);

  return {
    application: { ...app, id: app._id.toString(), _id: undefined } as Record<string, any>,
    person: person
      ? {
          id: person._id.toString(),
          personNo: person.personNo,
          name: person.name,
          mobileNormalized: person.mobileNormalized,
          email: person.email,
          address: person.address,
          city: person.city,
          state: person.state,
          institution: person.institution,
          degree: person.degree,
          department: person.department,
          registerNumber: person.registerNumber,
          graduationYear: person.graduationYear,
          isMinor: Boolean(person.isMinor),
          guardian: person.guardian || null,
          consentStatus: person.consentStatus,
          limitedMode: Boolean(person.limitedMode),
          resumeKey: person.resumeKey || null,
          resumeUrl: person.resumeUrl || null,
          invalidResumeLink: Boolean(person.invalidResumeLink),
          linkedinUrl: person.linkedinUrl || null,
        }
      : null,
    program: program
      ? ({ ...program, id: program._id.toString(), _id: undefined } as Record<string, any>)
      : null,
    attendance: attendance.map((a) => ({ ...a, id: a._id.toString(), _id: undefined }) as Record<string, any>),
    leaves: leaves.map((l) => ({ ...l, id: l._id.toString(), _id: undefined }) as Record<string, any>),
    employees,
    siblingApplications: siblingApps.map((s) => ({
      id: s._id.toString(),
      applicationNo: s.applicationNo,
      targetRole: s.targetRole,
      stage: s.stage,
      createdAt: s.createdAt,
    })),
  };
}

export async function updateInternshipApplication(
  id: string,
  patch: Record<string, any>,
  actor: { userId: string; name?: string }
) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid application ID.");
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS);
  const existing = await col.findOne({ _id: new ObjectId(id) });
  if (!existing) throw new Error("Internship application not found.");

  const now = new Date();
  const updateData: Record<string, any> = {
    updatedBy: actor.userId,
    updatedAt: now,
  };
  const pushData: Record<string, any> = {};

  if (patch.stage && patch.stage !== existing.stage) {
    if (!INTERNSHIP_STAGES.includes(patch.stage)) {
      throw new Error(`Invalid internship stage: ${patch.stage}`);
    }
    updateData.stage = patch.stage;
    if (patch.stage === "JOINED" && !existing.joinedAt) {
      updateData.joinedAt = now;
    }
    if (patch.stage === "COMPLETED" && !existing.completedAt) {
      updateData.completedAt = now;
    }
    pushData.stageHistory = {
      stage: patch.stage,
      note: patch.stageNote?.trim() || `Moved from ${existing.stage} to ${patch.stage}`,
      actorId: actor.userId,
      actorName: actor.name || "Super Admin",
      changedAt: now,
    };
  }

  if (patch.programId) {
    const programs = await ensureSeededInternshipPrograms();
    const prog = programs.find((p) => p.id === patch.programId);
    if (!prog) throw new Error("Selected program not found.");
    updateData.programId = prog.id;
    updateData.mappedProgramName = prog.title;
    updateData.isUnmappedRole = false;
  }

  if (patch.startDate !== undefined) updateData.startDate = patch.startDate;
  if (patch.endDate !== undefined) updateData.endDate = patch.endDate;
  if (patch.mentorName !== undefined) updateData.mentorName = patch.mentorName;
  if (patch.mentorEmployeeId !== undefined) {
    updateData.mentorEmployeeId = patch.mentorEmployeeId || null;
  }
  if (patch.stipendOverride !== undefined) {
    updateData.stipendOverride =
      patch.stipendOverride === null || patch.stipendOverride === ""
        ? null
        : Math.max(0, Number(patch.stipendOverride) || 0);
  }
  if (patch.interview !== undefined) updateData.interview = patch.interview;
  if (patch.joiningChecklist !== undefined) {
    updateData.joiningChecklist = patch.joiningChecklist;
  }
  if (patch.ndaAccepted !== undefined) {
    updateData.ndaAccepted = Boolean(patch.ndaAccepted);
    updateData.ndaAcceptedAt = patch.ndaAccepted ? now : null;
    updateData.ndaNotes = patch.ndaNotes || existing.ndaNotes || null;
  }

  if (patch.addTask) {
    pushData.tasks = {
      id: new ObjectId().toString(),
      title: String(patch.addTask.title || "").trim(),
      description: patch.addTask.description || "",
      dueDate: patch.addTask.dueDate || null,
      status: patch.addTask.status || "TODO",
      createdAt: now,
    };
  }
  if (patch.tasks !== undefined) {
    updateData.tasks = patch.tasks;
  }

  if (patch.addWeeklyReport) {
    pushData.weeklyReports = {
      id: new ObjectId().toString(),
      weekNumber: Number(patch.addWeeklyReport.weekNumber) || 1,
      weekStart: patch.addWeeklyReport.weekStart || now.toISOString().slice(0, 10),
      summary: String(patch.addWeeklyReport.summary || "").trim(),
      blockers: patch.addWeeklyReport.blockers || "",
      mentorRating: patch.addWeeklyReport.mentorRating || null,
      mentorComments: patch.addWeeklyReport.mentorComments || "",
      submittedAt: now,
    };
  }
  if (patch.weeklyReports !== undefined) {
    updateData.weeklyReports = patch.weeklyReports;
  }

  if (patch.evaluationRubric) {
    const scored = calculateEvaluationScore(patch.evaluationRubric);
    updateData.evaluation = {
      ...scored,
      remarks: patch.evaluationRubric.remarks || "",
      evaluatedBy: actor.userId,
      evaluatedAt: now,
    };
  }

  const updateOp: Record<string, any> = { $set: updateData };
  if (Object.keys(pushData).length > 0) {
    updateOp.$push = pushData;
  }

  const updated = await col.findOneAndUpdate(
    { _id: new ObjectId(id) },
    updateOp,
    { returnDocument: "after" }
  );

  await logPeopleAudit({
    userId: actor.userId,
    action: "INTERN_APPLICATION_UPDATE",
    entityId: id,
    newData: {
      applicationNo: existing.applicationNo,
      stage: updateData.stage || existing.stage,
    },
  });

  return updated ? { ...updated, id: (updated as any)._id.toString(), _id: undefined } : null;
}

// ─── Attendance & Leaves ─────────────────────────────────────────

export async function markInternAttendance(
  entries: Array<{
    applicationId: string;
    date: string;
    status: "PRESENT" | "ABSENT" | "HALF_DAY" | "ON_LEAVE" | "HOLIDAY";
    checkInTime?: string;
    checkOutTime?: string;
    notes?: string;
  }>,
  actorId: string
) {
  await ensurePeopleIndexes();
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.INTERN_ATTENDANCE);
  const now = new Date();
  let savedCount = 0;

  for (const entry of entries) {
    if (!ObjectId.isValid(entry.applicationId) || !entry.date) continue;
    await col.updateOne(
      { applicationId: entry.applicationId, date: entry.date },
      {
        $set: {
          applicationId: entry.applicationId,
          date: entry.date,
          status: entry.status,
          checkInTime: entry.checkInTime || null,
          checkOutTime: entry.checkOutTime || null,
          notes: entry.notes || null,
          markedBy: actorId,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    );
    savedCount++;
  }

  await logPeopleAudit({
    userId: actorId,
    action: "INTERN_ATTENDANCE_MARK",
    newData: { savedCount },
  });

  return { savedCount };
}

export async function listInternAttendance(params: {
  monthKey?: string; // YYYY-MM
  date?: string; // YYYY-MM-DD
  applicationId?: string;
}) {
  const db = await getMongoDb();
  const query: Record<string, any> = {};
  if (params.applicationId) query.applicationId = params.applicationId;
  if (params.date) query.date = params.date;
  else if (params.monthKey) {
    query.date = { $regex: `^${params.monthKey}` };
  }

  const docs = await db
    .collection(PEOPLE_COLLECTIONS.INTERN_ATTENDANCE)
    .find(query)
    .sort({ date: -1 })
    .limit(500)
    .toArray();

  return docs.map((d) => ({ ...d, id: d._id.toString(), _id: undefined }));
}

export async function createInternLeave(
  input: {
    applicationId: string;
    type: "CASUAL" | "SICK" | "ACADEMIC_EXAM" | "OTHER";
    startDate: string;
    endDate: string;
    reason: string;
  },
  actorId: string
) {
  if (!ObjectId.isValid(input.applicationId)) {
    throw new Error("Invalid applicationId.");
  }
  const db = await getMongoDb();
  const now = new Date();
  const doc = {
    applicationId: input.applicationId,
    type: input.type || "CASUAL",
    startDate: input.startDate,
    endDate: input.endDate,
    reason: input.reason?.trim() || "",
    status: "PENDING",
    createdBy: actorId,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection(PEOPLE_COLLECTIONS.INTERN_LEAVES).insertOne(doc);
  return { ...doc, id: res.insertedId.toString() };
}

export async function updateInternLeaveStatus(
  leaveId: string,
  status: "APPROVED" | "REJECTED",
  actorId: string
) {
  if (!ObjectId.isValid(leaveId)) throw new Error("Invalid leave ID.");
  const db = await getMongoDb();
  const res = await db.collection(PEOPLE_COLLECTIONS.INTERN_LEAVES).findOneAndUpdate(
    { _id: new ObjectId(leaveId) },
    { $set: { status, reviewedBy: actorId, reviewedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!res) throw new Error("Leave request not found.");
  return { ...res, id: (res as any)._id.toString(), _id: undefined };
}

// ─── Monthly Stipend Sheet (Handles Unpaid ₹0 Cleanly) ──────────

export async function generateMonthlyStipendSheet(
  params: { monthKey: string; workingDays?: number },
  actorId: string
) {
  if (!/^\d{4}-\d{2}$/.test(params.monthKey)) {
    throw new Error("monthKey must be in YYYY-MM format.");
  }

  const workingDays = Math.max(1, Math.min(31, Number(params.workingDays) || 26));
  const db = await getMongoDb();

  const [internApps, programs, attendanceDocs] = await Promise.all([
    db
      .collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS)
      .find({ stage: { $in: ["JOINED", "COMPLETED"] } })
      .toArray(),
    ensureSeededInternshipPrograms(),
    db
      .collection(PEOPLE_COLLECTIONS.INTERN_ATTENDANCE)
      .find({ date: { $regex: `^${params.monthKey}` } })
      .toArray(),
  ]);

  const programMap = new Map(programs.map((p) => [p.id, p]));
  const personIds = Array.from(
    new Set(internApps.map((a) => a.personId).filter((id) => ObjectId.isValid(id)))
  ).map((id) => new ObjectId(id));

  const people = personIds.length
    ? await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .find({ _id: { $in: personIds } })
        .toArray()
    : [];
  const personMap = new Map(people.map((p) => [p._id.toString(), p]));

  const attByApp = new Map<string, any[]>();
  for (const att of attendanceDocs) {
    const arr = attByApp.get(att.applicationId) || [];
    arr.push(att);
    attByApp.set(att.applicationId, arr);
  }

  const rows = internApps.map((app) => {
    const person = personMap.get(app.personId);
    const prog: any = app.programId ? programMap.get(app.programId) : null;

    const monthlyStipendRupees =
      app.stipendOverride !== null && app.stipendOverride !== undefined
        ? Number(app.stipendOverride) || 0
        : prog?.isPaid
        ? Number(prog.stipendAmount) || 0
        : 0;
    const isPaid = monthlyStipendRupees > 0;

    const logs = attByApp.get(app._id.toString()) || [];
    let presentDays = 0;
    let halfDays = 0;
    let leaveOrHolidayDays = 0;
    for (const l of logs) {
      if (l.status === "PRESENT") presentDays += 1;
      else if (l.status === "HALF_DAY") halfDays += 1;
      else if (l.status === "ON_LEAVE" || l.status === "HOLIDAY") leaveOrHolidayDays += 1;
    }

    // If no attendance logged yet for an unpaid intern, payableDays still cleanly defaults to workingDays or 0
    const payableDays =
      logs.length > 0
        ? Math.min(workingDays, presentDays + halfDays * 0.5 + leaveOrHolidayDays)
        : workingDays;

    const payableAmountRupees = calculateMonthlyStipendAmount({
      isPaid,
      monthlyStipendRupees,
      workingDays,
      payableDays,
    });

    let accountNumber: string | null = null;
    if (person?.bankDetails?.accountNumberEncrypted) {
      try {
        accountNumber = decryptSensitiveText(
          person.bankDetails.accountNumberEncrypted
        );
      } catch {
        accountNumber = "[KEY_ERROR]";
      }
    }

    return {
      applicationId: app._id.toString(),
      applicationNo: app.applicationNo,
      personId: app.personId,
      personNo: person?.personNo || app.personNo,
      name: person?.name || "Unknown",
      programTitle: app.mappedProgramName || app.targetRole,
      isPaid,
      monthlyStipendRupees,
      workingDays,
      payableDays,
      presentDays,
      halfDays,
      payableAmountRupees,
      bankHolderName: person?.bankDetails?.accountHolderName || person?.name || "",
      bankName: person?.bankDetails?.bankName || "",
      accountNumber: accountNumber || "",
      accountNumberMasked: maskBankAccount(accountNumber) || "",
      ifscCode: person?.bankDetails?.ifscCode || "",
      upiId: person?.bankDetails?.upiId || "",
    };
  });

  const totalPayableRupees = roundMoney(
    rows.reduce((sum, r) => sum + r.payableAmountRupees, 0)
  );

  const now = new Date();
  await db.collection(PEOPLE_COLLECTIONS.STIPEND_RUNS).updateOne(
    { monthKey: params.monthKey },
    {
      $set: {
        monthKey: params.monthKey,
        workingDays,
        totalInterns: rows.length,
        totalPayableRupees,
        rows,
        generatedBy: actorId,
        generatedAt: now,
      },
    },
    { upsert: true }
  );

  await logPeopleAudit({
    userId: actorId,
    action: "INTERN_STIPEND_GENERATE",
    entityId: params.monthKey,
    newData: { totalInterns: rows.length, totalPayableRupees },
  });

  // Mask full account numbers in screen/JSON output; full numbers are only returned by export
  const maskedRows = rows.map(({ accountNumber: _full, ...rest }) => rest);

  return {
    monthKey: params.monthKey,
    workingDays,
    totalInterns: rows.length,
    totalPayableRupees,
    rows: maskedRows,
    exportRows: rows,
  };
}
