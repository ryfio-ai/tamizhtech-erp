"use client";

import React, { useState, useMemo, useRef } from "react";
import Papa from "papaparse";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  SortingState,
  VisibilityState,
  ColumnDef as TanStackColumnDef,
  flexRender,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Search,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ArrowUpDown,
  Download,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { EmptyState } from "./EmptyState";
import { LoadingSkeleton } from "./LoadingSkeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface TableFilterOption {
  label: string;
  value: string;
}

export interface TableFilterConfig {
  key: string;
  label: string;
  options: TableFilterOption[];
}

export interface ColumnDef<T> {
  header: string;
  accessorKey: keyof T | string;
  cell?: (item: T) => React.ReactNode;
  sortable?: boolean;
  className?: string;
}

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  searchKey?: string;
  searchPlaceholder?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  filters?: TableFilterConfig[];
  onView?: (item: T) => void;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  emptyTitle?: string;
  emptyDesc?: string;
  emptyAction?: () => void;
  emptyActionLabel?: string;
  renderMobileCard?: (item: T, index: number) => React.ReactNode;
  enableVirtualization?: boolean;
  virtualRowHeight?: number;
  maxVirtualHeight?: number;
  pageSize?: number;
  onExportCsv?: () => void;
  exportFileName?: string;
  toolbarExtra?: React.ReactNode;
  className?: string;
  tableClassName?: string;
}

export function DataTable<T extends Record<string, any>>({
  data = [],
  columns,
  searchKey,
  searchPlaceholder = "Search...",
  loading = false,
  error = null,
  onRetry,
  filters,
  onView,
  emptyTitle = "No records found",
  emptyDesc = "There is no information to display yet.",
  emptyAction,
  emptyActionLabel,
  renderMobileCard,
  enableVirtualization = false,
  virtualRowHeight = 48,
  maxVirtualHeight = 540,
  pageSize = 15,
  onExportCsv,
  exportFileName,
  toolbarExtra,
  className,
  tableClassName,
}: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showVisibilityMenu, setShowVisibilityMenu] = useState(false);

  const filteredData = useMemo(() => {
    if (!filters || Object.keys(activeFilters).length === 0) return data;
    return data.filter((item) =>
      Object.entries(activeFilters).every(([key, val]) => {
        if (!val || val === "ALL") return true;
        return String(item[key] ?? "") === val;
      })
    );
  }, [data, filters, activeFilters]);

  const tanstackColumns = useMemo<TanStackColumnDef<T, any>[]>(() => {
    return columns.map((col) => {
      const key = String(col.accessorKey);
      return {
        id: key,
        accessorKey: key,
        header: col.header,
        enableSorting: col.sortable ?? false,
        cell: (info) => {
          if (col.cell) {
            return col.cell(info.row.original);
          }
          const val = info.getValue();
          return val !== undefined && val !== null ? String(val) : "-";
        },
        meta: {
          className: col.className,
        },
      };
    });
  }, [columns]);

  const customFilterFn = (row: any, _columnId: string, filterValue: string) => {
    if (!filterValue) return true;
    const lower = String(filterValue).toLowerCase();
    const item = row.original;
    if (searchKey) {
      const keys = String(searchKey).split(",");
      return keys.some((k) => {
        const val = item[k.trim()];
        return val !== undefined && val !== null && String(val).toLowerCase().includes(lower);
      });
    }
    return Object.values(item).some(
      (val) => val !== undefined && val !== null && String(val).toLowerCase().includes(lower)
    );
  };

  const table = useReactTable({
    data: filteredData,
    columns: tanstackColumns,
    state: {
      sorting,
      globalFilter,
      columnVisibility,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: customFilterFn,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: enableVirtualization ? undefined : getPaginationRowModel(),
    initialState: {
      pagination: {
        pageSize,
      },
    },
  });

  const parentRef = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;
  const totalFilteredCount = table.getFilteredRowModel().rows.length;

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => virtualRowHeight,
    overscan: 10,
    enabled: enableVirtualization,
  });

  if (loading) {
    return <LoadingSkeleton type="table" />;
  }

  if (error) {
    return (
      <div className="bg-card border border-red-500/30 rounded-xl p-6 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">Unable to load records</p>
          <p className="text-xs text-muted-foreground mt-1">{error}</p>
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="min-h-[44px]">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        )}
      </div>
    );
  }

  if (data.length === 0 && !globalFilter) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDesc}
        onAction={emptyAction}
        actionLabel={emptyActionLabel}
      />
    );
  }

  const exportTableDataToCsv = () => {
    if (onExportCsv) {
      onExportCsv();
      return;
    }
    const exportCols = columns.filter((c) => String(c.accessorKey) !== "actions");
    const records = table.getFilteredRowModel().rows.map((r) => {
      const obj: Record<string, string | number> = {};
      for (const c of exportCols) {
        const val = r.original[c.accessorKey as string];
        obj[c.header] = val !== undefined && val !== null ? val : "";
      }
      return obj;
    });
    const csv = Papa.unparse(records);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${exportFileName || "export"}-${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className={cn("space-y-4 w-full", className)}>
      {/* Top Controls: Search, Filters, Export, Column Visibility */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalFilter ?? ""}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full min-h-[44px] h-11 pl-10 pr-4 text-sm bg-card text-foreground border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand transition-colors placeholder:text-muted-foreground"
            />
          </div>

          {filters &&
            filters.map((f) => (
              <select
                key={f.key}
                aria-label={f.label}
                value={activeFilters[f.key] || "ALL"}
                onChange={(e) =>
                  setActiveFilters((prev) => ({
                    ...prev,
                    [f.key]: e.target.value,
                  }))
                }
                className="min-h-[44px] h-11 px-3 text-xs sm:text-sm bg-card text-foreground border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
              >
                <option value="ALL">All {f.label}</option>
                {f.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ))}
        </div>

        <div className="flex items-center gap-2 justify-end flex-wrap">
          {toolbarExtra}
          <Button
            variant="outline"
            size="sm"
            onClick={exportTableDataToCsv}
            className="min-h-[44px] h-11 px-3.5 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
            Export CSV
          </Button>

          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowVisibilityMenu(!showVisibilityMenu)}
              className="min-h-[44px] h-11 px-3.5 text-xs font-medium"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
              Columns
            </Button>

            {showVisibilityMenu && (
              <div className="absolute right-0 mt-2 w-52 bg-card text-card-foreground border border-border rounded-xl shadow-lg z-20 py-2 p-3 space-y-1.5">
                <div className="text-xs font-semibold text-muted-foreground pb-1 border-b border-border">
                  Toggle Columns
                </div>
                {table
                  .getAllLeafColumns()
                  .filter((col) => col.id !== "actions")
                  .map((column) => (
                    <label
                      key={column.id}
                      className="flex items-center gap-2 text-xs text-foreground cursor-pointer hover:bg-muted p-1.5 rounded-md min-h-[36px]"
                    >
                      <input
                        type="checkbox"
                        checked={column.getIsVisible()}
                        onChange={column.getToggleVisibilityHandler()}
                        className="rounded border-border text-brand focus:ring-brand h-4 w-4"
                      />
                      <span className="capitalize">
                        {(column.columnDef.header as string) || column.id}
                      </span>
                    </label>
                  ))}
              </div>
            )}
          </div>

          <div className="text-xs text-muted-foreground pl-1 hidden sm:block">
            Showing <strong className="text-foreground">{totalFilteredCount}</strong> records
          </div>
        </div>
      </div>

      {/* MOBILE VIEW (< 768px): Touch-Friendly Record Cards */}
      <div className="md:hidden space-y-3">
        {rows.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-8 text-center text-sm text-muted-foreground">
            No matching records found.
          </div>
        ) : (
          rows.map((row, idx) => {
            const item = row.original;
            if (renderMobileCard) {
              return <div key={item.id || idx}>{renderMobileCard(item, idx)}</div>;
            }

            return (
              <div
                key={item.id || idx}
                onClick={() => onView && onView(item)}
                className={cn(
                  "bg-card border border-border rounded-xl p-4 shadow-xs space-y-2.5 active:bg-muted/60 transition-colors",
                  onView && "cursor-pointer"
                )}
              >
                {columns.slice(0, 4).map((col, cIdx) => (
                  <div key={cIdx} className="flex justify-between items-center gap-3 text-sm">
                    <span className="text-xs text-muted-foreground uppercase tracking-wider shrink-0">
                      {col.header}
                    </span>
                    <span className="font-medium text-foreground text-right truncate">
                      {col.cell ? col.cell(item) : String(item[col.accessorKey] ?? "-")}
                    </span>
                  </div>
                ))}
              </div>
            );
          })
        )}
      </div>

      {/* DESKTOP VIEW (>= 768px): TanStack Table */}
      <div className="hidden md:block bg-card border border-border rounded-xl shadow-xs overflow-hidden">
        {enableVirtualization ? (
          <div
            ref={parentRef}
            style={{ height: `${maxVirtualHeight}px`, overflow: "auto" }}
            className="w-full relative"
          >
            <table className={cn("w-full text-left border-collapse text-sm", tableClassName || "min-w-[900px]")}>
              <thead className="sticky top-0 z-10 bg-muted/60 border-b border-border text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const colMeta = (header.column.columnDef.meta as any) || {};
                      return (
                        <th
                          key={header.id}
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "px-4 py-3.5 select-none",
                            header.column.getCanSort() && "cursor-pointer hover:text-foreground",
                            colMeta.className
                          )}
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{flexRender(header.column.columnDef.header, header.getContext())}</span>
                            {header.column.getCanSort() && (
                              <span className="text-xs">
                                {header.column.getIsSorted() === "asc" ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-brand" />
                                ) : header.column.getIsSorted() === "desc" ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-brand" />
                                ) : (
                                  <ArrowUpDown className="w-3 h-3 text-muted-foreground/60" />
                                )}
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="px-4 py-8 text-center text-muted-foreground">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  <>
                    <tr style={{ height: `${rowVirtualizer.getVirtualItems()[0]?.start || 0}px` }}>
                      <td colSpan={columns.length} />
                    </tr>
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                      const row = rows[virtualRow.index];
                      return (
                        <tr
                          key={row.id}
                          onClick={() => onView && onView(row.original)}
                          className={cn(
                            "hover:bg-muted/50 transition-colors border-b border-border/60",
                            onView && "cursor-pointer"
                          )}
                        >
                          {row.getVisibleCells().map((cell) => {
                            const colMeta = (cell.column.columnDef.meta as any) || {};
                            return (
                              <td
                                key={cell.id}
                                className={cn("px-4 py-3 text-foreground align-middle", colMeta.className)}
                              >
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                    <tr
                      style={{
                        height: `${
                          rowVirtualizer.getTotalSize() -
                          (rowVirtualizer.getVirtualItems()[rowVirtualizer.getVirtualItems().length - 1]?.end || 0)
                        }px`,
                      }}
                    >
                      <td colSpan={columns.length} />
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className={cn("w-full text-left border-collapse text-sm", tableClassName || "min-w-[900px]")}>
              <thead className="bg-muted/60 border-b border-border text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const colMeta = (header.column.columnDef.meta as any) || {};
                      return (
                        <th
                          key={header.id}
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "px-4 py-3.5 select-none",
                            header.column.getCanSort() && "cursor-pointer hover:text-foreground",
                            colMeta.className
                          )}
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{flexRender(header.column.columnDef.header, header.getContext())}</span>
                            {header.column.getCanSort() && (
                              <span className="text-xs">
                                {header.column.getIsSorted() === "asc" ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-brand" />
                                ) : header.column.getIsSorted() === "desc" ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-brand" />
                                ) : (
                                  <ArrowUpDown className="w-3 h-3 text-muted-foreground/60" />
                                )}
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-border">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="px-4 py-8 text-center text-muted-foreground">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => onView && onView(row.original)}
                      className={cn(
                        "hover:bg-muted/50 transition-colors",
                        onView && "cursor-pointer"
                      )}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const colMeta = (cell.column.columnDef.meta as any) || {};
                        return (
                          <td
                            key={cell.id}
                            className={cn("px-4 py-3.5 text-foreground align-middle", colMeta.className)}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      {!enableVirtualization && table.getPageCount() > 1 && (
        <div className="flex items-center justify-between pt-2 px-1">
          <p className="text-xs text-muted-foreground">
            Page{" "}
            <strong className="text-foreground">
              {table.getState().pagination.pageIndex + 1}
            </strong>{" "}
            of <strong className="text-foreground">{table.getPageCount()}</strong>
          </p>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Previous page"
              className="min-h-[44px] min-w-[44px] p-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Next page"
              className="min-h-[44px] min-w-[44px] p-0"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
