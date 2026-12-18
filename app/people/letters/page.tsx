"use client";

import React, { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { LetterWorkflowModal } from "@/components/people/LetterWorkflowModal";
import { toast } from "sonner";
import {
  Download,
  ExternalLink,
  Eye,
  Plus,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import type { LetterDocumentType } from "@/lib/people/letterSettingsService";

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  ISSUED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  APPROVED_SENT: "bg-emerald-100 text-emerald-800 border-emerald-200",
  APPROVED_NOT_SENT: "bg-amber-100 text-amber-800 border-amber-200",
  REVOKED: "bg-red-100 text-red-800 border-red-200",
  SUPERSEDED: "bg-orange-100 text-orange-800 border-orange-200",
};

export default function LettersAndCertificatesPage() {
  const [loading, setLoading] = useState(true);
  const [letters, setLetters] = useState<any[]>([]);
  const [docTypeFilter, setDocTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [modalOpen, setModalOpen] = useState(false);
  const [modalLetterId, setModalLetterId] = useState<string | null>(null);
  const [modalDocType, setModalDocType] =
    useState<LetterDocumentType>("INTERNSHIP_OFFER");

  const [revokeTarget, setRevokeTarget] = useState<{
    id: string;
    letterNo: string;
  } | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [customViewTarget, setCustomViewTarget] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (docTypeFilter !== "ALL") qs.set("documentType", docTypeFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/v2/people/internships/letters?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setLetters(json.letters || []);
    } catch {
      toast.error("Failed to load letters & certificates");
    } finally {
      setLoading(false);
    }
  }, [docTypeFilter, statusFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Letters & Certificates"
        description="Official offers and certificates on TAMIZH TECH PRIVATE LIMITED letterhead — emailed ONLY after manual Super Admin approval"
        actionLabel="Create Document"
        actionIcon={<Plus className="w-4 h-4 mr-1.5" />}
        onAction={() => {
          setModalLetterId(null);
          setModalDocType("INTERNSHIP_OFFER");
          setModalOpen(true);
        }}
      />

      {/* Quick Create Buttons */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["INTERNSHIP_OFFER", "+ New Internship Offer (TTPL/INT)"],
            ["FULL_TIME_OFFER", "+ New Full-Time Offer (TTPL/OFR)"],
            ["INTERNSHIP_CERTIFICATE", "+ New Internship Certificate (TTPL/ICERT)"],
            ["EXPERIENCE_CERTIFICATE", "+ New Experience Certificate (TTPL/EXP)"],
            ["BONAFIDE_LETTER", "+ New Bonafide Letter (TTPL/BON)"],
          ] as Array<[LetterDocumentType, string]>
        ).map(([type, label]) => (
          <Button
            key={type}
            size="sm"
            variant="outline"
            onClick={() => {
              setModalLetterId(null);
              setModalDocType(type);
              setModalOpen(true);
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border rounded-xl p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference no., name, role..."
            className="pl-9"
          />
        </div>
        <select
          value={docTypeFilter}
          onChange={(e) => setDocTypeFilter(e.target.value)}
          className="border rounded-md px-3 py-2 text-sm bg-white"
        >
          <option value="ALL">All Document Types</option>
          <option value="INTERNSHIP_OFFER">Internship Offer</option>
          <option value="FULL_TIME_OFFER">Full-Time Offer</option>
          <option value="INTERNSHIP_CERTIFICATE">Internship Certificate</option>
          <option value="EXPERIENCE_CERTIFICATE">Experience Certificate</option>
          <option value="BONAFIDE_LETTER">Bonafide Letter</option>
          <option value="CUSTOM_LETTER">Custom Letter (TTPL/LTR)</option>
          <option value="CUSTOM_CERTIFICATION">Custom Certification (TTPL/CERT)</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border rounded-md px-3 py-2 text-sm bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="ISSUED">Issued (Custom PDF)</option>
          <option value="APPROVED_SENT">Approved &amp; Sent</option>
          <option value="APPROVED_NOT_SENT">Approved (Not Sent)</option>
          <option value="REVOKED">Revoked</option>
          <option value="SUPERSEDED">Superseded</option>
        </select>
      </div>

      {selectedIds.size > 0 && (
        <div className="bg-slate-100 border rounded-lg px-4 py-2 text-xs text-slate-700 flex items-center justify-between">
          <span>
            {selectedIds.size} document(s) selected — <strong>View-only selection</strong>{" "}
            (bulk email send is disabled; each document must be approved individually).
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelectedIds(new Set())}
          >
            Clear selection
          </Button>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton />
      ) : (
        <div className="bg-white border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b text-left text-slate-600">
                <tr>
                  <th className="p-3 w-8"></th>
                  <th className="p-3">Ref No.</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Recipient</th>
                  <th className="p-3">Status &amp; Acceptance</th>
                  <th className="p-3">Sent To / Sent At</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {letters.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500">
                      No letters or certificates found.
                    </td>
                  </tr>
                )}
                {letters.map((ltr) => (
                  <tr key={ltr.id} className="hover:bg-slate-50/70 align-top">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(ltr.id)}
                        onChange={() => toggleSelect(ltr.id)}
                      />
                    </td>
                    <td className="p-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {ltr.letterNo || (
                        <span className="text-slate-400 font-sans">DRAFT (No Ref)</span>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <Badge variant="outline">{ltr.documentType}</Badge>
                      {ltr.signedByText && (
                        <div className="text-[11px] text-slate-500 mt-1">
                          {ltr.signedByText}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">
                        {ltr.candidateName}
                      </div>
                      {ltr.snapshot?.role && (
                        <div className="text-xs text-slate-500">
                          {ltr.snapshot.role}
                        </div>
                      )}
                    </td>
                    <td className="p-3 space-y-1">
                      <Badge
                        variant="outline"
                        className={STATUS_BADGE[ltr.status] || "bg-slate-100"}
                      >
                        {ltr.status}
                      </Badge>
                      {ltr.documentType === "FULL_TIME_OFFER" &&
                        ltr.status !== "DRAFT" && (
                          <div>
                            <select
                              value={ltr.offerAcceptanceStatus || "OFFER_SENT"}
                              onChange={async (e) => {
                                const res = await fetch(
                                  `/api/v2/people/internships/letters/${ltr.id}`,
                                  {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      offerAcceptanceStatus: e.target.value,
                                    }),
                                  }
                                );
                                if (res.ok) {
                                  toast.success("Offer acceptance updated");
                                  load();
                                }
                              }}
                              className="border rounded px-1.5 py-0.5 text-[11px] bg-white mt-1"
                            >
                              <option value="OFFER_SENT">OFFER_SENT</option>
                              <option value="ACCEPTED">ACCEPTED</option>
                              <option value="DECLINED">DECLINED</option>
                              <option value="LAPSED">LAPSED</option>
                            </select>
                          </div>
                        )}
                      {ltr.revokedReason && (
                        <div className="text-[11px] text-red-700">
                          {ltr.revokedReason}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-xs text-slate-600">
                      {(ltr.sentTo || []).length > 0 ? (
                        <>
                          <div>{ltr.sentTo.join(", ")}</div>
                          <div className="text-[11px] text-slate-400">
                            {ltr.sentAt
                              ? new Date(ltr.sentAt).toLocaleString("en-IN")
                              : ""}
                          </div>
                        </>
                      ) : ltr.lastEmailError ? (
                        <span className="text-red-600">{ltr.lastEmailError}</span>
                      ) : (
                        <span className="text-slate-400">Not emailed</span>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (ltr.customDocument) {
                            setCustomViewTarget(ltr);
                          } else {
                            setModalLetterId(ltr.id);
                            setModalDocType(ltr.documentType);
                            setModalOpen(true);
                          }
                        }}
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" />
                        {ltr.status === "DRAFT" ? "Preview / Approve" : "Open"}
                      </Button>

                      {ltr.status !== "DRAFT" && (
                        <>
                          <a
                            href={`/api/v2/people/internships/letters/${ltr.id}/download`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Button size="sm" variant="outline" title="Download stored PDF">
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                          </a>
                          {(ltr.isCertification || !ltr.customDocument) && ltr.verificationId ? (
                            <a
                              href={`/people-public/verify/letter/${ltr.verificationId}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Button size="sm" variant="ghost" title="Public Verify Page">
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Button>
                            </a>
                          ) : (
                            <a
                              href="/people-public/verify"
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Button size="sm" variant="ghost" title="Public Ref No. Lookup">
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Button>
                            </a>
                          )}
                          {(ltr.status === "APPROVED_SENT" ||
                            ltr.status === "APPROVED_NOT_SENT" ||
                            ltr.status === "ISSUED") && (
                            <>
                              {!ltr.customDocument && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Create Re-issue Draft"
                                  onClick={async () => {
                                    const res = await fetch(
                                      `/api/v2/people/internships/letters/${ltr.id}`,
                                      {
                                        method: "PATCH",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({ action: "REISSUE" }),
                                      }
                                    );
                                    const json = await res.json();
                                    if (json.success && json.draft?.id) {
                                      toast.success("Re-issue draft created");
                                      setModalLetterId(json.draft.id);
                                      setModalDocType(ltr.documentType);
                                      setModalOpen(true);
                                      load();
                                    } else {
                                      toast.error(json.error || "Re-issue failed");
                                    }
                                  }}
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Revoke"
                                className="text-red-600"
                                onClick={() => {
                                  setRevokeTarget({
                                    id: ltr.id,
                                    letterNo: ltr.letterNo,
                                  });
                                  setRevokeReason("");
                                }}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {revokeTarget && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="font-semibold text-red-900">
            Revoke {revokeTarget.letterNo} (reason required)
          </div>
          <div className="flex gap-2">
            <Input
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="Enter revocation reason..."
              className="bg-white"
            />
            <Button
              size="sm"
              variant="destructive"
              disabled={revokeReason.trim().length < 3}
              onClick={async () => {
                const res = await fetch(
                  `/api/v2/people/internships/letters/${revokeTarget.id}/revoke`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ reason: revokeReason }),
                  }
                );
                const json = await res.json();
                if (res.ok && json.success) {
                  toast.success(`Revoked ${revokeTarget.letterNo}`);
                  setRevokeTarget(null);
                  load();
                } else {
                  toast.error(json.error || "Revoke failed");
                }
              }}
            >
              Confirm Revoke
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRevokeTarget(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {customViewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div>
                <div className="font-mono text-sm font-bold text-[#1F2A44]">
                  {customViewTarget.letterNo} · {customViewTarget.documentType}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Issued Date: {customViewTarget.customSnapshot?.issueDateFormatted || customViewTarget.snapshot?.issueDateFormatted} · Signatory: {customViewTarget.signedByText}
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setCustomViewTarget(null)}>
                Close
              </Button>
            </div>
            {customViewTarget.customSnapshot?.to && (
              <div className="text-xs">
                <div className="font-semibold text-slate-500 uppercase">To</div>
                <pre className="whitespace-pre-wrap font-sans text-slate-800 mt-1">
                  {customViewTarget.customSnapshot.to}
                </pre>
              </div>
            )}
            {customViewTarget.customSnapshot?.title && (
              <div className="text-xs">
                <span className="font-semibold text-slate-500 uppercase">Title: </span>
                <span className="font-bold text-slate-900">{customViewTarget.customSnapshot.title}</span>
              </div>
            )}
            {customViewTarget.customSnapshot?.subject && (
              <div className="text-xs">
                <span className="font-semibold text-slate-500 uppercase">Subject: </span>
                <span className="text-slate-900">{customViewTarget.customSnapshot.subject}</span>
              </div>
            )}
            <div className="text-xs border rounded-lg p-3 bg-slate-50">
              <div className="font-semibold text-slate-500 uppercase mb-1">Center Body Snapshot</div>
              <pre className="whitespace-pre-wrap font-sans text-slate-800 leading-relaxed">
                {customViewTarget.customSnapshot?.body || ""}
              </pre>
            </div>
            {customViewTarget.sha256Hash && (
              <div className="text-[11px] font-mono text-slate-500 break-all">
                SHA-256: {customViewTarget.sha256Hash}
              </div>
            )}
            <div className="flex flex-wrap gap-2 justify-end pt-2 border-t">
              <a
                href={`/api/v2/people/internships/letters/${customViewTarget.id}/download`}
                target="_blank"
                rel="noreferrer"
              >
                <Button size="sm" className="bg-[#E87722] hover:bg-[#d66917] text-white">
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  Re-download Stored PDF
                </Button>
              </a>
            </div>
          </div>
        </div>
      )}

      <LetterWorkflowModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialLetterId={modalLetterId}
        initialDocumentType={modalDocType}
        onSuccess={load}
      />
    </div>
  );
}
