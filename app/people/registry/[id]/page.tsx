"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PersonFormModal } from "@/components/people/PersonFormModal";
import { LetterWorkflowModal } from "@/components/people/LetterWorkflowModal";
import { toast } from "sonner";
import {
  ArrowLeft,
  Download,
  Edit,
  FileCheck2,
  FileText,
  History,
  Link2,
  Mail,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function PersonDetailPage() {
  const params = useParams();
  const id = String(params?.id || "");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [msgChannel, setMsgChannel] = useState<"EMAIL" | "SMS" | "WHATSAPP">("EMAIL");
  const [msgTemplate, setMsgTemplate] = useState("COMPLETE_PROFILE");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [msgRecipient, setMsgRecipient] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const [completeLinkUrl, setCompleteLinkUrl] = useState<string | null>(null);
  const [letterModalOpen, setLetterModalOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/v2/people/profiles/${id}`);
      const json = await res.json();
      if (json.success) {
        setData(json);
      } else {
        toast.error(json.error || "Failed to load profile");
      }
    } catch {
      toast.error("Network error loading profile");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleGrantConsent = async () => {
    const res = await fetch(`/api/v2/people/profiles/${id}/consent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "PEOPLE_REGISTRY_AND_LEARNING",
        method: "PAPER",
        guardianConsentGiven: true,
      }),
    });
    const json = await res.json();
    if (json.success) {
      toast.success("Consent recorded");
      loadDetail();
    } else {
      toast.error(json.error || "Failed to record consent");
    }
  };

  const handleWithdrawConsent = async () => {
    const res = await fetch(`/api/v2/people/profiles/${id}/withdraw-consent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Withdrawn by admin/user request" }),
    });
    const json = await res.json();
    if (json.success) {
      toast.success("Consent withdrawn — profile moved to Limited mode");
      loadDetail();
    } else {
      toast.error(json.error || "Failed to withdraw consent");
    }
  };

  const handleGenerateCompleteLink = async () => {
    const res = await fetch(`/api/v2/people/profiles/${id}/complete-link`, {
      method: "POST",
    });
    const json = await res.json();
    if (!json.success) {
      toast.error(json.error || "Failed to generate link");
      return;
    }
    setCompleteLinkUrl(json.url);
    setMsgChannel("EMAIL");
    setMsgTemplate("COMPLETE_PROFILE");
    setMsgRecipient(json.messagePreview?.recipient || "");
    setMsgSubject(json.messagePreview?.subject || "");
    setMsgBody(json.messagePreview?.body || "");
    setMsgOpen(true);
    toast.success("14-day Complete Profile link generated");
  };

  const handlePreviewMessage = async (
    channel = msgChannel,
    templateKey = msgTemplate
  ) => {
    const res = await fetch("/api/v2/people/notifications/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        personId: id,
        channel,
        templateKey,
        completeProfileUrl: completeLinkUrl || undefined,
      }),
    });
    const json = await res.json();
    if (json.success) {
      setMsgRecipient(json.preview.recipient || "");
      setMsgSubject(json.preview.subject || "");
      setMsgBody(json.preview.body || "");
    }
  };

  const handleSendMessage = async () => {
    setSendingMsg(true);
    try {
      const res = await fetch("/api/v2/people/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personId: id,
          channel: msgChannel,
          templateKey: msgTemplate,
          subject: msgSubject,
          body: msgBody,
          recipientOverride: msgRecipient,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to send");
        return;
      }
      if (json.result?.whatsappUrl) {
        window.open(json.result.whatsappUrl, "_blank");
      }
      toast.success(`Notification status: ${json.result?.status}`);
      setMsgOpen(false);
    } finally {
      setSendingMsg(false);
    }
  };

  const handleDpdpErase = async () => {
    setErasing(true);
    try {
      const res = await fetch(`/api/v2/people/profiles/${id}/dpdp-delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "DPDP Right to Erasure" }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Personal data erased per DPDP Act 2023");
        setEraseOpen(false);
        loadDetail();
      } else {
        toast.error(json.error || "Erasure failed");
      }
    } finally {
      setErasing(false);
    }
  };

  if (loading) return <LoadingSkeleton type="card" />;
  if (!data?.profile) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <p className="text-sm text-slate-600">Profile not found.</p>
        <Link href="/people" className="text-sm text-brand underline mt-2 inline-block">
          Back to Registry
        </Link>
      </div>
    );
  }

  const { profile, consents = [], history = [], linkedExisting = {} } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/people">
            <Button variant="outline" size="sm">
              <ArrowLeft className="w-4 h-4 mr-1" /> Back
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">{profile.name}</h1>
              <Badge variant="outline" className="font-mono">
                {profile.personNo}
              </Badge>
              {profile.isMinor && (
                <Badge className="bg-purple-100 text-purple-800">MINOR</Badge>
              )}
              {profile.limitedMode && (
                <Badge className="bg-amber-100 text-amber-800">LIMITED MODE</Badge>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Source: {profile.source}
              {profile.referredBy ? ` • Referred by: ${profile.referredBy}` : ""} • Completeness:{" "}
              {profile.completenessScore}%
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setLetterModalOpen(true)}>
            <FileCheck2 className="w-4 h-4 mr-1.5" /> Create Letter / Certificate
          </Button>
          <Button variant="outline" size="sm" onClick={handleGenerateCompleteLink}>
            <Mail className="w-4 h-4 mr-1.5" /> 14-Day Complete Link
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            <Edit className="w-4 h-4 mr-1.5" /> Edit Profile
          </Button>
          <a href={`/api/v2/people/profiles/${id}/export`}>
            <Button variant="outline" size="sm">
              <Download className="w-4 h-4 mr-1.5" /> DPDP Export JSON
            </Button>
          </a>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setEraseOpen(true)}
          >
            <Trash2 className="w-4 h-4 mr-1.5" /> DPDP Erase
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Core Details */}
          <div className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(profile.types || []).map((t: string) => (
                <Badge key={t} variant="secondary">
                  {t}
                </Badge>
              ))}
              {(profile.tags || []).map((tag: string) => (
                <Badge
                  key={tag}
                  variant="outline"
                  className="bg-blue-50 text-blue-700 border-blue-200"
                >
                  {tag}
                </Badge>
              ))}
            </div>
            {profile.decryptionError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <strong>Encryption key error:</strong> {profile.decryptionError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">Mobile (E.164)</span>
                <span className="font-medium">{profile.mobileNormalized}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Email</span>
                <span className="font-medium">{profile.email || "—"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">City / District / State</span>
                <span>
                  {[profile.city, profile.district, profile.state]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Address</span>
                <span>{profile.address || "—"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Institution / Degree</span>
                <span>
                  {[
                    profile.institution,
                    profile.degree,
                    profile.department,
                    profile.graduationYear ? `(${profile.graduationYear})` : null,
                  ]
                    .filter(Boolean)
                    .join(" • ") || "—"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Work / Designation</span>
                <span>
                  {[profile.company, profile.designation]
                    .filter(Boolean)
                    .join(" — ") || "—"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Aadhaar (Masked) / PAN</span>
                <span className="font-mono text-xs">
                  {profile.aadhaarMasked || "—"} | {profile.pan || "—"}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Bank Details (Super Admin)</span>
                <span className="text-xs">
                  {profile.bankDetails?.bankName
                    ? `${profile.bankDetails.bankName} • ${profile.bankDetails.accountNumber || ""} • ${profile.bankDetails.ifscCode || ""}`
                    : profile.bankDetails?.upiId || "—"}
                </span>
              </div>
            </div>

            {(profile.resumeKey || profile.resumeUrl || profile.idDocumentKey || profile.photoKey) && (
              <div className="pt-3 border-t flex flex-wrap gap-2">
                {profile.resumeKey && (
                  <a
                    href={`/api/v2/people/uploads/${profile.resumeKey}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5" /> Download Resume (Encrypted)
                  </a>
                )}
                {profile.resumeUrl && (
                  <a
                    href={profile.resumeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    External Resume URL
                  </a>
                )}
                {profile.idDocumentKey && (
                  <a
                    href={`/api/v2/people/uploads/${profile.idDocumentKey}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5" /> View ID Document
                  </a>
                )}
              </div>
            )}

            {profile.missingFields?.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                <strong>Missing fields:</strong> {profile.missingFields.join(", ")}
              </div>
            )}
          </div>

          {/* Linked Existing ERP Records (Read-Only) */}
          <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Link2 className="w-4 h-4 text-navy" />
              <span>Linked Existing ERP Records (Read-Only)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border p-3">
                <div className="font-semibold text-slate-700 mb-1">
                  HR Employees ({linkedExisting.employees?.length || 0})
                </div>
                {(linkedExisting.employees || []).map((e: any) => (
                  <div key={e.id} className="text-slate-600">
                    {e.employeeId} — {e.firstName} {e.lastName} ({e.designation})
                  </div>
                ))}
                {!linkedExisting.employees?.length && <div className="text-slate-400">None</div>}
              </div>
              <div className="rounded-lg border p-3">
                <div className="font-semibold text-slate-700 mb-1">
                  Training Applications ({linkedExisting.applications?.length || 0})
                </div>
                {(linkedExisting.applications || []).map((a: any) => (
                  <div key={a.id} className="text-slate-600">
                    {a.appNo} — {a.course} ({a.status})
                  </div>
                ))}
                {!linkedExisting.applications?.length && <div className="text-slate-400">None</div>}
              </div>
              <div className="rounded-lg border p-3">
                <div className="font-semibold text-slate-700 mb-1">
                  CRM Clients ({linkedExisting.clients?.length || 0})
                </div>
                {(linkedExisting.clients || []).map((c: any) => (
                  <div key={c.id} className="text-slate-600">
                    <Link href={`/clients/${c.id}`} className="underline">
                      {c.clientCode}
                    </Link>{" "}
                    — {c.name} ({c.status})
                  </div>
                ))}
                {!linkedExisting.clients?.length && <div className="text-slate-400">None</div>}
              </div>
              <div className="rounded-lg border p-3">
                <div className="font-semibold text-slate-700 mb-1">
                  Website Submissions ({linkedExisting.submissions?.length || 0})
                </div>
                {(linkedExisting.submissions || []).map((s: any) => (
                  <div key={s.id} className="text-slate-600">
                    {s.submissionNo} — {s.type} ({s.status})
                  </div>
                ))}
                {!linkedExisting.submissions?.length && <div className="text-slate-400">None</div>}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {/* DPDP Consent Box */}
          <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">DPDP Act 2023 Consent</span>
              {profile.consentStatus === "GRANTED" ? (
                <Badge className="bg-emerald-100 text-emerald-800">
                  <ShieldCheck className="w-3.5 h-3.5 mr-1" /> GRANTED
                </Badge>
              ) : (
                <Badge className="bg-amber-100 text-amber-800">
                  <ShieldAlert className="w-3.5 h-3.5 mr-1" /> {profile.consentStatus}
                </Badge>
              )}
            </div>

            <div className="flex gap-2">
              {profile.consentStatus !== "GRANTED" ? (
                <Button size="sm" onClick={handleGrantConsent} className="w-full">
                  Mark Consent Obtained
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleWithdrawConsent}
                  className="w-full"
                >
                  Withdraw Consent
                </Button>
              )}
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pt-2 border-t text-xs">
              {consents.map((c: any) => (
                <div key={c.id} className="rounded bg-slate-50 p-2">
                  <div className="font-medium">
                    {c.method} • {c.policyVersion}
                  </div>
                  <div className="text-slate-500">
                    {c.purpose} • {new Date(c.grantedAt).toLocaleString()}
                  </div>
                  {c.withdrawnAt && (
                    <div className="text-red-600">
                      Withdrawn: {new Date(c.withdrawnAt).toLocaleString()}
                    </div>
                  )}
                </div>
              ))}
              {consents.length === 0 && (
                <p className="text-slate-400">No consent records yet.</p>
              )}
            </div>
          </div>

          {/* Change History */}
          <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <History className="w-4 h-4" /> Change History
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
              {history.map((h: any) => (
                <div key={h.id} className="border-l-2 border-slate-200 pl-2.5 py-1">
                  <div className="font-medium text-slate-800">
                    {h.action} by {h.actorName || "System"}
                  </div>
                  <div className="text-slate-400">
                    {new Date(h.createdAt).toLocaleString()}
                  </div>
                  {(h.changes || []).map((ch: any, idx: number) => (
                    <div key={idx} className="text-slate-600 mt-0.5">
                      <span className="font-mono">{ch.field}</span>:{" "}
                      {String(ch.oldValue ?? "—")} → {String(ch.newValue ?? "—")}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <PersonFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        initialData={profile}
        onSaved={loadDetail}
      />

      <ConfirmDialog
        open={eraseOpen}
        onOpenChange={setEraseOpen}
        title="DPDP Erase Personal Data?"
        description="This permanently redacts PII (name, phone, email, address, Aadhaar, PAN, bank details, files) while keeping anonymized sequence and audit logs."
        onConfirm={handleDpdpErase}
        loading={erasing}
      />

      <Dialog open={msgOpen} onOpenChange={setMsgOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Preview &amp; Send Message</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {completeLinkUrl && (
              <div className="rounded bg-slate-50 border p-2 text-xs break-all">
                <strong>14-day link:</strong> {completeLinkUrl}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Channel</Label>
                <select
                  value={msgChannel}
                  onChange={(e) => {
                    const ch = e.target.value as any;
                    setMsgChannel(ch);
                    handlePreviewMessage(ch, msgTemplate);
                  }}
                  className="w-full h-9 rounded-md border px-2 text-xs"
                >
                  <option value="EMAIL">Email</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="SMS">SMS</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Template</Label>
                <select
                  value={msgTemplate}
                  onChange={(e) => {
                    setMsgTemplate(e.target.value);
                    handlePreviewMessage(msgChannel, e.target.value);
                  }}
                  className="w-full h-9 rounded-md border px-2 text-xs"
                >
                  <option value="COMPLETE_PROFILE">Complete Your Profile</option>
                  <option value="INTERN_SHORTLISTED">Intern Shortlisted</option>
                  <option value="INTERN_INTERVIEW">Intern Interview</option>
                  <option value="INTERN_SELECTED">Intern Selected</option>
                  <option value="CLUB_APPROVED">Club Approved</option>
                  <option value="CUSTOM">Custom</option>
                </select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Recipient</Label>
              <Input
                value={msgRecipient}
                onChange={(e) => setMsgRecipient(e.target.value)}
              />
            </div>
            {msgChannel === "EMAIL" && (
              <div>
                <Label className="text-xs">Subject</Label>
                <Input
                  value={msgSubject}
                  onChange={(e) => setMsgSubject(e.target.value)}
                />
              </div>
            )}
            <div>
              <Label className="text-xs">Message Body (Editable)</Label>
              <textarea
                rows={5}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                className="w-full rounded-md border p-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setMsgOpen(false)}>
                Close
              </Button>
              <Button size="sm" disabled={sendingMsg} onClick={handleSendMessage}>
                <Send className="w-3.5 h-3.5 mr-1.5" /> Send Message
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <LetterWorkflowModal
        open={letterModalOpen}
        onOpenChange={setLetterModalOpen}
        personId={id}
      />
    </div>
  );
}
