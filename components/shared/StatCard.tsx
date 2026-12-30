import * as React from "react";
import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: LucideIcon;
  badge?: string;
  badgeVariant?: "default" | "success" | "warning" | "danger";
  trend?: string;
  trendDirection?: "up" | "down" | "neutral" | string;
  onClick?: () => void;
  className?: string;
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  badge,
  badgeVariant = "default",
  trend,
  trendDirection,
  onClick,
  className,
}: StatCardProps) {
  const badgeColors = {
    default: "bg-muted text-muted-foreground border-border",
    success: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
    warning: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
    danger: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20",
  };

  const effectiveBadge = badge || trend;
  const effectiveVariant = badgeVariant !== "default" ? badgeVariant : (
    trendDirection === "up" ? "success" : trendDirection === "down" ? "danger" : "default"
  );

  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={cn(
        "bg-card text-card-foreground rounded-xl p-3.5 sm:p-5 border border-border transition-all duration-150 relative overflow-hidden shadow-xs",
        onClick && "cursor-pointer hover:border-brand/50 hover:shadow-sm active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        className
      )}
    >
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-[10.5px] sm:text-xs font-semibold uppercase tracking-normal text-muted-foreground mb-1 truncate" title={title}>
            {title}
          </p>
          <p className="text-base sm:text-lg xl:text-2xl font-bold text-foreground tracking-tight truncate" title={String(value)}>
            {value}
          </p>
          {subtitle && (
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 font-normal line-clamp-1" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>

        {Icon && (
          <div className="p-1.5 sm:p-2 rounded-xl bg-muted/60 border border-border shrink-0 text-brand ml-1">
            <Icon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
          </div>
        )}
      </div>

      {effectiveBadge && (
        <div className="mt-3">
          <span
            className={cn(
              "inline-block text-[11px] font-medium px-2 py-0.5 rounded-md border",
              badgeColors[effectiveVariant]
            )}
          >
            {effectiveBadge}
          </span>
        </div>
      )}
    </div>
  );
}
