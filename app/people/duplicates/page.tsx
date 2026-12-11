"use client";

import React, { useEffect, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { toast } from "sonner";
import { GitMerge, X } from "lucide-react";

export default function PeopleDuplicatesPage() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v2/people/duplicates");
      const json = await res.json();
      if (json.success) setItems(json.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleMerge = async (primaryId: string, duplicateId: string, queueId: string) => {
    setBusyId(queueId);
    try {
      const res = await fetch("/api/v2/people/duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MERGE", primaryId, duplicateId }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Merged into ${json.profile?.personNo}`);
        load();
      } else {
        toast.error(json.error || "Merge failed");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (queueId: string) => {
    setBusyId(queueId);
    try {
      const res = await fetch("/api/v2/people/duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DISMISS", queueId }),
      });
      if ((await res.json()).success) {
        toast.success("Dismissed duplicate warning");
        load();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review Potential Duplicates"
        description="Uncertain matches (e.g., same name with different mobile) are queued here for manual review and never auto-merged."
      />

      {loading ? (
        <LoadingSkeleton type="table" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-slate-500">
          No pending potential duplicates to review.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between">
                <Badge variant="outline">{item.matchedOn}</Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId === item.id}
                  onClick={() => handleDismiss(item.id)}
                >
                  <X className="w-4 h-4 mr-1" /> Not a Duplicate
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="rounded-lg border p-3 bg-slate-50">
                  <div className="text-xs font-semibold text-slate-500">
                    New Profile
                  </div>
                  <div className="font-bold">
                    {item.sourcePerson?.personNo} — {item.sourcePerson?.name}
                  </div>
                  <div className="text-xs text-slate-600">
                    {item.sourcePerson?.mobileNormalized} • {item.sourcePerson?.email || "—"}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {item.sourcePerson?.institution || item.sourcePerson?.city || "—"}
                  </div>
                </div>

                <div className="rounded-lg border p-3 bg-slate-50">
                  <div className="text-xs font-semibold text-slate-500">
                    Existing Candidate
                  </div>
                  <div className="font-bold">
                    {item.candidatePerson?.personNo} — {item.candidatePerson?.name}
                  </div>
                  <div className="text-xs text-slate-600">
                    {item.candidatePerson?.mobileNormalized} •{" "}
                    {item.candidatePerson?.email || "—"}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {item.candidatePerson?.institution || item.candidatePerson?.city || "—"}
                  </div>
                </div>
              </div>

              {item.sourcePerson && item.candidatePerson && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busyId === item.id}
                    onClick={() =>
                      handleMerge(
                        item.candidatePerson.id,
                        item.sourcePerson.id,
                        item.id
                      )
                    }
                  >
                    <GitMerge className="w-4 h-4 mr-1.5" /> Keep{" "}
                    {item.candidatePerson.personNo} &amp; Merge
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === item.id}
                    onClick={() =>
                      handleMerge(
                        item.sourcePerson.id,
                        item.candidatePerson.id,
                        item.id
                      )
                    }
                  >
                    <GitMerge className="w-4 h-4 mr-1.5" /> Keep{" "}
                    {item.sourcePerson.personNo} &amp; Merge
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
