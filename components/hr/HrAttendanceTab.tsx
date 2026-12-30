"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarCheck2, CheckCheck, Download, Loader2, Save } from "lucide-react";
import { toast } from "sonner";

type AttStatus = "PRESENT" | "HALF_DAY" | "WFH" | "ABSENT" | "ON_LEAVE" | "HOLIDAY";

const ATT_STATUSES: Array<{ value: AttStatus; label: string; color: string }> = [
  { value: "PRESENT", label: "Present", color: "bg-emerald-600 text-white" },
  { value: "WFH", label: "WFH", color: "bg-blue-600 text-white" },
  { value: "HALF_DAY", label: "Half Day", color: "bg-amber-500 text-white" },
  { value: "ON_LEAVE", label: "Leave", color: "bg-purple-600 text-white" },
  { value: "ABSENT", label: "Absent", color: "bg-red-600 text-white" },
  { value: "HOLIDAY", label: "Holiday", color: "bg-slate-600 text-white" },
];

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function HrAttendanceTab({ onSaved }: { onSaved?: () => void }) {
  const [dateKey, setDateKey] = useState(new Date().toISOString().slice(0, 10));
  const [monthKey, setMonthKey] = useState(new Date().toISOString().slice(0, 7));
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [dailyRows, setDailyRows] = useState<any[]>([]);
  const [monthlySummary, setMonthlySummary] = useState<any[]>([]);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/employees/attendance?date=${dateKey}&month=${monthKey}`);
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Failed to load attendance");
        return;
      }
      setDailyRows(
        (json.data.dailyRoster || []).map((r: any) => ({
          ...r,
          status: r.status || "PRESENT",
        }))
      );
      setMonthlySummary(json.data.monthlySummary || []);
    } catch {
      toast.error("Network error loading attendance");
    } finally {
      setLoading(false);
    }
  }, [dateKey, monthKey]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const updateRow = (empId: string, patch: Record<string, string>) => {
    setDailyRows((prev) =>
      prev.map((r) => (r.employeeObjectId === empId ? { ...r, ...patch } : r))
    );
  };

  const markAllPresent = () => {
    setDailyRows((prev) =>
      prev.map((r) =>
        typeFilter === "ALL" || r.staffType === typeFilter ? { ...r, status: "PRESENT" } : r
      )
    );
  };

  const saveAll = async () => {
    if (saving || dailyRows.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/employees/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey,
          entries: dailyRows.map((r) => ({
            employeeObjectId: r.employeeObjectId,
            status: r.status || "PRESENT",
            checkIn: r.checkIn || "",
            checkOut: r.checkOut || "",
            notes: r.notes || "",
          })),
        }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Failed to save attendance");
        return;
      }
      toast.success(`Saved attendance for ${json.data.saved} staff member(s) on ${dateKey}`);
      await loadAttendance();
      onSaved?.();
    } catch {
      toast.error("Network error saving attendance");
    } finally {
      setSaving(false);
    }
  };

  const exportMonthlyCsv = () => {
    const header = ["ID", "Name", "Role", "Department", "Present", "WFH", "Half Day", "On Leave", "Absent", "Holiday", "Total Marked"];
    const lines = [
      header.map(csvEscape).join(","),
      ...monthlySummary.map((m) =>
        [
          m.employeeId,
          m.fullName,
          m.staffType,
          m.department,
          m.present,
          m.wfh,
          m.halfDay,
          m.onLeave,
          m.absent,
          m.holiday,
          m.totalMarked,
        ]
          .map(csvEscape)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tamizhtech-attendance-${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const visibleDaily = dailyRows.filter((r) => typeFilter === "ALL" || r.staffType === typeFilter);
  const visibleMonthly = monthlySummary.filter((r) => typeFilter === "ALL" || r.staffType === typeFilter);

  return (
    <div className="space-y-6">
      {/* Daily Roll-Call Card */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="w-5 h-5 text-brand" />
            <div>
              <h3 className="font-bold text-navy text-base">Daily Attendance Roll-Call</h3>
              <p className="text-xs text-gray-500">Mark attendance for Full-Time Staff &amp; Interns</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={dateKey}
              onChange={(e) => {
                setDateKey(e.target.value);
                if (e.target.value) setMonthKey(e.target.value.slice(0, 7));
              }}
              className="w-40 h-9"
            />
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-36 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Staff</SelectItem>
                <SelectItem value="FULL_TIME">Full-Time Only</SelectItem>
                <SelectItem value="INTERN">Interns Only</SelectItem>
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" size="sm" onClick={markAllPresent} disabled={loading}>
              <CheckCheck className="w-4 h-4 mr-1.5" /> Mark All Present
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-brand text-white hover:bg-brand-dark"
              onClick={saveAll}
              disabled={saving || loading || visibleDaily.length === 0}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
              Save Attendance
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading attendance roster...</div>
        ) : visibleDaily.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">No active staff or interns found.</div>
        ) : (
          <div className="divide-y divide-gray-100">
            {visibleDaily.map((r) => (
              <div
                key={r.employeeObjectId}
                className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-slate-50/60"
              >
                <div className="min-w-[220px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-gray-500">{r.employeeId}</span>
                    <span className="font-semibold text-navy text-sm">{r.fullName}</span>
                    <Badge variant={r.staffType === "INTERN" ? "warning" : "default"}>
                      {r.staffType === "INTERN" ? "Intern" : "Full-Time"}
                    </Badge>
                    {!r.marked && (
                      <span className="text-[11px] text-amber-600 font-medium">Unsaved</span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {r.designation} • {r.department}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ATT_STATUSES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => updateRow(r.employeeObjectId, { status: st.value })}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                        r.status === st.value
                          ? `${st.color} border-transparent shadow-xs`
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <Input
                    type="time"
                    aria-label="Check-in time"
                    value={r.checkIn || ""}
                    onChange={(e) => updateRow(r.employeeObjectId, { checkIn: e.target.value })}
                    className="w-28 h-8 text-xs"
                  />
                  <Input
                    type="time"
                    aria-label="Check-out time"
                    value={r.checkOut || ""}
                    onChange={(e) => updateRow(r.employeeObjectId, { checkOut: e.target.value })}
                    className="w-28 h-8 text-xs"
                  />
                  <Input
                    placeholder="Note..."
                    value={r.notes || ""}
                    onChange={(e) => updateRow(r.employeeObjectId, { notes: e.target.value })}
                    className="w-full sm:w-40 h-8 text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Monthly Summary Register */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-navy text-base">Monthly Attendance Register ({monthKey})</h3>
            <p className="text-xs text-gray-500">Aggregated counts used automatically in monthly payroll</p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="w-40 h-9"
            />
            <Button type="button" variant="outline" size="sm" onClick={exportMonthlyCsv} disabled={visibleMonthly.length === 0}>
              <Download className="w-4 h-4 mr-1.5" /> Export CSV
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Employee / Intern</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3 text-center">Present</th>
                <th className="px-4 py-3 text-center">WFH</th>
                <th className="px-4 py-3 text-center">Half Day</th>
                <th className="px-4 py-3 text-center">On Leave</th>
                <th className="px-4 py-3 text-center">Absent</th>
                <th className="px-4 py-3 text-center">Marked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibleMonthly.map((m) => (
                <tr key={m.employeeObjectId} className="hover:bg-gray-50/50">
                  <td className="px-4 py-3 font-mono text-xs text-navy">{m.employeeId}</td>
                  <td className="px-4 py-3 font-semibold text-navy">{m.fullName}</td>
                  <td className="px-4 py-3">
                    <Badge variant={m.staffType === "INTERN" ? "warning" : "default"}>
                      {m.staffType === "INTERN" ? "Intern" : "Full-Time"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-emerald-700">{m.present}</td>
                  <td className="px-4 py-3 text-center text-blue-700">{m.wfh}</td>
                  <td className="px-4 py-3 text-center text-amber-700">{m.halfDay}</td>
                  <td className="px-4 py-3 text-center text-purple-700">{m.onLeave}</td>
                  <td className="px-4 py-3 text-center font-semibold text-red-600">{m.absent}</td>
                  <td className="px-4 py-3 text-center font-mono text-xs">{m.totalMarked}</td>
                </tr>
              ))}
              {visibleMonthly.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                    No attendance records for this month.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
