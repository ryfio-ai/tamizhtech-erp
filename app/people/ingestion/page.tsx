"use client";

import React, { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
} from "lucide-react";

export default function PeopleIngestionPage() {
  const [loadingHealth, setLoadingHealth] = useState(true);
  const [health, setHealth] = useState<any>(null);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<any>(null);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const res = await fetch("/api/v2/people/ingest/health");
      const json = await res.json();
      if (json.success) setHealth(json.health);
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const runSync = async (dryRun: boolean, backfillAll: boolean) => {
    setRunning(true);
    try {
      const res = await fetch("/api/v2/people/ingest/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun, backfillAll }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Sync failed");
        return;
      }
      setReport(json.report);
      if (dryRun) {
        toast.success(
          `Dry-run ready: ${json.report.peopleToCreate.length} to create, ${json.report.existingMatches.length} matches`
        );
      } else {
        toast.success(`Synced ${json.report.committedCount} submission(s)`);
        loadHealth();
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website Ingestion & Backfill (Careers + Robotics Club)"
        description="Reads existing CAREER and CLUB_REGISTRATION submissions read-only without changing the website or existing emails."
        secondaryAction={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={running}
              onClick={() => runSync(true, true)}
            >
              {running ? (
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
              ) : (
                <Eye className="w-4 h-4 mr-1.5" />
              )}
              Dry-Run Backfill Preview
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={running}
              onClick={() => runSync(false, false)}
            >
              <RefreshCw className="w-4 h-4 mr-1.5" /> Sync New Only
            </Button>
            <Button
              type="button"
              disabled={running}
              onClick={() => runSync(false, true)}
            >
              Commit Backfill All
            </Button>
          </div>
        }
      />

      {loadingHealth ? (
        <LoadingSkeleton type="card" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">Processed Submissions</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {health?.processedCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">Failed Submissions</div>
            <div className="text-2xl font-bold text-red-600 mt-1">
              {health?.failedCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">Last Sync Run</div>
            <div className="text-sm font-semibold text-slate-900 mt-2">
              {health?.lastSyncRunAt
                ? new Date(health.lastSyncRunAt).toLocaleString()
                : "Never"}
            </div>
          </div>
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-500">Last Checkpoint Date</div>
            <div className="text-sm font-semibold text-slate-900 mt-2">
              {health?.lastSyncedCreatedAt
                ? new Date(health.lastSyncedCreatedAt).toLocaleString()
                : "—"}
            </div>
          </div>
        </div>
      )}

      {report && (
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div className="flex items-center gap-2 font-semibold">
              {report.dryRun ? (
                <Badge className="bg-amber-100 text-amber-800">
                  DRY-RUN PREVIEW (No Data Written)
                </Badge>
              ) : (
                <Badge className="bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> COMMITTED
                </Badge>
              )}
              <span>
                Scanned {report.scannedCount} • Already Ingested{" "}
                {report.alreadyProcessedCount} • To Process {report.toProcessCount}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <div className="rounded-lg border p-3">
              <div className="text-slate-500">People to Create</div>
              <div className="text-lg font-bold">{report.peopleToCreate.length}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-slate-500">Existing Matches</div>
              <div className="text-lg font-bold">{report.existingMatches.length}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-slate-500">Review Duplicates</div>
              <div className="text-lg font-bold text-amber-700">
                {report.uncertainDuplicatesForReview.length}
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-slate-500">Unmapped Roles</div>
              <div className="text-lg font-bold text-orange-700">
                {report.unmappedRoles.length}
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-slate-500">Broken Links (Resume/LI)</div>
              <div className="text-lg font-bold text-red-700">
                {(report.brokenResumeLinks?.length || 0) +
                  (report.brokenLinkedinLinks?.length || 0)}
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-slate-500">Minors Flagged</div>
              <div className="text-lg font-bold text-purple-700">
                {report.minorFlags.length}
              </div>
            </div>
          </div>

          {report.peopleToCreate.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-2">
                People to Create ({report.peopleToCreate.length})
              </h3>
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="p-2 text-left">Submission</th>
                      <th className="p-2 text-left">Type</th>
                      <th className="p-2 text-left">Name</th>
                      <th className="p-2 text-left">Mobile / Email</th>
                      <th className="p-2 text-left">Institution</th>
                      <th className="p-2 text-left">Linked Existing ERP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.peopleToCreate.map((row: any) => (
                      <tr key={row.submissionNo}>
                        <td className="p-2 font-mono">{row.submissionNo}</td>
                        <td className="p-2">{row.type}</td>
                        <td className="p-2 font-medium">
                          {row.name}{" "}
                          {row.isMinor && (
                            <Badge className="ml-1 bg-purple-100 text-purple-800 text-[10px]">
                              MINOR
                            </Badge>
                          )}
                        </td>
                        <td className="p-2">
                          {row.mobileNormalized} {row.email ? `• ${row.email}` : ""}
                        </td>
                        <td className="p-2">{row.institution || "—"}</td>
                        <td className="p-2">
                          {[...(row.linkedClients || []), ...(row.linkedTrainingApps || [])]
                            .join(", ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {report.existingMatches.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-2">
                Matched Existing Profiles ({report.existingMatches.length})
              </h3>
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="p-2 text-left">Submission</th>
                      <th className="p-2 text-left">Incoming Name</th>
                      <th className="p-2 text-left">Matched Person</th>
                      <th className="p-2 text-left">Matched By</th>
                      <th className="p-2 text-left">Linked Existing ERP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.existingMatches.map((m: any) => (
                      <tr key={m.submissionNo}>
                        <td className="p-2 font-mono">{m.submissionNo}</td>
                        <td className="p-2">{m.incomingName}</td>
                        <td className="p-2 font-medium">
                          {m.matchedPersonNo} — {m.matchedPersonName}
                        </td>
                        <td className="p-2">{m.matchedBy}</td>
                        <td className="p-2">
                          {[...(m.linkedClients || []), ...(m.linkedTrainingApps || [])]
                            .join(", ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(report.unmappedRoles.length > 0 ||
            report.brokenResumeLinks.length > 0 ||
            (report.brokenLinkedinLinks?.length || 0) > 0 ||
            report.uncertainDuplicatesForReview.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-lg border p-3 bg-orange-50/50">
                <div className="font-semibold flex items-center gap-1 text-orange-900 mb-2">
                  <AlertTriangle className="w-3.5 h-3.5" /> Unmapped Roles
                </div>
                {report.unmappedRoles.map((u: any) => (
                  <div key={u.submissionNo} className="mb-1">
                    <span className="font-mono">{u.submissionNo}</span>: {u.rawRole}
                  </div>
                ))}
                {!report.unmappedRoles.length && <div className="text-slate-400">None</div>}
              </div>

              <div className="rounded-lg border p-3 bg-red-50/50">
                <div className="font-semibold flex items-center gap-1 text-red-900 mb-2">
                  <AlertTriangle className="w-3.5 h-3.5" /> Broken Resume &amp; LinkedIn Links
                </div>
                {report.brokenResumeLinks.map((b: any) => (
                  <div key={`r-${b.submissionNo}`} className="mb-1">
                    <span className="font-mono">{b.submissionNo}</span> (Resume): {b.reason} (
                    {b.resumeUrl})
                  </div>
                ))}
                {(report.brokenLinkedinLinks || []).map((b: any) => (
                  <div key={`l-${b.submissionNo}`} className="mb-1">
                    <span className="font-mono">{b.submissionNo}</span> (LinkedIn): {b.reason} (
                    {b.linkedinUrl})
                  </div>
                ))}
                {!report.brokenResumeLinks.length &&
                  !(report.brokenLinkedinLinks || []).length && (
                  <div className="text-slate-400">None</div>
                )}
              </div>

              <div className="rounded-lg border p-3 bg-amber-50/50">
                <div className="font-semibold flex items-center gap-1 text-amber-900 mb-2">
                  <AlertTriangle className="w-3.5 h-3.5" /> Review Duplicates Queue
                </div>
                {report.uncertainDuplicatesForReview.map((d: any) => (
                  <div key={d.submissionNo} className="mb-1">
                    <span className="font-mono">{d.submissionNo}</span> ({d.incomingName}) vs{" "}
                    {d.candidatePersonNo}
                  </div>
                ))}
                {!report.uncertainDuplicatesForReview.length && (
                  <div className="text-slate-400">None</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {health?.recentLogs?.length > 0 && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold mb-3">Recent Ingestion Logs</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-2 text-left">Submission</th>
                  <th className="p-2 text-left">Type</th>
                  <th className="p-2 text-left">Person</th>
                  <th className="p-2 text-left">Status</th>
                  <th className="p-2 text-left">Synced At</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {health.recentLogs.map((l: any) => (
                  <tr key={l.id}>
                    <td className="p-2 font-mono">{l.submissionNo}</td>
                    <td className="p-2">{l.type}</td>
                    <td className="p-2 font-mono">{l.personNo || "—"}</td>
                    <td className="p-2">{l.status}</td>
                    <td className="p-2">
                      {l.syncedAt ? new Date(l.syncedAt).toLocaleString() : "—"}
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
