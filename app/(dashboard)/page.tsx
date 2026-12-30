"use client";

import React, { useState, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  Users,
  IndianRupee,
  Receipt,
  AlertTriangle,
  Plus,
  CreditCard,
  Package,
  CalendarClock,
  ArrowRight,
  Banknote,
  Calendar,
  CalendarRange,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Boxes,
  UserPlus,
  FileCheck,
  ClipboardList,
} from "lucide-react";
import { StatCard } from "@/components/shared/StatCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { toast } from "sonner";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import {
  useDashboardStats,
  DashboardPeriod,
  DashboardFilterParams,
} from "@/lib/hooks/useDashboard";
import { formatISTDate, getISTTodayString } from "@/lib/time";

const FILTER_PRESETS: { id: DashboardPeriod; label: string }[] = [
  { id: "fy", label: "Current FY" },
  { id: "last_fy", label: "Last FY" },
  { id: "today", label: "Today (IST)" },
  { id: "7d", label: "7 Days" },
  { id: "30d", label: "30 Days" },
  { id: "mtd", label: "MTD" },
  { id: "custom", label: "Custom" },
];

function formatDeltaBadge(deltaPct: number | null | undefined, compareEnabled: boolean, prevLabel?: string) {
  if (!compareEnabled || deltaPct === null || deltaPct === undefined) return undefined;
  const sign = deltaPct > 0 ? "+" : "";
  return `${sign}${deltaPct}% vs ${prevLabel || "prev"}`;
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [selectedRange, setSelectedRange] = useState<DashboardPeriod>("fy");
  const [comparePeriod, setComparePeriod] = useState(true);
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [appliedCustom, setAppliedCustom] = useState<{ start: string; end: string } | null>(null);

  React.useEffect(() => {
    const d = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
    setCustomStartDate(d.toISOString().split("T")[0]);
    setCustomEndDate(getISTTodayString());
  }, []);

  const queryFilters: DashboardFilterParams = useMemo(() => {
    if (selectedRange === "custom" && appliedCustom) {
      return {
        range: "custom",
        startDate: appliedCustom.start,
        endDate: appliedCustom.end,
        compare: comparePeriod,
      };
    }
    return { range: selectedRange, compare: comparePeriod };
  }, [selectedRange, appliedCustom, comparePeriod]);

  const { data: stats, isLoading: loading, isFetching, isError, refetch } = useDashboardStats(queryFilters);

  const handleSelectPreset = (presetId: DashboardPeriod) => {
    setSelectedRange(presetId);
    if (presetId === "custom" && !appliedCustom) {
      setAppliedCustom({ start: customStartDate, end: customEndDate });
    }
  };

  const handleApplyCustomDates = () => {
    if (!customStartDate || !customEndDate) {
      toast.error("Please select both start and end dates");
      return;
    }
    if (new Date(customStartDate) > new Date(customEndDate)) {
      toast.error("Start date cannot be after end date");
      return;
    }
    setAppliedCustom({ start: customStartDate, end: customEndDate });
    toast.success("Custom date range applied (IST)");
  };

  if (loading && !stats) {
    return <LoadingSkeleton type="page" />;
  }

  if (isError && !stats) {
    return (
      <div className="bg-card border border-red-500/30 rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto my-12">
        <AlertTriangle className="w-8 h-8 text-red-500 mx-auto" />
        <h2 className="text-base font-bold text-foreground">Unable to load dashboard metrics</h2>
        <p className="text-xs text-muted-foreground">Please check your connection or retry.</p>
        <Button onClick={() => refetch()} variant="outline" className="min-h-[44px]">
          <RefreshCw className="w-4 h-4 mr-1.5" />
          Retry
        </Button>
      </div>
    );
  }

  const billsCount = stats?.periodBillsCount ?? 0;
  const billsAmount = stats?.periodBillsAmount ?? 0;
  const paymentsAmount = stats?.periodPaymentsAmount ?? 0;
  const paymentsCount = stats?.periodPaymentsCount ?? 0;
  const expensesAmount = stats?.periodExpensesAmount ?? 0;
  const expensesCount = stats?.periodExpensesCount ?? 0;
  const netCashflow = stats?.netCashflow ?? (paymentsAmount - expensesAmount);
  const totalOutstanding = stats?.totalOutstandingBalance ?? 0;
  const newLeadsCount = stats?.newLeadsCount ?? 0;
  const totalStockValue = stats?.totalStockValue ?? 0;
  const lowStockCount = stats?.lowStockCount ?? 0;
  const fixedPendingAmount = stats?.fixedExpensesPendingAmount ?? 0;
  const fixedPendingCount = stats?.fixedExpensesPendingCount ?? 0;
  const fixedOverdueCount = stats?.fixedExpensesOverdueCount ?? 0;
  const comp = stats?.comparison;

  const recentBills = stats?.recentBills || [];
  const lowStockProducts = stats?.lowStockProducts || [];
  const recentCustomers = stats?.recentCustomers || [];
  const upcomingFollowUps = stats?.upcomingFollowUps || [];

  return (
    <div className="space-y-6 w-full max-w-7xl mx-auto pb-8">
      {/* 1. Operations Header & Fast Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-card p-4 sm:p-6 rounded-2xl border border-border shadow-xs">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold text-foreground tracking-tight">
            Welcome, {session?.user?.name?.split(" ")[0] || "Team"}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Tamizh Tech Private Limited Operations Workspace
          </p>
        </div>

        {/* Core Quick Actions (44px+ touch targets) */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <Link href="/invoices/new" className="w-full sm:w-auto">
            <Button size="sm" className="w-full gap-1.5 min-h-[44px] text-xs font-semibold justify-center">
              <Plus className="w-3.5 h-3.5" />
              <span>New Invoice</span>
            </Button>
          </Link>
          <Link href="/quotations/new" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full gap-1.5 min-h-[44px] text-xs justify-center">
              <FileCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>New Quote</span>
            </Button>
          </Link>
          <Link href="/followups?new=true" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full gap-1.5 min-h-[44px] text-xs justify-center">
              <UserPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>New Lead</span>
            </Button>
          </Link>
          <Link href="/procurement?new=po" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full gap-1.5 min-h-[44px] text-xs justify-center">
              <ClipboardList className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>New PO</span>
            </Button>
          </Link>
          <Link href="/products?action=adjust" className="col-span-2 sm:col-span-1 w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full gap-1.5 min-h-[44px] text-xs justify-center">
              <Package className="w-3.5 h-3.5 text-brand" />
              <span>Stock Entry</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* 2. IST & Financial Year Filter Bar */}
      <div className="bg-card p-3.5 sm:p-4 rounded-2xl border border-border shadow-xs space-y-3">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground pr-2 border-r border-border shrink-0">
              <Calendar className="w-3.5 h-3.5 text-brand" />
              <span>IST Period:</span>
            </div>

            {FILTER_PRESETS.map((preset) => {
              const isActive = selectedRange === preset.id;
              return (
                <button
                  key={preset.id}
                  onClick={() => handleSelectPreset(preset.id)}
                  type="button"
                  className={cn(
                    "px-3 min-h-[38px] py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0",
                    isActive
                      ? "bg-brand text-white font-semibold shadow-xs"
                      : "bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground"
                  )}
                >
                  {preset.label}
                </button>
              );
            })}

            <button
              onClick={() => refetch()}
              title="Refresh metrics"
              aria-label="Refresh dashboard metrics"
              type="button"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-brand hover:bg-muted transition-all shrink-0 ml-auto"
            >
              <RefreshCw className={cn("w-4 h-4", isFetching && "animate-spin text-brand")} />
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap pt-2 border-t border-border/60">
            <label className="inline-flex items-center gap-2 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-border bg-muted/40 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={comparePeriod}
                onChange={(e) => setComparePeriod(e.target.checked)}
                className="rounded border-border text-brand focus:ring-brand h-3.5 w-3.5"
              />
              <span className="font-medium text-foreground">Compare prev</span>
            </label>

            <span className="inline-flex items-center gap-1.5 bg-muted/60 border border-border px-2.5 py-1.5 rounded-lg">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-semibold text-foreground">
                {stats?.rangeLabel || "Current FY"}:
              </span>
              <span>
                {stats?.startDate && stats?.endDate
                  ? `${formatISTDate(stats.startDate)} – ${formatISTDate(stats.endDate)}`
                  : "Live"}
              </span>
            </span>

            {netCashflow !== 0 && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold text-xs border",
                  netCashflow > 0
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
                    : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25"
                )}
              >
                {netCashflow > 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                <span>Net: {netCashflow > 0 ? "+" : ""}{formatCurrency(netCashflow)}</span>
              </span>
            )}
          </div>
        </div>

        {/* Custom Range Controls */}
        {selectedRange === "custom" && (
          <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-brand/5 p-3 rounded-xl border-dashed">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand">
              <CalendarRange className="w-4 h-4" />
              <span>Custom IST Date Range:</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>From:</span>
                <Input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="min-h-[40px] text-xs w-36 bg-card"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>To:</span>
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="min-h-[40px] text-xs w-36 bg-card"
                />
              </div>

              <Button
                size="sm"
                onClick={handleApplyCustomDates}
                className="min-h-[40px] text-xs px-3 font-semibold"
              >
                Apply Range
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Clickable Executive KPI Cards (DB Aggregated, Excludes Draft & Cancelled Invoices) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Invoiced"
          value={formatCurrency(billsAmount)}
          subtitle={`${billsCount} issued bill${billsCount === 1 ? "" : "s"}`}
          icon={Receipt}
          badge={formatDeltaBadge(comp?.invoicedDeltaPct, comparePeriod, comp?.prevLabel)}
          badgeVariant={
            comp?.invoicedDeltaPct !== undefined && comp.invoicedDeltaPct !== null
              ? comp.invoicedDeltaPct >= 0
                ? "success"
                : "danger"
              : "default"
          }
          onClick={() => router.push("/invoices?status=ISSUED")}
        />

        <StatCard
          title="Collected"
          value={formatCurrency(paymentsAmount)}
          subtitle={`${paymentsCount} payment${paymentsCount === 1 ? "" : "s"}`}
          icon={CreditCard}
          badge={formatDeltaBadge(comp?.collectedDeltaPct, comparePeriod, comp?.prevLabel)}
          badgeVariant="success"
          onClick={() => router.push("/payments")}
        />

        <StatCard
          title="Outstanding"
          value={formatCurrency(totalOutstanding)}
          subtitle="Pending receivables"
          icon={IndianRupee}
          badge={totalOutstanding > 0 ? "Collect Due" : "Settled"}
          badgeVariant={totalOutstanding > 0 ? "warning" : "success"}
          onClick={() => router.push("/invoices?status=PARTIALLY_PAID")}
        />

        <StatCard
          title="Expenses"
          value={formatCurrency(expensesAmount)}
          subtitle={`${expensesCount} expense${expensesCount === 1 ? "" : "s"}`}
          icon={Banknote}
          badge={formatDeltaBadge(comp?.expensesDeltaPct, comparePeriod, comp?.prevLabel)}
          badgeVariant={expensesAmount > 0 ? "warning" : "default"}
          onClick={() => router.push("/finance")}
        />

        <StatCard
          title="New Leads"
          value={newLeadsCount}
          subtitle={`${stats?.newCrmLeadsCount ?? 0} CRM • ${stats?.newInboundCount ?? 0} Web`}
          icon={UserPlus}
          badge={formatDeltaBadge(comp?.leadsDeltaPct, comparePeriod, comp?.prevLabel)}
          badgeVariant="default"
          onClick={() => router.push("/followups")}
        />

        <StatCard
          title="Stock Value"
          value={formatCurrency(totalStockValue)}
          subtitle={`${stats?.totalProducts ?? 0} active catalog items`}
          icon={Boxes}
          badge="Rolling WAC"
          badgeVariant="default"
          onClick={() => router.push("/products")}
        />

        <StatCard
          title="Low Stock"
          value={lowStockCount}
          subtitle="Physical SKUs to reorder"
          icon={AlertTriangle}
          badge={lowStockCount > 0 ? "Replenish" : "Healthy"}
          badgeVariant={lowStockCount > 0 ? "danger" : "success"}
          onClick={() => router.push("/products?lowStock=true")}
        />

        <StatCard
          title="Fixed Bills Due"
          value={formatCurrency(fixedPendingAmount)}
          subtitle={`${fixedPendingCount} recurring due${fixedOverdueCount > 0 ? ` (${fixedOverdueCount} overdue)` : ""}`}
          icon={CalendarClock}
          badge={fixedOverdueCount > 0 ? `${fixedOverdueCount} Overdue` : fixedPendingCount > 0 ? "Due Soon" : "Clear"}
          badgeVariant={fixedOverdueCount > 0 ? "danger" : fixedPendingCount > 0 ? "warning" : "success"}
          onClick={() => router.push("/finance/fixed-expenses")}
        />
      </div>

      {/* 4. Interactive Drill-Down Charts */}
      <DashboardCharts
        revenueVsCollections={stats?.charts?.revenueVsCollections || []}
        serviceLines={stats?.charts?.serviceLines || []}
        leadFunnel={stats?.charts?.leadFunnel || []}
        topClients={stats?.charts?.topClients || []}
        movingItems={stats?.charts?.movingItems || []}
      />

      {/* 5. Operational Lists: Recent Bills & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-brand" />
              <h2 className="text-base font-bold text-foreground">
                Recent Issued Bills
              </h2>
            </div>
            <Link href="/invoices" className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 min-h-[36px] px-1">
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentBills.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No issued bills found. Draft and cancelled bills are excluded.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentBills.map((b: any) => (
                <div key={b.id} className="py-3 flex items-center justify-between text-xs hover:bg-muted/40 rounded-lg px-2">
                  <div className="min-w-0 pr-2">
                    <Link href={`/invoices/${b.id}`} className="font-semibold text-brand hover:underline">
                      {b.invoiceNo}
                    </Link>
                    <div className="text-muted-foreground font-medium mt-0.5 truncate">{b.clientName}</div>
                  </div>

                  <div className="text-right space-y-1 shrink-0">
                    <div className="font-bold text-foreground">
                      {formatCurrency(b.total)}
                    </div>
                    <StatusBadge status={b.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-base font-bold text-foreground">Stock Alerts (All Physical Types)</h2>
            </div>
            <Link href="/products?lowStock=true" className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 min-h-[36px] px-1">
              Manage stock <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {lowStockProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 rounded-lg">
              All physical inventory items are above reorder thresholds.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {lowStockProducts.map((p: any) => (
                <div key={p.id} className="py-3 flex items-center justify-between text-xs hover:bg-muted/40 rounded-lg px-2">
                  <div className="min-w-0 pr-2">
                    <div className="font-semibold text-foreground truncate">{p.name}</div>
                    <div className="text-muted-foreground font-mono text-[11px] mt-0.5">
                      {p.sku} • {p.type}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <span className="font-bold text-red-600 dark:text-red-400 text-sm">
                        {p.available ?? p.stockQuantity} avail
                      </span>
                      <span className="text-[10px] text-muted-foreground block">
                        Min: {p.minStock ?? 5}
                      </span>
                    </div>
                    <Link href="/products?lowStock=true">
                      <Button variant="outline" size="sm" className="min-h-[36px] px-2.5 text-xs text-brand">
                        Reorder
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 6. Secondary Operations Row: Recent Customers & Scheduled Follow-ups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-brand" />
              <h2 className="text-base font-bold text-foreground">Recent Customers</h2>
            </div>
            <Link href="/clients" className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 min-h-[36px] px-1">
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentCustomers.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No customers registered yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentCustomers.map((c: any) => (
                <div key={c.id} className="py-3 flex items-center justify-between text-xs hover:bg-muted/40 rounded-lg px-2">
                  <div className="min-w-0 pr-2">
                    <Link href={`/clients/${c.id}`} className="font-semibold text-foreground hover:text-brand truncate block">
                      {c.name}
                    </Link>
                    <div className="text-muted-foreground text-[11px] mt-0.5 truncate">
                      {c.company ? `${c.company} • ` : ""}{c.phone ? `+91 ${c.phone}` : c.email}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className={`font-semibold block ${c.outstandingBalance > 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {c.outstandingBalance > 0 ? `Due: ${formatCurrency(c.outstandingBalance)}` : "No Due"}
                    </span>
                    <Link href={`/invoices/new?client=${c.id}`} className="text-[11px] text-brand hover:underline">
                      + Create Bill
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-brand" />
              <h2 className="text-base font-bold text-foreground">Scheduled Follow-ups</h2>
            </div>
            <Link href="/followups" className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 min-h-[36px] px-1">
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {upcomingFollowUps.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No pending follow-ups scheduled.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {upcomingFollowUps.map((f: any) => (
                <div key={f.id} className="py-3 flex items-center justify-between text-xs hover:bg-muted/40 rounded-lg px-2">
                  <div className="min-w-0 pr-2">
                    <div className="font-semibold text-foreground truncate">{f.clientName}</div>
                    <div className="text-muted-foreground text-[11px] mt-0.5 truncate">{f.notes || "Follow-up discussion"}</div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-medium text-foreground block">{formatDate(f.date)}</span>
                    <span className="text-[10px] uppercase font-bold text-brand">{f.mode}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
