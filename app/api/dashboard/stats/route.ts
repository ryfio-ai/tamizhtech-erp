import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getMongoDb } from "@/lib/mongodb";
import { fromPaise } from "@/lib/money";
import { requireAuth } from "@/lib/rbac";
import { getDashboardISTPeriod } from "@/lib/time";
import { enrichProductsWithInventoryMetrics } from "@/lib/inventoryMetaService";
import { getFixedExpensesPendingSummary } from "@/lib/fixedExpenseService";

export const revalidate = 0;

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : 100;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, 15));
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }).format(date);
}

function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }).format(date);
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) {
      return auth.response;
    }

    const { searchParams } = new URL(req.url);
    const range = searchParams.get("range") || "fy";
    const customStart = searchParams.get("startDate");
    const customEnd = searchParams.get("endDate");
    const compare = searchParams.get("compare") !== "false";

    const period = getDashboardISTPeriod(range, customStart, customEnd);
    const { startDate, endDate, prevStartDate, prevEndDate, rangeLabel, prevLabel, granularity } = period;
    const db = await getMongoDb();

    const dateFmt = granularity === "month" ? "%Y-%m" : "%Y-%m-%d";

    // Run database-level aggregations & bounded queries in parallel
    const [
      invPeriodAgg,
      invPrevAgg,
      outstandingAgg,
      payPeriodAgg,
      payPrevAgg,
      expPeriodAgg,
      expPrevAgg,
      crmLeadsPeriodCount,
      crmLeadsPrevCount,
      inboundPeriodCount,
      inboundPrevCount,
      revenueSeriesAgg,
      collectionsSeriesAgg,
      expensesSeriesAgg,
      serviceLineAgg,
      leadFunnelAgg,
      topClientsAgg,
      movingItemsAgg,
      products,
      recentBillsRaw,
      recentClientsRaw,
      upcomingFollowUpsRaw,
      totalCustomers,
      fixedExpensesPending,
    ] = await Promise.all([
      // 1a. Invoiced in current period (STRICTLY exclude DRAFT and CANCELLED)
      db
        .collection("Invoice")
        .aggregate([
          {
            $match: {
              status: { $nin: ["DRAFT", "CANCELLED"] },
              date: { $gte: startDate, $lte: endDate },
            },
          },
          { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: "$total" } } },
        ])
        .toArray(),

      // 1b. Invoiced in previous period
      compare
        ? db
            .collection("Invoice")
            .aggregate([
              {
                $match: {
                  status: { $nin: ["DRAFT", "CANCELLED"] },
                  date: { $gte: prevStartDate, $lte: prevEndDate },
                },
              },
              { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: "$total" } } },
            ])
            .toArray()
        : Promise.resolve([]),

      // 2. Total outstanding across all non-DRAFT, non-CANCELLED invoices
      db
        .collection("Invoice")
        .aggregate([
          {
            $match: {
              status: { $nin: ["DRAFT", "CANCELLED", "PAID"] },
              balance: { $gt: 0 },
            },
          },
          { $group: { _id: null, balancePaise: { $sum: "$balance" } } },
        ])
        .toArray(),

      // 3a. Payments in current period (exclude FAILED/PENDING; subtract REVERSAL)
      db
        .collection("Payment")
        .aggregate([
          {
            $match: {
              status: "COMPLETED",
              date: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: { $cond: [{ $eq: ["$type", "REVERSAL"] }, 0, 1] } },
              netPaise: {
                $sum: {
                  $cond: [{ $eq: ["$type", "REVERSAL"] }, { $multiply: ["$amount", -1] }, "$amount"],
                },
              },
            },
          },
        ])
        .toArray(),

      // 3b. Payments in previous period
      compare
        ? db
            .collection("Payment")
            .aggregate([
              {
                $match: {
                  status: "COMPLETED",
                  date: { $gte: prevStartDate, $lte: prevEndDate },
                },
              },
              {
                $group: {
                  _id: null,
                  count: { $sum: { $cond: [{ $eq: ["$type", "REVERSAL"] }, 0, 1] } },
                  netPaise: {
                    $sum: {
                      $cond: [{ $eq: ["$type", "REVERSAL"] }, { $multiply: ["$amount", -1] }, "$amount"],
                    },
                  },
                },
              },
            ])
            .toArray()
        : Promise.resolve([]),

      // 4a. Expenses in current period (exclude REJECTED & VOIDED)
      db
        .collection("Expense")
        .aggregate([
          {
            $match: {
              status: { $nin: ["REJECTED", "VOIDED"] },
              date: { $gte: startDate, $lte: endDate },
            },
          },
          { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: "$amount" } } },
        ])
        .toArray(),

      // 4b. Expenses in previous period
      compare
        ? db
            .collection("Expense")
            .aggregate([
              {
                $match: {
                  status: { $nin: ["REJECTED", "VOIDED"] },
                  date: { $gte: prevStartDate, $lte: prevEndDate },
                },
              },
              { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: "$amount" } } },
            ])
            .toArray()
        : Promise.resolve([]),

      // 5. Leads + Inbound Submissions created in period
      prisma.lead.count({ where: { createdAt: { gte: startDate, lte: endDate } } }),
      compare
        ? prisma.lead.count({ where: { createdAt: { gte: prevStartDate, lte: prevEndDate } } })
        : Promise.resolve(0),
      prisma.inboundSubmission.count({ where: { createdAt: { gte: startDate, lte: endDate } } }),
      compare
        ? prisma.inboundSubmission.count({ where: { createdAt: { gte: prevStartDate, lte: prevEndDate } } })
        : Promise.resolve(0),

      // 6a. Revenue & Collections time-series in IST
      db
        .collection("Invoice")
        .aggregate([
          {
            $match: {
              status: { $nin: ["DRAFT", "CANCELLED"] },
              date: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: { $dateToString: { format: dateFmt, date: "$date", timezone: "Asia/Kolkata" } },
              totalPaise: { $sum: "$total" },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),

      // 6b. Collections time-series in IST
      db
        .collection("Payment")
        .aggregate([
          {
            $match: {
              status: "COMPLETED",
              date: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: { $dateToString: { format: dateFmt, date: "$date", timezone: "Asia/Kolkata" } },
              netPaise: {
                $sum: {
                  $cond: [{ $eq: ["$type", "REVERSAL"] }, { $multiply: ["$amount", -1] }, "$amount"],
                },
              },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),

      // 6c. Expenses time-series in IST
      db
        .collection("Expense")
        .aggregate([
          {
            $match: {
              status: { $nin: ["REJECTED", "VOIDED"] },
              date: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: { $dateToString: { format: dateFmt, date: "$date", timezone: "Asia/Kolkata" } },
              totalPaise: { $sum: "$amount" },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),

      // 7. Service Lines breakdown (InvoiceItem -> Invoice filtered & Product category)
      db
        .collection("InvoiceItem")
        .aggregate([
          {
            $lookup: {
              from: "Invoice",
              localField: "invoiceId",
              foreignField: "_id",
              as: "invoice",
            },
          },
          { $unwind: "$invoice" },
          {
            $match: {
              "invoice.status": { $nin: ["DRAFT", "CANCELLED"] },
              "invoice.date": { $gte: startDate, $lte: endDate },
            },
          },
          {
            $lookup: {
              from: "Product",
              localField: "productId",
              foreignField: "_id",
              as: "product",
            },
          },
          {
            $addFields: {
              lineCategory: {
                $ifNull: [{ $arrayElemAt: ["$product.category", 0] }, "Custom / Services"],
              },
            },
          },
          {
            $group: {
              _id: "$lineCategory",
              amountPaise: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
          { $sort: { amountPaise: -1 } },
          { $limit: 7 },
        ])
        .toArray(),

      // 8. Lead Funnel stages across Lead collection
      db
        .collection("Lead")
        .aggregate([
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),

      // 9. Top Clients by invoiced total in period
      db
        .collection("Invoice")
        .aggregate([
          {
            $match: {
              status: { $nin: ["DRAFT", "CANCELLED"] },
              date: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: "$clientId",
              amountPaise: { $sum: "$total" },
              count: { $sum: 1 },
              fallbackName: { $first: "$clientName" },
            },
          },
          { $sort: { amountPaise: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: "Client",
              localField: "_id",
              foreignField: "_id",
              as: "client",
            },
          },
        ])
        .toArray(),

      // 10. Top Moving Inventory Items in period from StockLedgerEntry
      db
        .collection("StockLedgerEntry")
        .aggregate([
          {
            $match: {
              effectiveAt: { $gte: startDate, $lte: endDate },
              type: { $nin: ["RESERVATION", "RELEASE"] },
            },
          },
          {
            $group: {
              _id: "$productId",
              inboundUnits: {
                $sum: { $cond: [{ $gt: ["$quantitySigned", 0] }, "$quantitySigned", 0] },
              },
              outboundUnits: {
                $sum: {
                  $cond: [{ $lt: ["$quantitySigned", 0] }, { $multiply: ["$quantitySigned", -1] }, 0],
                },
              },
            },
          },
          {
            $addFields: {
              totalMoved: { $add: ["$inboundUnits", "$outboundUnits"] },
            },
          },
          { $sort: { totalMoved: -1 } },
          { $limit: 6 },
          {
            $lookup: {
              from: "Product",
              localField: "_id",
              foreignField: "_id",
              as: "product",
            },
          },
        ])
        .toArray(),

      // 11. Active Products for Stock Value & Low Stock (all physical types!)
      prisma.product.findMany({
        where: { status: { not: "ARCHIVED" } },
        select: {
          id: true,
          name: true,
          sku: true,
          type: true,
          status: true,
          stockQuantity: true,
          stockQuantityMinor: true,
          quantityScale: true,
          minStock: true,
        },
      }),

      // 12. Bounded Recent Bills (excluding DRAFT and CANCELLED)
      prisma.invoice.findMany({
        where: { status: { notIn: ["DRAFT", "CANCELLED"] } },
        take: 6,
        orderBy: { date: "desc" },
        include: { client: { select: { name: true } } },
      }),

      // 13. Bounded Recent Customers
      prisma.client.findMany({
        take: 5,
        orderBy: { createdAt: "desc" },
        include: {
          invoices: {
            where: { status: { notIn: ["DRAFT", "CANCELLED"] } },
            select: { balance: true },
          },
        },
      }),

      // 14. Bounded Upcoming Follow-ups
      prisma.followUp.findMany({
        where: { status: "PENDING" },
        take: 5,
        orderBy: { date: "asc" },
        include: { client: { select: { name: true } } },
      }),

      prisma.client.count(),
      getFixedExpensesPendingSummary(),
    ]);

    // Enrich inventory across ALL physical product types (RAW_MATERIAL, COMPONENT, FINISHED_PRODUCT, CONSUMABLE, PHYSICAL_PRODUCT)
    const enrichedProducts = await enrichProductsWithInventoryMetrics(products, true);
    const physicalProducts = enrichedProducts.filter((p) => p.isPhysical);
    const lowStockProducts = physicalProducts.filter((p) => p.lowStock);
    const lowStockCount = lowStockProducts.length;
    const totalStockValue = Number(
      physicalProducts
        .reduce((sum, p) => sum + ((p as any).valuationRupees || 0), 0)
        .toFixed(2)
    );

    const periodBillsCount = invPeriodAgg[0]?.count || 0;
    const periodBillsAmount = fromPaise(invPeriodAgg[0]?.totalPaise || 0);
    const periodPaymentsCount = payPeriodAgg[0]?.count || 0;
    const periodPaymentsAmount = fromPaise(payPeriodAgg[0]?.netPaise || 0);
    const periodExpensesCount = expPeriodAgg[0]?.count || 0;
    const periodExpensesAmount = fromPaise(expPeriodAgg[0]?.totalPaise || 0);
    const netCashflow = Number((periodPaymentsAmount - periodExpensesAmount).toFixed(2));
    const totalOutstandingBalance = fromPaise(outstandingAgg[0]?.balancePaise || 0);
    const newLeadsCount = crmLeadsPeriodCount + inboundPeriodCount;

    // Build merged time series
    const seriesMap = new Map<
      string,
      { key: string; label: string; invoiced: number; collected: number; expenses: number }
    >();
    const ensureBucket = (key: string) => {
      if (!seriesMap.has(key)) {
        seriesMap.set(key, {
          key,
          label: granularity === "month" ? monthLabel(key) : dayLabel(key),
          invoiced: 0,
          collected: 0,
          expenses: 0,
        });
      }
      return seriesMap.get(key)!;
    };
    for (const row of revenueSeriesAgg) {
      if (row._id) ensureBucket(row._id).invoiced = fromPaise(row.totalPaise || 0);
    }
    for (const row of collectionsSeriesAgg) {
      if (row._id) ensureBucket(row._id).collected = fromPaise(row.netPaise || 0);
    }
    for (const row of expensesSeriesAgg) {
      if (row._id) ensureBucket(row._id).expenses = fromPaise(row.totalPaise || 0);
    }
    const revenueVsCollections = Array.from(seriesMap.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    );

    const serviceLines = serviceLineAgg.map((r: any) => ({
      name: String(r._id || "General"),
      amount: fromPaise(r.amountPaise || 0),
      count: Number(r.count || 0),
    }));

    const FUNNEL_STAGES = [
      { stage: "NEW", label: "New Leads" },
      { stage: "CONTACTED", label: "Contacted" },
      { stage: "QUALIFIED", label: "Qualified" },
      { stage: "PROPOSAL", label: "Proposal" },
      { stage: "WON", label: "Won" },
      { stage: "LOST", label: "Lost" },
    ];
    const funnelCountMap = new Map(
      leadFunnelAgg.map((row: any) => [String(row._id || "NEW").toUpperCase(), Number(row.count || 0)])
    );
    const leadFunnel = FUNNEL_STAGES.map((st) => ({
      stage: st.stage,
      label: st.label,
      count: funnelCountMap.get(st.stage) || 0,
    }));

    const topClients = topClientsAgg.map((row: any) => ({
      clientId: row._id ? String(row._id) : "",
      name: String(row.client?.[0]?.name || row.fallbackName || "Customer"),
      amount: fromPaise(row.amountPaise || 0),
      count: Number(row.count || 0),
    }));

    const movingItems = movingItemsAgg
      .filter((row: any) => row.product?.[0])
      .map((row: any) => ({
        productId: String(row._id),
        name: String(row.product[0].name),
        sku: String(row.product[0].sku || ""),
        inboundUnits: Number(row.inboundUnits || 0),
        outboundUnits: Number(row.outboundUnits || 0),
        totalMoved: Number(row.totalMoved || 0),
      }));

    const recentBills = recentBillsRaw.map((i) => ({
      id: i.id,
      invoiceNo: i.invoiceNo,
      clientName: i.client?.name || i.clientName || "Unknown",
      date: i.date.toISOString(),
      total: fromPaise(i.total),
      paidAmount: fromPaise(i.paidAmount),
      balance: fromPaise(i.balance),
      status: i.status,
    }));

    const recentCustomers = recentClientsRaw.map((c) => ({
      id: c.id,
      clientCode: c.clientCode,
      name: c.name,
      company: c.company,
      city: c.city,
      phone: c.phone,
      email: c.email,
      outstandingBalance: fromPaise(
        c.invoices.reduce((sum, inv) => sum + (Number(inv.balance) || 0), 0)
      ),
      status: c.status,
    }));

    const upcomingFollowUps = upcomingFollowUpsRaw.map((f) => ({
      id: f.id,
      date: f.date.toISOString(),
      mode: f.mode,
      notes: f.notes,
      clientName: f.client?.name || "Customer",
    }));

    const prevBillsAmount = fromPaise(invPrevAgg[0]?.totalPaise || 0);
    const prevPaymentsAmount = fromPaise(payPrevAgg[0]?.netPaise || 0);
    const prevExpensesAmount = fromPaise(expPrevAgg[0]?.totalPaise || 0);
    const prevLeadsCount = crmLeadsPrevCount + inboundPrevCount;

    return NextResponse.json({
      success: true,
      data: {
        range: period.range,
        rangeLabel,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        granularity,
        periodBillsCount,
        periodBillsAmount,
        periodPaymentsCount,
        periodPaymentsAmount,
        periodExpensesCount,
        periodExpensesAmount,
        netCashflow,
        totalOutstandingBalance,
        newLeadsCount,
        newCrmLeadsCount: crmLeadsPeriodCount,
        newInboundCount: inboundPeriodCount,
        totalStockValue,
        lowStockCount,
        totalProducts: products.length,
        totalCustomers,
        fixedExpensesPendingAmount: fixedExpensesPending.pendingAmount,
        fixedExpensesPendingCount: fixedExpensesPending.pendingCount,
        fixedExpensesOverdueCount: fixedExpensesPending.overdueCount,
        ...(compare
          ? {
              comparison: {
                prevLabel,
                prevStartDate: prevStartDate.toISOString(),
                prevEndDate: prevEndDate.toISOString(),
                prevBillsAmount,
                prevPaymentsAmount,
                prevExpensesAmount,
                prevLeadsCount,
                invoicedDeltaPct: calcDeltaPct(periodBillsAmount, prevBillsAmount),
                collectedDeltaPct: calcDeltaPct(periodPaymentsAmount, prevPaymentsAmount),
                expensesDeltaPct: calcDeltaPct(periodExpensesAmount, prevExpensesAmount),
                leadsDeltaPct: calcDeltaPct(newLeadsCount, prevLeadsCount),
              },
            }
          : {}),
        charts: {
          revenueVsCollections,
          serviceLines,
          leadFunnel,
          topClients,
          movingItems,
        },
        recentBills,
        lowStockProducts: lowStockProducts.slice(0, 6),
        recentCustomers,
        upcomingFollowUps,

        // Backwards compatibility aliases
        todayBillsCount: periodBillsCount,
        todayBillsAmount: periodBillsAmount,
        todayPaymentsCount: periodPaymentsCount,
        todayPaymentsAmount: periodPaymentsAmount,
        todayExpensesCount: periodExpensesCount,
        todayExpensesAmount: periodExpensesAmount,
      },
    });
  } catch (error: any) {
    console.error("GET Dashboard Stats Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
