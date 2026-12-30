import * as React from "react";
import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  if (!status) return null;

  const normalized = status.toUpperCase().replace(/\s+/g, "_");

  // Semantic styles for standard business statuses
  const getBadgeStyle = (s: string) => {
    switch (s) {
      // Green: Positive / Completed / Active / Paid
      case "ACTIVE":
      case "PAID":
      case "COMPLETED":
      case "DONE":
      case "WON":
      case "FULFILLED":
      case "ACCEPTED":
      case "ENROLLED":
      case "SUCCESS":
        return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25";

      // Amber / Orange: In Progress / Pending / Partial
      case "PENDING":
      case "PARTIAL":
      case "PARTIALLY_PAID":
      case "IN_PROGRESS":
      case "QUALIFIED":
      case "CONTACTED":
      case "PROPOSAL":
      case "PLANNING":
      case "ISSUED":
      case "DRAFT":
      case "DUE":
        return "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25";

      case "UPCOMING":
        return "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/25";

      // Red: Overdue / Cancelled / Failed / Reversed / Lost
      case "OVERDUE":
      case "UNPAID":
      case "CANCELLED":
      case "FAILED":
      case "REVERSED":
      case "LOST":
      case "REJECTED":
      case "BLOCKED":
        return "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25";

      // Neutral / Gray: Inactive / On Hold / Default
      case "INACTIVE":
      case "ON_HOLD":
      case "CLOSED":
      case "EXPIRED":
      case "ARCHIVED":
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  // Human-readable display label (e.g. PARTIALLY_PAID -> Partially Paid)
  const displayLabel = status
    .split(/[_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border tracking-wide uppercase",
        getBadgeStyle(normalized),
        className
      )}
    >
      {displayLabel}
    </span>
  );
}
