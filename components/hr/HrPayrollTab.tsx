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
import { Banknote, CheckCircle2, Download, Loader2, Pencil, RefreshCw } from "lucide-react";
import { toast } from "sonner";

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function HrPayrollTab() {
  const [monthKey, setMonthKey] = useState(new Date().toISOString().slice(0, 7));
  const [workingDays, setWorkingDays] = useState("26");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [adjustRow, setAdjustRow] = useState<any | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    bonus: "0",
    lopDeduction: "0",
    otherDeductions: "0",
    status: "DRAFT",
    paymentMode: "BANK_TRANSFER",
    paymentRef: "",
    notes: "",
  });
  const [savingRow, setSavingRow] = useState(false);

  const loadPayroll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/employees/payroll?month=${monthKey}`);
      const json = await res.json();
      if (json.success) setItems(json.data.items || []);
      else toast.error(json.error || "Failed to load payroll");
    } catch {
      toast.error("Network error loading payroll");
    } finally {
      setLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    loadPayroll();
  }, [loadPayroll]);

  const generateSheet = async () => {
    if (generating) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/employees/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthKey, workingDays: Number(workingDays || 26) }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Failed to generate payroll");
        return;
      }
      setItems(json.data.items || []);
      toast.success(`Payroll sheet generated for ${monthKey}`);
    } catch {
      toast.error("Network error generating payroll");
    } finally {
      setGenerating(false);
    }
  };

  const openAdjust = (row: any) => {
    setAdjustRow(row);
    setAdjustForm({
      bonus: String(row.bonus || 0),
      lopDeduction: String(row.lopDeduction || 0),
      otherDeductions: String(row.otherDeductions || 0),
      status: row.status || "DRAFT",
      paymentMode: row.paymentMode || "BANK_TRANSFER",
      paymentRef: row.paymentRef || "",
      notes: row.notes || "",
    });
  };

  const saveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustRow || savingRow) return;
    setSavingRow(true);
    try {
      const res = await fetch("/api/employees/payroll", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: adjustRow.id,
          bonus: Number(adjustForm.bonus || 0),
          lopDeduction: Number(adjustForm.lopDeduction || 0),
          otherDeductions: Number(adjustForm.otherDeductions || 0),
          status: adjustForm.status,
          paymentMode: adjustForm.paymentMode,
          paymentRef: adjustForm.paymentRef,
          notes: adjustForm.notes,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Failed to update payroll row");
        return;
      }
      setItems(json.data.items || []);
      toast.success("Payroll entry updated");
      setAdjustRow(null);
    } catch {
      toast.error("Network error updating payroll");
    } finally {
      setSavingRow(false);
    }
  };

  const quickMarkPaid = async (row: any) => {
    try {
      const res = await fetch("/api/employees/payroll", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, status: "PAID", paymentMode: row.paymentMode || "BANK_TRANSFER" }),
      });
      const json = await res.json();
      if (json.success) {
        setItems(json.data.items || []);
        toast.success(`Marked ${row.employeeName} paid`);
      } else {
        toast.error(json.error || "Failed to mark paid");
      }
    } catch {
      toast.error("Network error updating payment status");
    }
  };

  const exportCsv = () => {
    const header = [
      "Month",
      "Code",
      "Name",
      "Type",
      "Department",
      "Present",
      "HalfDay",
      "Leave",
      "Absent",
      "Gross",
      "Bonus",
      "FixedDeductions",
      "LOP",
      "OtherDeductions",
      "NetPayable",
      "Status",
      "PaymentRef",
    ];
    const lines = [
      header.map(csvEscape).join(","),
      ...items.map((r) =>
        [
          monthKey,
          r.employeeCode,
          r.employeeName,
          r.staffType,
          r.department,
          r.presentDays,
          r.halfDays,
          r.leaveDays,
          r.absentDays,
          r.grossMonthly,
          r.bonus,
          r.fixedDeductions,
          r.lopDeduction,
          r.otherDeductions,
          r.netPayable,
          r.status,
          r.paymentRef,
        ]
          .map(csvEscape)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tamizhtech-payroll-${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const totalNet = items.reduce((acc, r) => acc + Number(r.netPayable || 0), 0);
  const totalPaid = items.filter((r) => r.status === "PAID").reduce((acc, r) => acc + Number(r.netPayable || 0), 0);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Banknote className="w-5 h-5 text-brand" />
            <div>
              <h3 className="font-bold text-navy text-base">Monthly Salary &amp; Stipend Payroll</h3>
              <p className="text-xs text-gray-500">
                Includes Full-Time salaries &amp; Intern stipends with attendance LOP calculation
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="w-40 h-9"
            />
            <div className="flex items-center gap-1.5 text-xs text-gray-600">
              <span>Work Days:</span>
              <Input
                type="number"
                min={1}
                max={31}
                value={workingDays}
                onChange={(e) => setWorkingDays(e.target.value)}
                className="w-16 h-9"
              />
            </div>
            <Button
              size="sm"
              className="bg-brand text-white hover:bg-brand-dark"
              onClick={generateSheet}
              disabled={generating}
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <RefreshCw className="w-4 h-4 mr-1.5" />}
              Generate / Refresh Sheet
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={items.length === 0}>
              <Download className="w-4 h-4 mr-1.5" /> Export CSV
            </Button>
          </div>
        </div>

        {/* Totals Strip */}
        <div className="px-4 py-3 bg-slate-50 border-b border-gray-100 flex flex-wrap items-center justify-between gap-4 text-sm">
          <div>
            Staff &amp; Interns: <strong className="text-navy">{items.length}</strong>
          </div>
          <div>
            Total Net Payable:{" "}
            <strong className="text-navy">₹{totalNet.toLocaleString("en-IN")}</strong>
          </div>
          <div>
            Disbursed (Paid):{" "}
            <strong className="text-emerald-700">₹{totalPaid.toLocaleString("en-IN")}</strong>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading payroll sheet...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No payroll sheet generated for {monthKey}. Click <strong>Generate / Refresh Sheet</strong> to calculate from staff salaries &amp; attendance.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-4 py-3">Staff / Intern</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Att (P/HD/L/A)</th>
                  <th className="px-4 py-3 text-right">Gross</th>
                  <th className="px-4 py-3 text-right">Bonus</th>
                  <th className="px-4 py-3 text-right">Ded + LOP</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-navy">{r.employeeName}</div>
                      <div className="text-xs text-gray-500">
                        {r.employeeCode} • {r.designation}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={r.staffType === "INTERN" ? "warning" : "default"}>
                        {r.staffType === "INTERN" ? "Intern" : "Full-Time"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {r.presentDays}/{r.halfDays}/{r.leaveDays}/{r.absentDays}
                    </td>
                    <td className="px-4 py-3 text-right">₹{Number(r.grossMonthly || 0).toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">
                      +₹{Number(r.bonus || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-right text-red-600">
                      -₹{(Number(r.fixedDeductions || 0) + Number(r.lopDeduction || 0) + Number(r.otherDeductions || 0)).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-navy">
                      ₹{Number(r.netPayable || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={r.status === "PAID" ? "success" : r.status === "APPROVED" ? "default" : "secondary"}
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openAdjust(r)}>
                          <Pencil className="w-3.5 h-3.5 mr-1" /> Adjust
                        </Button>
                        {r.status !== "PAID" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            onClick={() => quickMarkPaid(r)}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Pay
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={Boolean(adjustRow)} onOpenChange={(v) => !v && setAdjustRow(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Payroll — {adjustRow?.employeeName}</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveAdjustment} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Bonus (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  value={adjustForm.bonus}
                  onChange={(e) => setAdjustForm({ ...adjustForm, bonus: e.target.value })}
                />
              </div>
              <div>
                <Label>LOP (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  value={adjustForm.lopDeduction}
                  onChange={(e) => setAdjustForm({ ...adjustForm, lopDeduction: e.target.value })}
                />
              </div>
              <div>
                <Label>Other Ded (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  value={adjustForm.otherDeductions}
                  onChange={(e) => setAdjustForm({ ...adjustForm, otherDeductions: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Status</Label>
                <Select value={adjustForm.status} onValueChange={(v) => setAdjustForm({ ...adjustForm, status: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="APPROVED">Approved</SelectItem>
                    <SelectItem value="PAID">Paid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Payment Mode</Label>
                <Select
                  value={adjustForm.paymentMode}
                  onValueChange={(v) => setAdjustForm({ ...adjustForm, paymentMode: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="CASH">Cash</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label>UTR / Transaction Ref</Label>
              <Input
                value={adjustForm.paymentRef}
                onChange={(e) => setAdjustForm({ ...adjustForm, paymentRef: e.target.value })}
                placeholder="Optional payment reference"
              />
            </div>

            <div>
              <Label>Notes</Label>
              <Input
                value={adjustForm.notes}
                onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
                placeholder="Payroll note..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdjustRow(null)} disabled={savingRow}>
                Cancel
              </Button>
              <Button type="submit" className="bg-brand text-white hover:bg-brand-dark" disabled={savingRow}>
                {savingRow ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
