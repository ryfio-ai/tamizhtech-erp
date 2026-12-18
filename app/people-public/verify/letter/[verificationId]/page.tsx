"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  ShieldCheck,
  ShieldX,
  Upload,
} from "lucide-react";

interface VerificationView {
  found: boolean;
  status: "VALID" | "REVOKED" | "SUPERSEDED";
  rawStatus: string;
  documentType: string;
  letterNo: string;
  name: string;
  institutionOrDesignation: string;
  role: string;
  period: string;
  issueDate: string;
  signedBy: string;
  companyName: string;
  cin: string;
  digitallySigned: boolean;
  signerSubject: string | null;
  revokedReason: string | null;
  supersededByLetterNo: string | null;
}

export default function VerifyLetterPublicPage() {
  const params = useParams();
  const verificationId = String(params?.verificationId || "");

  const [loading, setLoading] = useState(true);
  const [verification, setVerification] = useState<VerificationView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [hp, setHp] = useState("");
  const [checkingPdf, setCheckingPdf] = useState(false);
  const [pdfResult, setPdfResult] = useState<{
    matched: boolean;
    sha256Hash: string;
    letter?: VerificationView | null;
  } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    if (!verificationId) return;
    setLoading(true);
    fetch(`/api/v2/people/public/verify-letter/${encodeURIComponent(verificationId)}`)
      .then((r) => r.json())
      .then((json) => {
        if (!json.success || !json.verification) {
          setError(json.error || "Letter record not found.");
        } else {
          setVerification(json.verification);
        }
      })
      .catch(() => setError("Unable to reach verification service."))
      .finally(() => setLoading(false));
  }, [verificationId]);

  async function handlePdfCheck(file: File | undefined) {
    if (!file) return;
    setCheckingPdf(true);
    setPdfError(null);
    setPdfResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("website_hp", hp);
      const res = await fetch(
        `/api/v2/people/public/verify-letter/${encodeURIComponent(verificationId || "any")}`,
        { method: "POST", body: fd }
      );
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
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-5">
          <div className="border-b pb-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Official Document Verification
            </div>
            <h1 className="text-xl font-bold text-[#1F2A44] mt-1">
              TAMIZH TECH PRIVATE LIMITED
            </h1>
            <p className="text-xs text-slate-500">
              CIN: U28299TZ2026PTC041878 · www.tamizhtech.in
            </p>
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Checking verification record...
            </div>
          ) : error || !verification ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 flex items-start gap-3">
              <ShieldX className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-red-900">Record Not Found</div>
                <p className="text-xs text-red-700 mt-1">
                  {error || "This verification code does not match any issued official letter."}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {verification.status === "VALID" && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                    <div>
                      <div className="font-bold text-emerald-900">VALID OFFICIAL DOCUMENT</div>
                      <div className="text-xs text-emerald-800">
                        Issued by {verification.companyName} (CIN: {verification.cin})
                      </div>
                    </div>
                  </div>
                  <Badge className="bg-emerald-600 text-white">VALID</Badge>
                </div>
              )}

              {verification.status === "REVOKED" && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldX className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-red-900">REVOKED DOCUMENT</div>
                      <div className="text-xs text-red-800 mt-0.5">
                        Reason: {verification.revokedReason || "Revoked by issuing authority"}
                      </div>
                    </div>
                  </div>
                  <Badge variant="destructive">REVOKED</Badge>
                </div>
              )}

              {verification.status === "SUPERSEDED" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-amber-900">SUPERSEDED DOCUMENT</div>
                      <div className="text-xs text-amber-800 mt-0.5">
                        Replaced by newer reference{" "}
                        <span className="font-mono font-semibold">
                          {verification.supersededByLetterNo || "re-issued version"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Badge className="bg-amber-600 text-white">SUPERSEDED</Badge>
                </div>
              )}

              {/* Strict Non-PII Details */}
              <div className="border rounded-xl overflow-hidden text-sm">
                {[
                  ["Reference No.", verification.letterNo],
                  ["Document Type", verification.documentType],
                  ["Candidate / Employee", verification.name],
                  ["Institution / Department", verification.institutionOrDesignation],
                  ["Role / Designation", verification.role],
                  ["Period / Joining", verification.period],
                  ["Issue Date", verification.issueDate],
                  ["Signed By", verification.signedBy || "Authorized Signatory"],
                  [
                    "Digital Signature",
                    verification.digitallySigned
                      ? `Digitally signed (${verification.signerSubject || "Class 3 DSC"})`
                      : "Not digitally signed (SHA-256 + QR verified)",
                  ],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="grid grid-cols-3 border-b last:border-b-0"
                  >
                    <div className="bg-slate-50 p-3 font-medium text-slate-600 border-r text-xs">
                      {label}
                    </div>
                    <div className="col-span-2 p-3 text-slate-900 font-medium text-xs sm:text-sm">
                      {val}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* SHA-256 PDF File Checker */}
        <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-[#E87722]" />
            <h2 className="font-semibold text-slate-900">Check a PDF File (SHA-256)</h2>
          </div>
          <p className="text-xs text-slate-600">
            Upload the PDF document to verify whether its exact bytes match our
            official cryptographic hash. Any edit to text, dates, or signature will fail.
          </p>

          <input
            type="text"
            name="website_hp"
            tabIndex={-1}
            autoComplete="off"
            value={hp}
            onChange={(e) => setHp(e.target.value)}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="file"
              accept=".pdf,application/pdf"
              disabled={checkingPdf}
              onChange={(e) => handlePdfCheck(e.target.files?.[0])}
              className="max-w-sm"
            />
            {checkingPdf && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Hashing PDF...
              </span>
            )}
          </div>

          {pdfError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {pdfError}
            </div>
          )}

          {pdfResult && (
            <div
              className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                pdfResult.matched
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-red-200 bg-red-50 text-red-900"
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {pdfResult.matched ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    EXACT MATCH — Original unmodified official PDF ({pdfResult.letter?.letterNo})
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-red-600" />
                    NO MATCH — This PDF has been altered or does not match the issued record.
                  </>
                )}
              </div>
              <div className="font-mono text-[11px] break-all opacity-80">
                SHA-256: {pdfResult.sha256Hash}
              </div>
            </div>
          )}
        </div>

        <div className="text-center text-xs text-slate-500">
          <a
            href="/people-public/verify"
            className="text-[#1F2A44] underline hover:text-[#E87722] font-medium"
          >
            Look up any document by Reference Number &amp; Issue Date →
          </a>
        </div>
      </div>
    </div>
  );
}
