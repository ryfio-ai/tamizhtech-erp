"use client";

import React, { useState, useEffect, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import {
  Search,
  X,
  Users,
  FileText,
  CreditCard,
  Package,
  Briefcase,
  CalendarClock,
  ArrowRight,
  Inbox,
  FileCheck,
  ShoppingCart,
  Truck,
  ClipboardList,
  Banknote,
  Sparkles,
  Command as CommandIcon,
  Loader2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

interface GlobalSearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  category:
    | "Customer"
    | "Invoice"
    | "Payment"
    | "Product"
    | "Project"
    | "Follow-up"
    | "Submission"
    | "Quotation"
    | "Order"
    | "Supplier"
    | "Procurement";
  href: string;
}

const QUICK_ACTIONS = [
  {
    title: "New Lead / Follow-up",
    subtitle: "Capture an inquiry or schedule a CRM follow-up",
    icon: CalendarClock,
    href: "/followups?new=true",
    color: "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20",
  },
  {
    title: "New Quotation",
    subtitle: "Prepare an estimate or formal quote",
    icon: FileCheck,
    href: "/quotations/new",
    color: "text-teal-600 dark:text-teal-400 bg-teal-500/10 border-teal-500/20",
  },
  {
    title: "New Invoice / Bill",
    subtitle: "Issue a new bill or draft invoice",
    icon: FileText,
    href: "/invoices/new",
    color: "text-brand bg-brand/10 border-brand/20",
  },
  {
    title: "New Purchase Order",
    subtitle: "Create a supplier draft purchase order",
    icon: ClipboardList,
    href: "/procurement?new=po",
    color: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/20",
  },
  {
    title: "New Stock Entry",
    subtitle: "Record stock in, out, or inventory adjustment",
    icon: Package,
    href: "/products?action=adjust",
    color: "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20",
  },
  {
    title: "Record Payment",
    subtitle: "Log customer collection into payment ledger",
    icon: CreditCard,
    href: "/payments/new",
    color: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  },
  {
    title: "Record Expense",
    subtitle: "Log operational company expense",
    icon: Banknote,
    href: "/finance?new=true",
    color: "text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20",
  },
  {
    title: "Add Customer",
    subtitle: "Add customer contact and GST details",
    icon: Users,
    href: "/clients?new=true",
    color: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
  },
];

const NAVIGATION_SECTIONS = [
  { label: "Dashboard", href: "/" },
  { label: "Bills & Invoices", href: "/invoices" },
  { label: "Customers", href: "/clients" },
  { label: "Products & Stock", href: "/products" },
  { label: "Quotations", href: "/quotations" },
  { label: "Sales Orders", href: "/orders" },
  { label: "Suppliers", href: "/suppliers" },
  { label: "Procurement & POs", href: "/procurement" },
  { label: "BOM / Assemblies", href: "/bom" },
  { label: "Delivery Challans", href: "/challans" },
  { label: "Payments", href: "/payments" },
  { label: "Finance & Expenses", href: "/finance" },
  { label: "Monthly Fixed Expenses", href: "/finance/fixed-expenses" },
  { label: "Reports", href: "/reports" },
];

export function GlobalSearchModal({ open, onOpenChange }: GlobalSearchModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
      setQuery("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          setResults(data.data);
        } else {
          setResults([]);
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Search error:", err);
        }
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleSelect = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "Customer":
        return <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case "Submission":
        return <Inbox className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case "Quotation":
        return <FileCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
      case "Order":
        return <ShoppingCart className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case "Invoice":
        return <FileText className="w-4 h-4 text-brand" />;
      case "Payment":
        return <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case "Product":
        return <Package className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
      case "Project":
        return <Briefcase className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case "Supplier":
        return <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case "Procurement":
        return <ClipboardList className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />;
      default:
        return <CalendarClock className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const filteredActions = query.trim()
    ? QUICK_ACTIONS.filter(
        (a) =>
          a.title.toLowerCase().includes(query.trim().toLowerCase()) ||
          a.subtitle.toLowerCase().includes(query.trim().toLowerCase())
      )
    : QUICK_ACTIONS;

  const filteredNav = query.trim()
    ? NAVIGATION_SECTIONS.filter((n) => n.label.toLowerCase().includes(query.trim().toLowerCase()))
    : NAVIGATION_SECTIONS;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />

        <DialogPrimitive.Content
          aria-label="Global ERP Search and Commands"
          className="fixed left-[50%] top-[6%] sm:top-[12%] translate-x-[-50%] z-50 w-[94vw] sm:w-full max-w-2xl bg-card text-card-foreground rounded-2xl shadow-2xl border border-border p-0 overflow-hidden focus:outline-none max-h-[86vh] flex flex-col data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-150"
        >
          <Command label="Global ERP Search" shouldFilter={false} className="flex flex-col max-h-[86vh]">
            <div className="flex items-center px-4 h-16 border-b border-border bg-card gap-3 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center shrink-0 text-brand">
                <Search className="w-4 h-4 text-brand" />
              </div>

              <Command.Input
                ref={inputRef}
                value={query}
                onValueChange={setQuery}
                placeholder="Search customers, bills, products, POs, or commands..."
                className="w-full h-full text-sm sm:text-base bg-transparent border-0 outline-none ring-0 focus:outline-none focus:ring-0 text-foreground placeholder:text-muted-foreground"
              />

              {loading && <Loader2 className="w-4 h-4 text-brand animate-spin shrink-0" />}

              {query && !loading && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
                  title="Clear query"
                  aria-label="Clear search query"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono font-medium text-muted-foreground bg-muted hover:bg-muted/80 border border-border px-2.5 py-1 rounded-md transition-colors"
              >
                ESC
              </button>
            </div>

            <Command.List className="max-h-[64vh] overflow-y-auto p-3 sm:p-4 space-y-4">
              {loading && query.trim() && (
                <div className="py-8 flex flex-col items-center justify-center text-muted-foreground space-y-2">
                  <Loader2 className="w-5 h-5 text-brand animate-spin" />
                  <p className="text-xs font-medium">Searching TamizhTech ERP records...</p>
                </div>
              )}

              {!loading && query.trim() && results.length > 0 && (
                <Command.Group
                  heading={`Matching Records (${results.length})`}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground"
                >
                  <div className="space-y-1">
                    {results.map((item, idx) => (
                      <Command.Item
                        key={`${item.category}-${item.id || idx}`}
                        value={`${item.title} ${item.subtitle} ${item.category}`}
                        onSelect={() => handleSelect(item.href)}
                        className="flex items-center justify-between px-3 min-h-[48px] py-2 rounded-xl cursor-pointer transition-colors text-sm border border-transparent data-[selected=true]:bg-brand/10 data-[selected=true]:border-brand/25 hover:bg-muted"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-border bg-muted/60">
                            {getCategoryIcon(item.category)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-xs sm:text-sm truncate text-foreground">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-3">
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md bg-muted border border-border text-muted-foreground">
                            {item.category}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                        </div>
                      </Command.Item>
                    ))}
                  </div>
                </Command.Group>
              )}

              {filteredActions.length > 0 && (
                <Command.Group
                  heading={
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-brand" />
                      Quick Create & Actions
                    </span>
                  }
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {filteredActions.map((action) => {
                      const Icon = action.icon;
                      return (
                        <Command.Item
                          key={action.href}
                          value={action.title}
                          onSelect={() => handleSelect(action.href)}
                          className="flex items-center gap-3 p-2.5 min-h-[48px] rounded-xl border border-transparent cursor-pointer transition-colors data-[selected=true]:bg-brand/10 data-[selected=true]:border-brand/25 hover:bg-muted"
                        >
                          <div
                            className={cn(
                              "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border",
                              action.color
                            )}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-foreground truncate">{action.title}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{action.subtitle}</p>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        </Command.Item>
                      );
                    })}
                  </div>
                </Command.Group>
              )}

              {filteredNav.length > 0 && (
                <Command.Group
                  heading="Jump to Module"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground"
                >
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {filteredNav.map((sec) => (
                      <Command.Item
                        key={sec.href}
                        value={sec.label}
                        onSelect={() => handleSelect(sec.href)}
                        className="px-3 min-h-[44px] inline-flex items-center text-xs font-medium text-foreground bg-muted/70 hover:bg-brand/10 hover:text-brand data-[selected=true]:bg-brand/15 data-[selected=true]:text-brand border border-border rounded-lg cursor-pointer transition-colors"
                      >
                        {sec.label}
                      </Command.Item>
                    ))}
                  </div>
                </Command.Group>
              )}

              {!loading &&
                query.trim() &&
                results.length === 0 &&
                filteredActions.length === 0 &&
                filteredNav.length === 0 && (
                  <div className="py-10 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-muted text-muted-foreground flex items-center justify-center mx-auto">
                      <Search className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">No results found</p>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                      No matching customer, bill, product, or command found for &quot;{query}&quot;.
                    </p>
                  </div>
                )}
            </Command.List>

            <div className="px-4 py-2.5 bg-muted/50 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
              <div className="flex items-center gap-3 sm:gap-4">
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-card border border-border font-mono text-[10px]">↑</kbd>
                  <kbd className="px-1.5 py-0.5 rounded bg-card border border-border font-mono text-[10px]">↓</kbd>
                  <span className="ml-0.5">navigate</span>
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-card border border-border font-mono text-[10px]">↵</kbd>
                  <span className="ml-0.5">open</span>
                </span>
                <span className="hidden sm:flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-card border border-border font-mono text-[10px]">esc</kbd>
                  <span className="ml-0.5">close</span>
                </span>
              </div>

              <div className="flex items-center gap-1 text-[11px] font-medium">
                <CommandIcon className="w-3 h-3 text-brand" />
                <span>TamizhTech Spotlight</span>
              </div>
            </div>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
