"use client";

import React, { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Bell, Search, Calendar, Clock, Sun, Moon } from "lucide-react";
import { useSession } from "next-auth/react";
import { QuickActionMenu } from "./QuickActionMenu";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { useTheme } from "@/components/providers/theme-provider";

interface TopBarProps {
  onMobileMenuClick?: () => void;
  overdueCount?: number;
}

const getPageContext = (pathname: string | null) => {
  if (!pathname || pathname === "/") return { section: "Core", title: "Dashboard" };
  if (pathname.startsWith("/clients")) return { section: "Sales", title: "Customers" };
  if (pathname.startsWith("/leads")) return { section: "Sales", title: "Leads" };
  if (pathname.startsWith("/quotations")) return { section: "Sales", title: "Quotations" };
  if (pathname.startsWith("/orders")) return { section: "Sales", title: "Sales Orders" };
  if (pathname.startsWith("/invoices")) return { section: "Finance", title: "Invoices" };
  if (pathname.startsWith("/payments")) return { section: "Finance", title: "Payments" };
  if (pathname.startsWith("/finance/fixed-expenses")) return { section: "Finance", title: "Fixed Expenses" };
  if (pathname.startsWith("/finance")) return { section: "Finance", title: "Expenses" };
  if (pathname.startsWith("/products")) return { section: "Operations", title: "Products & Stock" };
  if (pathname.startsWith("/projects")) return { section: "Operations", title: "Projects" };
  if (pathname.startsWith("/followups")) return { section: "Sales", title: "Follow-ups" };
  if (pathname.startsWith("/documents")) return { section: "Tools", title: "Documents" };
  if (pathname.startsWith("/audit")) return { section: "System", title: "Audit Trail" };
  if (pathname.startsWith("/settings")) return { section: "System", title: "Company Settings" };
  return { section: "ERP", title: "Overview" };
};

export function TopBar({ onMobileMenuClick, overdueCount = 0 }: TopBarProps) {
  const pathname = usePathname();
  const { title, section } = getPageContext(pathname);
  const { data: session } = useSession();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [searchOpen, setSearchOpen] = useState(false);
  const [liveDateTime, setLiveDateTime] = useState<{ date: string; time: string }>({
    date: "",
    time: "",
  });

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setLiveDateTime({
        date: now.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        time: now.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        }),
      });
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  // Global Ctrl + K listener
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <>
      <header className="h-16 bg-card/95 backdrop-blur border-b border-border flex items-center justify-between px-3 sm:px-6 sticky top-0 z-30 shrink-0">
        {/* Left Side: Mobile Logo / Breadcrumb Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Mobile App Branding */}
          <div className="md:hidden flex items-center gap-2 min-w-0">
            <img
              src="/assets/ttrc-logo.png"
              alt="Logo"
              className="w-7 h-7 object-contain rounded shrink-0"
            />
            <span className="font-bold text-sm sm:text-base text-foreground tracking-tight truncate">
              {title}
            </span>
          </div>

          {/* Desktop Breadcrumb */}
          <div className="hidden md:flex items-center gap-2 text-sm min-w-0">
            <span className="text-muted-foreground text-xs uppercase tracking-wider">{section}</span>
            <span className="text-muted-foreground/60">/</span>
            <h2 className="text-base font-bold text-foreground tracking-tight truncate">{title}</h2>
          </div>
        </div>

        {/* Center: Live Date & Clock Widget */}
        {liveDateTime.time && (
          <div className="hidden lg:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-muted/60 border border-border text-xs">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <Calendar className="w-3.5 h-3.5 text-brand" />
              <span>{liveDateTime.date}</span>
            </div>
            <span className="text-border font-light">|</span>
            <div className="flex items-center gap-1.5 font-mono font-bold text-brand">
              <Clock className="w-3.5 h-3.5 text-brand" />
              <span>{liveDateTime.time}</span>
            </div>
          </div>
        )}

        {/* Right Side: Live Clock (compact), Global Search, Theme Toggle, Quick Action, Notifications, Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Compact Live Clock for tablets (hidden on phones to prevent crowding) */}
          {liveDateTime.time && (
            <div className="hidden sm:flex lg:hidden items-center gap-1 font-mono text-[11px] font-bold text-brand bg-brand/10 px-2 py-1 rounded-lg border border-brand/20">
              <Clock className="w-3 h-3 text-brand" />
              <span>{liveDateTime.time}</span>
            </div>
          )}

          {/* Global Search Button (44px min target on mobile & desktop) */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Global Search"
            className="flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-2.5 sm:px-3 text-xs bg-muted/70 hover:bg-muted border border-border hover:border-brand/40 text-muted-foreground hover:text-foreground rounded-xl transition-all duration-150 group cursor-pointer"
          >
            <Search className="w-4 h-4 text-muted-foreground group-hover:text-brand transition-colors" />
            <span className="hidden sm:inline font-medium">Search ERP...</span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 bg-card text-[10px] font-medium px-1.5 py-0.5 rounded-md border border-border text-muted-foreground group-hover:border-brand/30 group-hover:text-brand transition-colors">
              Ctrl K
            </kbd>
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border bg-muted/60 hover:bg-muted text-foreground transition-colors"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-muted-foreground" />
            )}
          </button>

          {/* Quick Action Button (Desktop only here, mobile has FAB) */}
          <div className="hidden sm:block">
            <QuickActionMenu />
          </div>

          {/* Notifications */}
          <button
            type="button"
            aria-label="Notifications"
            className="relative p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <Bell className="w-4 h-4" />
            {overdueCount > 0 && (
              <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-red-500 rounded-full ring-2 ring-card" />
            )}
          </button>

          {/* User Profile Avatar */}
          <div className="h-8 w-8 rounded-full bg-brand/10 border border-brand/20 flex items-center justify-center font-bold text-xs text-brand shrink-0">
            {session?.user?.name?.charAt(0) || "T"}
          </div>
        </div>
      </header>

      {/* Global Search Modal */}
      <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
