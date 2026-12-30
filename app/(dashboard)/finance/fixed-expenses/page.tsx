"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  Plus,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  PauseCircle,
  PlayCircle,
  Edit3,
  Trash2,
  Paperclip,
  ArrowLeft,
  RefreshCw,
  IndianRupee,
  BarChart3,
  Layers,
  Repeat,
  FileSpreadsheet,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatCard } from "@/components/shared/StatCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { FormModal, FormField } from "@/components/shared/FormModal";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ResponsiveDrawer } from "@/components/shared/ResponsiveDrawer";
import { formatCurrency } from "@/lib/utils";
import { getISTTodayString } from "@/lib/time";

interface FixedExpenseAttachment {
  storageKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

interface FixedExpenseTemplate {
  id: string;
  name: string;
  category: string;
  payee: string;
  amountMode: "FIXED" | "ESTIMATED";
  expectedAmount: number;
  currency: string;
  expectedForeignAmount?: number | null;
  gstAmount: number;
  frequency: "MONTHLY" | "QUARTERLY" | "YEARLY";
  dueDay: number;
  startDate: string;
  endDate?: string | null;
  notes?: string | null;
  accountNo?: string | null;
  paymentMethod: string;
  coaAccountCode?: string | null;
  billAttachment?: FixedExpenseAttachment | null;
  status: "ACTIVE" | "PAUSED";
}

interface FixedExpenseDueItem {
  id: string;
  templateId: string;
  periodKey: string;
  periodLabel: string;
  dueDate: string;
  templateName: string;
  category: string;
  payee: string;
  frequency: "MONTHLY" | "QUARTERLY" | "YEARLY";
  amountMode: "FIXED" | "ESTIMATED";
  currency: string;
  expectedForeignAmount?: number | null;
  expectedAmount: number;
  actualInrAmount?: number | null;
  effectiveInrAmount: number;
  actualForeignAmount?: number | null;
  gstAmount: number;
  paymentMethod: string;
  accountNo?: string | null;
  status: string;
  bucket: "OVERDUE" | "DUE" | "UPCOMING" | "PAID";
  daysUntilDue: number;
  paidExpenseId?: string | null;
  paidExpenseNo?: string | null;
  paidDate?: string | null;
  paymentReference?: string | null;
  billAttachment?: FixedExpenseAttachment | null;
}

interface DashboardPayload {
  canEdit: boolean;
  summary: {
    currentMonthLabel: string;
    thisMonthTotal: number;
    thisMonthPaid: number;
    thisMonthPending: number;
    pendingTotal: number;
    pendingCount: number;
    overdueCount: number;
    overdueAmount: number;
    dueSoonCount: number;
    upcomingCount: number;
    activeTemplatesCount: number;
    pausedTemplatesCount: number;
  };
  byCategory: Array<{ category: string; total: number; paid: number; pending: number }>;
  monthlyTrend: Array<{ monthKey: string; label: string; paid: number; pending: number; total: number }>;
  yearlyRenewals: FixedExpenseDueItem[];
  dues: FixedExpenseDueItem[];
  templates: FixedExpenseTemplate[];
  categories: Array<{ code: string; label: string; custom?: boolean }>;
  coaAccounts: Array<{ id: string; code: string; name: string; subType: string; balance: number }>;
}

const emptyTemplateForm = () => ({
  name: "",
  category: "RENT",
  payee: "",
  amountMode: "FIXED" as "FIXED" | "ESTIMATED",
  expectedAmount: "",
  currency: "INR",
  expectedForeignAmount: "",
  gstAmount: "0",
  frequency: "MONTHLY" as "MONTHLY" | "QUARTERLY" | "YEARLY",
  dueDay: "5",
  startDate: getISTTodayString(),
  endDate: "",
  accountNo: "",
  paymentMethod: "BANK_TRANSFER",
  coaAccountCode: "5100",
  notes: "",
  status: "ACTIVE" as "ACTIVE" | "PAUSED",
  billAttachment: null as FixedExpenseAttachment | null,
});

function formatDueDelta(daysUntilDue: number, bucket: string) {
  if (bucket === "PAID") return "Settled";
  if (daysUntilDue < 0) return `${Math.abs(daysUntilDue)}d overdue`;
  if (daysUntilDue === 0) return "Due today";
  return `In ${daysUntilDue}d`;
}

export default function FixedExpensesPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"dues" | "templates">("dues");
  const [bucketFilter, setBucketFilter] = useState<"ALL" | "OVERDUE" | "DUE" | "UPCOMING" | "PAID">("ALL");
  const [search, setSearch] = useState("");

  // Add/Edit Template Drawer
  const [formOpen, setFormOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<FixedExpenseTemplate | null>(null);
  const [form, setForm] = useState(emptyTemplateForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [uploadingBill, setUploadingBill] = useState(false);

  // Inline custom category creation
  const [newCategoryName, setNewCategoryName] = useState("");
  const [showAddCategory, setShowAddCategory] = useState(false);

  // Mark Paid Modal
  const [payingDue, setPayingDue] = useState<FixedExpenseDueItem | null>(null);
  const [payForm, setPayForm] = useState({
    actualInrAmount: "",
    foreignAmount: "",
    gstAmount: "0",
    paidDate: getISTTodayString(),
    paymentMethod: "BANK_TRANSFER",
    paymentReference: "",
    notes: "",
    paidAttachment: null as FixedExpenseAttachment | null,
  });
  const [payError, setPayError] = useState<string | null>(null);
  const [submittingPay, setSubmittingPay] = useState(false);

  // Excel Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [importing, setImporting] = useState(false);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<FixedExpenseTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/finance/fixed-expenses");
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      } else {
        toast.error(json.error || "Failed to load fixed expenses");
      }
    } catch {
      toast.error("Network error loading fixed expenses");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canEdit = Boolean(data?.canEdit);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of data?.categories || []) {
      map.set(c.code, c.label);
    }
    return map;
  }, [data?.categories]);

  const openCreateModal = () => {
    setEditingTemplate(null);
    setForm(emptyTemplateForm());
    setFormError(null);
    setNewCategoryName("");
    setShowAddCategory(false);
    setFormOpen(true);
  };

  const openEditModal = (tpl: FixedExpenseTemplate) => {
    setEditingTemplate(tpl);
    setForm({
      name: tpl.name,
      category: tpl.category,
      payee: tpl.payee,
      amountMode: tpl.amountMode || "FIXED",
      expectedAmount: String(tpl.expectedAmount),
      currency: tpl.currency || "INR",
      expectedForeignAmount:
        tpl.expectedForeignAmount !== null && tpl.expectedForeignAmount !== undefined
          ? String(tpl.expectedForeignAmount)
          : "",
      gstAmount: String(tpl.gstAmount || 0),
      frequency: tpl.frequency,
      dueDay: String(tpl.dueDay || 1),
      startDate: tpl.startDate ? format(new Date(tpl.startDate), "yyyy-MM-dd") : getISTTodayString(),
      endDate: tpl.endDate ? format(new Date(tpl.endDate), "yyyy-MM-dd") : "",
      accountNo: tpl.accountNo || "",
      paymentMethod: tpl.paymentMethod || "BANK_TRANSFER",
      coaAccountCode: tpl.coaAccountCode || "5900",
      notes: tpl.notes || "",
      status: tpl.status || "ACTIVE",
      billAttachment: tpl.billAttachment || null,
    });
    setFormError(null);
    setShowAddCategory(false);
    setFormOpen(true);
  };

  const handleUploadAttachment = async (
    file: File,
    onDone: (att: FixedExpenseAttachment) => void
  ) => {
    setUploadingBill(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/finance/fixed-expenses/attachments", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Attachment upload failed");
        return;
      }
      onDone(json.data);
      toast.success(`Attached ${json.data.fileName}`);
    } catch {
      toast.error("Network error uploading attachment");
    } finally {
      setUploadingBill(false);
    }
  };

  const handleAddCategory = async () => {
    if (!newCategoryName.trim()) return;
    try {
      const res = await fetch("/api/finance/fixed-expenses/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newCategoryName.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to add category");
        return;
      }
      toast.success(`Category "${json.data.label}" added`);
      setForm((prev) => ({ ...prev, category: json.data.code }));
      setNewCategoryName("");
      setShowAddCategory(false);
      loadData();
    } catch {
      toast.error("Network error adding category");
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingForm) return;
    setFormError(null);

    const parsedAmt = parseFloat(form.expectedAmount);
    if (!form.name.trim() || !form.payee.trim() || isNaN(parsedAmt) || parsedAmt <= 0) {
      setFormError("Please provide valid name, payee, and expected INR amount (> 0).");
      return;
    }

    setSavingForm(true);
    try {
      const url = editingTemplate
        ? `/api/finance/fixed-expenses/${editingTemplate.id}`
        : "/api/finance/fixed-expenses";
      const method = editingTemplate ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          expectedAmount: parsedAmt,
          expectedForeignAmount: form.expectedForeignAmount ? parseFloat(form.expectedForeignAmount) : null,
          gstAmount: parseFloat(form.gstAmount) || 0,
          dueDay: parseInt(form.dueDay, 10) || 1,
          endDate: form.endDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFormError(json.error || "Failed to save fixed expense");
        return;
      }
      toast.success(editingTemplate ? "Fixed expense updated" : "Fixed expense schedule created");
      setFormOpen(false);
      loadData();
    } catch {
      setFormError("Network error saving schedule");
    } finally {
      setSavingForm(false);
    }
  };

  const handleTogglePause = async (tpl: FixedExpenseTemplate) => {
    const nextStatus = tpl.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    try {
      const res = await fetch(`/api/finance/fixed-expenses/${tpl.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to update status");
        return;
      }
      toast.success(`${tpl.name} ${nextStatus === "PAUSED" ? "paused" : "resumed"}`);
      loadData();
    } catch {
      toast.error("Network error updating schedule");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/finance/fixed-expenses/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to delete schedule");
        return;
      }
      toast.success(json.message || "Schedule updated");
      setDeleteTarget(null);
      loadData();
    } catch {
      toast.error("Network error deleting schedule");
    } finally {
      setDeleting(false);
    }
  };

  const openMarkPaid = (due: FixedExpenseDueItem) => {
    setPayingDue(due);
    setPayForm({
      actualInrAmount: String(due.expectedAmount || ""),
      foreignAmount:
        due.expectedForeignAmount !== null && due.expectedForeignAmount !== undefined
          ? String(due.expectedForeignAmount)
          : "",
      gstAmount: String(due.gstAmount || 0),
      paidDate: getISTTodayString(),
      paymentMethod: due.paymentMethod || "BANK_TRANSFER",
      paymentReference: "",
      notes: "",
      paidAttachment: due.billAttachment || null,
    });
    setPayError(null);
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingDue || submittingPay) return;
    setPayError(null);
    const cleanInr = parseFloat(payForm.actualInrAmount);
    if (isNaN(cleanInr) || cleanInr <= 0) {
      setPayError("Enter the actual INR amount paid (> 0).");
      return;
    }

    setSubmittingPay(true);
    try {
      const res = await fetch(`/api/finance/fixed-expenses/dues/${payingDue.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualInrAmount: cleanInr,
          foreignAmount: payForm.foreignAmount ? parseFloat(payForm.foreignAmount) : null,
          gstAmount: parseFloat(payForm.gstAmount) || 0,
          paidDate: payForm.paidDate,
          paymentMethod: payForm.paymentMethod,
          paymentReference: payForm.paymentReference.trim() || null,
          notes: payForm.notes.trim() || null,
          paidAttachment: payForm.paidAttachment,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setPayError(json.error || "Failed to record payment");
        return;
      }
      toast.success(
        `Marked paid & recorded Expense ${json.data?.expense?.expenseNo || ""} (${formatCurrency(cleanInr)})`
      );
      setPayingDue(null);
      loadData();
    } catch {
      setPayError("Network error recording payment");
    } finally {
      setSubmittingPay(false);
    }
  };

  // Official SheetJS CDN lazy-loaded ONLY on Excel Export click
  const handleExportExcel = async () => {
    if (!data) return;
    try {
      const XLSX = await import("xlsx");
      const dueRows = data.dues.map((d) => ({
        Period: d.periodLabel,
        Name: d.templateName,
        Category: categoryLabelMap.get(d.category) || d.category,
        Payee: d.payee,
        Frequency: d.frequency,
        DueDate: format(new Date(d.dueDate), "yyyy-MM-dd"),
        Status: d.bucket,
        Currency: d.currency,
        ExpectedForeign: d.expectedForeignAmount ?? "",
        ExpectedINR: d.expectedAmount,
        ActualPaidINR: d.actualInrAmount ?? "",
        GST_INR: d.gstAmount,
        PaidDate: d.paidDate ? format(new Date(d.paidDate), "yyyy-MM-dd") : "",
        Reference: d.paymentReference || "",
        ExpenseVoucher: d.paidExpenseNo || "",
      }));
      const templateRows = data.templates.map((t) => ({
        name: t.name,
        category: t.category,
        payee: t.payee,
        amountMode: t.amountMode,
        currency: t.currency,
        expectedForeignAmount: t.expectedForeignAmount ?? "",
        expectedAmount: t.expectedAmount,
        gstAmount: t.gstAmount,
        frequency: t.frequency,
        dueDay: t.dueDay,
        startDate: t.startDate ? format(new Date(t.startDate), "yyyy-MM-dd") : "",
        endDate: t.endDate ? format(new Date(t.endDate), "yyyy-MM-dd") : "",
        accountNo: t.accountNo || "",
        paymentMethod: t.paymentMethod,
        status: t.status,
        notes: t.notes || "",
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dueRows), "Period Dues");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(templateRows), "Schedules");
      XLSX.writeFile(wb, `tamizhtech-fixed-expenses-${getISTTodayString()}.xlsx`);
      toast.success("Excel workbook exported");
    } catch (err: any) {
      toast.error(err?.message || "Excel export failed");
    }
  };

  // Official SheetJS CDN lazy-loaded ONLY when choosing an Excel file to import
  const handleSelectImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet);
      setImportRows(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      toast.error(`Unable to parse workbook: ${err?.message || "Invalid file"}`);
      setImportRows([]);
    }
  };

  const handleConfirmImport = async () => {
    if (importRows.length === 0 || importing) return;
    setImporting(true);
    try {
      const res = await fetch("/api/finance/fixed-expenses/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: importRows }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Import failed");
        return;
      }
      toast.success(
        `Imported ${json.data.createdCount} schedules (${json.data.skippedCount} skipped)`
      );
      setImportOpen(false);
      setImportRows([]);
      setImportFileName("");
      loadData();
    } catch {
      toast.error("Network error importing Excel");
    } finally {
      setImporting(false);
    }
  };

  const filteredDues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.dues || []).filter((d) => {
      if (bucketFilter !== "ALL" && d.bucket !== bucketFilter) return false;
      if (!q) return true;
      return (
        d.templateName.toLowerCase().includes(q) ||
        d.payee.toLowerCase().includes(q) ||
        (d.accountNo || "").toLowerCase().includes(q) ||
        d.periodLabel.toLowerCase().includes(q)
      );
    });
  }, [data?.dues, bucketFilter, search]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.templates || []).filter((t) => {
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.payee.toLowerCase().includes(q) ||
        (t.accountNo || "").toLowerCase().includes(q)
      );
    });
  }, [data?.templates, search]);

  if (loading && !data) {
    return <LoadingSkeleton type="page" />;
  }

  const s = data?.summary;

  return (
    <div className="space-y-6 w-full max-w-7xl mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-card p-4 sm:p-6 rounded-2xl border border-border shadow-xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Link href="/finance" className="hover:text-brand inline-flex items-center gap-1 min-h-[32px]">
              <ArrowLeft className="w-3.5 h-3.5" /> Finance & Expenses
            </Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight flex items-center gap-2">
            <CalendarClock className="w-6 h-6 text-brand shrink-0" />
            <span className="truncate">Monthly Fixed & Recurring Expenses</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Track rent, EB, AI & SaaS subscriptions, 5-day due reminders, manual settlement & P&L sync.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={loadData} className="min-h-[44px]" aria-label="Refresh">
            <RefreshCw className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportExcel} className="min-h-[44px] text-xs font-semibold gap-1.5">
            <Download className="w-4 h-4 text-brand" /> Export Excel
          </Button>
          {canEdit && (
            <>
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} className="min-h-[44px] text-xs font-semibold gap-1.5">
                <Upload className="w-4 h-4" /> Import Excel
              </Button>
              <Button size="sm" onClick={openCreateModal} className="min-h-[44px] text-xs font-semibold gap-1.5">
                <Plus className="w-4 h-4" /> Add Fixed Expense
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title={`This Month (${s?.currentMonthLabel || ""})`}
          value={formatCurrency(s?.thisMonthTotal || 0)}
          subtitle={`${s?.activeTemplatesCount || 0} active schedule(s)`}
          icon={IndianRupee}
        />
        <StatCard
          title="Paid This Month"
          value={formatCurrency(s?.thisMonthPaid || 0)}
          subtitle="Recorded in Expense & P&L ledger"
          icon={CheckCircle2}
          badgeVariant="success"
        />
        <StatCard
          title="Pending Due (<=5d + Overdue)"
          value={formatCurrency(s?.pendingTotal || 0)}
          subtitle={`${s?.pendingCount || 0} bill(s) awaiting payment`}
          icon={Clock}
          badge={s?.pendingCount ? `${s.pendingCount} Pending` : "Clear"}
          badgeVariant={s?.pendingCount ? "warning" : "success"}
          onClick={() => {
            setActiveTab("dues");
            setBucketFilter("DUE");
          }}
        />
        <StatCard
          title="Overdue Bills"
          value={s?.overdueCount || 0}
          subtitle={`${formatCurrency(s?.overdueAmount || 0)} past due date`}
          icon={AlertTriangle}
          badge={(s?.overdueCount || 0) > 0 ? "Action Required" : "On Time"}
          badgeVariant={(s?.overdueCount || 0) > 0 ? "danger" : "success"}
          onClick={() => {
            setActiveTab("dues");
            setBucketFilter("OVERDUE");
          }}
        />
      </div>

      {/* Analytics Row: 12-Month Trend + Category Breakdown + Yearly Renewals */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-card rounded-xl border border-border p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-brand" />
            <h2 className="text-sm sm:text-base font-bold text-foreground">12-Month Fixed Expense Trend</h2>
          </div>
          <div className="h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis
                  width={50}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    borderColor: "hsl(var(--border))",
                    color: "hsl(var(--foreground))",
                    borderRadius: "0.75rem",
                    fontSize: "12px",
                  }}
                  formatter={(v: any) => formatCurrency(Number(v || 0))}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="paid" name="Paid (INR)" stackId="a" fill="#10B981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="pending" name="Scheduled / Pending" stackId="a" fill="#FF6B00" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-6">
          {/* Category Breakdown */}
          <div className="bg-card rounded-xl border border-border p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-brand" />
              <h2 className="text-sm font-bold text-foreground">This Month by Category</h2>
            </div>
            {(data?.byCategory || []).length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">No dues scheduled for this month yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data?.byCategory.map((cat) => (
                  <div key={cat.category} className="text-xs space-y-1">
                    <div className="flex justify-between font-medium">
                      <span className="text-foreground truncate">
                        {categoryLabelMap.get(cat.category) || cat.category}
                      </span>
                      <span className="font-bold text-foreground">{formatCurrency(cat.total)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span className="text-emerald-600 dark:text-emerald-400">Paid: {formatCurrency(cat.paid)}</span>
                      <span className="text-amber-600 dark:text-amber-400">Pending: {formatCurrency(cat.pending)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Yearly Renewals Coming Up */}
          <div className="bg-card rounded-xl border border-border p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Repeat className="w-4 h-4 text-brand" />
              <h2 className="text-sm font-bold text-foreground">Yearly Renewals Coming Up</h2>
            </div>
            {(data?.yearlyRenewals || []).length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">No annual renewals due within 90 days.</p>
            ) : (
              <div className="space-y-2">
                {data?.yearlyRenewals.map((yr) => (
                  <div key={yr.id} className="p-2.5 rounded-lg border border-border bg-muted/40 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{yr.templateName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {format(parseISO(yr.dueDate.slice(0, 10)), "dd MMM yyyy")} ({formatDueDelta(yr.daysUntilDue, yr.bucket)})
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-bold text-foreground block">{formatCurrency(yr.expectedAmount)}</span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openMarkPaid(yr)}
                          className="text-[11px] font-semibold text-brand hover:underline"
                        >
                          Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filter & View Switcher */}
      <div className="bg-card p-3.5 rounded-xl border border-border flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          <button
            type="button"
            onClick={() => setActiveTab("dues")}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
              activeTab === "dues" ? "bg-brand text-white" : "bg-muted text-muted-foreground"
            }`}
          >
            Due & Upcoming ({data?.dues.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("templates")}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
              activeTab === "templates" ? "bg-brand text-white" : "bg-muted text-muted-foreground"
            }`}
          >
            Recurring Schedules ({data?.templates.length || 0})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {activeTab === "dues" && (
            <div className="flex items-center gap-1 overflow-x-auto">
              {(["ALL", "OVERDUE", "DUE", "UPCOMING", "PAID"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBucketFilter(b)}
                  className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap border ${
                    bucketFilter === b
                      ? "bg-foreground text-background border-foreground"
                      : "bg-background text-muted-foreground border-border"
                  }`}
                >
                  {b === "DUE" ? "Due <=5d" : b}
                </button>
              ))}
            </div>
          )}

          <Input
            placeholder="Search bill, payee, A/C no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-[44px] sm:w-56 text-sm"
          />
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === "dues" ? (
        filteredDues.length === 0 ? (
          <div className="bg-card border border-dashed border-border rounded-xl p-10 text-center space-y-3">
            <CalendarClock className="w-10 h-10 text-muted-foreground/50 mx-auto" />
            <p className="text-sm font-semibold text-foreground">No fixed expense entries match this view</p>
            {canEdit && (
              <Button onClick={openCreateModal} size="sm" className="min-h-[44px]">
                <Plus className="w-4 h-4 mr-1.5" /> Add First Fixed Expense
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredDues.map((d) => (
                <div key={d.id} className="bg-card border border-border rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground text-sm truncate">{d.templateName}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {d.payee} • {d.periodLabel}
                      </p>
                    </div>
                    <StatusBadge status={d.bucket} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-border">
                    <div>
                      <span className="text-muted-foreground block">Due Date</span>
                      <span className="font-semibold text-foreground">
                        {format(new Date(d.dueDate), "dd MMM yyyy")}
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
                        {formatDueDelta(d.daysUntilDue, d.bucket)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-muted-foreground block">
                        {d.status === "PAID" ? "Paid INR" : d.amountMode === "ESTIMATED" ? "Estimated" : "Fixed Amount"}
                      </span>
                      <span className="font-bold text-sm text-foreground">
                        {formatCurrency(d.effectiveInrAmount)}
                      </span>
                      {d.currency !== "INR" && d.expectedForeignAmount && (
                        <span className="block text-[11px] text-muted-foreground">
                          ({d.currency} {d.actualForeignAmount ?? d.expectedForeignAmount})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                    {d.billAttachment ? (
                      <a
                        href={`/api/finance/fixed-expenses/attachments?key=${encodeURIComponent(
                          d.billAttachment.storageKey
                        )}&mimeType=${encodeURIComponent(
                          d.billAttachment.mimeType
                        )}&fileName=${encodeURIComponent(d.billAttachment.fileName)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-brand inline-flex items-center gap-1 min-h-[44px]"
                      >
                        <Paperclip className="w-3.5 h-3.5" /> Bill
                      </a>
                    ) : (
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {d.paidExpenseNo || d.accountNo || d.frequency}
                      </span>
                    )}

                    {d.status !== "PAID" && canEdit && (
                      <Button size="sm" onClick={() => openMarkPaid(d)} className="min-h-[44px] text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Mark Paid
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 border-b border-border text-muted-foreground uppercase font-semibold">
                    <tr>
                      <th className="px-4 py-3">Period & Due Date</th>
                      <th className="px-4 py-3">Expense & Payee</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Amount (INR)</th>
                      <th className="px-4 py-3">Bill / Voucher</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredDues.map((d) => (
                      <tr key={d.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-semibold text-foreground block">{d.periodLabel}</span>
                          <span className="text-[11px] text-muted-foreground">
                            Due {format(new Date(d.dueDate), "dd MMM yyyy")} • {formatDueDelta(d.daysUntilDue, d.bucket)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-foreground block">{d.templateName}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {d.payee} {d.accountNo ? `• A/C ${d.accountNo}` : ""}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-muted text-foreground text-[11px] font-medium">
                            {categoryLabelMap.get(d.category) || d.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge status={d.bucket} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="font-bold text-sm text-foreground block">
                            {formatCurrency(d.effectiveInrAmount)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {d.status === "PAID"
                              ? "Paid"
                              : `${d.amountMode}${d.currency !== "INR" && d.expectedForeignAmount ? ` (${d.currency} ${d.expectedForeignAmount})` : ""}`}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {d.paidExpenseNo && (
                            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold block">
                              {d.paidExpenseNo}
                            </span>
                          )}
                          {d.billAttachment && (
                            <a
                              href={`/api/finance/fixed-expenses/attachments?key=${encodeURIComponent(
                                d.billAttachment.storageKey
                              )}&mimeType=${encodeURIComponent(
                                d.billAttachment.mimeType
                              )}&fileName=${encodeURIComponent(d.billAttachment.fileName)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-brand hover:underline inline-flex items-center gap-1"
                            >
                              <Paperclip className="w-3 h-3" /> {d.billAttachment.fileName}
                            </a>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {d.status !== "PAID" ? (
                            canEdit ? (
                              <Button
                                size="sm"
                                onClick={() => openMarkPaid(d)}
                                className="min-h-[36px] text-xs font-semibold"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Mark Paid
                              </Button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">Read-only</span>
                            )
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              {d.paidDate ? format(new Date(d.paidDate), "dd MMM yyyy") : "Paid"}
                              {d.paymentReference ? ` • ${d.paymentReference}` : ""}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      ) : (
        /* Recurring Schedules Tab */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((tpl) => (
            <div key={tpl.id} className="bg-card border border-border rounded-xl p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-foreground text-sm truncate">{tpl.name}</h3>
                    <p className="text-xs text-muted-foreground truncate">{tpl.payee}</p>
                  </div>
                  <StatusBadge status={tpl.status} />
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-muted text-foreground font-medium">
                    {categoryLabelMap.get(tpl.category) || tpl.category}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground">
                    {tpl.frequency} • Day {tpl.dueDay}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground">
                    {tpl.amountMode}
                  </span>
                </div>

                <div className="pt-2 border-t border-border flex items-baseline justify-between text-xs">
                  <span className="text-muted-foreground">
                    {tpl.accountNo ? `A/C: ${tpl.accountNo}` : tpl.paymentMethod}
                  </span>
                  <span className="text-base font-bold text-foreground">
                    {formatCurrency(tpl.expectedAmount)}
                    {tpl.currency !== "INR" && tpl.expectedForeignAmount
                      ? ` (${tpl.currency} ${tpl.expectedForeignAmount})`
                      : ""}
                  </span>
                </div>
              </div>

              {canEdit && (
                <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(tpl)}
                    className="min-h-[40px] flex-1 text-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleTogglePause(tpl)}
                    className="min-h-[40px] flex-1 text-xs"
                  >
                    {tpl.status === "ACTIVE" ? (
                      <>
                        <PauseCircle className="w-3.5 h-3.5 mr-1 text-amber-600" /> Pause
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Resume
                      </>
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDeleteTarget(tpl)}
                    className="min-h-[40px] min-w-[40px] p-0 text-red-600"
                    aria-label="Delete schedule"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Fixed Expense FormModal */}
      <FormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editingTemplate ? `Edit Fixed Expense: ${editingTemplate.name}` : "Add Fixed Expense"}
        description="Configure recurring rent, EB, AI/cloud subscriptions, internet, or annual renewals."
        onSubmit={handleSaveTemplate}
        submitLabel={editingTemplate ? "Save Changes" : "Create Schedule"}
        submitting={savingForm}
        error={formError}
      >
        <FormField label="Expense Name" htmlFor="fx-name" required>
          <Input
            id="fx-name"
            required
            placeholder="e.g. Kurumbapalayam Office Rent / OpenAI Team"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="min-h-[44px]"
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Category" htmlFor="fx-cat" required>
            <div className="flex gap-1.5">
              <select
                id="fx-cat"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="flex-1 min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
              >
                {(data?.categories || []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAddCategory((v) => !v)}
                className="min-h-[44px] px-3 text-xs shrink-0"
              >
                + New
              </Button>
            </div>
          </FormField>

          <FormField label="Payee / Provider" htmlFor="fx-payee" required>
            <Input
              id="fx-payee"
              required
              placeholder="e.g. TANGEDCO / OpenAI LLC"
              value={form.payee}
              onChange={(e) => setForm({ ...form, payee: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>
        </div>

        {showAddCategory && (
          <div className="flex gap-2 p-3 rounded-xl bg-muted/50 border border-border">
            <Input
              placeholder="New category name (e.g. Security / Insurance)"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              className="min-h-[44px] flex-1"
            />
            <Button type="button" onClick={handleAddCategory} className="min-h-[44px] text-xs">
              Add
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <FormField label="Amount Type">
            <select
              value={form.amountMode}
              onChange={(e) => setForm({ ...form, amountMode: e.target.value as any })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="FIXED">Fixed</option>
              <option value="ESTIMATED">Estimated (Variable EB/etc)</option>
            </select>
          </FormField>

          <FormField label="Currency">
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </FormField>

          {form.currency !== "INR" && (
            <FormField label={`Foreign (${form.currency})`}>
              <Input
                type="number"
                step="0.01"
                placeholder="e.g. 20"
                value={form.expectedForeignAmount}
                onChange={(e) => setForm({ ...form, expectedForeignAmount: e.target.value })}
                className="min-h-[44px]"
              />
            </FormField>
          )}

          <FormField label="Expected Amount (INR ₹)" required>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={form.expectedAmount}
              onChange={(e) => setForm({ ...form, expectedAmount: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>

          <FormField label="GST Amount (INR ₹)">
            <Input
              type="number"
              step="0.01"
              min="0"
              value={form.gstAmount}
              onChange={(e) => setForm({ ...form, gstAmount: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <FormField label="Frequency" required>
            <select
              value={form.frequency}
              onChange={(e) => setForm({ ...form, frequency: e.target.value as any })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="YEARLY">Yearly</option>
            </select>
          </FormField>

          <FormField label="Due Day (1-31)" required>
            <Input
              type="number"
              min="1"
              max="31"
              required
              value={form.dueDay}
              onChange={(e) => setForm({ ...form, dueDay: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>

          <FormField label="Status">
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as any })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
            </select>
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Start Date" required>
            <Input
              type="date"
              required
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>

          <FormField label="End Date (Optional)">
            <Input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <FormField label="Account / Consumer No">
            <Input
              placeholder="e.g. 03-412-009-123"
              value={form.accountNo}
              onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>

          <FormField label="Payment Method">
            <select
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="CREDIT_CARD">Credit Card</option>
              <option value="DEBIT_CARD">Debit Card</option>
              <option value="AUTO_DEBIT">Auto Debit</option>
              <option value="CASH">Cash</option>
            </select>
          </FormField>

          <FormField label="COA Expense Account">
            <select
              value={form.coaAccountCode}
              onChange={(e) => setForm({ ...form, coaAccountCode: e.target.value })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              {(data?.coaAccounts || []).map((acc) => (
                <option key={acc.code} value={acc.code}>
                  {acc.code} — {acc.name}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <FormField label="Bill Attachment (Optional PDF / Image)">
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg border border-border bg-muted/60 text-xs font-medium cursor-pointer hover:bg-muted">
              <Paperclip className="w-3.5 h-3.5 text-brand" />
              <span>{uploadingBill ? "Uploading..." : "Attach Bill"}</span>
              <input
                type="file"
                accept=".pdf,image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    handleUploadAttachment(f, (att) =>
                      setForm((prev) => ({ ...prev, billAttachment: att }))
                    );
                  }
                }}
              />
            </label>
            {form.billAttachment && (
              <span className="text-xs text-muted-foreground truncate max-w-xs">
                {form.billAttachment.fileName}
              </span>
            )}
          </div>
        </FormField>

        <FormField label="Details / Notes">
          <textarea
            rows={2}
            placeholder="Billing portal URL, renewal reminders, notes..."
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full p-3 text-sm bg-background text-foreground border border-border rounded-md"
          />
        </FormField>
      </FormModal>

      {/* Mark Paid Modal */}
      <FormModal
        open={Boolean(payingDue)}
        onOpenChange={(v) => {
          if (!v) setPayingDue(null);
        }}
        title={`Mark Paid: ${payingDue?.templateName || ""}`}
        description={`Period ${payingDue?.periodLabel || ""} • Creates Expense ledger entry & updates P&L once.`}
        onSubmit={handleMarkPaid}
        submitLabel="Confirm & Record Expense"
        submitting={submittingPay}
        error={payError}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Paid Date" required>
            <Input
              type="date"
              required
              value={payForm.paidDate}
              onChange={(e) => setPayForm({ ...payForm, paidDate: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>

          <FormField
            label="Actual INR Amount Paid (₹)"
            hint={payingDue?.currency !== "INR" ? `Enter exact INR debited for ${payingDue?.currency} charge` : undefined}
            required
          >
            <Input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={payForm.actualInrAmount}
              onChange={(e) => setPayForm({ ...payForm, actualInrAmount: e.target.value })}
              className="min-h-[44px] font-bold"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {payingDue?.currency && payingDue.currency !== "INR" && (
            <FormField label={`Foreign Amount (${payingDue.currency})`}>
              <Input
                type="number"
                step="0.01"
                value={payForm.foreignAmount}
                onChange={(e) => setPayForm({ ...payForm, foreignAmount: e.target.value })}
                className="min-h-[44px]"
              />
            </FormField>
          )}

          <FormField label="GST Included (₹)">
            <Input
              type="number"
              step="0.01"
              min="0"
              value={payForm.gstAmount}
              onChange={(e) => setPayForm({ ...payForm, gstAmount: e.target.value })}
              className="min-h-[44px]"
            />
          </FormField>

          <FormField label="Payment Method">
            <select
              value={payForm.paymentMethod}
              onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="CREDIT_CARD">Credit Card</option>
              <option value="DEBIT_CARD">Debit Card</option>
              <option value="AUTO_DEBIT">Auto Debit</option>
              <option value="CASH">Cash</option>
            </select>
          </FormField>
        </div>

        <FormField label="Payment Reference / UTR / Invoice No">
          <Input
            placeholder="e.g. UTR42381901 / Card last 4"
            value={payForm.paymentReference}
            onChange={(e) => setPayForm({ ...payForm, paymentReference: e.target.value })}
            className="min-h-[44px]"
          />
        </FormField>

        <FormField label="Paid Bill / Receipt Attachment">
          <label className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg border border-border bg-muted/60 text-xs font-medium cursor-pointer hover:bg-muted">
            <Paperclip className="w-3.5 h-3.5 text-brand" />
            <span>{payForm.paidAttachment ? payForm.paidAttachment.fileName : "Upload Receipt (Optional)"}</span>
            <input
              type="file"
              accept=".pdf,image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  handleUploadAttachment(f, (att) =>
                    setPayForm((prev) => ({ ...prev, paidAttachment: att }))
                  );
                }
              }}
            />
          </label>
        </FormField>

        <FormField label="Payment Notes">
          <Input
            placeholder="Optional notes"
            value={payForm.notes}
            onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
            className="min-h-[44px]"
          />
        </FormField>
      </FormModal>

      {/* Excel Import Drawer (Official SheetJS lazy loaded on file selection) */}
      <ResponsiveDrawer
        open={importOpen}
        onOpenChange={(v) => {
          if (!v) {
            setImportRows([]);
            setImportFileName("");
          }
          setImportOpen(v);
        }}
        title="Import Fixed Expenses from Excel"
        description="Official SheetJS (.xlsx/.xls) loads only when importing. Columns: name, category, payee, expectedAmount, currency, frequency, dueDay, startDate."
        footer={
          <>
            <Button variant="outline" onClick={() => setImportOpen(false)} className="w-full sm:w-auto min-h-[44px]">
              Cancel
            </Button>
            <Button
              onClick={handleConfirmImport}
              disabled={importRows.length === 0 || importing}
              className="w-full sm:w-auto min-h-[44px]"
            >
              {importing ? "Importing..." : `Import ${importRows.length} Schedule(s)`}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center p-6 border border-dashed border-border rounded-xl bg-muted/40 cursor-pointer hover:bg-muted/60 text-center gap-2 min-h-[120px]">
            <FileSpreadsheet className="w-8 h-8 text-brand" />
            <span className="text-sm font-semibold text-foreground">
              {importFileName || "Select .xlsx or .xls workbook"}
            </span>
            <span className="text-xs text-muted-foreground">Duplicate name+payee+frequency rows are skipped safely</span>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleSelectImportExcel} className="sr-only" />
          </label>

          {importRows.length > 0 && (
            <div className="text-xs text-muted-foreground border border-border rounded-xl p-3 max-h-60 overflow-auto">
              Previewing <strong>{importRows.length}</strong> rows. First item:{" "}
              <strong>{String(importRows[0]?.name || importRows[0]?.Name || "(unnamed)")}</strong>
            </div>
          )}
        </div>
      </ResponsiveDrawer>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => {
          if (!v) setDeleteTarget(null);
        }}
        title={`Remove "${deleteTarget?.name || ""}"?`}
        description="If this schedule has already paid periods, it will be paused safely so historical expenses & P&L stay intact."
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
