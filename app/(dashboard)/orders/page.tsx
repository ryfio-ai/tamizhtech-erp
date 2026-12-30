"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShoppingCart,
  Search,
  Filter,
  Plus,
  RefreshCw,
  Eye,
  CheckCircle2,
  Clock,
  TrendingUp,
  Kanban,
  List,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { KanbanBoard, KanbanColumn } from "@/components/shared/KanbanBoard";
import { ResponsiveDrawer } from "@/components/shared/ResponsiveDrawer";
import { toast } from "sonner";

const ORDER_BOARD_COLUMNS: KanbanColumn[] = [
  { id: "PENDING", title: "Pending", badgeColor: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/25" },
  { id: "IN_PROGRESS", title: "In Progress", badgeColor: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25" },
  { id: "FULFILLED", title: "Fulfilled", badgeColor: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25" },
  { id: "CANCELLED", title: "Cancelled", badgeColor: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25" },
];

function SalesOrdersPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"board" | "table">("board");

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");

  // Cancellation reason prompt (when moving to CANCELLED)
  const [cancelOrder, setCancelOrder] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  // Create Order Drawer
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [clients, setClients] = useState<any[]>([]);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [orderType, setOrderType] = useState<"PRODUCT" | "ENGINEERING" | "MIXED">("PRODUCT");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<
    Array<{ description: string; quantity: number; unitPrice: number }>
  >([{ description: "", quantity: 1, unitPrice: 0 }]);
  const [creating, setCreating] = useState(false);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/sales-orders");
      const data = await res.json();
      if (data.success) {
        setOrders(data.data || []);
      }
    } catch (err) {
      console.error("Failed to load orders:", err);
      toast.error("Failed to load sales orders");
    } finally {
      setLoading(false);
    }
  };

  const fetchClients = async () => {
    try {
      const res = await fetch("/api/clients?limit=100");
      const data = await res.json();
      if (data.success) {
        setClients(data.data || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  useEffect(() => {
    if (searchParams.get("new") === "true") {
      fetchClients();
      setCreateModalOpen(true);
    }
  }, [searchParams]);

  const handleOpenCreateModal = () => {
    fetchClients();
    setSelectedClientId("");
    setOrderType("PRODUCT");
    setDeliveryDate("");
    setNotes("");
    setLineItems([{ description: "", quantity: 1, unitPrice: 0 }]);
    setCreateModalOpen(true);
  };

  const handleAddLineItem = () => {
    setLineItems([...lineItems, { description: "", quantity: 1, unitPrice: 0 }]);
  };

  const handleRemoveLineItem = (index: number) => {
    if (lineItems.length <= 1) return;
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    if (!selectedClientId) {
      toast.error("Please select a customer");
      return;
    }
    const validItems = lineItems.filter((it) => it.description.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      toast.error("Add at least one valid item with description and quantity");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/sales-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: selectedClientId,
          orderType,
          deliveryDate: deliveryDate || null,
          notes: notes.trim() || null,
          items: validItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create sales order.");
      }

      toast.success(`Sales Order ${data.data.orderNo} created.`);
      setCreateModalOpen(false);
      fetchOrders();
      router.push(`/orders/${data.data.id}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to create order");
    } finally {
      setCreating(false);
    }
  };

  const handleOrderStatusChange = async (order: any, nextStatus: string) => {
    if (nextStatus === "CANCELLED") {
      setCancelOrder(order);
      setCancelReason("");
      return;
    }

    try {
      const res = await fetch(`/api/sales-orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to update order status");
        return;
      }
      toast.success(`${order.orderNo} moved to ${nextStatus.replace("_", " ")}`);
      fetchOrders();
    } catch {
      toast.error("Network error updating order status");
    }
  };

  const handleConfirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelOrder || !cancelReason.trim() || cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/sales-orders/${cancelOrder.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Unable to cancel order");
        return;
      }
      toast.success(`${cancelOrder.orderNo} cancelled`);
      setCancelOrder(null);
      fetchOrders();
    } catch {
      toast.error("Network error cancelling order");
    } finally {
      setCancelling(false);
    }
  };

  // KPIs
  const totalOrders = orders.length;
  const inProgressOrders = orders.filter(
    (o) => o.status === "IN_PROGRESS" || o.status === "PENDING"
  ).length;
  const fulfilledOrders = orders.filter((o) => o.status === "FULFILLED").length;
  const totalBookValue = orders
    .filter((o) => o.status !== "CANCELLED")
    .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = statusFilter === "ALL" || o.status === statusFilter;
    const matchesType = typeFilter === "ALL" || o.orderType === typeFilter;
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      o.orderNo?.toLowerCase().includes(q) ||
      o.client?.name?.toLowerCase().includes(q) ||
      o.quotation?.quotationNo?.toLowerCase().includes(q);
    return matchesStatus && matchesType && matchesSearch;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight flex items-center space-x-2">
            <ShoppingCart className="w-7 h-7 text-brand" />
            <span>Sales Orders</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Order pipeline board, stock reservation, engineering execution & fulfillment
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-muted p-1 rounded-xl border border-border">
            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === "board"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Kanban className="w-3.5 h-3.5 text-brand" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === "table"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>

          <Button onClick={handleOpenCreateModal} className="min-h-[44px] text-xs font-semibold">
            <Plus className="w-4 h-4 mr-1.5" />
            Create Sales Order
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 bg-card rounded-xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
            <span>Total Orders</span>
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2">{totalOrders}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Order commitments recorded</p>
        </div>

        <div className="p-4 bg-card rounded-xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 text-xs font-semibold">
            <span>In Execution</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2">{inProgressOrders}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Awaiting fulfillment or tasks</p>
        </div>

        <div className="p-4 bg-card rounded-xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
            <span>Fulfilled</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2">{fulfilledOrders}</div>
          <p className="text-[11px] text-muted-foreground mt-1">Ready or invoiced</p>
        </div>

        <div className="p-4 bg-card rounded-xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
            <span>Active Book Value</span>
            <TrendingUp className="w-4 h-4 text-brand" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2">
            ₹{Math.round(totalBookValue).toLocaleString("en-IN")}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Excluding cancelled orders</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search order no, customer, or quotation..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 min-h-[44px] text-sm bg-card"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-muted-foreground" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[44px] text-xs border border-border rounded-xl px-3 bg-card font-medium text-foreground"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="FULFILLED">Fulfilled</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[44px] text-xs border border-border rounded-xl px-3 bg-card font-medium text-foreground"
          >
            <option value="ALL">All Order Types</option>
            <option value="PRODUCT">Product Order</option>
            <option value="ENGINEERING">Engineering Project</option>
            <option value="MIXED">Mixed Order</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchOrders}
            className="min-h-[44px] text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Board or Table/Card Content */}
      {loading ? (
        <div className="py-16 text-center text-muted-foreground text-sm bg-card rounded-2xl border border-border">
          Loading sales orders...
        </div>
      ) : viewMode === "board" ? (
        <KanbanBoard
          columns={ORDER_BOARD_COLUMNS}
          items={filteredOrders}
          getStatus={(o) => o.status || "PENDING"}
          onStatusChange={handleOrderStatusChange}
          canMove={(o, next) => o.status !== "CANCELLED" && next !== o.status}
          emptyText="No orders in this status"
          renderCardBody={(o) => (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/orders/${o.id}`}
                  className="font-mono text-xs font-bold text-brand hover:underline"
                >
                  {o.orderNo}
                </Link>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                  {o.orderType}
                </span>
              </div>
              <p className="text-sm font-semibold text-foreground truncate">
                {o.client?.name || "Customer"}
              </p>
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="font-bold text-foreground">
                  ₹{Math.round(o.totalAmount || 0).toLocaleString("en-IN")}
                </span>
                <span className="text-muted-foreground">{o.progress || 0}%</span>
              </div>
              <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                <div
                  className={`h-full ${o.progress === 100 ? "bg-emerald-500" : "bg-brand"}`}
                  style={{ width: `${o.progress || 0}%` }}
                />
              </div>
            </div>
          )}
        />
      ) : filteredOrders.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-2xl border border-border">
          <ShoppingCart className="w-12 h-12 text-muted-foreground/50 mx-auto mb-2" />
          <h3 className="text-sm font-semibold text-foreground">
            {orders.length === 0 ? "No sales orders yet." : "No sales orders match your filter."}
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Confirmed customer orders will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredOrders.map((o) => (
              <div
                key={o.id}
                className="bg-card border border-border rounded-xl p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/orders/${o.id}`}
                      className="font-mono text-sm font-bold text-brand hover:underline"
                    >
                      {o.orderNo}
                    </Link>
                    <p className="text-sm font-semibold text-foreground truncate">
                      {o.client?.name}
                    </p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>

                <div className="flex items-center justify-between text-xs border-t border-border pt-2">
                  <span className="text-muted-foreground">{o.orderType}</span>
                  <span className="font-bold text-foreground">
                    ₹{Math.round(o.totalAmount || 0).toLocaleString("en-IN")}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Link href={`/orders/${o.id}`} className="flex-1">
                    <Button variant="outline" className="w-full min-h-[44px] text-xs">
                      <Eye className="w-3.5 h-3.5 mr-1.5" /> Open Order
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 border-b border-border text-muted-foreground font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Order No</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Quotation</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Order Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Progress</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredOrders.map((o) => {
                    const dateStr = new Date(o.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    });

                    return (
                      <tr key={o.id} className="hover:bg-muted/40 transition">
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          <Link
                            href={`/orders/${o.id}`}
                            className="hover:underline hover:text-brand"
                          >
                            {o.orderNo}
                          </Link>
                        </td>
                        <td className="py-3 px-4 font-medium text-foreground">
                          {o.client?.name}
                        </td>
                        <td className="py-3 px-4 font-mono text-muted-foreground">
                          {o.quotation ? (
                            <Link
                              href={`/quotations/${o.quotation.id}`}
                              className="underline hover:text-foreground"
                            >
                              {o.quotation.quotationNo}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-muted text-foreground">
                            {o.orderType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                          {dateStr}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={o.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-foreground whitespace-nowrap">
                          ₹{Math.round(o.totalAmount || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4">
                          <div className="w-24 bg-muted rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-full ${
                                o.progress === 100 ? "bg-emerald-500" : "bg-brand"
                              }`}
                              style={{ width: `${o.progress || 0}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-muted-foreground block mt-0.5">
                            {o.progress || 0}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link href={`/orders/${o.id}`}>
                            <Button variant="ghost" size="sm" className="min-h-[36px] px-2.5">
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              View
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Create Sales Order Full-Screen-on-Mobile Drawer */}
      <ResponsiveDrawer
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        title="Create Official Sales Order"
        description="Reserve inventory or assign an engineering team against this order."
        className="md:max-w-2xl"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-sales-order-form"
              disabled={creating}
              className="w-full sm:w-auto min-h-[44px]"
            >
              {creating ? "Creating..." : "Create Sales Order"}
            </Button>
          </>
        }
      >
        <form id="create-sales-order-form" onSubmit={handleCreateOrder} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1">
                Customer *
              </label>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                required
                className="w-full min-h-[44px] text-xs border border-border rounded-lg p-2.5 bg-background text-foreground"
              >
                <option value="">-- Select Customer --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-foreground block mb-1">
                Order Type *
              </label>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as any)}
                className="w-full min-h-[44px] text-xs border border-border rounded-lg p-2.5 bg-background text-foreground"
              >
                <option value="PRODUCT">Product Order (Stock Fulfillment)</option>
                <option value="ENGINEERING">Engineering Project (R&D / Custom Build)</option>
                <option value="MIXED">Mixed Order (Products + Engineering)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">Order Line Items *</label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddLineItem}
                className="min-h-[36px] text-xs"
              >
                <Plus className="w-3 h-3 mr-1" /> Add Line
              </Button>
            </div>

            {lineItems.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center bg-muted/40 p-2 rounded-lg border border-border"
              >
                <div className="col-span-12 sm:col-span-6">
                  <Input
                    placeholder="Item or service description..."
                    value={it.description}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx].description = e.target.value;
                      setLineItems(next);
                    }}
                    className="min-h-[44px] text-xs bg-card"
                    required
                  />
                </div>
                <div className="col-span-5 sm:col-span-2">
                  <Input
                    type="number"
                    min={1}
                    placeholder="Qty"
                    value={it.quantity}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx].quantity = Number(e.target.value) || 1;
                      setLineItems(next);
                    }}
                    className="min-h-[44px] text-xs bg-card"
                    required
                  />
                </div>
                <div className="col-span-5 sm:col-span-3">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Unit Price ₹"
                    value={it.unitPrice}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx].unitPrice = Number(e.target.value) || 0;
                      setLineItems(next);
                    }}
                    className="min-h-[44px] text-xs bg-card"
                    required
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 text-center">
                  {lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveLineItem(idx)}
                      className="min-h-[44px] min-w-[44px] text-red-500 text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1">
                Expected Delivery Date
              </label>
              <Input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="min-h-[44px] text-xs bg-background"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1">
                Notes / Specifications
              </label>
              <Input
                placeholder="Delivery instructions or scope..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="min-h-[44px] text-xs bg-background"
              />
            </div>
          </div>
        </form>
      </ResponsiveDrawer>

      {/* Cancel Order Reason Modal */}
      <ResponsiveDrawer
        open={Boolean(cancelOrder)}
        onOpenChange={(v) => {
          if (!v) setCancelOrder(null);
        }}
        title={`Cancel ${cancelOrder?.orderNo || "Sales Order"}`}
        description="Provide a mandatory audit reason for cancelling this order."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelOrder(null)}
              className="w-full sm:w-auto min-h-[44px]"
            >
              Keep Order
            </Button>
            <Button
              type="submit"
              form="cancel-so-form"
              variant="destructive"
              disabled={!cancelReason.trim() || cancelling}
              className="w-full sm:w-auto min-h-[44px]"
            >
              {cancelling ? "Cancelling..." : "Confirm Cancel"}
            </Button>
          </>
        }
      >
        <form id="cancel-so-form" onSubmit={handleConfirmCancelOrder} className="space-y-3">
          <label className="block text-xs font-semibold uppercase text-muted-foreground">
            Cancellation Reason *
          </label>
          <textarea
            rows={3}
            required
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g. Customer changed specification / order superseded..."
            className="w-full p-3 text-sm bg-background text-foreground border border-border rounded-xl"
          />
        </form>
      </ResponsiveDrawer>
    </div>
  );
}

export default function SalesOrdersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading sales orders...</div>}>
      <SalesOrdersPageInner />
    </Suspense>
  );
}
