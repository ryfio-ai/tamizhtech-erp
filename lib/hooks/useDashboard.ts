import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { queryKeys } from "@/lib/queryKeys";

export type DashboardPeriod =
  | "fy"
  | "last_fy"
  | "today"
  | "7d"
  | "30d"
  | "mtd"
  | "6m"
  | "1y"
  | "custom";

export interface DashboardFilterParams {
  range?: DashboardPeriod;
  startDate?: string;
  endDate?: string;
  compare?: boolean;
}

export interface DashboardComparison {
  prevLabel: string;
  prevStartDate: string;
  prevEndDate: string;
  prevBillsAmount: number;
  prevPaymentsAmount: number;
  prevExpensesAmount: number;
  prevLeadsCount: number;
  invoicedDeltaPct: number | null;
  collectedDeltaPct: number | null;
  expensesDeltaPct: number | null;
  leadsDeltaPct: number | null;
}

export interface RevenueCollectionsPoint {
  key: string;
  label: string;
  invoiced: number;
  collected: number;
  expenses: number;
}

export interface ServiceLinePoint {
  name: string;
  amount: number;
  count: number;
}

export interface LeadFunnelPoint {
  stage: string;
  label: string;
  count: number;
}

export interface TopClientPoint {
  clientId: string;
  name: string;
  amount: number;
  count: number;
}

export interface MovingItemPoint {
  productId: string;
  name: string;
  sku: string;
  inboundUnits: number;
  outboundUnits: number;
  totalMoved: number;
}

export interface DashboardStats {
  range: string;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  granularity: "day" | "month";
  periodBillsCount: number;
  periodBillsAmount: number;
  periodPaymentsCount: number;
  periodPaymentsAmount: number;
  periodExpensesCount: number;
  periodExpensesAmount: number;
  netCashflow: number;
  totalOutstandingBalance: number;
  newLeadsCount: number;
  newCrmLeadsCount: number;
  newInboundCount: number;
  totalStockValue: number;
  lowStockCount: number;
  totalProducts: number;
  totalCustomers: number;
  fixedExpensesPendingAmount?: number;
  fixedExpensesPendingCount?: number;
  fixedExpensesOverdueCount?: number;
  comparison?: DashboardComparison;
  charts: {
    revenueVsCollections: RevenueCollectionsPoint[];
    serviceLines: ServiceLinePoint[];
    leadFunnel: LeadFunnelPoint[];
    topClients: TopClientPoint[];
    movingItems: MovingItemPoint[];
  };
  recentBills: any[];
  lowStockProducts: any[];
  recentCustomers: any[];
  upcomingFollowUps: any[];

  // Compatibility fields
  todayBillsCount: number;
  todayBillsAmount: number;
  todayPaymentsCount: number;
  todayPaymentsAmount: number;
  todayExpensesCount: number;
  todayExpensesAmount: number;
}

export function useDashboardStats(filters?: DashboardFilterParams) {
  const queryParams = new URLSearchParams();
  if (filters?.range) queryParams.set("range", filters.range);
  if (filters?.startDate) queryParams.set("startDate", filters.startDate);
  if (filters?.endDate) queryParams.set("endDate", filters.endDate);
  if (filters?.compare !== undefined) queryParams.set("compare", String(filters.compare));

  const queryStr = queryParams.toString();
  const endpoint = `/api/dashboard/stats${queryStr ? `?${queryStr}` : ""}`;

  return useQuery({
    queryKey: queryKeys.dashboard.metrics(filters),
    queryFn: () => api.get<DashboardStats>(endpoint),
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  });
}
