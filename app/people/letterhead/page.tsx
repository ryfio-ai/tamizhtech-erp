"use client";

import React, { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Loader2,
  Lock,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import type { LetterDocumentType } from "@/lib/people/letterSettingsService";

const DOC_TYPES: Array<{ key: LetterDocumentType; label: string }> = [
  { key: "INTERNSHIP_OFFER", label: "Internship Offer" },
  { key: "FULL_TIME_OFFER", label: "Full-Time Offer" },
  { key: "INTERNSHIP_CERTIFICATE", label: "Internship Certificate" },
  { key: "EXPERIENCE_CERTIFICATE", label: "Experience Certificate" },
  { key: "BONAFIDE_LETTER", label: "Bonafide Letter" },
];

export default function LetterheadSettingsPage() {
  const [activeTab, setActiveTab] = useState<"settings" | "custom">("settings");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [activeDocType, setActiveDocType] =
    useState<LetterDocumentType>("INTERNSHIP_OFFER");
  const [previewSignatory, setPreviewSignatory] = useState<string>("A");

  const [customForm, setCustomForm] = useState({
    issueDate: new Date().toISOString().slice(0, 10),
    refNo: "",
    signatoryChoice: "A",
    recipientBlock: "",
    title: "TO WHOMSOEVER IT MAY CONCERN",
    subject: "",
    salutation: "Dear Sir/Madam,",
    bodyContent:
      "This is to certify/inform that ...\n\nPlease feel free to contact our office for any further clarification.",
    closingLine: "Yours sincerely,",
    includeQr: false,
  });
  const [customPreviewUrl, setCustomPreviewUrl] = useState<string | null>(null);
  const [loadingCustomPreview, setLoadingCustomPreview] = useState(false);
  const [downloadingCustomPdf, setDownloadingCustomPdf] = useState(false);

  const [form, setForm] = useState<any>({
    companyNameHeader: "TAMIZH TECH PRIVATE LIMITED",
    companyNameBody: "Tamizh Tech Private Limited",
    cin: "U28299TZ2026PTC041878",
    registeredOfficeAddress:
      "DNo 14/34, Kalarpatti, Idappadi, Salem, Tamil Nadu 637101, India",
    communicationAddress:
      "Unit 1 - Sri Vari Garden, 18, 3rd Cross, Kurumbapalayam, Coimbatore, Tamil Nadu 641107",
    website: "www.tamizhtech.in",
    email: "tamizhtechpvtltd@gmail.com",
    phone: "+91 81480 45030",
    verifyBaseUrl: "https://tamizhtech-erp.vercel.app",
    prefixesByType: {},
    signatories: [],
    defaultSignatoryByType: {},
    emailSettings: {},
    emailTemplates: {},
    hasLogo: false,
    templates: {},
  });

  const refreshPreview = useCallback(
    async (draftForm: any, docType: LetterDocumentType, sigChoice: string) => {
      setLoadingPreview(true);
      try {
        const res = await fetch(
          "/api/v2/people/internships/letter-settings/preview",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...draftForm,
              documentType: docType,
              signatoryChoice: sigChoice,
            }),
          }
        );
        if (!res.ok) throw new Error("Preview failed");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      } catch {
        toast.error("Failed to generate A4 PDF preview");
      } finally {
        setLoadingPreview(false);
      }
    },
    []
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v2/people/internships/letter-settings");
      const json = await res.json();
      if (json.success && json.settings) {
        setForm(json.settings);
        await refreshPreview(json.settings, "INTERNSHIP_OFFER", "A");
      }
    } catch {
      toast.error("Failed to load letterhead settings");
    } finally {
      setLoading(false);
    }
  }, [refreshPreview]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.registeredOfficeAddress?.trim()) {
      toast.error(
        "Registered Office Address is required (Companies Act 2013 sec 12(3)(c))."
      );
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v2/people/internships/letter-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save settings");
      }
      setForm(json.settings);
      toast.success("Letterhead, Signatory & Email settings saved");
      await refreshPreview(json.settings, activeDocType, previewSignatory);
    } catch (err: any) {
      toast.error(err?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadAsset(
    kind: "LOGO" | "SIGNATURE",
    signatoryId?: string,
    file?: File
  ) {
    if (!file) return;
    setUploadingAsset(`${kind}_${signatoryId || "LOGO"}`);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      if (signatoryId) fd.append("signatoryId", signatoryId);
      fd.append("file", file);
      const res = await fetch(
        "/api/v2/people/internships/letter-settings/assets",
        { method: "POST", body: fd }
      );
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Upload failed");
      setForm(json.settings);
      toast.success(
        kind === "SIGNATURE"
          ? `Signatory ${signatoryId} transparent PNG encrypted & saved server-side`
          : "Corporate logo uploaded"
      );
      await refreshPreview(json.settings, activeDocType, previewSignatory);
    } catch (err: any) {
      toast.error(err?.message || "Upload failed");
    } finally {
      setUploadingAsset(null);
    }
  }

  const refreshCustomPreview = useCallback(async (draft: typeof customForm) => {
    if (!draft.bodyContent.trim()) {
      toast.error("Please enter the center body content first.");
      return;
    }
    setLoadingCustomPreview(true);
    try {
      const res = await fetch(
        "/api/v2/people/internships/letter-settings/custom-pdf",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...draft, mode: "preview" }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Preview failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setCustomPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate custom preview");
    } finally {
      setLoadingCustomPreview(false);
    }
  }, []);

  const handleDownloadCustomPdf = async () => {
    if (!customForm.bodyContent.trim()) {
      toast.error("Center body content is required.");
      return;
    }
    setDownloadingCustomPdf(true);
    try {
      const res = await fetch(
        "/api/v2/people/internships/letter-settings/custom-pdf",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...customForm, mode: "download" }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "PDF generation failed");
      }
      const disposition = res.headers.get("Content-Disposition") || "";
      const nameMatch = /filename="?([^";\n]+)"?/i.exec(disposition);
      const filename = nameMatch?.[1] || `TamizhTech_Letterhead_${customForm.issueDate}.pdf`;
      const letterNo = res.headers.get("X-Letter-No");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(
        letterNo
          ? `Downloaded ${filename} — Tracked as ${letterNo} in Letters & Certificates`
          : `Downloaded ${filename}`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to download PDF");
    } finally {
      setDownloadingCustomPdf(false);
    }
  };

  const tpl = form.templates?.[activeDocType] || {};
  const emailTpl = form.emailTemplates?.[activeDocType] || {};

  if (loading) return <LoadingSkeleton />;

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Letterhead, Signatory & Email Settings"
        description="Configure legal entity identity, two signatories with encrypted signature storage, email defaults, or build a custom letterhead PDF"
        actionLabel={
          activeTab === "custom"
            ? downloadingCustomPdf
              ? "Generating..."
              : "Download Custom PDF"
            : loadingPreview
            ? "Rendering..."
            : "Refresh A4 Preview"
        }
        actionIcon={
          activeTab === "custom" ? (
            downloadingCustomPdf ? (
              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-1.5" />
            )
          ) : loadingPreview ? (
            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
          ) : (
            <Eye className="w-4 h-4 mr-1.5" />
          )
        }
        onAction={() =>
          activeTab === "custom"
            ? handleDownloadCustomPdf()
            : refreshPreview(form, activeDocType, previewSignatory)
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={activeTab === "settings" ? "default" : "outline"}
          className={activeTab === "settings" ? "bg-[#1F2A44] text-white" : ""}
          onClick={() => setActiveTab("settings")}
        >
          Letterhead, Signatories &amp; Email Settings
        </Button>
        <Button
          type="button"
          variant={activeTab === "custom" ? "default" : "outline"}
          className={activeTab === "custom" ? "bg-[#E87722] hover:bg-[#d66917] text-white" : ""}
          onClick={() => {
            setActiveTab("custom");
            if (!customPreviewUrl) {
              refreshCustomPreview(customForm);
            }
          }}
        >
          <FileText className="w-4 h-4 mr-1.5" />
          Custom Letterhead PDF (Manual Content)
        </Button>
      </div>

      {activeTab === "custom" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-6 space-y-4">
            <div className="bg-white border rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-semibold text-base text-[#1F2A44]">
                  Custom Letterhead PDF Builder
                </h2>
                <p className="text-xs text-slate-500">
                  Corporate header, registered office footer, and authorized signature blocks remain locked to your official letterhead; enter only the center content below.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">Date *</Label>
                  <Input
                    type="date"
                    value={customForm.issueDate}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, issueDate: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label className="text-xs">Ref No. (Auto-assigned on Download)</Label>
                  <div className="h-10 border rounded-md px-3 flex items-center text-xs font-mono bg-slate-50 text-slate-600">
                    {customForm.includeQr ? "TTPL/CERT/{YYYY}/NNNN" : "TTPL/LTR/{YYYY}/NNNN"}
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Authorized Signatory</Label>
                  <select
                    value={customForm.signatoryChoice}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, signatoryChoice: e.target.value })
                    }
                    className="w-full h-10 border rounded-md px-3 text-sm bg-white"
                  >
                    <option value="A">Signatory A ({form.signatories?.[0]?.name || "Tamizharasan K"})</option>
                    <option value="B">Signatory B ({form.signatories?.[1]?.name || "Sathish Kumar P"})</option>
                    <option value="BOTH">Both Signatories</option>
                    <option value="NONE">No Signature Block</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Title / Heading (Optional)</Label>
                  <Input
                    placeholder="e.g. AUTHORIZATION LETTER"
                    value={customForm.title}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, title: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label className="text-xs">Salutation (Optional)</Label>
                  <Input
                    placeholder="e.g. Dear Sir/Madam,"
                    value={customForm.salutation}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, salutation: e.target.value })
                    }
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Recipient / &quot;To:&quot; Block (Optional)</Label>
                <textarea
                  rows={3}
                  className="w-full border rounded-md p-2.5 text-sm"
                  placeholder={"The Branch Manager,\nState Bank of India,\nCoimbatore"}
                  value={customForm.recipientBlock}
                  onChange={(e) =>
                    setCustomForm({ ...customForm, recipientBlock: e.target.value })
                  }
                />
              </div>

              <div>
                <Label className="text-xs">Subject Line (Optional)</Label>
                <Input
                  placeholder="e.g. Subject: Authorization for ..."
                  value={customForm.subject}
                  onChange={(e) =>
                    setCustomForm({ ...customForm, subject: e.target.value })
                  }
                />
              </div>

              <div>
                <Label className="text-xs">
                  Center Body Content *{" "}
                  <span className="text-slate-400 font-normal">
                    (blank line for new paragraph, **text** for bold)
                  </span>
                </Label>
                <textarea
                  rows={10}
                  className="w-full border rounded-md p-3 text-sm font-sans leading-relaxed"
                  placeholder="Enter your letter content here..."
                  value={customForm.bodyContent}
                  onChange={(e) =>
                    setCustomForm({ ...customForm, bodyContent: e.target.value })
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <Label className="text-xs">Closing Line</Label>
                  <Input
                    value={customForm.closingLine}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, closingLine: e.target.value })
                    }
                  />
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-700 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customForm.includeQr}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, includeQr: e.target.checked })
                    }
                    className="mt-0.5"
                  />
                  <span>
                    Certification — Include Verification QR Code{" "}
                    <span className="text-slate-400">
                      (assigns TTPL/CERT ref; unchecked uses TTPL/LTR without QR &amp; verifies by Ref No.)
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loadingCustomPreview}
                  onClick={() => refreshCustomPreview(customForm)}
                >
                  {loadingCustomPreview ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Eye className="w-4 h-4 mr-1.5" />
                  )}
                  Update Preview
                </Button>
                <Button
                  type="button"
                  disabled={downloadingCustomPdf}
                  className="bg-[#E87722] hover:bg-[#d66917] text-white"
                  onClick={handleDownloadCustomPdf}
                >
                  {downloadingCustomPdf ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 mr-1.5" />
                  )}
                  Download Signed PDF
                </Button>
              </div>
            </div>
          </div>

          <div className="xl:col-span-6">
            <div className="bg-white border rounded-xl p-4 sticky top-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-sm text-[#1F2A44]">
                    Custom Letterhead Live A4 Preview
                  </h2>
                  <p className="text-xs text-slate-500">
                    Draft preview masks signature images; Download Signed PDF embeds real signatures &amp; AES-256 protection
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loadingCustomPreview}
                  onClick={() => refreshCustomPreview(customForm)}
                >
                  Refresh
                </Button>
              </div>
              {customPreviewUrl && (
                <iframe
                  src={customPreviewUrl}
                  title="Custom Letterhead A4 Preview"
                  className="w-full h-[780px] rounded-lg border bg-slate-100"
                />
              )}
            </div>
          </div>
        </div>
      ) : (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form onSubmit={handleSave} className="xl:col-span-6 space-y-5 text-xs">
          {/* 1. Legal Entity */}
          <div className="bg-white border rounded-xl p-5 space-y-3">
            <h2 className="font-semibold text-sm text-[#1F2A44]">
              1. Legal Entity &amp; Companies Act Header/Footer
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Letterhead Name (CAPS) *</Label>
                <Input
                  required
                  value={form.companyNameHeader}
                  onChange={(e) =>
                    setForm({ ...form, companyNameHeader: e.target.value })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Name in Sentences *</Label>
                <Input
                  required
                  value={form.companyNameBody}
                  onChange={(e) =>
                    setForm({ ...form, companyNameBody: e.target.value })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">CIN *</Label>
                <Input
                  required
                  value={form.cin}
                  onChange={(e) => setForm({ ...form, cin: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Logo (PNG / SVG)</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="file"
                    accept=".png,.svg,image/png,image/svg+xml"
                    onChange={(e) =>
                      handleUploadAsset("LOGO", undefined, e.target.files?.[0])
                    }
                  />
                  <Badge variant="outline">
                    {form.hasLogo ? "Uploaded" : "Default"}
                  </Badge>
                </div>
              </div>
            </div>

            <div>
              <Label className="text-xs">
                Registered Office Address (Required — sec 12(3)(c) footer) *
              </Label>
              <Input
                required
                value={form.registeredOfficeAddress}
                onChange={(e) =>
                  setForm({ ...form, registeredOfficeAddress: e.target.value })
                }
                placeholder="Enter registered office address..."
              />
            </div>

            <div>
              <Label className="text-xs">Communication Address *</Label>
              <Input
                required
                value={form.communicationAddress}
                onChange={(e) =>
                  setForm({ ...form, communicationAddress: e.target.value })
                }
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Website *</Label>
                <Input
                  required
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Email *</Label>
                <Input
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Phone *</Label>
                <Input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">
                QR Verification Base URL (default https://tamizhtech-erp.vercel.app — blocked if unreachable) *
              </Label>
              <Input
                required
                value={form.verifyBaseUrl || ""}
                onChange={(e) =>
                  setForm({ ...form, verifyBaseUrl: e.target.value })
                }
                placeholder="https://tamizhtech-erp.vercel.app"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t">
              {DOC_TYPES.map((dt) => (
                <div key={dt.key}>
                  <Label className="text-xs">{dt.label} Prefix</Label>
                  <Input
                    value={form.prefixesByType?.[dt.key] || ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        prefixesByType: {
                          ...(form.prefixesByType || {}),
                          [dt.key]: e.target.value,
                        },
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 2. Signatories A & B + Encrypted PNG Upload */}
          <div className="bg-white border rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm text-[#1F2A44]">
                2. Authorized Signatories (Encrypted Server-Side Only)
              </h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const nextId = String.fromCharCode(
                    65 + (form.signatories?.length || 0)
                  );
                  setForm({
                    ...form,
                    signatories: [
                      ...(form.signatories || []),
                      {
                        id: nextId,
                        name: "",
                        designation: "",
                        line3: "Authorized Signatory",
                        line4: form.companyNameBody || "Tamizh Tech Private Limited",
                        hasSignature: false,
                        active: true,
                      },
                    ],
                  });
                }}
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Signatory
              </Button>
            </div>

            <div className="space-y-3">
              {(form.signatories || []).map((sig: any, idx: number) => (
                <div key={sig.id} className="border rounded-lg p-3 space-y-2 bg-slate-50/70">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#1F2A44]">
                      Signatory {sig.id}
                    </span>
                    <div className="flex items-center gap-2">
                      {sig.hasSignature ? (
                        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> Signature Encrypted
                        </Badge>
                      ) : (
                        <Badge variant="outline">No Signature PNG</Badge>
                      )}
                      {idx > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setForm({
                              ...form,
                              signatories: form.signatories.filter(
                                (s: any) => s.id !== sig.id
                              ),
                            })
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-500" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      placeholder="Name"
                      value={sig.name}
                      onChange={(e) => {
                        const next = [...form.signatories];
                        next[idx] = { ...sig, name: e.target.value };
                        setForm({ ...form, signatories: next });
                      }}
                    />
                    <Input
                      placeholder="Designation"
                      value={sig.designation}
                      onChange={(e) => {
                        const next = [...form.signatories];
                        next[idx] = { ...sig, designation: e.target.value };
                        setForm({ ...form, signatories: next });
                      }}
                    />
                    <Input
                      placeholder="Line 3"
                      value={sig.line3}
                      onChange={(e) => {
                        const next = [...form.signatories];
                        next[idx] = { ...sig, line3: e.target.value };
                        setForm({ ...form, signatories: next });
                      }}
                    />
                    <Input
                      placeholder="Line 4"
                      value={sig.line4}
                      onChange={(e) => {
                        const next = [...form.signatories];
                        next[idx] = { ...sig, line4: e.target.value };
                        setForm({ ...form, signatories: next });
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 text-emerald-600" />
                      <Input
                        type="file"
                        accept=".png,image/png"
                        disabled={uploadingAsset === `SIGNATURE_${sig.id}`}
                        onChange={(e) =>
                          handleUploadAsset(
                            "SIGNATURE",
                            sig.id,
                            e.target.files?.[0]
                          )
                        }
                        className="max-w-xs bg-white"
                      />
                    </div>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={sig.active !== false}
                        onChange={(e) => {
                          const next = [...form.signatories];
                          next[idx] = { ...sig, active: e.target.checked };
                          setForm({ ...form, signatories: next });
                        }}
                      />
                      Active
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t">
              {DOC_TYPES.map((dt) => (
                <div key={dt.key}>
                  <Label className="text-xs">Default Signatory — {dt.label}</Label>
                  <select
                    value={form.defaultSignatoryByType?.[dt.key] || "A"}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        defaultSignatoryByType: {
                          ...(form.defaultSignatoryByType || {}),
                          [dt.key]: e.target.value,
                        },
                      })
                    }
                    className="w-full h-9 rounded border bg-white px-2"
                  >
                    {(form.signatories || []).map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.id}: {s.name}
                      </option>
                    ))}
                    <option value="BOTH">BOTH (Side by Side)</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Email Dispatch Settings */}
          <div className="bg-white border rounded-xl p-5 space-y-3">
            <h2 className="font-semibold text-sm text-[#1F2A44]">
              3. Email Settings (Manual Approval Dispatch Only)
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">From Name</Label>
                <Input
                  value={form.emailSettings?.fromName || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      emailSettings: {
                        ...(form.emailSettings || {}),
                        fromName: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">From Email</Label>
                <Input
                  value={form.emailSettings?.fromEmail || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      emailSettings: {
                        ...(form.emailSettings || {}),
                        fromEmail: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Reply-To</Label>
                <Input
                  value={form.emailSettings?.replyTo || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      emailSettings: {
                        ...(form.emailSettings || {}),
                        replyTo: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Default CC (Optional)</Label>
                <Input
                  placeholder="hr@tamizhtech.in"
                  value={form.emailSettings?.defaultCc || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      emailSettings: {
                        ...(form.emailSettings || {}),
                        defaultCc: e.target.value,
                      },
                    })
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-xs">BCC to Office (Record Archive)</Label>
                <Input
                  value={form.emailSettings?.bccOffice || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      emailSettings: {
                        ...(form.emailSettings || {}),
                        bccOffice: e.target.value,
                      },
                    })
                  }
                />
              </div>
            </div>
          </div>

          {/* 4. Body & Email Templates */}
          <div className="bg-white border rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-sm text-[#1F2A44]">
                4. Templates for {activeDocType}
              </h2>
              <div className="flex flex-wrap gap-1">
                {DOC_TYPES.map((dt) => (
                  <button
                    key={dt.key}
                    type="button"
                    onClick={() => {
                      setActiveDocType(dt.key);
                      refreshPreview(form, dt.key, previewSignatory);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-medium ${
                      activeDocType === dt.key
                        ? "bg-[#1F2A44] text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {dt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2">
              <Label className="text-xs">Document Title</Label>
              <Input
                value={tpl.title || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: {
                      ...form.templates,
                      [activeDocType]: { ...tpl, title: e.target.value },
                    },
                  })
                }
              />
              <Label className="text-xs">Subject</Label>
              <Input
                value={tpl.subject || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: {
                      ...form.templates,
                      [activeDocType]: { ...tpl, subject: e.target.value },
                    },
                  })
                }
              />
              <Label className="text-xs">Paragraph 1</Label>
              <textarea
                rows={3}
                className="border rounded p-2"
                value={tpl.para1 || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: {
                      ...form.templates,
                      [activeDocType]: { ...tpl, para1: e.target.value },
                    },
                  })
                }
              />
              <Label className="text-xs">Paragraph 2</Label>
              <textarea
                rows={3}
                className="border rounded p-2"
                value={tpl.para2 || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: {
                      ...form.templates,
                      [activeDocType]: { ...tpl, para2: e.target.value },
                    },
                  })
                }
              />
              <Label className="text-xs">Confidentiality / IP Clause</Label>
              <textarea
                rows={2}
                className="border rounded p-2"
                value={tpl.confidentialityLine || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: {
                      ...form.templates,
                      [activeDocType]: {
                        ...tpl,
                        confidentialityLine: e.target.value,
                      },
                    },
                  })
                }
              />
              <Label className="text-xs">Note / Acceptance Line</Label>
              <textarea
                rows={2}
                className="border rounded p-2"
                value={tpl.noteLine || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: {
                      ...form.templates,
                      [activeDocType]: { ...tpl, noteLine: e.target.value },
                    },
                  })
                }
              />
              <Label className="text-xs">Default Email Subject</Label>
              <Input
                value={emailTpl.subject || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    emailTemplates: {
                      ...form.emailTemplates,
                      [activeDocType]: { ...emailTpl, subject: e.target.value },
                    },
                  })
                }
              />
              <Label className="text-xs">Default Email Body</Label>
              <textarea
                rows={4}
                className="border rounded p-2"
                value={emailTpl.body || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    emailTemplates: {
                      ...form.emailTemplates,
                      [activeDocType]: { ...emailTpl, body: e.target.value },
                    },
                  })
                }
              />
            </div>

            <Button
              type="submit"
              disabled={saving}
              className="w-full bg-[#E87722] hover:bg-[#d66917] text-white"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              Save All Letterhead, Signatory &amp; Email Settings
            </Button>
          </div>
        </form>

        {/* Right Live Preview */}
        <div className="xl:col-span-6">
          <div className="bg-white border rounded-xl p-4 sticky top-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-sm text-[#1F2A44]">
                  Live Draft Preview ({activeDocType})
                </h2>
                <p className="text-xs text-slate-500">
                  Shows [Signature applied on approval] in draft preview; encrypted images apply on approval only
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={previewSignatory}
                  onChange={(e) => {
                    setPreviewSignatory(e.target.value);
                    refreshPreview(form, activeDocType, e.target.value);
                  }}
                  className="border rounded px-2 py-1 text-xs bg-white"
                >
                  <option value="A">Signatory A</option>
                  <option value="B">Signatory B</option>
                  <option value="BOTH">Both Signatories</option>
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => refreshPreview(form, activeDocType, previewSignatory)}
                >
                  Refresh
                </Button>
              </div>
            </div>

            {previewUrl && (
              <iframe
                src={previewUrl}
                title="Live A4 Letterhead Preview"
                className="w-full h-[780px] rounded-lg border bg-slate-100"
              />
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
