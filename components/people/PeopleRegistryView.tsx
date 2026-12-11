"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PersonFormModal } from "@/components/people/PersonFormModal";
import { toast } from "sonner";
import {
  Archive,
  Download,
  Eye,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { PERSON_SOURCES, PERSON_TYPES } from "@/lib/people/config";

export function PeopleRegistryView() {
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [consentFilter, setConsentFilter] = useState("ALL");
  const [includeArchived, setIncludeArchived] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<any>(null);
  const [archiving, setArchiving] = useState(false);

  const fetchProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (sourceFilter !== "ALL") params.set("source", sourceFilter);
      if (consentFilter !== "ALL") params.set("consentStatus", consentFilter);
      if (includeArchived) params.set("includeArchived", "true");

      const res = await fetch(`/api/v2/people/profiles?${params}`);
      const json = await res.json();
      if (json.success) {
        setProfiles(json.profiles || []);
        setTotal(json.total || 0);
      } else {
        toast.error(json.error || "Failed to load people");
      }
    } catch {
      toast.error("Network error loading people");
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, sourceFilter, consentFilter, includeArchived]);

  useEffect(() => {
    const t = setTimeout(fetchProfiles, 200);
    return () => clearTimeout(t);
  }, [fetchProfiles]);

  const handleBulkArchive = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await fetch("/api/v2/people/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bulkAction: "ARCHIVE", ids: selectedIds }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Bulk archive failed");
        return;
      }
      toast.success(`Archived ${json.modifiedCount} profile(s)`);
      setSelectedIds([]);
      fetchProfiles();
    } catch {
      toast.error("Bulk archive failed");
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const res = await fetch(`/api/v2/people/profiles/${archiveTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Archive failed");
        return;
      }
      toast.success(`Archived ${archiveTarget.personNo}`);
      setArchiveTarget(null);
      fetchProfiles();
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (id: string) => {
    const res = await fetch(`/api/v2/people/profiles/${id}/restore`, {
      method: "POST",
    });
    const json = await res.json();
    if (json.success) {
      toast.success("Profile restored");
      fetchProfiles();
    } else {
      toast.error(json.error || "Failed to restore");
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="People & Learning Registry"
        description={`Unified directory (${total} total) for employees, interns, students, trainers, working professionals, and TRC members.`}
        actionLabel="Add Person"
        onAction={() => setAddOpen(true)}
        secondaryAction={
          <div className="flex items-center gap-2">
            <Link href="/people/import">
              <Button variant="outline" size="sm">
                <Upload className="w-4 h-4 mr-1.5" /> Bulk Import
              </Button>
            </Link>
            <a href="/api/v2/people/profiles?export=xlsx">
              <Button variant="outline" size="sm">
                <Download className="w-4 h-4 mr-1.5" /> Export Excel
              </Button>
            </a>
          </div>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <Input
              className="pl-9"
              placeholder="Search TT-P-0001, name, mobile, email, college..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="ALL">All Types</option>
            {PERSON_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="ALL">All Sources</option>
            {PERSON_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={consentFilter}
            onChange={(e) => setConsentFilter(e.target.value)}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="ALL">All Consent States</option>
            <option value="GRANTED">GRANTED</option>
            <option value="PENDING">PENDING (Limited)</option>
            <option value="WITHDRAWN">WITHDRAWN</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            Show archived (soft-deleted) profiles
          </label>

          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2">
              <span>{selectedIds.length} selected</span>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={handleBulkArchive}
              >
                <Archive className="w-3.5 h-3.5 mr-1" /> Archive Selected
              </Button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton type="table" />
      ) : profiles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No people found matching the current filters.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3 w-8"></th>
                <th className="p-3 text-left">Person ID</th>
                <th className="p-3 text-left">Name &amp; Contact</th>
                <th className="p-3 text-left">Roles / Types</th>
                <th className="p-3 text-left">Institution / Org</th>
                <th className="p-3 text-left">Source</th>
                <th className="p-3 text-left">Consent &amp; Score</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {profiles.map((p) => (
                <tr
                  key={p.id}
                  className={p.softDeletedAt ? "bg-slate-50 opacity-75" : "hover:bg-slate-50"}
                >
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(p.id)}
                      onChange={() => toggleSelect(p.id)}
                    />
                  </td>
                  <td className="p-3 font-mono text-xs font-semibold text-navy">
                    <Link href={`/people/registry/${p.id}`} className="hover:underline">
                      {p.personNo}
                    </Link>
                    {p.isDraft && (
                      <Badge variant="outline" className="ml-1 text-[10px]">
                        DRAFT
                      </Badge>
                    )}
                    {p.isMinor && (
                      <Badge className="ml-1 bg-purple-100 text-purple-800 text-[10px]">
                        MINOR
                      </Badge>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      {p.mobileNormalized} {p.email ? `• ${p.email}` : ""}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {(p.types || []).map((t: string) => (
                        <Badge key={t} variant="secondary" className="text-[10px]">
                          {t}
                        </Badge>
                      ))}
                      {(p.tags || []).map((tag: string) => (
                        <Badge
                          key={tag}
                          className="bg-blue-50 text-blue-700 border-blue-200 text-[10px]"
                          variant="outline"
                        >
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="p-3 text-xs text-slate-700">
                    {p.institution || p.company || p.city || "—"}
                  </td>
                  <td className="p-3">
                    <Badge variant="outline" className="text-[10px]">
                      {p.source}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5 text-xs">
                      {p.consentStatus === "GRANTED" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5" /> Granted
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" />{" "}
                          {p.limitedMode ? "Limited" : p.consentStatus}
                        </span>
                      )}
                      <span className="text-slate-400">•</span>
                      <span>{p.completenessScore ?? 0}%</span>
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link href={`/people/registry/${p.id}`}>
                        <Button size="sm" variant="ghost">
                          <Eye className="w-4 h-4" />
                        </Button>
                      </Link>
                      {p.softDeletedAt ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRestore(p.id)}
                          title="Restore profile"
                        >
                          <RotateCcw className="w-4 h-4 text-emerald-600" />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setArchiveTarget(p)}
                          title="Archive profile"
                        >
                          <Archive className="w-4 h-4 text-slate-500" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PersonFormModal
        open={addOpen}
        onOpenChange={setAddOpen}
        onSaved={fetchProfiles}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(v) => !v && setArchiveTarget(null)}
        title={`Archive ${archiveTarget?.personNo || "profile"}?`}
        description="Soft-deleting hides this profile from active lists while preserving audit history. You can restore it anytime."
        onConfirm={handleConfirmArchive}
        loading={archiving}
      />
    </div>
  );
}
