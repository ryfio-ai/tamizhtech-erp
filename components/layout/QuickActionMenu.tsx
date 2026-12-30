"use client";

import React from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Plus,
  Users,
  FileText,
  CreditCard,
  Briefcase,
  Package,
  CalendarClock,
  Banknote,
  FileCheck,
  ClipboardList,
} from "lucide-react";
import Link from "next/link";
import { useSession } from "next-auth/react";

interface QuickActionMenuProps {
  isMobileFloating?: boolean;
}

export function QuickActionMenu({ isMobileFloating = false }: QuickActionMenuProps) {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role || "ADMIN";

  const isEngineeringAllowed = ["SUPER_ADMIN", "ADMIN", "ENGINEERING", "OPERATIONS"].includes(role);

  const actions = [
    { label: "New Lead / Follow-up", href: "/followups?new=true", icon: CalendarClock, color: "text-blue-600 dark:text-blue-400" },
    { label: "New Quotation", href: "/quotations/new", icon: FileCheck, color: "text-teal-600 dark:text-teal-400" },
    { label: "New Invoice / Bill", href: "/invoices/new", icon: FileText, color: "text-brand" },
    { label: "New Purchase Order", href: "/procurement?new=po", icon: ClipboardList, color: "text-cyan-600 dark:text-cyan-400" },
    { label: "New Stock Entry", href: "/products?action=adjust", icon: Package, color: "text-amber-600 dark:text-amber-400" },
    { label: "Add Customer", href: "/clients?new=true", icon: Users, color: "text-indigo-600 dark:text-indigo-400" },
    { label: "Record Payment", href: "/payments/new", icon: CreditCard, color: "text-emerald-600 dark:text-emerald-400" },
    { label: "Record Expense", href: "/finance?new=true", icon: Banknote, color: "text-rose-600 dark:text-rose-400" },
    ...(isEngineeringAllowed
      ? [{ label: "New Project", href: "/projects?new=true", icon: Briefcase, color: "text-purple-600 dark:text-purple-400" }]
      : []),
  ];

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        {isMobileFloating ? (
          <button
            type="button"
            aria-label="Quick Actions"
            className="md:hidden fixed right-3.5 bottom-[76px] z-40 h-12 w-12 min-h-[48px] min-w-[48px] rounded-full bg-brand text-white shadow-lg shadow-brand/30 flex items-center justify-center active:scale-90 transition-transform border border-white/30 focus:outline-none"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Quick Actions"
            className="min-h-[44px] h-11 px-3.5 rounded-xl bg-brand text-white text-xs font-semibold hover:bg-brand-dark transition-colors flex items-center gap-1.5 shadow-sm active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Quick Create</span>
          </button>
        )}
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-[230px] max-w-[90vw] bg-card text-card-foreground rounded-xl shadow-xl border border-border p-1.5 focus:outline-none animate-in fade-in-50 zoom-in-95"
        >
          <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border mb-1">
            Quick Create
          </div>

          {actions.map((action) => (
            <DropdownMenu.Item key={action.href} asChild>
              <Link
                href={action.href}
                className="flex items-center gap-2.5 px-3 min-h-[44px] py-2 text-sm font-medium text-foreground hover:bg-muted hover:text-brand rounded-lg cursor-pointer transition-colors focus:bg-muted focus:outline-none"
              >
                <action.icon className={`w-4 h-4 shrink-0 ${action.color}`} />
                <span>{action.label}</span>
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
