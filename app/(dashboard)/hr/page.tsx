"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import {
  Users,
  UserPlus,
  Briefcase,
  IndianRupee,
  Search,
  Eye,
  Pencil,
  Trash2,
  Download,
  CalendarCheck2,
  CalendarOff,
  Banknote,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { PeopleSubNav } from "@/components/people/PeopleSubNav";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { StaffFormModal, JoinedInternPrefill } from "@/components/hr/StaffFormModal";
import { StaffDetailModal } from "@/components/hr/StaffDetailModal";
import { HrAttendanceTab } from "@/components/hr/HrAttendanceTab";
import { HrLeavesTab } from "@/components/hr/HrLeavesTab";
import { HrPayrollTab } from "@/components/hr/HrPayrollTab";

type HrTab = "DIRECTORY" | "ATTENDANCE" | "LEAVES" | "PAYROLL";

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function HRPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role;
  const [peopleEnabled, setPeopleEnabled] = useState(false);

  const [tab, setTab] = useState<HrTab>("DIRECTORY");
  const [staff, setStaff] = useState<any[]>([]);
  const [availableJoinedInterns, setAvailableJoinedInterns] = useState<JoinedInternPrefill[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "FULL_TIME" | "INTERN">("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; fullName: string; code: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (role !== "SUPER_ADMIN") return;
    fetch("/api/v2/people/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.enabled) setPeopleEnabled(true);
      })
      .catch(() => { });
  }, [role]);

  const fetchStaff = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/employees");
      const json = await res.json();
      if (json.success) {
        setStaff(json.data || []);
        setSummary(json.summary || null);
        setAvailableJoinedInterns(json.availableJoinedInterns || []);
      } else {
        toast.error(json.error || "Failed to fetch team directory");
      }
    } catch {
      toast.error("Network error fetching staff & interns");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const departments = useMemo(
    () => Array.from(new Set(staff.map((e) => e.department).filter(Boolean))).sort(),
    [staff]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((e) => {
      if (typeFilter !== "ALL" && e.staffType !== typeFilter) return false;
      if (deptFilter !== "ALL" && e.department !== deptFilter) return false;
      if (statusFilter !== "ALL" && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        `${e.fullName}`.toLowerCase().includes(q) ||
        String(e.employeeId || "").toLowerCase().includes(q) ||
        String(e.designation || "").toLowerCase().includes(q) ||
        String(e.department || "").toLowerCase().includes(q) ||
        String(e.email || "").toLowerCase().includes(q) ||
        String(e.phone || "").toLowerCase().includes(q)
      );
    });
  }, [staff, search, typeFilter, deptFilter, statusFilter]);

  const openAdd = () => {
    setEditId(null);
    setFormOpen(true);
  };

  const openEdit = (id: string) => {
    setEditId(id);
    setFormOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const target = deleteTarget;
      const res = await fetch(`/api/employees/${target.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.success) {
        if (res.status === 404) {
          setStaff((prev) => prev.filter((item) => item.id !== target.id));
          setDeleteTarget(null);
          await fetchStaff();
          return;
        }
        toast.error(json.error || "Failed to delete record");
        return;
      }
      setStaff((prev) => prev.filter((item) => item.id !== target.id));
      toast.success(`Deleted ${target.fullName} (${target.code})`);
      setDeleteTarget(null);
      await fetchStaff();
    } catch {
      toast.error("Network error deleting record");
    } finally {
      setDeleting(false);
    }
  };

  const exportDirectoryCsv = () => {
    const header = [
      "ID",
      "Name",
      "Role Type",
      "Designation",
      "Department",
      "Joining Date",
      "Email",
      "Phone",
      "Work Mode",
      "Compensation Type",
      "Net Monthly (INR)",
      "Status",
    ];
    const lines = [
      header.map(csvEscape).join(","),
      ...filtered.map((e) =>
        [
          e.employeeId,
          e.fullName,
          e.staffType === "INTERN" ? "Intern" : "Full-Time",
          e.designation,
          e.department,
          e.joiningDate || "",
          e.email || "",
          e.phone || "",
          e.workMode || "ONSITE",
          e.salary?.compensationType || "MONTHLY_SALARY",
          e.salary?.netMonthly || 0,
          e.status,
        ]
          .map(csvEscape)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tamizhtech-staff-interns-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (loading && staff.length === 0) return <LoadingSkeleton type="table" />;

  return (
    <div className="space-y-6">
      {peopleEnabled && <PeopleSubNav />}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Full-Time Staff &amp; Intern Management</h1>
          <p className="text-sm text-gray-500">
            Manage full-time employees, interns, joining details, salary/stipends, attendance, and leaves.
          </p>
        </div>
        <Button onClick={openAdd} className="bg-brand text-white hover:bg-brand-dark gap-2">
          <UserPlus className="w-4 h-4" /> Add Staff / Intern
        </Button>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium uppercase">Total Team</p>
            <h3 className="text-2xl font-bold text-navy">{summary?.totalStaff ?? staff.length}</h3>
            <p className="text-xs text-gray-500">
              {summary?.fullTimeCount ?? 0} Full-Time • {summary?.internCount ?? 0}{" "}
              {(summary?.internCount ?? 0) === 1 ? "Intern" : "Interns"}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium uppercase">Present Today</p>
            <h3 className="text-2xl font-bold text-navy">{summary?.presentTodayCount ?? 0}</h3>
            <p className="text-xs text-gray-500">IST {summary?.todayKey || ""}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-orange-50 flex items-center justify-center text-orange-600 shrink-0">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium uppercase">Departments &amp; Leaves</p>
            <h3 className="text-2xl font-bold text-navy">
              {summary?.departmentsCount ?? departments.length}
            </h3>
            <p className="text-xs text-gray-500">
              {summary?.pendingLeavesCount ?? 0} Pending{" "}
              {(summary?.pendingLeavesCount ?? 0) === 1 ? "Leave" : "Leaves"}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-green-50 flex items-center justify-center text-green-600 shrink-0">
            <IndianRupee className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium uppercase">Monthly Payroll</p>
            <h3 className="text-2xl font-bold text-navy">
              ₹{Number(summary?.monthlyPayrollCommitment ?? 0).toLocaleString("en-IN")}
            </h3>
            <p className="text-xs text-gray-500">Active net monthly commitment</p>
          </div>
        </div>
      </div>

      {/* Sub-module Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {[
          { key: "DIRECTORY", label: "Team Directory", icon: Users },
          { key: "ATTENDANCE", label: "Attendance", icon: CalendarCheck2 },
          { key: "LEAVES", label: "Leave Requests", icon: CalendarOff },
          { key: "PAYROLL", label: "Salary & Payroll", icon: Banknote },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as HrTab)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${active
                ? "bg-brand text-white shadow-xs"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tab View */}
      {tab === "DIRECTORY" && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-col lg:flex-row justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative max-w-xs w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search name, ID, role, email..."
                  className="pl-9 h-10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as any)}>
                <SelectTrigger className="w-36 h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Roles</SelectItem>
                  <SelectItem value="FULL_TIME">Full-Time</SelectItem>
                  <SelectItem value="INTERN">Intern</SelectItem>
                </SelectContent>
              </Select>

              <Select value={deptFilter} onValueChange={setDeptFilter}>
                <SelectTrigger className="w-40 h-10">
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-36 h-10">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  {["ACTIVE", "PROBATION", "ON_LEAVE", "COMPLETED", "EXITED", "INACTIVE"].map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button variant="outline" size="sm" className="h-10 gap-1.5" onClick={exportDirectoryCsv}>
              <Download className="w-4 h-4" /> Export CSV
            </Button>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden p-3 space-y-3">
            {filtered.map((e) => (
              <div key={e.id} className="bg-white border border-gray-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-gray-500 whitespace-nowrap">{e.employeeId}</span>
                      <Badge variant={e.staffType === "INTERN" ? "warning" : "default"} className="whitespace-nowrap">
                        {e.staffType === "INTERN" ? "Intern" : "Full-Time"}
                      </Badge>
                    </div>
                    <h4 className="font-bold text-navy text-sm mt-1">{e.fullName}</h4>
                  </div>
                  <Badge variant={e.status === "ACTIVE" ? "success" : "secondary"}>{e.status}</Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-100 text-gray-600">
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Designation</span>
                    <span className="font-medium text-navy">{e.designation || "-"}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Department</span>
                    <span className="font-medium text-navy">{e.department || "-"}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Joining Date</span>
                    <span className="font-medium text-navy">{e.joiningDate || "Not set"}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Salary / Stipend</span>
                    <span className="font-semibold text-emerald-700">
                      {e.salary?.compensationType === "UNPAID"
                        ? "Unpaid"
                        : `₹${Number(e.salary?.netMonthly || 0).toLocaleString("en-IN")}`}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setDetailId(e.id)}>
                    <Eye className="w-3.5 h-3.5 mr-1" /> Details
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openEdit(e.id)}>
                    <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-600"
                    onClick={() => setDeleteTarget({ id: e.id, fullName: e.fullName, code: e.employeeId })}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="py-12 text-center text-gray-500 text-xs">
                No staff or interns found matching your filters.
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-5 py-3.5">ID</th>
                  <th className="px-5 py-3.5">Employee &amp; Role</th>
                  <th className="px-5 py-3.5">Designation</th>
                  <th className="px-5 py-3.5">Department</th>
                  <th className="px-5 py-3.5">Joining Date</th>
                  <th className="px-5 py-3.5 text-right">Salary / Stipend</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((e) => (
                  <tr
                    key={e.id}
                    className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                    onClick={() => setDetailId(e.id)}
                  >
                    <td className="px-5 py-3.5 text-sm font-mono font-medium text-navy whitespace-nowrap">{e.employeeId}</td>
                    <td className="px-5 py-3.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-navy">{e.fullName}</span>
                        <Badge variant={e.staffType === "INTERN" ? "warning" : "default"} className="whitespace-nowrap shrink-0">
                          {e.staffType === "INTERN" ? "Intern" : "Full-Time"}
                        </Badge>
                      </div>
                      {(e.email || e.phone) && (
                        <div className="text-xs text-gray-500 mt-0.5">
                          {[e.email, e.phone].filter(Boolean).join(" • ")}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-gray-700">{e.designation}</td>
                    <td className="px-5 py-3.5 text-sm text-gray-700">{e.department}</td>
                    <td className="px-5 py-3.5 text-sm font-mono text-xs text-gray-600 whitespace-nowrap">
                      {e.joiningDate || <span className="text-gray-400">Not set</span>}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-right font-semibold text-navy whitespace-nowrap">
                      {e.salary?.compensationType === "UNPAID" ? (
                        <span className="text-xs font-normal text-gray-500">Unpaid</span>
                      ) : (
                        `₹${Number(e.salary?.netMonthly || 0).toLocaleString("en-IN")}`
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-sm">
                      <Badge variant={e.status === "ACTIVE" ? "success" : "secondary"}>{e.status}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-right" onClick={(ev) => ev.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setDetailId(e.id)} title="View Details">
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openEdit(e.id)} title="Edit">
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => setDeleteTarget({ id: e.id, fullName: e.fullName, code: e.employeeId })}
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-gray-500">
                      No staff or interns found matching your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "ATTENDANCE" && <HrAttendanceTab onSaved={fetchStaff} />}
      {tab === "LEAVES" && <HrLeavesTab staffList={staff} onUpdated={fetchStaff} />}
      {tab === "PAYROLL" && <HrPayrollTab />}

      <StaffFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        onSuccess={fetchStaff}
        editEmployeeId={editId}
        availableJoinedInterns={availableJoinedInterns}
      />

      <StaffDetailModal
        employeeId={detailId}
        open={Boolean(detailId)}
        onOpenChange={(v) => !v && setDetailId(null)}
        onEdit={openEdit}
        onDelete={(id, fullName, code) => setDeleteTarget({ id, fullName, code })}
      />

      {/* Delete Confirmation Modal */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-700">Delete Staff / Intern Record</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">
            Are you sure you want to permanently remove{" "}
            <strong className="text-navy">
              {deleteTarget?.fullName} ({deleteTarget?.code})
            </strong>
            ? Related attendance, leaves, and payroll rows for this person will also be removed, and any linked ERP login will be deactivated.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
              Confirm Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
