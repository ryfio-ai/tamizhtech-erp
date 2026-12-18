"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Search,
  ShieldCheck,
  ShieldX,
  Upload,
} from "lucide-react";

interface VerificationView {
  found: boolean;
  status: "VALID" | "REVOKED" | "SUPERSEDED";
  documentType: string;
  letterNo: string;
  name: string;
  issueDate: string;
  signedBy: string;
  companyName: string;
  cin: string;
  digitallySigned: boolean;
  signerSubject: string | null;
  revokedReason: string | null;
  supersededByLetterNo: string | null;
}

export default function PublicVerifyLookupPage() {
  const [refNo, setRefNo] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [hp, setHp] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState<VerificationView | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [checkingPdf, setCheckingPdf] = useState(false);
  const [pdfResult, setPdfResult] = useState<{
    matched: boolean;
    sha256Hash: string;
    letter?: VerificationView | null;
  } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookingUp(true);
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await fetch("/api/v2/people/public/verify-letter/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refNo: refNo.trim(),
          issueDate: issueDate.trim(),
          website_hp: hp,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.verification) {
        setLookupError(
          json.error ||
            "No matching issued document found for this Ref No. and Issue Date."
        );
      } else {
        setLookupResult(json.verification);
      }
    } catch {
      setLookupError("Unable to reach verification service.");
    } finally {
      setLookingUp(false);
    }
  }

  async function handlePdfCheck(file: File | undefined) {
    if (!file) return;
    setCheckingPdf(true);
    setPdfError(null);
    setPdfResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("website_hp", hp);
      const res = await fetch("/api/v2/people/public/verify-letter/any", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setPdfError(json.error || "Verification failed");
      } else {
        setPdfResult({
          matched: Boolean(json.matched),
          sha256Hash: json.sha256Hash,
          letter: json.letter || null,
        });
      }
    } catch {
      setPdfError("Failed to upload PDF for SHA-256 verification.");
    } finally {
      setCheckingPdf(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
          <div className="bg-[#1F2A44] text-white px-6 py-5 border-b-4 border-[#E87722]">
            <div className="text-xs tracking-wider uppercase text-slate-300">
              TAMIZH TECH PRIVATE LIMITED
            </div>
            <h1 className="text-lg font-bold mt-1 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#E87722]" />
              Official Document Verification
            </h1>
          </div>

          <div className="p-6 space-y-5">
            <form onSubmit={handleLookup} className="space-y-4">
              <input
                type="text"
                name="website_hp"
                value={hp}
                onChange={(e) => setHp(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                className="hidden"
              />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Verify by Reference Number &amp; Issue Date
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter the exact Ref No. (e.g. TTPL/LTR/2026/0001) and Issue Date printed on the letter.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reference Number *
                  </label>
                  <Input
                    required
                    placeholder="TTPL/LTR/2026/0001"
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Issue Date *
                  </label>
                  <Input
                    required
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                  />
                </div>
              </div>
              <Button
                type="submit"
                disabled={lookingUp}
                className="w-full bg-[#1F2A44] hover:bg-[#162036] text-white"
              >
                {lookingUp ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Search className="w-4 h-4 mr-2" />
                )}
                Verify Document
              </Button>
            </form>

            {lookupError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
                <ShieldX className="w-4 h-4 shrink-0" />
                <span>{lookupError}</span>
              </div>
            )}

            {lookupResult && (
              <div className="rounded-xl border bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  {lookupResult.status === "VALID" ? (
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      VALID OFFICIAL DOCUMENT
                    </Badge>
                  ) : lookupResult.status === "REVOKED" ? (
                    <Badge className="bg-red-100 text-red-800 border-red-200">
                      <ShieldX className="w-3.5 h-3.5 mr-1" />
                      REVOKED
                    </Badge>
                  ) : (
                    <Badge className="bg-amber-100 text-amber-800 border-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                      SUPERSEDED
                    </Badge>
                  )}
                  <span className="font-mono text-xs text-slate-600">
                    {lookupResult.letterNo}
                  </span>
                </div>

                {lookupResult.revokedReason && (
                  <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
                    <strong>Revocation Reason:</strong> {lookupResult.revokedReason}
                  </div>
                )}

                <dl className="divide-y text-xs">
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-slate-500">Document Type</dt>
                    <dd className="font-medium text-slate-900">{lookupResult.documentType}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-slate-500">Recipient</dt>
                    <dd className="font-semibold text-slate-900">{lookupResult.name}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-slate-500">Issue Date</dt>
                    <dd className="text-slate-900">{lookupResult.issueDate}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-slate-500">Signed By</dt>
                    <dd className="text-slate-900 text-right">{lookupResult.signedBy}</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </div>

        {/* Check a PDF via SHA-256 hash */}
        <div className="bg-white rounded-2xl border shadow-sm p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1F2A44]">
            <FileCheck2 className="w-4 h-4 text-[#E87722]" />
            <span>Check a PDF (Verify Original File Integrity)</span>
          </div>
          <p className="text-xs text-slate-500">
            Upload the PDF file you received to verify its SHA-256 cryptographic fingerprint matches our issued copy.
          </p>
          <label className="flex items-center justify-center gap-2 border-2 border-dashed rounded-xl p-4 cursor-pointer hover:bg-slate-50 text-xs text-slate-600">
            {checkingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>{checkingPdf ? "Checking SHA-256..." : "Choose PDF file to verify (max 5 MB)"}</span>
            <Input
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => handlePdfCheck(e.target.files?.[0])}
            />
          </label>
          {pdfError && <div className="text-xs text-red-600">{pdfError}</div>}
          {pdfResult && (
            <div
              className={`rounded-lg border p-3 text-xs ${
                pdfResult.matched
                  ? pdfResult.letter?.status === "REVOKED"
                    ? "bg-red-50 border-red-200 text-red-900"
                    : "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              {pdfResult.matched && pdfResult.letter ? (
                <div>
                  <strong>
                    {pdfResult.letter.status === "REVOKED"
                      ? "REVOKED PDF MATCHED:"
                      : "EXACT AUTHENTIC MATCH:"}
                  </strong>{" "}
                  {pdfResult.letter.letterNo} · {pdfResult.letter.name} ({pdfResult.letter.issueDate}) · Signed by {pdfResult.letter.signedBy}
                </div>
              ) : (
                <div>
                  <strong>TAMPER / MISMATCH WARNING:</strong> No issued official letter matches this file&apos;s SHA-256 hash ({pdfResult.sha256Hash.slice(0, 16)}…).
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
