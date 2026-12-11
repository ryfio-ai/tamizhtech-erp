"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Loader2, Play } from "lucide-react";
import { PERSON_SOURCES, PERSON_TYPES } from "@/lib/people/config";

const TARGET_FIELDS = [
  "name",
  "mobile",
  "whatsapp",
  "email",
  "city",
  "district",
  "state",
  "institution",
  "degree",
  "department",
  "graduationYear",
  "company",
  "designation",
  "skills",
  "referredBy",
  "consentObtained",
  "notes",
] as const;

export default function PeopleImportPage() {
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [defaultSource, setDefaultSource] = useState("IMPORT");
  const [defaultType, setDefaultType] = useState("STUDENT");
  const [onDuplicate, setOnDuplicate] = useState<"SKIP" | "MERGE_ROLES">("SKIP");
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<any>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
        defval: "",
      });

      if (rows.length === 0) {
        toast.error("The uploaded sheet has no data rows.");
        return;
      }

      const detectedHeaders = Object.keys(rows[0]);
      setHeaders(detectedHeaders);
      setRawRows(rows);
      setReport(null);

      // Auto-map common Google Form / Excel column names
      const autoMap: Record<string, string> = {};
      for (const target of TARGET_FIELDS) {
        const match = detectedHeaders.find((h) => {
          const norm = h.toLowerCase().replace(/[^a-z0-9]/g, "");
          const tNorm = target.toLowerCase();
          return (
            norm === tNorm ||
            (tNorm === "mobile" && (norm.includes("phone") || norm.includes("mobile"))) ||
            (tNorm === "institution" && (norm.includes("college") || norm.includes("school"))) ||
            (tNorm === "name" && norm.includes("fullname"))
          );
        });
        if (match) autoMap[target] = match;
      }
      setMapping(autoMap);
      toast.success(`Loaded ${rows.length} row(s) from ${file.name}`);
    } catch {
      toast.error("Failed to parse Excel/CSV file");
    }
  };

  const buildMappedRows = () =>
    rawRows.map((row) => {
      const out: Record<string, any> = {};
      for (const target of TARGET_FIELDS) {
        const col = mapping[target];
        if (col && row[col] !== undefined) {
          out[target] =
            target === "consentObtained"
              ? ["true", "yes", "1", "y"].includes(String(row[col]).toLowerCase().trim())
              : row[col];
        }
      }
      return out;
    });

  const runImport = async (dryRun: boolean) => {
    if (rawRows.length === 0) return;
    setRunning(true);
    try {
      const res = await fetch("/api/v2/people/profiles/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: buildMappedRows(),
          defaultSource,
          defaultTypes: [defaultType],
          dryRun,
          onDuplicate,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Import failed");
        return;
      }
      setReport(json.report);
      toast.success(
        dryRun
          ? "Preview validation completed"
          : `Import done: ${json.report.createdCount} created, ${json.report.mergedCount} merged`
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk Import (Excel / CSV / Google Forms)"
        description="Download the template, map columns, preview validation & duplicate checks, then import cleanly."
        secondaryAction={
          <a href="/api/v2/people/profiles/import">
            <Button variant="outline" size="sm">
              <Download className="w-4 h-4 mr-1.5" /> Download CSV Template
            </Button>
          </a>
        }
      />

      <div className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <Label>1. Upload Excel / CSV File</Label>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="mt-1.5 block w-full text-xs"
            />
          </div>
          <div>
            <Label>Default Source</Label>
            <select
              value={defaultSource}
              onChange={(e) => setDefaultSource(e.target.value)}
              className="mt-1 w-full h-10 rounded-md border border-slate-200 px-3 text-sm"
            >
              {PERSON_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Default Person Type</Label>
            <select
              value={defaultType}
              onChange={(e) => setDefaultType(e.target.value)}
              className="mt-1 w-full h-10 rounded-md border border-slate-200 px-3 text-sm"
            >
              {PERSON_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>On Duplicate Mobile/Email</Label>
            <select
              value={onDuplicate}
              onChange={(e) => setOnDuplicate(e.target.value as any)}
              className="mt-1 w-full h-10 rounded-md border border-slate-200 px-3 text-sm"
            >
              <option value="SKIP">Skip Duplicate</option>
              <option value="MERGE_ROLES">Add Role to Existing Person</option>
            </select>
          </div>
        </div>

        {headers.length > 0 && (
          <div className="pt-4 border-t space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <FileSpreadsheet className="w-4 h-4" />
              <span>2. Column Mapping ({rawRows.length} rows detected)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {TARGET_FIELDS.map((field) => (
                <div key={field}>
                  <Label className="text-xs">{field}</Label>
                  <select
                    value={mapping[field] || ""}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full h-9 rounded-md border border-slate-200 px-2 text-xs"
                  >
                    <option value="">-- Ignore --</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={running}
                onClick={() => runImport(true)}
              >
                {running && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Preview &amp; Validate
              </Button>
              <Button
                type="button"
                disabled={running}
                onClick={() => runImport(false)}
              >
                <Play className="w-4 h-4 mr-1.5" /> Commit Import
              </Button>
            </div>
          </div>
        )}
      </div>

      {report && (
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap gap-3 text-sm">
            <Badge variant="outline">Total: {report.totalRows}</Badge>
            <Badge className="bg-emerald-100 text-emerald-800">
              Created: {report.createdCount}
            </Badge>
            <Badge className="bg-blue-100 text-blue-800">
              Valid Preview: {report.validCount}
            </Badge>
            <Badge className="bg-purple-100 text-purple-800">
              Merged Roles: {report.mergedCount}
            </Badge>
            <Badge className="bg-amber-100 text-amber-800">
              Skipped Duplicates: {report.skippedDuplicatesCount}
            </Badge>
            <Badge className="bg-red-100 text-red-800">
              Errors: {report.errorCount}
            </Badge>
          </div>

          <div className="max-h-96 overflow-y-auto border rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-2 text-left">Row</th>
                  <th className="p-2 text-left">Name</th>
                  <th className="p-2 text-left">Mobile</th>
                  <th className="p-2 text-left">Status</th>
                  <th className="p-2 text-left">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.rows.map((r: any) => (
                  <tr key={r.rowIndex}>
                    <td className="p-2">{r.rowIndex}</td>
                    <td className="p-2">{r.name}</td>
                    <td className="p-2">{r.mobile}</td>
                    <td className="p-2 font-semibold">{r.status}</td>
                    <td className="p-2 text-slate-600">
                      {r.personNo ? `${r.personNo} ` : ""}
                      {r.message || ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
