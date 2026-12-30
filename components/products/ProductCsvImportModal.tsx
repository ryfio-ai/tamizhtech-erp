"use client";

import React, { useMemo, useState } from "react";
import Papa from "papaparse";
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Download } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveDrawer } from "@/components/shared/ResponsiveDrawer";
import { Button } from "@/components/ui/button";

interface ExistingProductSummary {
  id: string;
  sku?: string;
  name: string;
  type: string;
}

interface ParsedCsvRow {
  rowNum: number;
  sku: string;
  name: string;
  category: string;
  type: string;
  pricingMode: string;
  basePrice: string;
  taxRate: string;
  initialStock: string;
  minStock: string;
  preferredSupplier: string;
  description: string;
  status: "NEW" | "EXISTING_SKIP" | "INVALID";
  reason?: string;
}

interface ProductCsvImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingProducts: ExistingProductSummary[];
  onImported: () => void;
}

const SAMPLE_CSV = [
  "name,sku,category,type,pricingMode,basePrice,taxRate,initialStock,minStock,preferredSupplier,description",
  "NEMA 17 Stepper Motor,,Motors,COMPONENT,FIXED,850,18,20,5,,High torque 42mm stepper motor",
  "Aluminium Extrusion 20x20,,Mechanical,RAW_MATERIAL,FIXED,420,18,15,5,,1m 2020 V-Slot profile",
].join("\n");

export function ProductCsvImportModal({
  open,
  onOpenChange,
  existingProducts,
  onImported,
}: ProductCsvImportModalProps) {
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    alreadyImported?: boolean;
    createdCount: number;
    skippedCount: number;
    errorCount: number;
  } | null>(null);

  const existingSkuSet = useMemo(
    () =>
      new Set(
        existingProducts
          .map((p) => p.sku?.trim().toUpperCase())
          .filter(Boolean) as string[]
      ),
    [existingProducts]
  );

  const existingNameTypeSet = useMemo(
    () =>
      new Set(
        existingProducts.map(
          (p) => `${p.name.trim().toLowerCase()}__${p.type.trim().toUpperCase()}`
        )
      ),
    [existingProducts]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setImportSummary(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsed: ParsedCsvRow[] = (results.data as Record<string, any>[]).map((raw, idx) => {
          const name = String(raw.name || raw.Name || raw.PRODUCT || "").trim();
          const sku = String(raw.sku || raw.SKU || "").trim();
          const type = String(raw.type || raw.Type || "COMPONENT").trim().toUpperCase() || "COMPONENT";
          const isDupSku = Boolean(sku && existingSkuSet.has(sku.toUpperCase()));
          const isDupName = existingNameTypeSet.has(`${name.toLowerCase()}__${type}`);

          let status: ParsedCsvRow["status"] = "NEW";
          let reason: string | undefined;

          if (name.length < 2) {
            status = "INVALID";
            reason = "Name missing (<2 chars)";
          } else if (isDupSku || isDupName) {
            status = "EXISTING_SKIP";
            reason = "Matches existing product — stock will NOT be doubled";
          }

          return {
            rowNum: idx + 1,
            sku,
            name,
            category: String(raw.category || raw.Category || "General").trim() || "General",
            type,
            pricingMode: String(raw.pricingMode || raw.PricingMode || "FIXED").trim().toUpperCase(),
            basePrice: String(raw.basePrice ?? raw.Price ?? "").trim(),
            taxRate: String(raw.taxRate ?? raw.TaxRate ?? "18").trim(),
            initialStock: String(raw.initialStock ?? raw.Stock ?? raw.stockQuantity ?? "0").trim(),
            minStock: String(raw.minStock ?? raw.MinStock ?? "5").trim(),
            preferredSupplier: String(raw.preferredSupplier || raw.PreferredSupplier || "").trim(),
            description: String(raw.description || raw.Description || "").trim(),
            status,
            reason,
          };
        });
        setRows(parsed);
      },
      error: (err) => {
        toast.error(`CSV parse error: ${err.message}`);
      },
    });
  };

  const downloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "inventory-import-template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (rows.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: rows.map((r) => ({
            sku: r.sku || undefined,
            name: r.name,
            category: r.category,
            type: r.type,
            pricingMode: r.pricingMode,
            basePrice: r.basePrice === "" ? null : Number(r.basePrice),
            taxRate: Number(r.taxRate) || 18,
            initialStock: Number(r.initialStock) || 0,
            minStock: Number(r.minStock) || 5,
            preferredSupplier: r.preferredSupplier || undefined,
            description: r.description || undefined,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Import failed");
        return;
      }

      setImportSummary({
        alreadyImported: Boolean(json.alreadyImported),
        createdCount: json.data?.createdCount ?? 0,
        skippedCount: json.data?.skippedCount ?? 0,
        errorCount: json.data?.errorCount ?? 0,
      });

      if (json.alreadyImported) {
        toast.info("Duplicate CSV batch detected — existing stock left untouched.");
      } else {
        toast.success(
          `Imported ${json.data?.createdCount ?? 0} new items (${json.data?.skippedCount ?? 0} skipped).`
        );
        onImported();
      }
    } catch {
      toast.error("Network error during CSV import");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveDrawer
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          setRows([]);
          setFileName("");
          setImportSummary(null);
        }
        onOpenChange(v);
      }}
      title="Import Inventory via CSV"
      description="Preview items before saving. Re-importing an identical batch or existing SKU/name safely skips stock changes."
      className="md:max-w-3xl"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto min-h-[44px]"
          >
            Close
          </Button>
          <Button
            type="button"
            onClick={handleImport}
            disabled={rows.length === 0 || submitting}
            className="w-full sm:w-auto min-h-[44px]"
          >
            {submitting ? "Importing..." : `Confirm Import (${rows.length} rows)`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 rounded-xl border border-dashed border-border bg-muted/40">
          <div className="flex items-center gap-3 min-w-0">
            <FileSpreadsheet className="w-6 h-6 text-brand shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">
                {fileName || "Select a .csv file to preview"}
              </p>
              <p className="text-xs text-muted-foreground">
                Columns: name, sku, category, type, pricingMode, basePrice, taxRate, initialStock, minStock
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={downloadTemplate}
              className="min-h-[44px]"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Template
            </Button>
            <label className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-lg bg-brand text-white text-xs font-semibold cursor-pointer hover:bg-brand-dark transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>Choose CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {importSummary && (
          <div className="p-3.5 rounded-xl border border-border bg-muted/50 text-xs sm:text-sm space-y-1">
            <p className="font-semibold text-foreground">
              {importSummary.alreadyImported
                ? "Idempotency Guard Triggered — Re-import Skipped"
                : "Import Complete"}
            </p>
            <p className="text-muted-foreground">
              Created: <strong>{importSummary.createdCount}</strong> • Skipped existing/duplicate:{" "}
              <strong>{importSummary.skippedCount}</strong> • Errors:{" "}
              <strong>{importSummary.errorCount}</strong>
            </p>
          </div>
        )}

        {rows.length > 0 && (
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[540px]">
                <thead className="bg-muted/70 text-muted-foreground uppercase border-b border-border sticky top-0">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Stock</th>
                    <th className="px-3 py-2">Min</th>
                    <th className="px-3 py-2">Preview Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {rows.map((r) => (
                    <tr key={r.rowNum}>
                      <td className="px-3 py-2 text-muted-foreground">{r.rowNum}</td>
                      <td className="px-3 py-2 font-medium text-foreground">{r.name || "-"}</td>
                      <td className="px-3 py-2 text-muted-foreground">{r.type}</td>
                      <td className="px-3 py-2">{r.initialStock}</td>
                      <td className="px-3 py-2">{r.minStock}</td>
                      <td className="px-3 py-2">
                        {r.status === "NEW" && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> New
                          </span>
                        )}
                        {r.status === "EXISTING_SKIP" && (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> Existing (stock skipped)
                          </span>
                        )}
                        {r.status === "INVALID" && (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> {r.reason}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </ResponsiveDrawer>
  );
}
