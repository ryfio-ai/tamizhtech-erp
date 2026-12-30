"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarOff, Check, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

interface HrLeavesTabProps {
  staffList: Array<{ id: string; employeeId: string; fullName: string; staffType: string }>;
  onUpdated?: () => void;
}

export function HrLeavesTab({ staffList, onUpdated }: HrLeavesTabProps) {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    employeeObjectId: "",
    leaveType: "CASUAL",
    startDate: today,
    endDate: today,
    reason: "",
  });

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/employees/leaves?status=${statusFilter}`);
      const json = await res.json();
      if (json.success) setLeaves(json.data || []);
      else toast.error(json.error || "Failed to load leaves");
    } catch {
      toast.error("Network error loading leaves");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !form.employeeObjectId) {
      if (!form.employeeObjectId) toast.error("Please select a staff member or intern");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/employees/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Failed to create leave request");
        return;
      }
      toast.success("Leave request logged");
      setModalOpen(false);
      setForm({ employeeObjectId: "", leaveType: "CASUAL", startDate: today, endDate: today, reason: "" });
      await loadLeaves();
      onUpdated?.();
    } catch {
      toast.error("Network error creating leave request");
    } finally {
      setSaving(false);
    }
  };

  const reviewLeave = async (id: string, status: "APPROVED" | "REJECTED") => {
    if (actingId) return;
    setActingId(id);
    try {
      const res = await fetch("/api/employees/leaves", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Action failed");
        return;
      }
      toast.success(
        status === "APPROVED"
          ? "Leave approved and marked ON_LEAVE in attendance"
          : "Leave request rejected"
      );
      await loadLeaves();
      onUpdated?.();
    } catch {
      toast.error("Network error updating leave");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarOff className="w-5 h-5 text-brand" />
          <div>
            <h3 className="font-bold text-navy text-base">Leave Management</h3>
            <p className="text-xs text-gray-500">Approving leave automatically syncs ON_LEAVE attendance</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36 h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
              <SelectItem value="APPROVED">Approved</SelectItem>
              <SelectItem value="REJECTED">Rejected</SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="bg-brand text-white hover:bg-brand-dark"
            onClick={() => setModalOpen(true)}
          >
            <Plus className="w-4 h-4 mr-1.5" /> Add Leave
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="p-10 text-center text-sm text-gray-500">Loading leave requests...</div>
      ) : leaves.length === 0 ? (
        <div className="p-10 text-center text-sm text-gray-500">No leave requests found.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                <th className="px-4 py-3">Staff / Intern</th>
                <th className="px-4 py-3">Leave Type</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3 text-center">Days</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {leaves.map((l) => (
                <tr key={l.id} className="hover:bg-gray-50/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-navy">{l.employeeName}</div>
                    <div className="text-xs text-gray-500 font-mono">{l.employeeCode}</div>
                  </td>
                  <td className="px-4 py-3">{l.leaveType}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {l.startDate} to {l.endDate}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold">{l.days}</td>
                  <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{l.reason || "—"}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        l.status === "APPROVED" ? "success" : l.status === "REJECTED" ? "destructive" : "warning"
                      }
                    >
                      {l.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {l.status === "PENDING" ? (
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                          disabled={actingId === l.id}
                          onClick={() => reviewLeave(l.id, "APPROVED")}
                        >
                          <Check className="w-3.5 h-3.5 mr-1" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-red-700 border-red-200 hover:bg-red-50"
                          disabled={actingId === l.id}
                          onClick={() => reviewLeave(l.id, "REJECTED")}
                        >
                          <X className="w-3.5 h-3.5 mr-1" /> Reject
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-gray-400">Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Staff / Intern Leave Request</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitLeave} className="space-y-4">
            <div>
              <Label>Staff / Intern *</Label>
              <Select
                value={form.employeeObjectId}
                onValueChange={(v) => setForm({ ...form, employeeObjectId: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select person..." />
                </SelectTrigger>
                <SelectContent>
                  {staffList.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.fullName} ({s.employeeId} • {s.staffType === "INTERN" ? "Intern" : "Full-Time"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Leave Type</Label>
              <Select value={form.leaveType} onValueChange={(v) => setForm({ ...form, leaveType: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASUAL">Casual Leave</SelectItem>
                  <SelectItem value="SICK">Sick Leave</SelectItem>
                  <SelectItem value="EARNED">Earned Leave</SelectItem>
                  <SelectItem value="COMP_OFF">Comp Off</SelectItem>
                  <SelectItem value="UNPAID">Unpaid / LOP</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>From Date *</Label>
                <Input
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </div>
              <div>
                <Label>To Date *</Label>
                <Input
                  type="date"
                  required
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
            </div>

            <div>
              <Label>Reason</Label>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Medical, personal work, college exam, etc."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" className="bg-brand text-white hover:bg-brand-dark" disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                Save Leave Request
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
