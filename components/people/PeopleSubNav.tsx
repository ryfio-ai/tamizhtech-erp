"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Users, Upload, GitMerge, QrCode, RefreshCw, Briefcase, Cpu, Stamp, FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "People Registry", href: "/people", icon: Users, exact: false, matchPrefix: "/people/registry" },
  { label: "Internships", href: "/people/internships", icon: Briefcase, exact: false, matchPrefix: "/people/internships" },
  { label: "Full-Time / Staff", href: "/hr", icon: Users, exact: true },
  { label: "Robotics Club", href: "/people/club", icon: Cpu, exact: false, matchPrefix: "/people/club" },
  { label: "Letters & Certificates", href: "/people/letters", icon: FileCheck2, exact: false, matchPrefix: "/people/letters" },
  { label: "Letterhead & Email", href: "/people/letterhead", icon: Stamp, exact: true },
  { label: "Website Sync", href: "/people/ingestion", icon: RefreshCw, exact: true },
  { label: "Bulk Import", href: "/people/import", icon: Upload, exact: true },
  { label: "Review Duplicates", href: "/people/duplicates", icon: GitMerge, exact: true },
  { label: "Public Forms & QR", href: "/people-public/forms", icon: QrCode, exact: true, externalTab: true },
];

export function PeopleSubNav() {
  const pathname = usePathname();

  return (
    <div className="mb-6 border-b border-slate-200 bg-white rounded-xl px-3 py-2 shadow-sm flex flex-wrap items-center gap-2">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/people"
            ? pathname === "/people" || pathname?.startsWith("/people/registry")
            : item.matchPrefix
            ? pathname?.startsWith(item.matchPrefix)
            : pathname === item.href;

        return (
          <Link
            key={item.href}
            href={item.href}
            target={item.externalTab ? "_blank" : undefined}
            className={cn(
              "inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              active
                ? "bg-navy text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            )}
          >
            <Icon className="w-4 h-4" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
