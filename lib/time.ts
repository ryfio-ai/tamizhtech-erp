/**
 * Indian Standard Time (IST - UTC+5:30) Utility for TamizhTech ERP.
 * Enforces authoritative Indian Standard Time across all bills, quotations,
 * invoices, financial reports, PDF documents, and UI timestamps.
 */

export const IST_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * Formats date into Indian Standard Time (e.g. "17 Sep 2026").
 */
export function formatISTDate(
  date: Date | string | number | null | undefined,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "-";
  const d = typeof date === "string" || typeof date === "number" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...options,
  }).format(d);
}

/**
 * Formats date and time into Indian Standard Time with AM/PM (e.g. "17 Sep 2026, 07:34 PM IST").
 */
export function formatISTDateTime(
  date: Date | string | number | null | undefined,
  includeZoneName: boolean = true
): string {
  if (!date) return "-";
  const d = typeof date === "string" || typeof date === "number" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);

  return includeZoneName ? `${formatted} IST` : formatted;
}

/**
 * Formats time only into Indian Standard Time (e.g. "07:34 PM IST").
 */
export function formatISTTime(
  date: Date | string | number | null | undefined,
  includeZoneName: boolean = true
): string {
  if (!date) return "-";
  const d = typeof date === "string" || typeof date === "number" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);

  return includeZoneName ? `${formatted} IST` : formatted;
}

/**
 * Returns ISO date string (YYYY-MM-DD) based on current Indian Standard Time.
 */
export function getISTTodayString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  return `${year}-${month}-${day}`;
}

export function getISTParts(date: Date = new Date()): { year: number; month: number; day: number } {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1, // 1..12
    day: shifted.getUTCDate(),
  };
}

export function istStartOfDay(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

export function istEndOfDay(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999) - IST_OFFSET_MS);
}

export function parseYMDToISTStart(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  return istStartOfDay(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function parseYMDToISTEnd(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  return istEndOfDay(Number(m[1]), Number(m[2]), Number(m[3]));
}

export interface DashboardISTPeriod {
  range: string;
  rangeLabel: string;
  startDate: Date;
  endDate: Date;
  prevStartDate: Date;
  prevEndDate: Date;
  prevLabel: string;
  granularity: "day" | "month";
}

/**
 * Computes authoritative IST bounds + previous comparison period, including Indian Financial Year (Apr 1 - Mar 31).
 */
export function getDashboardISTPeriod(
  range: string = "fy",
  customStart?: string | null,
  customEnd?: string | null,
  now: Date = new Date()
): DashboardISTPeriod {
  const { year, month, day } = getISTParts(now);
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndYear = fyStartYear + 1;

  let startDate: Date;
  let endDate: Date;
  let prevStartDate: Date;
  let prevEndDate: Date;
  let rangeLabel: string;
  let prevLabel: string;
  let granularity: "day" | "month" = "month";

  if (range === "today") {
    startDate = istStartOfDay(year, month, day);
    endDate = istEndOfDay(year, month, day);
    prevStartDate = new Date(startDate.getTime() - 24 * 60 * 60 * 1000);
    prevEndDate = new Date(endDate.getTime() - 24 * 60 * 60 * 1000);
    rangeLabel = "Today (IST)";
    prevLabel = "Yesterday";
    granularity = "day";
  } else if (range === "7d") {
    endDate = istEndOfDay(year, month, day);
    startDate = new Date(istStartOfDay(year, month, day).getTime() - 6 * 24 * 60 * 60 * 1000);
    prevEndDate = new Date(startDate.getTime() - 1);
    prevStartDate = new Date(startDate.getTime() - 7 * 24 * 60 * 60 * 1000);
    rangeLabel = "Last 7 Days";
    prevLabel = "Prior 7 Days";
    granularity = "day";
  } else if (range === "30d") {
    endDate = istEndOfDay(year, month, day);
    startDate = new Date(istStartOfDay(year, month, day).getTime() - 29 * 24 * 60 * 60 * 1000);
    prevEndDate = new Date(startDate.getTime() - 1);
    prevStartDate = new Date(startDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    rangeLabel = "Last 30 Days";
    prevLabel = "Prior 30 Days";
    granularity = "day";
  } else if (range === "mtd") {
    startDate = istStartOfDay(year, month, 1);
    endDate = istEndOfDay(year, month, day);
    const prevM = month === 1 ? 12 : month - 1;
    const prevY = month === 1 ? year - 1 : year;
    const lastDayPrevMonth = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
    prevStartDate = istStartOfDay(prevY, prevM, 1);
    prevEndDate = istEndOfDay(prevY, prevM, Math.min(day, lastDayPrevMonth));
    rangeLabel = "Month to Date";
    prevLabel = "Prior Month Pace";
    granularity = "day";
  } else if (range === "6m") {
    const startMDate = new Date(Date.UTC(year, month - 1 - 5, 1));
    startDate = istStartOfDay(startMDate.getUTCFullYear(), startMDate.getUTCMonth() + 1, 1);
    endDate = istEndOfDay(year, month, day);
    const span = endDate.getTime() - startDate.getTime() + 1;
    prevEndDate = new Date(startDate.getTime() - 1);
    prevStartDate = new Date(prevEndDate.getTime() - span + 1);
    rangeLabel = "Last 6 Months";
    prevLabel = "Prior 6 Months";
    granularity = "month";
  } else if (range === "1y") {
    startDate = istStartOfDay(year - 1, month, day);
    endDate = istEndOfDay(year, month, day);
    const span = endDate.getTime() - startDate.getTime() + 1;
    prevEndDate = new Date(startDate.getTime() - 1);
    prevStartDate = new Date(prevEndDate.getTime() - span + 1);
    rangeLabel = "Last 12 Months";
    prevLabel = "Prior 12 Months";
    granularity = "month";
  } else if (range === "last_fy") {
    const prevFyStartYear = fyStartYear - 1;
    const prevFyEndYear = fyStartYear;
    startDate = istStartOfDay(prevFyStartYear, 4, 1);
    endDate = istEndOfDay(prevFyEndYear, 3, 31);
    prevStartDate = istStartOfDay(prevFyStartYear - 1, 4, 1);
    prevEndDate = istEndOfDay(prevFyStartYear, 3, 31);
    rangeLabel = `FY ${prevFyStartYear}-${String(prevFyEndYear).slice(2)}`;
    prevLabel = `FY ${prevFyStartYear - 1}-${String(prevFyStartYear).slice(2)}`;
    granularity = "month";
  } else if (range === "custom") {
    const parsedS = customStart ? parseYMDToISTStart(customStart) : null;
    const parsedE = customEnd ? parseYMDToISTEnd(customEnd) : null;
    startDate = parsedS || istStartOfDay(year, month, day);
    endDate = parsedE || istEndOfDay(year, month, day);
    if (endDate < startDate) {
      endDate = istEndOfDay(year, month, day);
    }
    const spanMs = Math.max(24 * 60 * 60 * 1000, endDate.getTime() - startDate.getTime() + 1);
    prevEndDate = new Date(startDate.getTime() - 1);
    prevStartDate = new Date(prevEndDate.getTime() - spanMs + 1);
    rangeLabel = "Custom Range (IST)";
    prevLabel = "Previous Period";
    granularity = spanMs <= 45 * 24 * 60 * 60 * 1000 ? "day" : "month";
  } else {
    // Default: Current Indian Financial Year (April 1 - March 31 IST)
    startDate = istStartOfDay(fyStartYear, 4, 1);
    endDate = istEndOfDay(fyEndYear, 3, 31);
    prevStartDate = istStartOfDay(fyStartYear - 1, 4, 1);
    prevEndDate = istEndOfDay(fyStartYear, 3, 31);
    rangeLabel = `FY ${fyStartYear}-${String(fyEndYear).slice(2)}`;
    prevLabel = `FY ${fyStartYear - 1}-${String(fyStartYear).slice(2)}`;
    granularity = "month";
  }

  return {
    range: range || "fy",
    rangeLabel,
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    prevLabel,
    granularity,
  };
}
