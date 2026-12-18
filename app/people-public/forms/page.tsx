"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Copy, Loader2, QrCode } from "lucide-react";

export default function PublicPeopleFormsPage() {
  const [formType, setFormType] = useState<"COURSE_ENQUIRY" | "COURSE_REGISTRATION">(
    "COURSE_ENQUIRY"
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submittedNo, setSubmittedNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    mobile: "",
    whatsapp: "",
    email: "",
    city: "",
    district: "",
    state: "Tamil Nadu",
    category: "STUDENT",
    institution: "",
    department: "",
    yearOrStandard: "",
    graduationYear: "",
    company: "",
    designation: "",
    courseInterest: "",
    learningGoal: "",
    isMinor: false,
    guardianName: "",
    guardianRelation: "Parent",
    guardianPhone: "",
    guardianEmail: "",
    resumeKey: "",
    dpdpConsent: false,
    website_hp: "",
  });

  useEffect(() => {
    const url = `${window.location.origin}/people-public/forms?type=${formType}`;
    setShareUrl(url);
    QRCode.toDataURL(url, { width: 160 }).then(setQrDataUrl).catch(() => {});
  }, [formType]);

  const handleResumeUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v2/people/public/uploads", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Upload failed");
        return;
      }
      setForm((prev) => ({ ...prev, resumeKey: json.storageKey }));
    } catch {
      setError("Failed to upload file");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v2/people/public/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, formType }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Submission failed");
        return;
      }
      setSubmittedNo(json.personNo || "REGISTERED");
    } catch {
      setError("Network error submitting form");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border shadow-sm p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Tamizh Tech Robotics Company — Coimbatore
            </h1>
            <p className="text-sm text-slate-600">
              Internship, Full-Time &amp; Club Registration / பயிற்சி மற்றும் வேலைவாய்ப்பு பதிவு படிவம்
            </p>
          </div>
          {qrDataUrl && (
            <div className="flex flex-col items-center gap-1 shrink-0">
              <img src={qrDataUrl} alt="Form QR Code" className="w-20 h-20 border rounded" />
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(shareUrl)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
              >
                <Copy className="w-3 h-3" /> Copy Link
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            type="button"
            variant={formType === "COURSE_ENQUIRY" ? "default" : "outline"}
            onClick={() => setFormType("COURSE_ENQUIRY")}
            className="w-full h-auto whitespace-normal py-2 text-center"
          >
            Internship &amp; Career Enquiry / பயிற்சி &amp; வேலை விசாரணை
          </Button>
          <Button
            type="button"
            variant={formType === "COURSE_REGISTRATION" ? "default" : "outline"}
            onClick={() => setFormType("COURSE_REGISTRATION")}
            className="w-full h-auto whitespace-normal py-2 text-center"
          >
            Internship &amp; Club Registration / பதிவு படிவம்
          </Button>
        </div>

        {submittedNo ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="text-lg font-semibold text-emerald-900">
              நன்றி! Submission Recorded ({submittedNo})
            </h2>
            <p className="text-sm text-emerald-800">
              Our Coimbatore team will contact you shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Honeypot */}
            <input
              type="text"
              name="website_hp"
              tabIndex={-1}
              autoComplete="off"
              value={form.website_hp}
              onChange={(e) => setForm({ ...form, website_hp: e.target.value })}
              className="hidden"
            />

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="ppf-name">Full Name / முழு பெயர் *</Label>
                <Input
                  id="ppf-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="ppf-mobile">Mobile Number / கைபேசி எண் *</Label>
                <Input
                  id="ppf-mobile"
                  required
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  placeholder="+91 98765 43210"
                />
              </div>
              <div>
                <Label htmlFor="ppf-whatsapp">WhatsApp Number / வாட்ஸ்அப் எண்</Label>
                <Input
                  id="ppf-whatsapp"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="ppf-email">Email / மின்னஞ்சல்</Label>
                <Input
                  id="ppf-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="ppf-city">City / நகரம்</Label>
                <Input
                  id="ppf-city"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="ppf-category">Category / பிரிவு *</Label>
                <select
                  id="ppf-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full h-10 rounded-md border border-slate-200 px-3 text-sm"
                >
                  <option value="STUDENT">Student / மாணவர்</option>
                  <option value="WORKING_PROFESSIONAL">
                    Working Professional / பணிபுரிபவர்
                  </option>
                  <option value="CLUB_MEMBER">Club Member / கிளப் உறுப்பினர்</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="ppf-course">Course / Program Interest / விரும்பும் பயிற்சி *</Label>
                <Input
                  id="ppf-course"
                  required
                  value={form.courseInterest}
                  onChange={(e) =>
                    setForm({ ...form, courseInterest: e.target.value })
                  }
                  placeholder="Embedded Systems, PCB Design, ROS2, Drones, Robotics..."
                />
              </div>
              <div>
                <Label htmlFor="ppf-institution">College / School / நிறுவனம்</Label>
                <Input
                  id="ppf-institution"
                  value={form.institution}
                  onChange={(e) => setForm({ ...form, institution: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="ppf-department">Department / Graduation Year</Label>
                <Input
                  id="ppf-department"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="ECE - 2026"
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="ppf-resume">Resume / Document (Optional, PDF/DOC/DOCX/JPG/PNG, Max 5MB)</Label>
                <Input
                  id="ppf-resume"
                  type="file"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  onChange={(e) => handleResumeUpload(e.target.files?.[0])}
                />
                {uploading && (
                  <span className="text-xs text-slate-500">Uploading...</span>
                )}
              </div>
            </div>

            <div className="rounded-lg border p-3 space-y-2 bg-slate-50">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={form.isMinor}
                  onChange={(e) => setForm({ ...form, isMinor: e.target.checked })}
                />
                Applicant is under 18 (School student) / 18 வயதுக்குட்பட்டவர்
              </label>
              {form.isMinor && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    required
                    placeholder="Parent / Guardian Name / பெற்றோர் பெயர் *"
                    value={form.guardianName}
                    onChange={(e) =>
                      setForm({ ...form, guardianName: e.target.value })
                    }
                  />
                  <Input
                    required
                    placeholder="Guardian Phone / பெற்றோர் கைபேசி *"
                    value={form.guardianPhone}
                    onChange={(e) =>
                      setForm({ ...form, guardianPhone: e.target.value })
                    }
                  />
                </div>
              )}
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border">
              <input
                type="checkbox"
                required
                checked={form.dpdpConsent}
                onChange={(e) => setForm({ ...form, dpdpConsent: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                I consent to Tamizh Tech Robotics Company collecting and processing my
                contact and application details for internship, employment, and club
                administration under the India DPDP Act 2023. / பயிற்சி, வேலைவாய்ப்பு மற்றும்
                நிர்வாகத்திற்காக எனது விவரங்களைப் பயன்படுத்த சம்மதிக்கிறேன்.
              </span>
            </label>

            <Button type="submit" disabled={submitting || uploading} className="w-full">
              {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Submit / சமர்ப்பிக்கவும்
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
