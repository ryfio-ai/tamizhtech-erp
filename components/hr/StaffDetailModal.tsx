"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Calendar,
  Eye,
  EyeOff,
  FileCheck2,
  IndianRupee,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";

interface StaffDetailModalProps {
  employeeId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string, fullName: string, code: string) => void;
}

function calcTenure(joiningDate?: string, endDate?: string): string {
  if (!joiningDate) return "Not recorded";
  const start = new Date(`${joiningDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return joiningDate;
  const end = endDate ? new Date(`${endDate}T00:00:00Z`) : new Date();
  const months = Math.max(
    0,
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth())
  );
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  if (yrs > 0) return `${yrs} yr${yrs > 1 ? "s" : ""} ${rem} mo${rem !== 1 ? "s" : ""}`;
  return `${months} month${months !== 1 ? "s" : ""}`;
}

export function StaffDetailModal({
  employeeId,
  open,
  onOpenChange,
  onEdit,
  onDelete,
}: StaffDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [revealBank, setRevealBank] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    if (!open || !employeeId) {
      setDetail(null);
      setRevealBank(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/employees/${employeeId}${revealBank ? "?reveal=1" : ""}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json.success) setDetail(json.data);
        else toast.error(json.error || "Failed to load details");
      })
      .catch(() => toast.error("Network error loading staff details"))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, employeeId, revealBank]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-navy">
            <User className="w-5 h-5 text-brand" /> Staff / Intern Profile &amp; Records
          </DialogTitle>
        </DialogHeader>

        {loading && !detail ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="w-5 h-5 animate-spin text-brand" /> Loading details...
          </div>
        ) : detail ? (
          <div className="space-y-5">
            {/* Header Banner */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-navy text-white">
                    {detail.employeeId}
                  </span>
                  <Badge variant={detail.staffType === "INTERN" ? "warning" : "default"}>
                    {detail.staffType === "INTERN" ? "Intern" : "Full-Time Staff"}
                  </Badge>
                  <Badge variant={detail.status === "ACTIVE" ? "success" : "secondary"}>
                    {detail.status}
                  </Badge>
                </div>
                <h2 className="text-xl font-bold text-navy mt-1.5">{detail.fullName}</h2>
                <p className="text-sm text-slate-600">
                  {detail.designation} • {detail.department} ({detail.workMode || "ONSITE"})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onEdit(detail.id);
                  }}
                >
                  <Pencil className="w-3.5 h-3.5 mr-1.5" /> Edit
                </Button>
                <Link href="/people/letters">
                  <Button variant="outline" size="sm">
                    <FileCheck2 className="w-3.5 h-3.5 mr-1.5" /> Issue Letter
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  onClick={() => {
                    onOpenChange(false);
                    onDelete(detail.id, detail.fullName, detail.employeeId);
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
                </Button>
              </div>
            </div>

            {/* Joining & Contact Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border rounded-xl p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand" /> Joining &amp; Employment Details
                </h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <span className="text-xs text-slate-400 block">Joining Date</span>
                    <span className="font-medium text-navy">{detail.joiningDate || "Not set"}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">Tenure</span>
                    <span className="font-medium text-navy">{calcTenure(detail.joiningDate, detail.endDate)}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">
                      {detail.staffType === "INTERN" ? "End Date" : "Probation / Exit"}
                    </span>
                    <span className="font-medium text-navy">{detail.endDate || "—"}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">Reporting Manager</span>
                    <span className="font-medium text-navy">{detail.reportingManager || "—"}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-xs text-slate-400 block">Education / College</span>
                    <span className="font-medium text-navy">{detail.educationOrCollege || "—"}</span>
                  </div>
                  {detail.skills && (
                    <div className="col-span-2">
                      <span className="text-xs text-slate-400 block">Skills</span>
                      <span className="text-slate-700">{detail.skills}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="border rounded-xl p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-brand" /> Contact &amp; Access
                </h4>
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{detail.email || "No email"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{detail.phone || "No phone"}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <span>{detail.address || "No address recorded"}</span>
                  </div>
                  <div className="pt-1 border-t text-xs text-slate-600">
                    Emergency:{" "}
                    <strong>{detail.emergencyContactName || "—"}</strong>{" "}
                    {detail.emergencyContactPhone ? `(${detail.emergencyContactPhone})` : ""}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs pt-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-brand" />
                    {detail.user ? (
                      <span>
                        ERP Login: <strong>{detail.user.role}</strong> ({detail.user.status})
                      </span>
                    ) : (
                      <span className="text-slate-500">No ERP login access</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Salary / Stipend & Bank */}
            <div className="border rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-brand" /> Salary &amp; Bank Details
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setRevealBank((v) => !v)}
                >
                  {revealBank ? <EyeOff className="w-3.5 h-3.5 mr-1" /> : <Eye className="w-3.5 h-3.5 mr-1" />}
                  {revealBank ? "Mask Bank/PAN" : "Reveal Bank/PAN"}
                </Button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm bg-slate-50 p-3 rounded-lg">
                <div>
                  <span className="text-xs text-slate-500 block">Type</span>
                  <span className="font-semibold text-navy">
                    {detail.salary?.compensationType === "UNPAID"
                      ? "Unpaid"
                      : detail.salary?.compensationType === "MONTHLY_STIPEND"
                      ? "Stipend"
                      : "Monthly Salary"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Basic / Base</span>
                  <span className="font-semibold">₹{Number(detail.salary?.basicSalary || 0).toLocaleString("en-IN")}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">HRA + Allow.</span>
                  <span className="font-semibold">
                    ₹{(Number(detail.salary?.hra || 0) + Number(detail.salary?.allowances || 0)).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Deductions</span>
                  <span className="font-semibold text-red-600">
                    -₹{Number(detail.salary?.deductions || 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Net Monthly</span>
                  <span className="font-bold text-emerald-700">
                    ₹{Number(detail.salary?.netMonthly || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600">
                <div>Bank: <strong>{detail.salary?.bankName || "—"}</strong></div>
                <div>Account: <strong className="font-mono">{detail.salary?.accountNo || "—"}</strong></div>
                <div>IFSC: <strong className="font-mono">{detail.salary?.ifscCode || "—"}</strong></div>
                <div>PAN / UPI: <strong>{detail.salary?.panNo || detail.salary?.upiId || "—"}</strong></div>
              </div>
            </div>

            {/* Attendance Summary + Leaves + Payroll History */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border rounded-xl p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Attendance ({detail.attendanceStats?.monthKey})
                </h4>
                <div className="grid grid-cols-5 gap-2 text-center text-xs">
                  <div className="bg-emerald-50 p-2 rounded-lg">
                    <div className="font-bold text-emerald-700 text-base">{detail.attendanceStats?.present || 0}</div>
                    <div className="text-slate-500">Present</div>
                  </div>
                  <div className="bg-blue-50 p-2 rounded-lg">
                    <div className="font-bold text-blue-700 text-base">{detail.attendanceStats?.wfh || 0}</div>
                    <div className="text-slate-500">WFH</div>
                  </div>
                  <div className="bg-amber-50 p-2 rounded-lg">
                    <div className="font-bold text-amber-700 text-base">{detail.attendanceStats?.halfDay || 0}</div>
                    <div className="text-slate-500">Half</div>
                  </div>
                  <div className="bg-purple-50 p-2 rounded-lg">
                    <div className="font-bold text-purple-700 text-base">{detail.attendanceStats?.onLeave || 0}</div>
                    <div className="text-slate-500">Leave</div>
                  </div>
                  <div className="bg-red-50 p-2 rounded-lg">
                    <div className="font-bold text-red-700 text-base">{detail.attendanceStats?.absent || 0}</div>
                    <div className="text-slate-500">Absent</div>
                  </div>
                </div>
              </div>

              <div className="border rounded-xl p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Recent Payroll &amp; Leaves
                </h4>
                {detail.payrolls?.length > 0 ? (
                  <div className="space-y-1 text-xs">
                    {detail.payrolls.slice(0, 3).map((p: any) => (
                      <div key={p.id} className="flex justify-between py-1 border-b last:border-0">
                        <span className="font-mono">{p.monthKey}</span>
                        <span className="font-semibold">₹{Number(p.netPayable).toLocaleString("en-IN")}</span>
                        <Badge variant={p.status === "PAID" ? "success" : "secondary"}>{p.status}</Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No payroll runs recorded yet.</p>
                )}
                {detail.leaves?.length > 0 && (
                  <div className="pt-1 text-xs text-slate-600">
                    Latest leave: {detail.leaves[0].leaveType} ({detail.leaves[0].startDate} to {detail.leaves[0].endDate}) —{" "}
                    <strong>{detail.leaves[0].status}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
