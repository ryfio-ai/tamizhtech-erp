"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { AlertTriangle, ExternalLink, Loader2, Upload } from "lucide-react";
import {
  CONSENT_METHODS,
  PERSON_SOURCES,
  PERSON_TYPES,
  SKILL_LEVELS,
} from "@/lib/people/config";

interface PersonFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  initialData?: any;
}

export function PersonFormModal({
  open,
  onOpenChange,
  onSaved,
  initialData,
}: PersonFormModalProps) {
  const isEdit = Boolean(initialData?.id);
  const [mode, setMode] = useState<"QUICK" | "FULL">(isEdit ? "FULL" : "QUICK");
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const [form, setForm] = useState({
    salutation: "",
    pronoun: "",
    name: "",
    mobile: "",
    whatsapp: "",
    email: "",
    gender: "",
    dob: "",
    address: "",
    city: "",
    district: "",
    state: "Tamil Nadu",
    country: "India",
    emergencyContactName: "",
    emergencyContactPhone: "",
    bloodGroup: "",
    languages: "Tamil, English",
    skills: "",
    skillLevel: "",
    types: ["STUDENT"] as string[],
    source: "ADMIN_MANUAL",
    referredBy: "",
    institution: "",
    degree: "",
    department: "",
    yearOrStandard: "",
    registerNumber: "",
    graduationYear: "",
    company: "",
    designation: "",
    industry: "",
    yearsOfExperience: "",
    learningGoal: "",
    isMinor: false,
    guardianName: "",
    guardianRelation: "Parent",
    guardianPhone: "",
    guardianEmail: "",
    guardianConsentGiven: false,
    aadhaar: "",
    pan: "",
    bankAccountHolderName: "",
    bankName: "",
    bankAccountNumber: "",
    bankIfscCode: "",
    bankUpiId: "",
    resumeKey: "",
    resumeUrl: "",
    photoKey: "",
    idDocumentKey: "",
    linkedinUrl: "",
    githubUrl: "",
    notes: "",
    consentObtained: false,
    consentMethod: "PAPER",
    consentDate: new Date().toISOString().slice(0, 10),
    consentProofKey: "",
  });

  const [dupInfo, setDupInfo] = useState<{
    hasExactMatch: boolean;
    matchedBy: string | null;
    exactMatch: any;
  } | null>(null);

  useEffect(() => {
    if (initialData) {
      setMode("FULL");
      setForm({
        salutation: initialData.salutation || "",
        pronoun: initialData.pronoun || "",
        name: initialData.name || "",
        mobile: initialData.mobile || "",
        whatsapp: initialData.whatsapp || "",
        email: initialData.email || "",
        gender: initialData.gender || "",
        dob: initialData.dob || "",
        address: initialData.address || "",
        city: initialData.city || "",
        district: initialData.district || "",
        state: initialData.state || "Tamil Nadu",
        country: initialData.country || "India",
        emergencyContactName: initialData.emergencyContactName || "",
        emergencyContactPhone: initialData.emergencyContactPhone || "",
        bloodGroup: initialData.bloodGroup || "",
        languages: (initialData.languages || []).join(", "),
        skills: (initialData.skills || []).join(", "),
        skillLevel: initialData.skillLevel || "",
        types: initialData.types?.length ? initialData.types : ["STUDENT"],
        source: initialData.source || "ADMIN_MANUAL",
        referredBy: initialData.referredBy || "",
        institution: initialData.institution || "",
        degree: initialData.degree || "",
        department: initialData.department || "",
        yearOrStandard: initialData.yearOrStandard || "",
        registerNumber: initialData.registerNumber || "",
        graduationYear: initialData.graduationYear ? String(initialData.graduationYear) : "",
        company: initialData.company || "",
        designation: initialData.designation || "",
        industry: initialData.industry || "",
        yearsOfExperience:
          initialData.yearsOfExperience !== null && initialData.yearsOfExperience !== undefined
            ? String(initialData.yearsOfExperience)
            : "",
        learningGoal: initialData.learningGoal || "",
        isMinor: Boolean(initialData.isMinor),
        guardianName: initialData.guardian?.name || "",
        guardianRelation: initialData.guardian?.relation || "Parent",
        guardianPhone: initialData.guardian?.phone || "",
        guardianEmail: initialData.guardian?.email || "",
        guardianConsentGiven: Boolean(initialData.guardian?.consentGiven),
        aadhaar: initialData.aadhaarMasked || "",
        pan: initialData.pan || "",
        bankAccountHolderName: initialData.bankDetails?.accountHolderName || "",
        bankName: initialData.bankDetails?.bankName || "",
        bankAccountNumber: initialData.bankDetails?.accountNumber || "",
        bankIfscCode: initialData.bankDetails?.ifscCode || "",
        bankUpiId: initialData.bankDetails?.upiId || "",
        resumeKey: initialData.resumeKey || "",
        resumeUrl: initialData.resumeUrl || "",
        photoKey: initialData.photoKey || "",
        idDocumentKey: initialData.idDocumentKey || "",
        linkedinUrl: initialData.linkedinUrl || "",
        githubUrl: initialData.githubUrl || "",
        notes: initialData.notes || "",
        consentObtained: initialData.consentStatus === "GRANTED",
        consentMethod: "PAPER",
        consentDate: new Date().toISOString().slice(0, 10),
        consentProofKey: "",
      });
    }
  }, [initialData]);

  // Live duplicate check while typing mobile or email
  useEffect(() => {
    if (!open) return;
    const mobile = form.mobile.trim();
    const email = form.email.trim();
    if (mobile.length < 7 && !email.includes("@")) {
      setDupInfo(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (mobile.length >= 7) params.set("mobile", mobile);
        if (email.includes("@")) params.set("email", email);
        if (initialData?.id) params.set("excludeId", initialData.id);
        const res = await fetch(`/api/v2/people/profiles/check-duplicate?${params}`);
        const json = await res.json();
        if (json.success) {
          setDupInfo(json.hasExactMatch ? json : null);
        }
      } catch {
        // ignore transient network check errors
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [form.mobile, form.email, open, initialData?.id]);

  const toggleType = (t: string) => {
    setForm((prev) => {
      const exists = prev.types.includes(t);
      const next = exists
        ? prev.types.filter((x) => x !== t)
        : [...prev.types, t];
      return { ...prev, types: next.length ? next : [t] };
    });
  };

  const handleFileUpload = async (
    file: File | undefined,
    category: string,
    targetField: "resumeKey" | "photoKey" | "idDocumentKey" | "consentProofKey"
  ) => {
    if (!file) return;
    setUploadingField(targetField);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", category);
      const res = await fetch("/api/v2/people/uploads", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Upload failed");
        return;
      }
      setForm((prev) => ({ ...prev, [targetField]: json.document.storageKey }));
      toast.success(`Uploaded ${json.document.fileName} (encrypted)`);
    } catch {
      toast.error("File upload failed");
    } finally {
      setUploadingField(null);
    }
  };

  const submitForm = async (
    isDraft: boolean,
    onDuplicate: "ERROR" | "ADD_ROLES_IF_MATCH" = "ERROR"
  ) => {
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        isDraft,
        salutation: form.salutation || undefined,
        pronoun: form.pronoun || undefined,
        name: form.name,
        mobile: form.mobile,
        whatsapp: form.whatsapp || undefined,
        email: form.email || undefined,
        gender: form.gender || undefined,
        dob: form.dob || undefined,
        address: form.address || undefined,
        city: form.city || undefined,
        district: form.district || undefined,
        state: form.state || undefined,
        country: form.country || "India",
        emergencyContactName: form.emergencyContactName || undefined,
        emergencyContactPhone: form.emergencyContactPhone || undefined,
        bloodGroup: form.bloodGroup || undefined,
        languages: form.languages
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        skills: form.skills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        skillLevel: form.skillLevel || undefined,
        types: form.types,
        source: form.source,
        referredBy: form.referredBy || undefined,
        institution: form.institution || undefined,
        degree: form.degree || undefined,
        department: form.department || undefined,
        yearOrStandard: form.yearOrStandard || undefined,
        registerNumber: form.registerNumber || undefined,
        graduationYear: form.graduationYear || undefined,
        company: form.company || undefined,
        designation: form.designation || undefined,
        industry: form.industry || undefined,
        yearsOfExperience: form.yearsOfExperience || undefined,
        learningGoal: form.learningGoal || undefined,
        isMinor: form.isMinor,
        guardian: form.isMinor
          ? {
              name: form.guardianName,
              relation: form.guardianRelation,
              phone: form.guardianPhone,
              email: form.guardianEmail,
              consentGiven: form.guardianConsentGiven,
              consentDate: form.guardianConsentGiven ? new Date().toISOString() : null,
            }
          : null,
        aadhaar: form.aadhaar && !form.aadhaar.startsWith("XXXX") ? form.aadhaar : undefined,
        pan: form.pan || undefined,
        bankDetails:
          form.bankAccountNumber || form.bankIfscCode || form.bankUpiId || form.bankName
            ? {
                accountHolderName: form.bankAccountHolderName,
                bankName: form.bankName,
                accountNumber: form.bankAccountNumber,
                ifscCode: form.bankIfscCode,
                upiId: form.bankUpiId,
              }
            : undefined,
        resumeKey: form.resumeKey || undefined,
        resumeUrl: form.resumeUrl || undefined,
        photoKey: form.photoKey || undefined,
        idDocumentKey: form.idDocumentKey || undefined,
        linkedinUrl: form.linkedinUrl || undefined,
        githubUrl: form.githubUrl || undefined,
        notes: form.notes || undefined,
        onDuplicate,
      };

      if (!isEdit && form.consentObtained) {
        payload.consent = {
          obtained: true,
          method: form.consentMethod,
          date: form.consentDate,
          proofStorageKey: form.consentProofKey || undefined,
        };
      }

      const url = isEdit
        ? `/api/v2/people/profiles/${initialData.id}`
        : "/api/v2/people/profiles";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to save person profile");
        return;
      }

      toast.success(
        isEdit
          ? `Updated ${json.profile?.personNo}`
          : isDraft
          ? `Saved draft ${json.profile?.personNo}`
          : `Saved ${json.profile?.personNo}`
      );
      onSaved();
      onOpenChange(false);
    } catch {
      toast.error("Network error saving person");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <DialogTitle>
              {isEdit
                ? `Edit Profile — ${initialData.personNo}`
                : "Add Person to People & Learning"}
            </DialogTitle>
            {!isEdit && (
              <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode("QUICK")}
                  className={`px-2.5 py-1 rounded ${
                    mode === "QUICK" ? "bg-navy text-white" : "text-slate-600"
                  }`}
                >
                  Quick Add
                </button>
                <button
                  type="button"
                  onClick={() => setMode("FULL")}
                  className={`px-2.5 py-1 rounded ${
                    mode === "FULL" ? "bg-navy text-white" : "text-slate-600"
                  }`}
                >
                  Full Form
                </button>
              </div>
            )}
          </div>
        </DialogHeader>

        {dupInfo?.hasExactMatch && dupInfo.exactMatch && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>
                Existing person found ({dupInfo.exactMatch.personNo} —{" "}
                {dupInfo.exactMatch.name}) matched by {dupInfo.matchedBy}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/people/registry/${dupInfo.exactMatch.id}`}
                onClick={() => onOpenChange(false)}
                className="inline-flex items-center gap-1 rounded bg-white border border-amber-300 px-2.5 py-1 text-xs font-medium hover:bg-amber-100"
              >
                <ExternalLink className="w-3 h-3" /> Open Existing
              </Link>
              {!isEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => submitForm(false, "ADD_ROLES_IF_MATCH")}
                >
                  Add Selected Role(s) to Existing Person
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Full Name *</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Kavya S"
              />
            </div>
            <div>
              <Label>Mobile Number *</Label>
              <Input
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@example.com"
              />
            </div>
            <div>
              <Label>Source *</Label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {PERSON_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <Label>Person Type(s) *</Label>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {PERSON_TYPES.map((t) => {
                const active = form.types.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleType(t)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                      active
                        ? "bg-navy text-white border-navy"
                        : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Referred By</Label>
              <Input
                value={form.referredBy}
                onChange={(e) => setForm({ ...form, referredBy: e.target.value })}
                placeholder="College / Staff / Event / Alumni name"
              />
            </div>
            <div>
              <Label>City</Label>
              <Input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Coimbatore"
              />
            </div>
          </div>

          {mode === "FULL" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                <div>
                  <Label>WhatsApp</Label>
                  <Input
                    value={form.whatsapp}
                    onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Salutation</Label>
                  <select
                    value={form.salutation}
                    onChange={(e) => setForm({ ...form, salutation: e.target.value })}
                    className="w-full h-10 rounded-md border px-3 text-sm bg-white"
                  >
                    <option value="">-- Select --</option>
                    <option value="Mr.">Mr.</option>
                    <option value="Ms.">Ms.</option>
                    <option value="Mrs.">Mrs.</option>
                    <option value="Dr.">Dr.</option>
                  </select>
                </div>
                <div>
                  <Label>Pronoun (for Certificates)</Label>
                  <select
                    value={form.pronoun}
                    onChange={(e) => setForm({ ...form, pronoun: e.target.value })}
                    className="w-full h-10 rounded-md border px-3 text-sm bg-white"
                  >
                    <option value="">Auto / Specify on letter</option>
                    <option value="he">he / him / his</option>
                    <option value="she">she / her / her</option>
                    <option value="they">they / them / their</option>
                  </select>
                </div>
                <div>
                  <Label>Gender</Label>
                  <Input
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    placeholder="Male / Female / Other"
                  />
                </div>
                <div>
                  <Label>Date of Birth</Label>
                  <Input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>Address</Label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>
                <div>
                  <Label>District</Label>
                  <Input
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                  />
                </div>
                <div>
                  <Label>State</Label>
                  <Input
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Blood Group</Label>
                  <Input
                    value={form.bloodGroup}
                    onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                    placeholder="O+"
                  />
                </div>
                <div>
                  <Label>Skill Level</Label>
                  <select
                    value={form.skillLevel}
                    onChange={(e) => setForm({ ...form, skillLevel: e.target.value })}
                    className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="">Select level</option>
                    {SKILL_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Emergency Contact Name</Label>
                  <Input
                    value={form.emergencyContactName}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactName: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Emergency Contact Phone</Label>
                  <Input
                    value={form.emergencyContactPhone}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactPhone: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Languages (comma-separated)</Label>
                  <Input
                    value={form.languages}
                    onChange={(e) => setForm({ ...form, languages: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Label>Skills Tags (comma-separated)</Label>
                  <Input
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    placeholder="STM32, KiCad PCB, ROS2, Python"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                <div className="sm:col-span-3 text-xs font-semibold uppercase text-slate-500">
                  Student / Academic Details
                </div>
                <div>
                  <Label>Institution / College / School</Label>
                  <Input
                    value={form.institution}
                    onChange={(e) => setForm({ ...form, institution: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Degree</Label>
                  <Input
                    value={form.degree}
                    onChange={(e) => setForm({ ...form, degree: e.target.value })}
                    placeholder="B.E. / B.Tech / School"
                  />
                </div>
                <div>
                  <Label>Department / Branch</Label>
                  <Input
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Year / Standard</Label>
                  <Input
                    value={form.yearOrStandard}
                    onChange={(e) =>
                      setForm({ ...form, yearOrStandard: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Register Number</Label>
                  <Input
                    value={form.registerNumber}
                    onChange={(e) =>
                      setForm({ ...form, registerNumber: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Graduation Year</Label>
                  <Input
                    value={form.graduationYear}
                    onChange={(e) =>
                      setForm({ ...form, graduationYear: e.target.value })
                    }
                    placeholder="2026"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                <div className="sm:col-span-3 text-xs font-semibold uppercase text-slate-500">
                  Working Professional Details
                </div>
                <div>
                  <Label>Company</Label>
                  <Input
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Designation</Label>
                  <Input
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Industry / Years Exp</Label>
                  <div className="flex gap-2">
                    <Input
                      value={form.industry}
                      onChange={(e) => setForm({ ...form, industry: e.target.value })}
                      placeholder="Industry"
                    />
                    <Input
                      value={form.yearsOfExperience}
                      onChange={(e) =>
                        setForm({ ...form, yearsOfExperience: e.target.value })
                      }
                      placeholder="Yrs"
                      className="w-20"
                    />
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <Label>Learning Goal</Label>
                  <Input
                    value={form.learningGoal}
                    onChange={(e) => setForm({ ...form, learningGoal: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                <div className="sm:col-span-3 flex items-center gap-2">
                  <input
                    id="isMinorCheckbox"
                    type="checkbox"
                    checked={form.isMinor}
                    onChange={(e) => setForm({ ...form, isMinor: e.target.checked })}
                  />
                  <Label htmlFor="isMinorCheckbox">
                    Minor (Under 18 / School Student — requires Guardian Consent)
                  </Label>
                </div>
                {form.isMinor && (
                  <>
                    <div>
                      <Label>Guardian Name</Label>
                      <Input
                        value={form.guardianName}
                        onChange={(e) =>
                          setForm({ ...form, guardianName: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label>Guardian Phone</Label>
                      <Input
                        value={form.guardianPhone}
                        onChange={(e) =>
                          setForm({ ...form, guardianPhone: e.target.value })
                        }
                      />
                    </div>
                    <div className="flex items-end gap-2 pb-2">
                      <input
                        id="guardianConsent"
                        type="checkbox"
                        checked={form.guardianConsentGiven}
                        onChange={(e) =>
                          setForm({ ...form, guardianConsentGiven: e.target.checked })
                        }
                      />
                      <Label htmlFor="guardianConsent">Guardian Consent Obtained</Label>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
                <div className="sm:col-span-2 text-xs font-semibold uppercase text-slate-500">
                  IDs, Encrypted Bank Details & Documents (Max 5MB: PDF/DOC/DOCX/JPG/PNG)
                </div>
                <div>
                  <Label>Aadhaar (Stored Masked: Last 4 Digits Only)</Label>
                  <Input
                    value={form.aadhaar}
                    onChange={(e) => setForm({ ...form, aadhaar: e.target.value })}
                    placeholder="12 digits or last 4 digits"
                  />
                </div>
                <div>
                  <Label>PAN (Encrypted at Rest)</Label>
                  <Input
                    value={form.pan}
                    onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                    placeholder="ABCDE1234F"
                  />
                </div>
                <div>
                  <Label>Bank Name</Label>
                  <Input
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Account Number (Encrypted at Rest)</Label>
                  <Input
                    value={form.bankAccountNumber}
                    onChange={(e) =>
                      setForm({ ...form, bankAccountNumber: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>IFSC Code</Label>
                  <Input
                    value={form.bankIfscCode}
                    onChange={(e) =>
                      setForm({ ...form, bankIfscCode: e.target.value.toUpperCase() })
                    }
                  />
                </div>
                <div>
                  <Label>UPI ID</Label>
                  <Input
                    value={form.bankUpiId}
                    onChange={(e) => setForm({ ...form, bankUpiId: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Resume URL</Label>
                  <Input
                    value={form.resumeUrl}
                    onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Upload Resume (Encrypted)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                      onChange={(e) =>
                        handleFileUpload(e.target.files?.[0], "RESUME", "resumeKey")
                      }
                    />
                    {uploadingField === "resumeKey" && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                  </div>
                  {form.resumeKey && (
                    <Badge variant="outline" className="mt-1 text-[11px]">
                      Uploaded: {form.resumeKey}
                    </Badge>
                  )}
                </div>
                <div>
                  <Label>Upload Photo</Label>
                  <Input
                    type="file"
                    accept=".jpg,.jpeg,.png"
                    onChange={(e) =>
                      handleFileUpload(e.target.files?.[0], "PHOTO", "photoKey")
                    }
                  />
                </div>
                <div>
                  <Label>Upload ID Document</Label>
                  <Input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) =>
                      handleFileUpload(e.target.files?.[0], "ID_DOC", "idDocumentKey")
                    }
                  />
                </div>
                <div>
                  <Label>LinkedIn URL</Label>
                  <Input
                    value={form.linkedinUrl}
                    onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
                  />
                </div>
                <div>
                  <Label>GitHub URL</Label>
                  <Input
                    value={form.githubUrl}
                    onChange={(e) => setForm({ ...form, githubUrl: e.target.value })}
                  />
                </div>
              </div>
            </>
          )}

          {!isEdit && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  id="consentObtained"
                  type="checkbox"
                  checked={form.consentObtained}
                  onChange={(e) =>
                    setForm({ ...form, consentObtained: e.target.checked })
                  }
                />
                <Label htmlFor="consentObtained" className="font-semibold">
                  DPDP Consent Obtained (Manual Capture)
                </Label>
              </div>
              {form.consentObtained && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">Method</Label>
                    <select
                      value={form.consentMethod}
                      onChange={(e) =>
                        setForm({ ...form, consentMethod: e.target.value })
                      }
                      className="w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
                    >
                      {CONSENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Date</Label>
                    <Input
                      type="date"
                      className="h-9 text-xs"
                      value={form.consentDate}
                      onChange={(e) =>
                        setForm({ ...form, consentDate: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Proof (Photo/PDF)</Label>
                    <Input
                      type="file"
                      className="h-9 text-xs"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) =>
                        handleFileUpload(
                          e.target.files?.[0],
                          "CONSENT_PROOF",
                          "consentProofKey"
                        )
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <Label>Notes</Label>
            <Input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Internal notes..."
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            {!isEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => submitForm(true)}
                disabled={saving}
              >
                Save as Draft
              </Button>
            )}
            <Button
              type="button"
              onClick={() => submitForm(false)}
              disabled={saving}
            >
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {isEdit ? "Save Changes" : "Create Person"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
