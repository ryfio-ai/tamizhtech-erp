"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { User, Briefcase, IndianRupee, ShieldCheck, Loader2 } from "lucide-react";

export interface JoinedInternPrefill {
  personId: string;
  applicationNo?: string | null;
  stage?: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  joiningDate: string;
  endDate: string;
  educationOrCollege: string;
  stipendAmount: number;
}

interface StaffFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  editEmployeeId?: string | null;
  availableJoinedInterns?: JoinedInternPrefill[];
}

const DEPARTMENTS = [
  "Management",
  "R&D",
  "Engineering",
  "Admin",
  "Sales",
  "Account",
  "Support",
  "Operations",
];

const STATUSES = ["ACTIVE", "PROBATION", "ON_LEAVE", "COMPLETED", "EXITED", "INACTIVE"];

export function StaffFormModal({
  open,
  onOpenChange,
  onSuccess,
  editEmployeeId,
  availableJoinedInterns = [],
}: StaffFormModalProps) {
  const isEdit = Boolean(editEmployeeId);
  const [loadingInit, setLoadingInit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [giveAccess, setGiveAccess] = useState(false);

  const [form, setForm] = useState({
    staffType: "FULL_TIME" as "FULL_TIME" | "INTERN",
    firstName: "",
    lastName: "",
    designation: "",
    department: "R&D",
    status: "ACTIVE",
    email: "",
    phone: "",
    dob: "",
    gender: "",
    address: "",
    joiningDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    workMode: "ONSITE",
    reportingManager: "",
    educationOrCollege: "",
    skills: "",
    notes: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    linkedPersonId: "",
    // Salary / bank
    compensationType: "MONTHLY_SALARY" as "MONTHLY_SALARY" | "MONTHLY_STIPEND" | "UNPAID",
    basicSalary: "0",
    hra: "0",
    allowances: "0",
    deductions: "0",
    bankName: "",
    accountNo: "",
    ifscCode: "",
    upiId: "",
    panNo: "",
    // ERP Login
    password: "",
    role: "VIEWER",
    hasLinkedUser: false,
  });

  useEffect(() => {
    if (!open) return;
    if (!editEmployeeId) {
      setGiveAccess(false);
      setForm({
        staffType: "FULL_TIME",
        firstName: "",
        lastName: "",
        designation: "",
        department: "R&D",
        status: "ACTIVE",
        email: "",
        phone: "",
        dob: "",
        gender: "",
        address: "",
        joiningDate: new Date().toISOString().slice(0, 10),
        endDate: "",
        workMode: "ONSITE",
        reportingManager: "",
        educationOrCollege: "",
        skills: "",
        notes: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
        linkedPersonId: "",
        compensationType: "MONTHLY_SALARY",
        basicSalary: "0",
        hra: "0",
        allowances: "0",
        deductions: "0",
        bankName: "",
        accountNo: "",
        ifscCode: "",
        upiId: "",
        panNo: "",
        password: "",
        role: "VIEWER",
        hasLinkedUser: false,
      });
      return;
    }

    let cancelled = false;
    setLoadingInit(true);
    fetch(`/api/employees/${editEmployeeId}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success || !json.data) {
          toast.error(json.error || "Failed to load staff profile");
          return;
        }
        const d = json.data;
        const s = d.salary || {};
        setGiveAccess(Boolean(d.user));
        setForm({
          staffType: d.staffType === "INTERN" ? "INTERN" : "FULL_TIME",
          firstName: d.firstName || "",
          lastName: d.lastName || "",
          designation: d.designation || "",
          department: d.department || "R&D",
          status: d.status || "ACTIVE",
          email: d.email || "",
          phone: d.phone || "",
          dob: d.dob || "",
          gender: d.gender || "",
          address: d.address || "",
          joiningDate: d.joiningDate || "",
          endDate: d.endDate || "",
          workMode: d.workMode || "ONSITE",
          reportingManager: d.reportingManager || "",
          educationOrCollege: d.educationOrCollege || "",
          skills: d.skills || "",
          notes: d.notes || "",
          emergencyContactName: d.emergencyContactName || "",
          emergencyContactPhone: d.emergencyContactPhone || "",
          linkedPersonId: d.linkedPersonId || "",
          compensationType: s.compensationType || (d.staffType === "INTERN" ? "MONTHLY_STIPEND" : "MONTHLY_SALARY"),
          basicSalary: String(s.basicSalary ?? 0),
          hra: String(s.hra ?? 0),
          allowances: String(s.allowances ?? 0),
          deductions: String(s.deductions ?? 0),
          bankName: s.bankName || "",
          accountNo: s.accountNoMasked || "",
          ifscCode: s.ifscCode || "",
          upiId: s.upiId || "",
          panNo: s.panNoMasked || "",
          password: "",
          role: d.user?.role || "VIEWER",
          hasLinkedUser: Boolean(d.user),
        });
      })
      .catch(() => toast.error("Network error loading profile"))
      .finally(() => {
        if (!cancelled) setLoadingInit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, editEmployeeId]);

  const applyJoinedInternPrefill = (personId: string) => {
    const pick = availableJoinedInterns.find((x) => x.personId === personId);
    if (!pick) return;
    setForm((prev) => ({
      ...prev,
      staffType: "INTERN",
      firstName: pick.firstName,
      lastName: pick.lastName,
      email: pick.email || prev.email,
      phone: pick.phone || prev.phone,
      designation: pick.designation || "Intern",
      department: pick.department || "R&D",
      joiningDate: pick.joiningDate || prev.joiningDate,
      endDate: pick.endDate || "",
      educationOrCollege: pick.educationOrCollege || "",
      linkedPersonId: pick.personId,
      compensationType: pick.stipendAmount > 0 ? "MONTHLY_STIPEND" : "UNPAID",
      basicSalary: String(pick.stipendAmount || 0),
      hra: "0",
      allowances: "0",
      deductions: "0",
    }));
  };

  const basic = Number(form.basicSalary || 0);
  const hra = Number(form.hra || 0);
  const allowances = Number(form.allowances || 0);
  const deductions = Number(form.deductions || 0);
  const netMonthly =
    form.compensationType === "UNPAID"
      ? 0
      : Math.max(0, (Number.isFinite(basic) ? basic : 0) + (Number.isFinite(hra) ? hra : 0) + (Number.isFinite(allowances) ? allowances : 0) - (Number.isFinite(deductions) ? deductions : 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (!form.firstName.trim() || form.firstName.trim().length < 2) {
      toast.error("First name (min 2 chars) is required.");
      return;
    }
    if (!form.lastName.trim()) {
      toast.error("Last name is required (use '-' if single name).");
      return;
    }
    if (!form.designation.trim() || !form.department.trim()) {
      toast.error("Designation and Department are required.");
      return;
    }
    if (!isEdit && giveAccess) {
      if (!form.email.trim()) {
        toast.error("Email is required for ERP platform login access.");
        return;
      }
      if (!form.password || form.password.length < 6) {
        toast.error("Password (min 6 chars) is required for ERP platform access.");
        return;
      }
    }

    setSaving(true);
    try {
      const payload: any = {
        staffType: form.staffType,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        designation: form.designation.trim(),
        department: form.department.trim(),
        status: form.status,
        email: form.email.trim() || "",
        phone: form.phone.trim(),
        dob: form.dob,
        gender: form.gender,
        address: form.address.trim(),
        joiningDate: form.joiningDate,
        endDate: form.endDate,
        workMode: form.workMode,
        reportingManager: form.reportingManager.trim(),
        educationOrCollege: form.educationOrCollege.trim(),
        skills: form.skills.trim(),
        notes: form.notes.trim(),
        emergencyContactName: form.emergencyContactName.trim(),
        emergencyContactPhone: form.emergencyContactPhone.trim(),
        linkedPersonId: form.linkedPersonId,
        salary: {
          compensationType: form.compensationType,
          basicSalary: Number(form.basicSalary || 0),
          hra: Number(form.hra || 0),
          allowances: Number(form.allowances || 0),
          deductions: Number(form.deductions || 0),
          bankName: form.bankName.trim(),
          accountNo: form.accountNo.trim(),
          ifscCode: form.ifscCode.trim().toUpperCase(),
          upiId: form.upiId.trim(),
          panNo: form.panNo.trim().toUpperCase(),
        },
      };

      if (!isEdit && giveAccess) {
        payload.password = form.password;
        payload.role = form.role;
      } else if (isEdit && form.hasLinkedUser) {
        payload.role = form.role;
      }

      const url = isEdit ? `/api/employees/${editEmployeeId}` : "/api/employees";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Failed to save staff record");
        return;
      }
      toast.success(isEdit ? "Staff profile updated" : "Staff / Intern added successfully");
      onSuccess();
      onOpenChange(false);
    } catch {
      toast.error("Network error saving record");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold text-navy">
            <User className="w-5 h-5 text-brand" />
            {isEdit ? "Edit Staff / Intern Profile" : "Add Full-Time Staff or Intern"}
          </DialogTitle>
        </DialogHeader>

        {loadingInit ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="w-5 h-5 animate-spin text-brand" /> Loading profile...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6 py-2">
            {/* Role Category + Joined Intern Prefill */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <Label className="text-xs font-bold uppercase text-slate-600 mb-1.5 block">
                  Engagement Type *
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        staffType: "FULL_TIME",
                        compensationType: p.compensationType === "MONTHLY_STIPEND" ? "MONTHLY_SALARY" : p.compensationType,
                      }))
                    }
                    className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                      form.staffType === "FULL_TIME"
                        ? "bg-navy text-white border-navy"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    Full-Time Staff
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        staffType: "INTERN",
                        compensationType: p.compensationType === "MONTHLY_SALARY" ? "MONTHLY_STIPEND" : p.compensationType,
                      }))
                    }
                    className={`px-3 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                      form.staffType === "INTERN"
                        ? "bg-brand text-white border-brand"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    Intern
                  </button>
                </div>
              </div>

              {!isEdit && availableJoinedInterns.length > 0 && (
                <div>
                  <Label className="text-xs font-bold uppercase text-slate-600 mb-1.5 block">
                    Import from Internships Pipeline (Optional)
                  </Label>
                  <Select onValueChange={applyJoinedInternPrefill}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Pick a selected / joined intern..." />
                    </SelectTrigger>
                    <SelectContent>
                      {availableJoinedInterns.map((intern) => (
                        <SelectItem key={intern.personId} value={intern.personId}>
                          {intern.fullName} ({intern.stage})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* Identity & Contact */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-brand" /> Personal &amp; Contact Info
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>First Name *</Label>
                  <Input
                    required
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    placeholder="e.g. Karthik"
                  />
                </div>
                <div>
                  <Label>Last Name *</Label>
                  <Input
                    required
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    placeholder="e.g. R"
                  />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="staff@tamizhtech.in"
                  />
                </div>
                <div>
                  <Label>Phone / WhatsApp</Label>
                  <Input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 9876543210"
                  />
                </div>
                <div>
                  <Label>Date of Birth</Label>
                  <Input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Gender</Label>
                  <Select value={form.gender || "UNSPECIFIED"} onValueChange={(v) => setForm({ ...form, gender: v === "UNSPECIFIED" ? "" : v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSPECIFIED">Not specified</SelectItem>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="md:col-span-2">
                  <Label>Address</Label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Current residential address"
                  />
                </div>
                <div>
                  <Label>Emergency Contact Name</Label>
                  <Input
                    value={form.emergencyContactName}
                    onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                    placeholder="Parent / Spouse name"
                  />
                </div>
                <div>
                  <Label>Emergency Contact Phone</Label>
                  <Input
                    value={form.emergencyContactPhone}
                    onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                    placeholder="+91 ..."
                  />
                </div>
              </div>
            </div>

            {/* Joining, Role & Tenure */}
            <div className="space-y-3 pt-2 border-t">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-brand" /> Role, Joining Date &amp; Tenure
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label>Designation / Role *</Label>
                  <Input
                    required
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    placeholder={form.staffType === "INTERN" ? "Embedded Systems Intern" : "R&D Engineer"}
                  />
                </div>
                <div>
                  <Label>Department *</Label>
                  <Select value={form.department} onValueChange={(v) => setForm({ ...form, department: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select department" />
                    </SelectTrigger>
                    <SelectContent>
                      {DEPARTMENTS.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Status *</Label>
                  <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Joining Date</Label>
                  <Input
                    type="date"
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label>{form.staffType === "INTERN" ? "Internship End Date" : "Probation / Exit Date"}</Label>
                  <Input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Work Mode</Label>
                  <Select value={form.workMode} onValueChange={(v) => setForm({ ...form, workMode: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ONSITE">Onsite (Coimbatore)</SelectItem>
                      <SelectItem value="HYBRID">Hybrid</SelectItem>
                      <SelectItem value="REMOTE">Remote</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Reporting Manager</Label>
                  <Input
                    value={form.reportingManager}
                    onChange={(e) => setForm({ ...form, reportingManager: e.target.value })}
                    placeholder="e.g. Tamizharasan K"
                  />
                </div>
                <div className="md:col-span-2">
                  <Label>{form.staffType === "INTERN" ? "College / Institution" : "Qualification / College"}</Label>
                  <Input
                    value={form.educationOrCollege}
                    onChange={(e) => setForm({ ...form, educationOrCollege: e.target.value })}
                    placeholder="e.g. PSG College of Technology / B.E. ECE"
                  />
                </div>
                <div className="md:col-span-3">
                  <Label>Skills &amp; Notes</Label>
                  <Input
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    placeholder="e.g. KiCad PCB, STM32, ROS2, SolidWorks"
                  />
                </div>
              </div>
            </div>

            {/* Salary / Stipend & Bank */}
            <div className="space-y-3 pt-2 border-t">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-brand" />
                  {form.staffType === "INTERN" ? "Stipend & Bank Details" : "Salary & Bank Details"}
                </h3>
                <div className="text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                  Net Monthly: ₹{netMonthly.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <div className="md:col-span-2">
                  <Label>Compensation Type</Label>
                  <Select
                    value={form.compensationType}
                    onValueChange={(v) => setForm({ ...form, compensationType: v as any })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MONTHLY_SALARY">Monthly Salary</SelectItem>
                      <SelectItem value="MONTHLY_STIPEND">Monthly Stipend (Intern)</SelectItem>
                      <SelectItem value="UNPAID">Unpaid / Academic</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {form.compensationType !== "UNPAID" && (
                  <>
                    <div>
                      <Label>{form.staffType === "INTERN" ? "Stipend (₹)" : "Basic (₹)"}</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={form.basicSalary}
                        onChange={(e) => setForm({ ...form, basicSalary: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>HRA (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={form.hra}
                        onChange={(e) => setForm({ ...form, hra: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Allowances (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={form.allowances}
                        onChange={(e) => setForm({ ...form, allowances: e.target.value })}
                      />
                    </div>
                  </>
                )}
              </div>

              {form.compensationType !== "UNPAID" && (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  <div>
                    <Label>PF / TDS / Deductions (₹)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="1"
                      value={form.deductions}
                      onChange={(e) => setForm({ ...form, deductions: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Bank Name</Label>
                    <Input
                      value={form.bankName}
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                      placeholder="HDFC / SBI"
                    />
                  </div>
                  <div>
                    <Label>Account No.</Label>
                    <Input
                      value={form.accountNo}
                      onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
                      placeholder="Enter full account no."
                    />
                  </div>
                  <div>
                    <Label>IFSC Code</Label>
                    <Input
                      value={form.ifscCode}
                      onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                      placeholder="HDFC0001234"
                    />
                  </div>
                  <div>
                    <Label>PAN / UPI ID</Label>
                    <Input
                      value={form.upiId}
                      onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                      placeholder="name@upi"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label>PAN Number</Label>
                  <Input
                    value={form.panNo}
                    onChange={(e) => setForm({ ...form, panNo: e.target.value.toUpperCase() })}
                    placeholder="ABCDE1234F"
                  />
                </div>
                <div>
                  <Label>HR Remarks / Notes</Label>
                  <Input
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Onboarding remarks, salary review cycle, etc."
                  />
                </div>
              </div>
            </div>

            {/* Platform ERP Login Access */}
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
              {!isEdit ? (
                <>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="hr-erp-access"
                      checked={giveAccess}
                      onCheckedChange={(c) => setGiveAccess(Boolean(c))}
                    />
                    <label
                      htmlFor="hr-erp-access"
                      className="text-sm font-bold text-navy flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-brand" /> Give ERP Platform Login Access
                    </label>
                  </div>
                  {giveAccess && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div>
                        <Label>Initial Login Password *</Label>
                        <Input
                          type="password"
                          value={form.password}
                          onChange={(e) => setForm({ ...form, password: e.target.value })}
                          placeholder="Min 6 characters"
                        />
                      </div>
                      <div>
                        <Label>ERP Role</Label>
                        <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                          <SelectTrigger className="bg-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="SALES">Sales Agent</SelectItem>
                            <SelectItem value="ACCOUNTANT">Accountant</SelectItem>
                            <SelectItem value="SUPPORT">Support Staff</SelectItem>
                            <SelectItem value="ENGINEERING">Engineering</SelectItem>
                            <SelectItem value="OPERATIONS">Operations</SelectItem>
                            <SelectItem value="MANAGER">Manager</SelectItem>
                            <SelectItem value="ADMIN">Administrator</SelectItem>
                            <SelectItem value="VIEWER">Viewer Only</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                </>
              ) : form.hasLinkedUser ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm text-navy font-semibold">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    ERP Login Linked ({form.email || "Active account"})
                  </div>
                  <div className="w-48">
                    <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                      <SelectTrigger className="bg-white h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
                        <SelectItem value="ADMIN">Administrator</SelectItem>
                        <SelectItem value="MANAGER">Manager</SelectItem>
                        <SelectItem value="ENGINEERING">Engineering</SelectItem>
                        <SelectItem value="OPERATIONS">Operations</SelectItem>
                        <SelectItem value="SALES">Sales</SelectItem>
                        <SelectItem value="FINANCE">Finance</SelectItem>
                        <SelectItem value="VIEWER">Viewer</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-slate-400" /> No ERP login account linked to this staff record.
                </p>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" className="bg-brand text-white hover:bg-brand-dark" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> Saving...
                  </>
                ) : isEdit ? (
                  "Save Changes"
                ) : (
                  "Save Staff / Intern"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
