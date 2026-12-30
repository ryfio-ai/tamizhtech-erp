import dns from "dns";
import { ObjectId } from "mongodb";
import { hash } from "bcryptjs";
import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getMongoDb } from "@/lib/mongodb";
import { generateEmployeeId, getNextSequenceNumber } from "@/lib/sequence";
import { encryptSensitiveText, decryptSensitiveText } from "@/lib/people/crypto";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";

export const HR_COLLECTIONS = {
  PROFILES: "hr_staff_profiles",
  ATTENDANCE: "hr_staff_attendance",
  LEAVES: "hr_staff_leaves",
  PAYROLL: "hr_staff_payroll",
} as const;

export type StaffType = "FULL_TIME" | "INTERN";
export type StaffStatus = "ACTIVE" | "PROBATION" | "ON_LEAVE" | "COMPLETED" | "EXITED" | "INACTIVE";
export type CompensationType = "MONTHLY_SALARY" | "MONTHLY_STIPEND" | "UNPAID";
export type AttendanceStatus = "PRESENT" | "HALF_DAY" | "WFH" | "ABSENT" | "ON_LEAVE" | "HOLIDAY";
export type LeaveType = "CASUAL" | "SICK" | "EARNED" | "UNPAID" | "COMP_OFF";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED";
export type PayrollStatus = "DRAFT" | "APPROVED" | "PAID";

export interface StaffSalaryInput {
  compensationType?: CompensationType;
  basicSalary?: number;
  hra?: number;
  allowances?: number;
  deductions?: number;
  bankName?: string;
  accountNo?: string;
  ifscCode?: string;
  upiId?: string;
  panNo?: string;
}

export interface StaffMemberInput {
  firstName: string;
  lastName: string;
  staffType?: StaffType;
  designation: string;
  department: string;
  status?: string;
  email?: string;
  phone?: string;
  dob?: string;
  gender?: string;
  address?: string;
  joiningDate?: string;
  endDate?: string;
  workMode?: string;
  reportingManager?: string;
  educationOrCollege?: string;
  skills?: string;
  notes?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  linkedPersonId?: string;
  salary?: StaffSalaryInput;
  // ERP login options
  userId?: string;
  password?: string;
  role?: string;
}

export interface HrActor {
  userId: string;
  email: string;
  name: string;
}

let hrIndexesEnsured = false;

async function getHrDb() {
  try {
    return await getMongoDb();
  } catch (err: any) {
    if (String(err?.message || "").includes("querySrv") || err?.code === "ECONNREFUSED") {
      try {
        dns.setServers(["8.8.8.8", "1.1.1.1"]);
      } catch {}
      return await getMongoDb();
    }
    throw err;
  }
}

export async function ensureHrIndexes(): Promise<void> {
  if (hrIndexesEnsured) return;
  const db = await getHrDb();
  await Promise.all([
    db.collection(HR_COLLECTIONS.PROFILES).createIndex({ employeeObjectId: 1 }, { unique: true, name: "hr_emp_obj_unique" }),
    db.collection(HR_COLLECTIONS.ATTENDANCE).createIndex({ employeeObjectId: 1, dateKey: 1 }, { unique: true, name: "hr_att_emp_date_unique" }),
    db.collection(HR_COLLECTIONS.ATTENDANCE).createIndex({ dateKey: 1 }, { name: "hr_att_date_idx" }),
    db.collection(HR_COLLECTIONS.LEAVES).createIndex({ status: 1, startDate: -1 }, { name: "hr_leave_status_date_idx" }),
    db.collection(HR_COLLECTIONS.LEAVES).createIndex({ employeeObjectId: 1, startDate: -1 }, { name: "hr_leave_emp_date_idx" }),
    db.collection(HR_COLLECTIONS.PAYROLL).createIndex({ employeeObjectId: 1, monthKey: 1 }, { unique: true, name: "hr_payroll_emp_month_unique" }),
    db.collection(HR_COLLECTIONS.PAYROLL).createIndex({ monthKey: 1 }, { name: "hr_payroll_month_idx" }),
  ]);
  hrIndexesEnsured = true;
}

function getIstTodayKey(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function getIstCurrentMonthKey(): string {
  return getIstTodayKey().slice(0, 7);
}

function cleanOptString(v?: string | null): string | null {
  const s = (v || "").trim();
  return s ? s : null;
}

function maskTail(val?: string | null, visibleDigits = 4): string | null {
  const s = (val || "").trim();
  if (!s) return null;
  if (s.length <= visibleDigits) return "•".repeat(s.length);
  return `${"•".repeat(Math.max(4, s.length - visibleDigits))}${s.slice(-visibleDigits)}`;
}

function tryEncrypt(plain?: string | null): string | null {
  const s = cleanOptString(plain);
  if (!s) return null;
  if (process.env.PEOPLE_ENCRYPTION_KEY?.trim()) {
    return encryptSensitiveText(s);
  }
  return s;
}

function tryDecrypt(stored?: string | null): string | null {
  if (!stored) return null;
  if (stored.startsWith("enc:v1:") || stored.startsWith("enc:v2:")) {
    try {
      return decryptSensitiveText(stored);
    } catch {
      return null;
    }
  }
  return stored;
}

function isRedactedMask(val?: string | null): boolean {
  return Boolean(val && val.includes("•"));
}

function roundMoney(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function computeSalaryBreakdown(salary?: StaffSalaryInput | null, staffType: StaffType = "FULL_TIME") {
  const compensationType: CompensationType =
    salary?.compensationType || (staffType === "INTERN" ? "MONTHLY_STIPEND" : "MONTHLY_SALARY");
  if (compensationType === "UNPAID") {
    return {
      compensationType,
      basicSalary: 0,
      hra: 0,
      allowances: 0,
      deductions: 0,
      grossMonthly: 0,
      netMonthly: 0,
    };
  }
  const basicSalary = roundMoney(Number(salary?.basicSalary || 0));
  const hra = roundMoney(Number(salary?.hra || 0));
  const allowances = roundMoney(Number(salary?.allowances || 0));
  const deductions = roundMoney(Number(salary?.deductions || 0));
  const grossMonthly = roundMoney(basicSalary + hra + allowances);
  const netMonthly = roundMoney(Math.max(0, grossMonthly - deductions));
  return {
    compensationType,
    basicSalary,
    hra,
    allowances,
    deductions,
    grossMonthly,
    netMonthly,
  };
}

async function writeHrAudit(actor: HrActor, action: string, entityId: string, oldData?: unknown, newData?: unknown) {
  try {
    if (!actor.userId || !ObjectId.isValid(actor.userId)) return;
    await prisma.auditLog.create({
      data: {
        userId: actor.userId,
        action,
        module: "HR",
        entityId,
        oldData: oldData !== undefined ? JSON.stringify(oldData) : null,
        newData: newData !== undefined ? JSON.stringify(newData) : null,
      },
    });
  } catch (err) {
    console.warn("[HR AuditLog] non-fatal write failure:", (err as any)?.message);
  }
}

function serializeStaffSummary(emp: any, prof: any, todayAtt: any) {
  const staffType: StaffType = prof?.staffType === "INTERN" ? "INTERN" : "FULL_TIME";
  const sal = prof?.salary || {};
  const breakdown = computeSalaryBreakdown(sal, staffType);

  return {
    id: emp.id,
    employeeId: emp.employeeId,
    firstName: emp.firstName,
    lastName: emp.lastName,
    fullName: `${emp.firstName} ${emp.lastName}`.trim(),
    staffType,
    designation: emp.designation,
    department: emp.department,
    status: emp.status,
    email: prof?.email || emp.user?.email || null,
    phone: prof?.phone || null,
    joiningDate: prof?.joiningDate || null,
    endDate: prof?.endDate || null,
    workMode: prof?.workMode || "ONSITE",
    reportingManager: prof?.reportingManager || null,
    educationOrCollege: prof?.educationOrCollege || null,
    linkedPersonId: prof?.linkedPersonId || null,
    todayAttendance: todayAtt?.status || null,
    salary: {
      ...breakdown,
      bankName: sal.bankName || null,
      accountNoMasked: sal.accountNoMasked || null,
      ifscCode: sal.ifscCode || null,
      upiId: sal.upiId || null,
      panNoMasked: sal.panNoMasked || null,
    },
    user: emp.user || null,
    hasProfile: Boolean(prof),
  };
}

export async function listStaffDirectory() {
  await ensureHrIndexes();
  const db = await getHrDb();
  const todayKey = getIstTodayKey();

  const [employees, profiles, todayAttendance, pendingLeavesCount] = await Promise.all([
    prisma.employee.findMany({
      include: {
        user: { select: { id: true, name: true, email: true, role: true, status: true } },
      },
      orderBy: { employeeId: "asc" },
    }),
    db.collection(HR_COLLECTIONS.PROFILES).find({}).toArray(),
    db.collection(HR_COLLECTIONS.ATTENDANCE).find({ dateKey: todayKey }).toArray(),
    db.collection(HR_COLLECTIONS.LEAVES).countDocuments({ status: "PENDING" }),
  ]);

  const profMap = new Map<string, any>();
  for (const p of profiles) profMap.set(String(p.employeeObjectId), p);

  const attMap = new Map<string, any>();
  for (const a of todayAttendance) attMap.set(String(a.employeeObjectId), a);

  const items = employees.map((e) => serializeStaffSummary(e, profMap.get(e.id), attMap.get(e.id)));

  // Active joined interns in People module not yet linked in HR Staff Directory
  const linkedPersonIds = new Set(
    items.map((i) => i.linkedPersonId).filter((v): v is string => Boolean(v))
  );
  let availableJoinedInterns: Array<Record<string, any>> = [];
  try {
    const joinedApps = await db
      .collection(PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS)
      .find({ stage: { $in: ["SELECTED", "OFFERED", "JOINED"] } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    const candidatePersonIds = joinedApps
      .map((a) => String(a.personId || ""))
      .filter((pid) => pid && !linkedPersonIds.has(pid) && ObjectId.isValid(pid));
    if (candidatePersonIds.length > 0) {
      const personDocs = await db
        .collection(PEOPLE_COLLECTIONS.PROFILES)
        .find({ _id: { $in: candidatePersonIds.map((id) => new ObjectId(id)) }, status: { $ne: "ERASED" } })
        .toArray();
      const personMap = new Map(personDocs.map((p) => [String(p._id), p]));
      const seenP = new Set<string>();
      for (const app of joinedApps) {
        const pid = String(app.personId || "");
        if (seenP.has(pid) || linkedPersonIds.has(pid)) continue;
        const p = personMap.get(pid);
        if (!p) continue;
        seenP.add(pid);
        const parts = String(p.fullName || "").trim().split(/\s+/);
        availableJoinedInterns.push({
          personId: pid,
          applicationNo: app.applicationNo || null,
          stage: app.stage,
          firstName: parts[0] || p.fullName || "",
          lastName: parts.slice(1).join(" ") || "-",
          fullName: p.fullName || "",
          email: p.email || "",
          phone: p.phone || "",
          designation: app.targetRole || app.programTitle || "Robotics Intern",
          department: "R&D",
          joiningDate: app.startDate || (app.joinedAt ? String(app.joinedAt).slice(0, 10) : ""),
          endDate: app.endDate || "",
          educationOrCollege: p.collegeName || p.institution || "",
          stipendAmount: Number(app.stipendAmount || 0),
        });
      }
    }
  } catch {
    availableJoinedInterns = [];
  }

  const activeItems = items.filter((i) => !["EXITED", "INACTIVE", "COMPLETED"].includes(i.status));
  const fullTimeCount = items.filter((i) => i.staffType === "FULL_TIME").length;
  const internCount = items.filter((i) => i.staffType === "INTERN").length;
  const monthlyPayrollCommitment = roundMoney(
    activeItems.reduce((sum, i) => sum + Number(i.salary?.netMonthly || 0), 0)
  );
  const presentTodayCount = items.filter((i) =>
    ["PRESENT", "WFH", "HALF_DAY"].includes(String(i.todayAttendance || ""))
  ).length;
  const departmentsCount = new Set(items.map((i) => i.department).filter(Boolean)).size;

  return {
    items,
    availableJoinedInterns,
    summary: {
      totalStaff: items.length,
      activeCount: activeItems.length,
      fullTimeCount,
      internCount,
      departmentsCount,
      monthlyPayrollCommitment,
      presentTodayCount,
      pendingLeavesCount,
      todayKey,
    },
  };
}

export async function getStaffMemberById(id: string, options?: { revealBank?: boolean }) {
  if (!ObjectId.isValid(id)) return null;
  await ensureHrIndexes();
  const db = await getHrDb();

  const emp = await prisma.employee.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, role: true, status: true } },
    },
  });
  if (!emp) return null;

  const currentMonthKey = getIstCurrentMonthKey();
  const [prof, recentAttendance, leaves, payrolls] = await Promise.all([
    db.collection(HR_COLLECTIONS.PROFILES).findOne({ employeeObjectId: id }),
    db
      .collection(HR_COLLECTIONS.ATTENDANCE)
      .find({ employeeObjectId: id })
      .sort({ dateKey: -1 })
      .limit(45)
      .toArray(),
    db
      .collection(HR_COLLECTIONS.LEAVES)
      .find({ employeeObjectId: id })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray(),
    db
      .collection(HR_COLLECTIONS.PAYROLL)
      .find({ employeeObjectId: id })
      .sort({ monthKey: -1 })
      .limit(12)
      .toArray(),
  ]);

  const staffType: StaffType = prof?.staffType === "INTERN" ? "INTERN" : "FULL_TIME";
  const sal = prof?.salary || {};
  const breakdown = computeSalaryBreakdown(sal, staffType);

  const reveal = Boolean(options?.revealBank);
  const decryptedAccount = reveal ? tryDecrypt(sal.accountNoEncrypted) : null;
  const decryptedPan = reveal ? tryDecrypt(sal.panNoEncrypted) : null;

  const monthAtt = recentAttendance.filter((a) => String(a.dateKey || "").startsWith(currentMonthKey));
  const attendanceStats = {
    monthKey: currentMonthKey,
    present: monthAtt.filter((a) => a.status === "PRESENT").length,
    wfh: monthAtt.filter((a) => a.status === "WFH").length,
    halfDay: monthAtt.filter((a) => a.status === "HALF_DAY").length,
    absent: monthAtt.filter((a) => a.status === "ABSENT").length,
    onLeave: monthAtt.filter((a) => a.status === "ON_LEAVE").length,
  };

  return {
    id: emp.id,
    employeeId: emp.employeeId,
    firstName: emp.firstName,
    lastName: emp.lastName,
    fullName: `${emp.firstName} ${emp.lastName}`.trim(),
    staffType,
    designation: emp.designation,
    department: emp.department,
    status: emp.status,
    email: prof?.email || emp.user?.email || "",
    phone: prof?.phone || "",
    dob: prof?.dob || "",
    gender: prof?.gender || "",
    address: prof?.address || "",
    joiningDate: prof?.joiningDate || "",
    endDate: prof?.endDate || "",
    workMode: prof?.workMode || "ONSITE",
    reportingManager: prof?.reportingManager || "",
    educationOrCollege: prof?.educationOrCollege || "",
    skills: prof?.skills || "",
    notes: prof?.notes || "",
    emergencyContactName: prof?.emergencyContactName || "",
    emergencyContactPhone: prof?.emergencyContactPhone || "",
    linkedPersonId: prof?.linkedPersonId || "",
    salary: {
      ...breakdown,
      bankName: sal.bankName || "",
      accountNoMasked: sal.accountNoMasked || "",
      accountNo: reveal ? decryptedAccount || "" : sal.accountNoMasked || "",
      ifscCode: sal.ifscCode || "",
      upiId: sal.upiId || "",
      panNoMasked: sal.panNoMasked || "",
      panNo: reveal ? decryptedPan || "" : sal.panNoMasked || "",
    },
    user: emp.user || null,
    attendanceStats,
    recentAttendance: recentAttendance.map((a) => ({
      dateKey: a.dateKey,
      status: a.status,
      checkIn: a.checkIn || "",
      checkOut: a.checkOut || "",
      notes: a.notes || "",
    })),
    leaves: leaves.map((l) => ({
      id: String(l._id),
      leaveType: l.leaveType,
      startDate: l.startDate,
      endDate: l.endDate,
      days: l.days,
      reason: l.reason || "",
      status: l.status,
      reviewNote: l.reviewNote || "",
      createdAt: l.createdAt,
    })),
    payrolls: payrolls.map((p) => ({
      id: String(p._id),
      monthKey: p.monthKey,
      netPayable: p.netPayable,
      status: p.status,
      paidAt: p.paidAt || null,
      paymentRef: p.paymentRef || "",
    })),
  };
}

export async function createStaffMember(input: StaffMemberInput, actor: HrActor) {
  await ensureHrIndexes();
  const db = await getHrDb();

  const staffType: StaffType = input.staffType === "INTERN" ? "INTERN" : "FULL_TIME";
  const employeeId =
    staffType === "INTERN"
      ? `TT-INT-${String(await getNextSequenceNumber("INTERN_STAFF", "TT-INT")).padStart(4, "0")}`
      : await generateEmployeeId();

  // Optional ERP platform login creation (pre-hash outside DB transaction to avoid timeout)
  const loginEmail = cleanOptString(input.email);
  const rawPassword = cleanOptString(input.password);
  if (rawPassword && !loginEmail) {
    throw new Error("Login email is required when setting an ERP password.");
  }

  let preHashedPassword: string | null = null;
  if (loginEmail && rawPassword) {
    const existingUser = await prisma.user.findUnique({ where: { email: loginEmail.toLowerCase() } });
    if (existingUser) {
      throw new Error(`An ERP user account with email '${loginEmail}' already exists.`);
    }
    preHashedPassword = await hash(rawPassword, 12);
  }

  let employee: any;
  if (preHashedPassword && loginEmail) {
    employee = await prisma.$transaction(
      async (tx) => {
        const user = await tx.user.create({
          data: {
            name: `${input.firstName} ${input.lastName}`.trim(),
            email: loginEmail.toLowerCase(),
            passwordHash: preHashedPassword,
            role: (input.role as UserRole) || "VIEWER",
            status: "ACTIVE",
          },
        });
        return tx.employee.create({
          data: {
            employeeId,
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            designation: input.designation.trim(),
            department: input.department.trim(),
            status: input.status || "ACTIVE",
            userId: user.id,
          },
          include: {
            user: { select: { id: true, name: true, email: true, role: true, status: true } },
          },
        });
      },
      { maxWait: 10000, timeout: 15000 }
    );
  } else {
    const resolvedUserId = (input.userId || "").trim();
    employee = await prisma.employee.create({
      data: {
        employeeId,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        designation: input.designation.trim(),
        department: input.department.trim(),
        status: input.status || "ACTIVE",
        ...(resolvedUserId ? { userId: resolvedUserId } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true, status: true } },
      },
    });
  }

  const salIn = input.salary || {};
  const breakdown = computeSalaryBreakdown(salIn, staffType);
  const cleanAccount = cleanOptString(salIn.accountNo);
  const cleanPan = cleanOptString(salIn.panNo)?.toUpperCase() || null;

  const profileDoc = {
    employeeObjectId: employee.id,
    employeeCode: employee.employeeId,
    staffType,
    email: loginEmail?.toLowerCase() || null,
    phone: cleanOptString(input.phone),
    dob: cleanOptString(input.dob),
    gender: cleanOptString(input.gender),
    address: cleanOptString(input.address),
    joiningDate: cleanOptString(input.joiningDate),
    endDate: cleanOptString(input.endDate),
    workMode: cleanOptString(input.workMode) || "ONSITE",
    reportingManager: cleanOptString(input.reportingManager),
    educationOrCollege: cleanOptString(input.educationOrCollege),
    skills: cleanOptString(input.skills),
    notes: cleanOptString(input.notes),
    emergencyContactName: cleanOptString(input.emergencyContactName),
    emergencyContactPhone: cleanOptString(input.emergencyContactPhone),
    linkedPersonId: cleanOptString(input.linkedPersonId),
    salary: {
      ...breakdown,
      bankName: cleanOptString(salIn.bankName),
      accountNoEncrypted: cleanAccount ? tryEncrypt(cleanAccount) : null,
      accountNoMasked: cleanAccount ? maskTail(cleanAccount, 4) : null,
      ifscCode: cleanOptString(salIn.ifscCode)?.toUpperCase() || null,
      upiId: cleanOptString(salIn.upiId),
      panNoEncrypted: cleanPan ? tryEncrypt(cleanPan) : null,
      panNoMasked: cleanPan ? maskTail(cleanPan, 4) : null,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    updatedBy: actor.userId,
  };

  await db
    .collection(HR_COLLECTIONS.PROFILES)
    .updateOne({ employeeObjectId: employee.id }, { $set: profileDoc }, { upsert: true });

  await writeHrAudit(actor, "EMPLOYEE_CREATED", employee.id, undefined, {
    employeeId: employee.employeeId,
    name: `${employee.firstName} ${employee.lastName}`,
    staffType,
    designation: employee.designation,
    department: employee.department,
  });

  return serializeStaffSummary(employee, profileDoc, null);
}

export async function updateStaffMember(id: string, input: Partial<StaffMemberInput>, actor: HrActor) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid employee ID.");
  await ensureHrIndexes();
  const db = await getHrDb();

  const existing = await prisma.employee.findUnique({
    where: { id },
    include: { user: { select: { id: true, name: true, email: true, role: true, status: true } } },
  });
  if (!existing) throw new Error("Employee record not found.");

  const existingProf = await db.collection(HR_COLLECTIONS.PROFILES).findOne({ employeeObjectId: id });
  const staffType: StaffType =
    input.staffType !== undefined
      ? input.staffType === "INTERN"
        ? "INTERN"
        : "FULL_TIME"
      : existingProf?.staffType === "INTERN"
      ? "INTERN"
      : "FULL_TIME";

  const employee = await prisma.employee.update({
    where: { id },
    data: {
      ...(input.firstName !== undefined ? { firstName: input.firstName.trim() } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName.trim() } : {}),
      ...(input.designation !== undefined ? { designation: input.designation.trim() } : {}),
      ...(input.department !== undefined ? { department: input.department.trim() } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: {
      user: { select: { id: true, name: true, email: true, role: true, status: true } },
    },
  });

  // Update linked ERP User role if provided
  if (existing.userId && input.role) {
    await prisma.user
      .update({
        where: { id: existing.userId },
        data: { role: input.role as UserRole },
      })
      .catch(() => {});
  }

  const prevSal = existingProf?.salary || {};
  const salIn = input.salary;
  const nextBreakdown = salIn
    ? computeSalaryBreakdown(
        {
          compensationType: salIn.compensationType ?? prevSal.compensationType,
          basicSalary: salIn.basicSalary ?? prevSal.basicSalary,
          hra: salIn.hra ?? prevSal.hra,
          allowances: salIn.allowances ?? prevSal.allowances,
          deductions: salIn.deductions ?? prevSal.deductions,
        },
        staffType
      )
    : computeSalaryBreakdown(prevSal, staffType);

  let accountNoEncrypted = prevSal.accountNoEncrypted || null;
  let accountNoMasked = prevSal.accountNoMasked || null;
  if (salIn && salIn.accountNo !== undefined && !isRedactedMask(salIn.accountNo)) {
    const cleanAcc = cleanOptString(salIn.accountNo);
    accountNoEncrypted = cleanAcc ? tryEncrypt(cleanAcc) : null;
    accountNoMasked = cleanAcc ? maskTail(cleanAcc, 4) : null;
  }

  let panNoEncrypted = prevSal.panNoEncrypted || null;
  let panNoMasked = prevSal.panNoMasked || null;
  if (salIn && salIn.panNo !== undefined && !isRedactedMask(salIn.panNo)) {
    const cleanPan = cleanOptString(salIn.panNo)?.toUpperCase() || null;
    panNoEncrypted = cleanPan ? tryEncrypt(cleanPan) : null;
    panNoMasked = cleanPan ? maskTail(cleanPan, 4) : null;
  }

  const nextProf = {
    employeeObjectId: id,
    employeeCode: employee.employeeId,
    staffType,
    email: input.email !== undefined ? cleanOptString(input.email)?.toLowerCase() || null : existingProf?.email ?? employee.user?.email ?? null,
    phone: input.phone !== undefined ? cleanOptString(input.phone) : existingProf?.phone ?? null,
    dob: input.dob !== undefined ? cleanOptString(input.dob) : existingProf?.dob ?? null,
    gender: input.gender !== undefined ? cleanOptString(input.gender) : existingProf?.gender ?? null,
    address: input.address !== undefined ? cleanOptString(input.address) : existingProf?.address ?? null,
    joiningDate: input.joiningDate !== undefined ? cleanOptString(input.joiningDate) : existingProf?.joiningDate ?? null,
    endDate: input.endDate !== undefined ? cleanOptString(input.endDate) : existingProf?.endDate ?? null,
    workMode: input.workMode !== undefined ? cleanOptString(input.workMode) || "ONSITE" : existingProf?.workMode ?? "ONSITE",
    reportingManager: input.reportingManager !== undefined ? cleanOptString(input.reportingManager) : existingProf?.reportingManager ?? null,
    educationOrCollege: input.educationOrCollege !== undefined ? cleanOptString(input.educationOrCollege) : existingProf?.educationOrCollege ?? null,
    skills: input.skills !== undefined ? cleanOptString(input.skills) : existingProf?.skills ?? null,
    notes: input.notes !== undefined ? cleanOptString(input.notes) : existingProf?.notes ?? null,
    emergencyContactName: input.emergencyContactName !== undefined ? cleanOptString(input.emergencyContactName) : existingProf?.emergencyContactName ?? null,
    emergencyContactPhone: input.emergencyContactPhone !== undefined ? cleanOptString(input.emergencyContactPhone) : existingProf?.emergencyContactPhone ?? null,
    linkedPersonId: input.linkedPersonId !== undefined ? cleanOptString(input.linkedPersonId) : existingProf?.linkedPersonId ?? null,
    salary: {
      ...nextBreakdown,
      bankName: salIn?.bankName !== undefined ? cleanOptString(salIn.bankName) : prevSal.bankName ?? null,
      accountNoEncrypted,
      accountNoMasked,
      ifscCode: salIn?.ifscCode !== undefined ? cleanOptString(salIn.ifscCode)?.toUpperCase() || null : prevSal.ifscCode ?? null,
      upiId: salIn?.upiId !== undefined ? cleanOptString(salIn.upiId) : prevSal.upiId ?? null,
      panNoEncrypted,
      panNoMasked,
    },
    createdAt: existingProf?.createdAt || new Date(),
    updatedAt: new Date(),
    updatedBy: actor.userId,
  };

  await db
    .collection(HR_COLLECTIONS.PROFILES)
    .updateOne({ employeeObjectId: id }, { $set: nextProf }, { upsert: true });

  await writeHrAudit(
    actor,
    "EMPLOYEE_UPDATED",
    id,
    {
      employeeId: existing.employeeId,
      name: `${existing.firstName} ${existing.lastName}`,
      designation: existing.designation,
      department: existing.department,
      status: existing.status,
    },
    {
      employeeId: employee.employeeId,
      name: `${employee.firstName} ${employee.lastName}`,
      staffType,
      designation: employee.designation,
      department: employee.department,
      status: employee.status,
      netMonthly: nextBreakdown.netMonthly,
    }
  );

  return getStaffMemberById(id, { revealBank: false });
}

export async function deleteStaffMember(id: string, actor: HrActor) {
  if (!ObjectId.isValid(id)) throw new Error("Invalid employee ID.");
  await ensureHrIndexes();
  const db = await getHrDb();

  const existing = await prisma.employee.findUnique({ where: { id } });
  if (!existing) throw new Error("Employee record not found.");
  if (existing.userId && existing.userId === actor.userId) {
    throw new Error("Cannot delete your own currently signed-in employee record.");
  }

  // Delete dependent records first to leave zero orphans
  await Promise.all([
    db.collection(HR_COLLECTIONS.PROFILES).deleteMany({ employeeObjectId: id }),
    db.collection(HR_COLLECTIONS.ATTENDANCE).deleteMany({ employeeObjectId: id }),
    db.collection(HR_COLLECTIONS.LEAVES).deleteMany({ employeeObjectId: id }),
    db.collection(HR_COLLECTIONS.PAYROLL).deleteMany({ employeeObjectId: id }),
    prisma.attendance.deleteMany({ where: { employeeId: id } }),
    prisma.leaveRequest.deleteMany({ where: { employeeId: id } }),
    prisma.payroll.deleteMany({ where: { employeeId: id } }),
  ]);

  if (existing.userId) {
    await prisma.user
      .update({
        where: { id: existing.userId },
        data: { status: "INACTIVE" },
      })
      .catch(() => {});
  }

  await prisma.employee.delete({ where: { id } });

  await writeHrAudit(actor, "EMPLOYEE_DELETED", id, {
    employeeId: existing.employeeId,
    name: `${existing.firstName} ${existing.lastName}`,
    designation: existing.designation,
    department: existing.department,
  });

  return { deletedId: id, employeeId: existing.employeeId };
}

// ─── Attendance ───────────────────────────────────────────────────────────────

export async function getAttendanceRegister(params: { dateKey?: string; monthKey?: string }) {
  await ensureHrIndexes();
  const db = await getHrDb();

  const dateKey = params.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(params.dateKey) ? params.dateKey : getIstTodayKey();
  const monthKey = params.monthKey && /^\d{4}-\d{2}$/.test(params.monthKey) ? params.monthKey : dateKey.slice(0, 7);

  const [employees, profiles, dayRows, monthRows] = await Promise.all([
    prisma.employee.findMany({ orderBy: { employeeId: "asc" } }),
    db.collection(HR_COLLECTIONS.PROFILES).find({}).toArray(),
    db.collection(HR_COLLECTIONS.ATTENDANCE).find({ dateKey }).toArray(),
    db
      .collection(HR_COLLECTIONS.ATTENDANCE)
      .find({ dateKey: { $regex: `^${monthKey}-` } })
      .toArray(),
  ]);

  const profMap = new Map(profiles.map((p) => [String(p.employeeObjectId), p]));
  const dayMap = new Map(dayRows.map((d) => [String(d.employeeObjectId), d]));

  const dailyRoster = employees
    .filter((e) => !["EXITED", "INACTIVE"].includes(e.status))
    .map((e) => {
      const p = profMap.get(e.id);
      const d = dayMap.get(e.id);
      return {
        employeeObjectId: e.id,
        employeeId: e.employeeId,
        fullName: `${e.firstName} ${e.lastName}`.trim(),
        staffType: p?.staffType === "INTERN" ? "INTERN" : "FULL_TIME",
        designation: e.designation,
        department: e.department,
        status: (d?.status || "") as string,
        checkIn: d?.checkIn || "",
        checkOut: d?.checkOut || "",
        notes: d?.notes || "",
        marked: Boolean(d),
      };
    });

  const monthlySummary = employees.map((e) => {
    const p = profMap.get(e.id);
    const mine = monthRows.filter((r) => String(r.employeeObjectId) === e.id);
    return {
      employeeObjectId: e.id,
      employeeId: e.employeeId,
      fullName: `${e.firstName} ${e.lastName}`.trim(),
      staffType: p?.staffType === "INTERN" ? "INTERN" : "FULL_TIME",
      department: e.department,
      present: mine.filter((r) => r.status === "PRESENT").length,
      wfh: mine.filter((r) => r.status === "WFH").length,
      halfDay: mine.filter((r) => r.status === "HALF_DAY").length,
      onLeave: mine.filter((r) => r.status === "ON_LEAVE").length,
      absent: mine.filter((r) => r.status === "ABSENT").length,
      holiday: mine.filter((r) => r.status === "HOLIDAY").length,
      totalMarked: mine.length,
    };
  });

  return { dateKey, monthKey, dailyRoster, monthlySummary };
}

export async function bulkSaveAttendance(
  dateKey: string,
  entries: Array<{
    employeeObjectId: string;
    status: AttendanceStatus;
    checkIn?: string;
    checkOut?: string;
    notes?: string;
  }>,
  actor: HrActor
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new Error("Invalid date format (expected YYYY-MM-DD).");
  }
  await ensureHrIndexes();
  const db = await getHrDb();
  const validStatuses = new Set(["PRESENT", "HALF_DAY", "WFH", "ABSENT", "ON_LEAVE", "HOLIDAY"]);

  let saved = 0;
  for (const entry of entries) {
    if (!ObjectId.isValid(entry.employeeObjectId) || !validStatuses.has(entry.status)) continue;
    await db.collection(HR_COLLECTIONS.ATTENDANCE).updateOne(
      { employeeObjectId: entry.employeeObjectId, dateKey },
      {
        $set: {
          employeeObjectId: entry.employeeObjectId,
          dateKey,
          status: entry.status,
          checkIn: cleanOptString(entry.checkIn),
          checkOut: cleanOptString(entry.checkOut),
          notes: cleanOptString(entry.notes),
          markedBy: actor.userId,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
    saved++;
  }

  await writeHrAudit(actor, "ATTENDANCE_SAVED", dateKey, undefined, { dateKey, count: saved });
  return { dateKey, saved };
}

// ─── Leave Requests ───────────────────────────────────────────────────────────

function countInclusiveDays(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`);
  const e = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
    throw new Error("Invalid leave date range.");
  }
  return Math.floor((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
}

function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cur <= end && out.length < 60) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export async function listLeaveRequests(statusFilter?: string) {
  await ensureHrIndexes();
  const db = await getHrDb();
  const query: any = {};
  if (statusFilter && statusFilter !== "ALL") query.status = statusFilter;
  const rows = await db
    .collection(HR_COLLECTIONS.LEAVES)
    .find(query)
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return rows.map((r) => ({
    id: String(r._id),
    employeeObjectId: r.employeeObjectId,
    employeeCode: r.employeeCode,
    employeeName: r.employeeName,
    staffType: r.staffType || "FULL_TIME",
    leaveType: r.leaveType,
    startDate: r.startDate,
    endDate: r.endDate,
    days: r.days,
    reason: r.reason || "",
    status: r.status,
    reviewNote: r.reviewNote || "",
    reviewedBy: r.reviewedBy || null,
    reviewedAt: r.reviewedAt || null,
    createdAt: r.createdAt,
  }));
}

export async function createLeaveRequest(
  input: {
    employeeObjectId: string;
    leaveType: LeaveType;
    startDate: string;
    endDate: string;
    reason?: string;
  },
  actor: HrActor
) {
  if (!ObjectId.isValid(input.employeeObjectId)) throw new Error("Invalid employee selected.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) {
    throw new Error("Invalid leave dates (expected YYYY-MM-DD).");
  }
  const days = countInclusiveDays(input.startDate, input.endDate);

  await ensureHrIndexes();
  const db = await getHrDb();
  const emp = await prisma.employee.findUnique({ where: { id: input.employeeObjectId } });
  if (!emp) throw new Error("Employee not found.");
  const prof = await db.collection(HR_COLLECTIONS.PROFILES).findOne({ employeeObjectId: emp.id });

  const doc = {
    employeeObjectId: emp.id,
    employeeCode: emp.employeeId,
    employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
    staffType: prof?.staffType === "INTERN" ? "INTERN" : "FULL_TIME",
    leaveType: input.leaveType,
    startDate: input.startDate,
    endDate: input.endDate,
    days,
    reason: cleanOptString(input.reason) || "",
    status: "PENDING" as LeaveStatus,
    createdBy: actor.userId,
    createdAt: new Date(),
  };

  const ins = await db.collection(HR_COLLECTIONS.LEAVES).insertOne(doc);
  await writeHrAudit(actor, "LEAVE_REQUEST_CREATED", String(ins.insertedId), undefined, {
    employeeId: emp.employeeId,
    leaveType: input.leaveType,
    startDate: input.startDate,
    endDate: input.endDate,
    days,
  });

  return { id: String(ins.insertedId), ...doc };
}

export async function reviewLeaveRequest(
  leaveId: string,
  decision: "APPROVED" | "REJECTED",
  reviewNote: string | undefined,
  actor: HrActor
) {
  if (!ObjectId.isValid(leaveId)) throw new Error("Invalid leave request ID.");
  await ensureHrIndexes();
  const db = await getHrDb();
  const col = db.collection(HR_COLLECTIONS.LEAVES);

  const existing = await col.findOne({ _id: new ObjectId(leaveId) });
  if (!existing) throw new Error("Leave request not found.");

  await col.updateOne(
    { _id: new ObjectId(leaveId) },
    {
      $set: {
        status: decision,
        reviewNote: cleanOptString(reviewNote) || "",
        reviewedBy: actor.name || actor.userId,
        reviewedAt: new Date(),
      },
    }
  );

  // If approved, auto-mark ON_LEAVE across those attendance dates
  if (decision === "APPROVED") {
    const dates = enumerateDateKeys(existing.startDate, existing.endDate);
    for (const dateKey of dates) {
      await db.collection(HR_COLLECTIONS.ATTENDANCE).updateOne(
        { employeeObjectId: existing.employeeObjectId, dateKey },
        {
          $set: {
            employeeObjectId: existing.employeeObjectId,
            dateKey,
            status: "ON_LEAVE",
            notes: `Approved ${existing.leaveType} leave`,
            markedBy: actor.userId,
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      );
    }
  }

  await writeHrAudit(actor, `LEAVE_${decision}`, leaveId, { status: existing.status }, { status: decision, reviewNote });
  return { id: leaveId, status: decision };
}

// ─── Payroll ──────────────────────────────────────────────────────────────────

export async function getPayrollForMonth(monthKey?: string) {
  await ensureHrIndexes();
  const db = await getHrDb();
  const targetMonth = monthKey && /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : getIstCurrentMonthKey();

  const rows = await db
    .collection(HR_COLLECTIONS.PAYROLL)
    .find({ monthKey: targetMonth })
    .sort({ employeeCode: 1 })
    .toArray();

  return {
    monthKey: targetMonth,
    items: rows.map((r) => ({
      id: String(r._id),
      employeeObjectId: r.employeeObjectId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      staffType: r.staffType || "FULL_TIME",
      designation: r.designation,
      department: r.department,
      compensationType: r.compensationType || "MONTHLY_SALARY",
      workingDays: r.workingDays,
      presentDays: r.presentDays,
      halfDays: r.halfDays,
      leaveDays: r.leaveDays,
      absentDays: r.absentDays,
      basicSalary: r.basicSalary,
      hra: r.hra,
      allowances: r.allowances,
      grossMonthly: r.grossMonthly,
      fixedDeductions: r.fixedDeductions,
      lopDeduction: r.lopDeduction,
      bonus: r.bonus || 0,
      otherDeductions: r.otherDeductions || 0,
      netPayable: r.netPayable,
      status: r.status || "DRAFT",
      paymentMode: r.paymentMode || "",
      paymentRef: r.paymentRef || "",
      paidAt: r.paidAt || null,
      notes: r.notes || "",
    })),
  };
}

export async function generatePayrollMonth(monthKey: string, workingDaysInput: number, actor: HrActor) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new Error("Invalid month format (YYYY-MM).");
  const workingDays = Math.min(31, Math.max(1, Math.round(workingDaysInput || 26)));

  await ensureHrIndexes();
  const db = await getHrDb();

  const [employees, profiles, monthAttendance, existingRows] = await Promise.all([
    prisma.employee.findMany({ orderBy: { employeeId: "asc" } }),
    db.collection(HR_COLLECTIONS.PROFILES).find({}).toArray(),
    db.collection(HR_COLLECTIONS.ATTENDANCE).find({ dateKey: { $regex: `^${monthKey}-` } }).toArray(),
    db.collection(HR_COLLECTIONS.PAYROLL).find({ monthKey }).toArray(),
  ]);

  const profMap = new Map(profiles.map((p) => [String(p.employeeObjectId), p]));
  const existingMap = new Map(existingRows.map((r) => [String(r.employeeObjectId), r]));

  for (const emp of employees) {
    if (["EXITED", "INACTIVE"].includes(emp.status)) continue;
    const prevRow = existingMap.get(emp.id);
    if (prevRow && prevRow.status === "PAID") continue; // Preserve paid payroll rows

    const prof = profMap.get(emp.id);
    const staffType: StaffType = prof?.staffType === "INTERN" ? "INTERN" : "FULL_TIME";
    const sal = computeSalaryBreakdown(prof?.salary, staffType);

    const att = monthAttendance.filter((a) => String(a.employeeObjectId) === emp.id);
    const presentDays = att.filter((a) => a.status === "PRESENT" || a.status === "WFH").length;
    const halfDays = att.filter((a) => a.status === "HALF_DAY").length;
    const leaveDays = att.filter((a) => a.status === "ON_LEAVE").length;
    const absentDays = att.filter((a) => a.status === "ABSENT").length;

    const effectiveAbsent = absentDays + halfDays * 0.5;
    const perDay = sal.grossMonthly / workingDays;
    const lopDeduction = sal.compensationType === "UNPAID" ? 0 : roundMoney(effectiveAbsent * perDay);
    const bonus = Number(prevRow?.bonus || 0);
    const otherDeductions = Number(prevRow?.otherDeductions || 0);
    const netPayable = roundMoney(
      Math.max(0, sal.grossMonthly + bonus - sal.deductions - lopDeduction - otherDeductions)
    );

    await db.collection(HR_COLLECTIONS.PAYROLL).updateOne(
      { employeeObjectId: emp.id, monthKey },
      {
        $set: {
          employeeObjectId: emp.id,
          employeeCode: emp.employeeId,
          employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
          staffType,
          designation: emp.designation,
          department: emp.department,
          monthKey,
          compensationType: sal.compensationType,
          workingDays,
          presentDays,
          halfDays,
          leaveDays,
          absentDays,
          basicSalary: sal.basicSalary,
          hra: sal.hra,
          allowances: sal.allowances,
          grossMonthly: sal.grossMonthly,
          fixedDeductions: sal.deductions,
          lopDeduction,
          bonus,
          otherDeductions,
          netPayable,
          status: prevRow?.status || "DRAFT",
          paymentMode: prevRow?.paymentMode || "",
          paymentRef: prevRow?.paymentRef || "",
          paidAt: prevRow?.paidAt || null,
          notes: prevRow?.notes || "",
          updatedAt: new Date(),
          updatedBy: actor.userId,
        },
      },
      { upsert: true }
    );
  }

  await writeHrAudit(actor, "PAYROLL_GENERATED", monthKey, undefined, { monthKey, workingDays });
  return getPayrollForMonth(monthKey);
}

export async function updatePayrollRow(
  payrollId: string,
  patch: {
    bonus?: number;
    otherDeductions?: number;
    lopDeduction?: number;
    status?: PayrollStatus;
    paymentMode?: string;
    paymentRef?: string;
    notes?: string;
  },
  actor: HrActor
) {
  if (!ObjectId.isValid(payrollId)) throw new Error("Invalid payroll row ID.");
  await ensureHrIndexes();
  const db = await getHrDb();
  const col = db.collection(HR_COLLECTIONS.PAYROLL);

  const existing = await col.findOne({ _id: new ObjectId(payrollId) });
  if (!existing) throw new Error("Payroll record not found.");

  const bonus = patch.bonus !== undefined ? roundMoney(Number(patch.bonus)) : Number(existing.bonus || 0);
  const otherDeductions =
    patch.otherDeductions !== undefined
      ? roundMoney(Number(patch.otherDeductions))
      : Number(existing.otherDeductions || 0);
  const lopDeduction =
    patch.lopDeduction !== undefined ? roundMoney(Number(patch.lopDeduction)) : Number(existing.lopDeduction || 0);

  const netPayable = roundMoney(
    Math.max(0, Number(existing.grossMonthly || 0) + bonus - Number(existing.fixedDeductions || 0) - lopDeduction - otherDeductions)
  );

  const nextStatus = patch.status || existing.status || "DRAFT";
  const paidAt = nextStatus === "PAID" ? existing.paidAt || new Date() : nextStatus === "DRAFT" ? null : existing.paidAt;

  await col.updateOne(
    { _id: new ObjectId(payrollId) },
    {
      $set: {
        bonus,
        otherDeductions,
        lopDeduction,
        netPayable,
        status: nextStatus,
        paymentMode: patch.paymentMode !== undefined ? cleanOptString(patch.paymentMode) || "" : existing.paymentMode || "",
        paymentRef: patch.paymentRef !== undefined ? cleanOptString(patch.paymentRef) || "" : existing.paymentRef || "",
        notes: patch.notes !== undefined ? cleanOptString(patch.notes) || "" : existing.notes || "",
        paidAt,
        updatedAt: new Date(),
        updatedBy: actor.userId,
      },
    }
  );

  await writeHrAudit(
    actor,
    "PAYROLL_UPDATED",
    payrollId,
    { status: existing.status, netPayable: existing.netPayable },
    { status: nextStatus, netPayable, paymentRef: patch.paymentRef }
  );

  return getPayrollForMonth(existing.monthKey);
}
