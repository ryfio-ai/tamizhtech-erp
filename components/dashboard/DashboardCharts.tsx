"use client";

import React from "react";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from "recharts";
import { BarChart3, Layers, Filter, Trophy, ArrowLeftRight } from "lucide-react";
import type {
  RevenueCollectionsPoint,
  ServiceLinePoint,
  LeadFunnelPoint,
  TopClientPoint,
  MovingItemPoint,
} from "@/lib/hooks/useDashboard";

interface DashboardChartsProps {
  revenueVsCollections: RevenueCollectionsPoint[];
  serviceLines: ServiceLinePoint[];
  leadFunnel: LeadFunnelPoint[];
  topClients: TopClientPoint[];
  movingItems: MovingItemPoint[];
}

const CHART_COLORS = ["#FF6B00", "#1B2A4A", "#10B981", "#3B82F6", "#8B5CF6", "#F59E0B", "#EC4899"];

const formatINRCompact = (value: number) => {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(1)}k`;
  return `₹${Math.round(value)}`;
};

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-56 flex items-center justify-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
      {message}
    </div>
  );
}

export function DashboardCharts({
  revenueVsCollections,
  serviceLines,
  leadFunnel,
  topClients,
  movingItems,
}: DashboardChartsProps) {
  const router = useRouter();

  return (
    <div className="space-y-6">
      {/* Row 1: Revenue vs Collections (2/3) + Service Lines (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-card text-card-foreground rounded-xl border border-border shadow-xs p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3 className="w-4 h-4 text-brand shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
                Revenue vs Collections & Expenses
              </h2>
            </div>
            <button
              type="button"
              onClick={() => router.push("/invoices")}
              className="text-xs font-semibold text-brand hover:underline min-h-[36px] px-2 shrink-0"
            >
              Open Invoices
            </button>
          </div>

          {revenueVsCollections.length === 0 ? (
            <EmptyChart message="No issued invoices or collections in the selected period." />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={revenueVsCollections}
                  onClick={() => router.push("/invoices")}
                  className="cursor-pointer"
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  />
                  <YAxis
                    tickFormatter={formatINRCompact}
                    width={52}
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
                    formatter={(val: any) =>
                      `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="invoiced" name="Invoiced" fill="#FF6B00" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collected" name="Collected" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#64748B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Service Lines / Categories */}
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-brand shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
                Revenue by Service Line
              </h2>
            </div>
            <button
              type="button"
              onClick={() => router.push("/products")}
              className="text-xs font-semibold text-brand hover:underline min-h-[36px] px-2 shrink-0"
            >
              Catalog
            </button>
          </div>

          {serviceLines.length === 0 ? (
            <EmptyChart message="No billed item breakdown in selected period." />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={serviceLines} layout="vertical" margin={{ left: 4, right: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    type="number"
                    tickFormatter={formatINRCompact}
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={96}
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
                    formatter={(val: any) =>
                      `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
                    }
                  />
                  <Bar
                    dataKey="amount"
                    name="Revenue"
                    radius={[0, 4, 4, 0]}
                    className="cursor-pointer"
                    onClick={() => router.push("/invoices")}
                  >
                    {serviceLines.map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Lead Funnel + Top Clients + Moving Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Lead Funnel */}
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Filter className="w-4 h-4 text-brand shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
                Lead Pipeline Funnel
              </h2>
            </div>
            <button
              type="button"
              onClick={() => router.push("/followups")}
              className="text-xs font-semibold text-brand hover:underline min-h-[36px] px-2 shrink-0"
            >
              Pipeline
            </button>
          </div>

          {leadFunnel.every((s) => s.count === 0) ? (
            <EmptyChart message="No CRM leads in the pipeline yet." />
          ) : (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leadFunnel}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={32}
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
                  />
                  <Bar
                    dataKey="count"
                    name="Leads"
                    fill="#3B82F6"
                    radius={[4, 4, 0, 0]}
                    className="cursor-pointer"
                    onClick={(entry: any) =>
                      router.push(`/followups${entry?.stage ? `?stage=${entry.stage}` : ""}`)
                    }
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top Clients */}
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4 h-4 text-brand shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
                Top Clients
              </h2>
            </div>
            <button
              type="button"
              onClick={() => router.push("/clients")}
              className="text-xs font-semibold text-brand hover:underline min-h-[36px] px-2 shrink-0"
            >
              All Clients
            </button>
          </div>

          {topClients.length === 0 ? (
            <EmptyChart message="No issued client invoices in this period." />
          ) : (
            <div className="space-y-2.5 pt-1">
              {topClients.map((client, idx) => {
                const maxAmt = topClients[0]?.amount || 1;
                const pct = Math.max(8, Math.round((client.amount / maxAmt) * 100));
                return (
                  <button
                    key={client.clientId || idx}
                    type="button"
                    onClick={() =>
                      router.push(client.clientId ? `/clients/${client.clientId}` : "/clients")
                    }
                    className="w-full text-left p-2 rounded-lg hover:bg-muted/60 transition-colors min-h-[44px]"
                  >
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="font-semibold text-foreground truncate">{client.name}</span>
                      <span className="font-bold text-brand shrink-0">
                        ₹{client.amount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Moving Inventory Items */}
        <div className="bg-card text-card-foreground rounded-xl border border-border shadow-xs p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ArrowLeftRight className="w-4 h-4 text-brand shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
                Most Moving Stock Items
              </h2>
            </div>
            <button
              type="button"
              onClick={() => router.push("/products")}
              className="text-xs font-semibold text-brand hover:underline min-h-[36px] px-2 shrink-0"
            >
              Inventory
            </button>
          </div>

          {movingItems.length === 0 ? (
            <EmptyChart message="No stock ledger movements in this period." />
          ) : (
            <div className="space-y-2 pt-1">
              {movingItems.map((item) => (
                <button
                  key={item.productId}
                  type="button"
                  onClick={() => router.push("/products")}
                  className="w-full text-left p-2.5 rounded-lg border border-border/70 hover:border-brand/40 hover:bg-muted/50 transition-colors flex items-center justify-between gap-2 min-h-[44px]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{item.name}</p>
                    <p className="text-[11px] font-mono text-muted-foreground truncate">{item.sku}</p>
                  </div>
                  <div className="text-right text-[11px] shrink-0">
                    <span className="font-bold text-foreground block">{item.totalMoved} units</span>
                    <span className="text-muted-foreground">
                      +{item.inboundUnits} / -{item.outboundUnits}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
