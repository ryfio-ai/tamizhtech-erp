"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Loader2 } from "lucide-react";

function isDobMinor(dobStr: string): boolean {
  if (!dobStr) return false;
  const birth = new Date(dobStr);
  if (Number.isNaN(birth.getTime())) return false;
  const ageYears = (Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  return ageYears < 18;
}

export default function CompleteProfilePublicPage() {
  const params = useParams();
  const token = String(params?.token || "");

  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState(false);

  const [form, setForm] = useState({
    dob: "",
    graduationYear: "",
    address: "",
    resumeKey: "",
    linkedinUrl: "",
    guardianName: "",
    guardianRelation: "Parent",
    guardianPhone: "",
    guardianEmail: "",
    guardianConsentGiven: false,
    dpdpConsent: false,
    website_hp: "",
  });

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch(`/api/v2/people/public/complete-profile/${token}`)
      .then((r) => r.json())
      .then((json) => {
        if (!json.success) {
          setError(json.error || "Invalid or expired link");
        } else {
          setContext(json.context);
        }
      })
      .catch(() => setError("Failed to load form"))
      .finally(() => setLoading(false));
  }, [token]);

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
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v2/people/public/complete-profile/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Submission failed");
        return;
      }
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  };

  const showGuardianSection =
    Boolean(context?.missing?.guardianDetails) || isDobMinor(form.dob);

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-lg mx-auto rounded-2xl border bg-white p-6 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Complete Your Profile / உங்கள் சுயவிவரத்தை பூர்த்தி செய்யவும்
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Tamizh Tech Robotics Company, Coimbatore
          </p>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading...</div>
        ) : done ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div className="font-semibold text-emerald-900">
              நன்றி! Profile Updated ({context?.personNo})
            </div>
            <p className="text-xs text-emerald-800">
              Your missing details and DPDP consent have been saved.
            </p>
          </div>
        ) : !context ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error || "This link is invalid or expired."}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="text"
              name="website_hp"
              tabIndex={-1}
              autoComplete="off"
              value={form.website_hp}
              onChange={(e) => setForm({ ...form, website_hp: e.target.value })}
              className="hidden"
            />

            <p className="text-sm text-slate-700">
              Hi <strong>{context.firstName}</strong> ({context.personNo}), please
              provide only the missing information below:
            </p>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}

            {context.missing?.dob && (
              <div>
                <Label>Date of Birth / பிறந்த தேதி *</Label>
                <Input
                  type="date"
                  required
                  value={form.dob}
                  onChange={(e) => setForm({ ...form, dob: e.target.value })}
                />
              </div>
            )}

            {context.missing?.graduationYear && (
              <div>
                <Label>Graduation Year / பட்டப்படிப்பு ஆண்டு</Label>
                <Input
                  type="number"
                  min={1980}
                  max={2040}
                  value={form.graduationYear}
                  onChange={(e) =>
                    setForm({ ...form, graduationYear: e.target.value })
                  }
                  placeholder="2026"
                />
              </div>
            )}

            {context.missing?.address && (
              <div>
                <Label>Address / முகவரி</Label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
            )}

            {context.missing?.linkedinUrl && (
              <div>
                <Label>Valid LinkedIn Profile URL (e.g. https://linkedin.com/in/your-name)</Label>
                <Input
                  type="url"
                  value={form.linkedinUrl}
                  onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
                  placeholder="https://www.linkedin.com/in/username"
                />
              </div>
            )}

            {context.missing?.resumeFile && (
              <div>
                <Label>
                  Resume Upload (PDF/DOC/DOCX ≤ 5MB) / சுயவிவரக் குறிப்பு
                </Label>
                <Input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => handleResumeUpload(e.target.files?.[0])}
                />
                {uploading && (
                  <span className="text-xs text-slate-500">Uploading...</span>
                )}
              </div>
            )}

            {showGuardianSection && (
              <div className="rounded-lg border bg-amber-50/70 border-amber-200 p-3 space-y-2">
                <div className="text-xs font-semibold text-amber-900">
                  Parent / Guardian Details (Required for Under-18 Applicants) / பெற்றோர் விவரம்
                </div>
                <Input
                  required
                  placeholder="Parent / Guardian Name *"
                  value={form.guardianName}
                  onChange={(e) =>
                    setForm({ ...form, guardianName: e.target.value })
                  }
                />
                <Input
                  required
                  placeholder="Guardian Mobile *"
                  value={form.guardianPhone}
                  onChange={(e) =>
                    setForm({ ...form, guardianPhone: e.target.value })
                  }
                />
                <Input
                  type="email"
                  placeholder="Guardian Email"
                  value={form.guardianEmail}
                  onChange={(e) =>
                    setForm({ ...form, guardianEmail: e.target.value })
                  }
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    required
                    checked={form.guardianConsentGiven}
                    onChange={(e) =>
                      setForm({ ...form, guardianConsentGiven: e.target.checked })
                    }
                  />
                  Parent/Guardian approves participation &amp; data processing
                </label>
              </div>
            )}

            {context.missing?.dpdpConsent && (
              <label className="flex items-start gap-2 text-xs bg-slate-50 p-3 rounded-lg border">
                <input
                  type="checkbox"
                  required
                  checked={form.dpdpConsent}
                  onChange={(e) =>
                    setForm({ ...form, dpdpConsent: e.target.checked })
                  }
                  className="mt-0.5"
                />
                <span>
                  I consent to Tamizh Tech Robotics Company processing my personal
                  data under the India DPDP Act 2023. / DPDP சட்டம் 2023-ன் கீழ் எனது
                  தகவல்களைப் பயன்படுத்த சம்மதிக்கிறேன்.
                </span>
              </label>
            )}

            <Button
              type="submit"
              disabled={submitting || uploading}
              className="w-full"
            >
              {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Submit / சமர்ப்பிக்கவும்
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
