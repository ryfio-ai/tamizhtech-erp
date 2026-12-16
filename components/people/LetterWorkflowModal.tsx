"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { LetterDocumentType } from "@/lib/people/letterSettingsService";

const DOC_TYPE_LABELS: Record<LetterDocumentType, string> = {
  INTERNSHIP_OFFER: "Internship Offer Letter",
  FULL_TIME_OFFER: "Full-Time Offer Letter",
  INTERNSHIP_CERTIFICATE: "Internship Certificate",
  EXPERIENCE_CERTIFICATE: "Experience Certificate",
  BONAFIDE_LETTER: "Bonafide Letter",
};

interface LetterWorkflowModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialLetterId?: string | null;
  initialDocumentType?: LetterDocumentType;
  personId?: string | null;
  applicationId?: string | null;
  hrEmployeeId?: string | null;
  onSuccess?: () => void;
}

export function LetterWorkflowModal({
  open,
  onOpenChange,
  initialLetterId,
  initialDocumentType = "INTERNSHIP_OFFER",
  personId,
  applicationId,
  hrEmployeeId,
  onSuccess,
}: LetterWorkflowModalProps) {
  const [loading, setLoading] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [resending, setResending] = useState(false);

  const [step, setStep] = useState<"FORM" | "PREVIEW">("FORM");
  const [letterId, setLetterId] = useState<string | null>(initialLetterId || null);
  const [letterRecord, setLetterRecord] = useState<any>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [signatories, setSignatories] = useState<any[]>([]);
  const [peopleList, setPeopleList] = useState<any[]>([]);
  const [hrEmployees, setHrEmployees] = useState<any[]>([]);

  const [draft, setDraft] = useState<any>({
    documentType: initialDocumentType,
    personId: personId || "",
    applicationId: applicationId || "",
    hrEmployeeId: hrEmployeeId || "",
    signatoryChoice: "A",
    salutation: "",
    fullNameOnly: "",
    pronoun: "they",
    candidateEmail: "",
    city: "Coimbatore",
    registerNumber: "",
    institution: "",
    degree: "",
    department: "",
    yearOfStudy: "",
    role: "",
    durationWeeks: 6,
    startDate: "",
    endDate: "",
    modeLabel: "Onsite (Coimbatore)",
    isPaid: false,
    stipendAmount: 0,
    showModeRow: true,
    showStipendRow: true,
    ndaRequired: true,
    projectsText: "",
    projectSummary: "",
    performanceText: "",
    showPerformanceRow: false,
    conductText: "good",
    completedOverrideNote: "",
    designation: "",
    workLocation: "Coimbatore",
    dateOfJoining: "",
    employmentType: "Full-time",
    annualCtcDigits: "",
    annualCtcWords: "",
    probationPeriod: "6 Months",
    noticePeriod: "60 Days",
    reportingTo: "Founder & Managing Director",
    workingDaysHours: "Monday to Saturday, 9:30 AM – 6:00 PM",
    acceptBy: "",
    salaryBreakupRows: [] as Array<{ component: string; monthlyRupees: number; annualRupees: number }>,
    employeeId: "",
    joiningDate: "",
    relievingDate: "",
    isCurrentEmployee: false,
  });

  const [emailForm, setEmailForm] = useState({
    to: "",
    cc: "",
    bcc: "",
    subject: "",
    body: "",
  });

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    sendEmail: boolean;
  }>({ open: false, sendEmail: true });

  const loadExistingBundle = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const [bundleRes, setRes] = await Promise.all([
        fetch(`/api/v2/people/internships/letters/${id}`),
        fetch("/api/v2/people/internships/letter-settings"),
      ]);
      const [bundleJson, setJson] = await Promise.all([
        bundleRes.json(),
        setRes.json(),
      ]);
      if (setJson.success && setJson.settings?.signatories) {
        setSignatories(setJson.settings.signatories);
      }
      if (!bundleJson.success) throw new Error(bundleJson.error || "Failed to load");

      setLetterId(id);
      setLetterRecord(bundleJson.letter);
      if (bundleJson.letter?.draftData) {
        setDraft(bundleJson.letter.draftData);
      }
      if (bundleJson.emailPreview) {
        setEmailForm(bundleJson.emailPreview);
      }
      setStep("PREVIEW");
    } catch (e: any) {
      toast.error(e?.message || "Failed to load letter details");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPrefill = useCallback(
    async (
      docType: LetterDocumentType,
      pId?: string | null,
      aId?: string | null,
      empId?: string | null
    ) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ prefill: "1", documentType: docType });
        if (pId) qs.set("personId", pId);
        if (aId) qs.set("applicationId", aId);
        if (empId) qs.set("hrEmployeeId", empId);

        const [preRes, setRes, pplRes, empRes] = await Promise.all([
          fetch(`/api/v2/people/internships/letters?${qs.toString()}`),
          fetch("/api/v2/people/internships/letter-settings"),
          fetch("/api/v2/people/profiles?limit=200"),
          fetch("/api/v2/people/hr-employees"),
        ]);
        const [preJson, setJson, pplJson, empJson] = await Promise.all([
          preRes.json(),
          setRes.json(),
          pplRes.json(),
          empRes.json(),
        ]);
        if (setJson.success && setJson.settings?.signatories) {
          setSignatories(setJson.settings.signatories);
        }
        if (pplJson.success) setPeopleList(pplJson.profiles || pplJson.people || []);
        if (empJson.success) setHrEmployees(empJson.employees || []);
        if (preJson.success && preJson.prefill) {
          setDraft(preJson.prefill);
          setMissingFields(preJson.missingFields || []);
        }
      } catch (e: any) {
        toast.error(e?.message || "Failed to load prefill");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    setMissingFields([]);
    if (initialLetterId) {
      loadExistingBundle(initialLetterId);
    } else {
      setLetterId(null);
      setLetterRecord(null);
      setStep("FORM");
      loadPrefill(initialDocumentType, personId, applicationId, hrEmployeeId);
    }
  }, [
    open,
    initialLetterId,
    initialDocumentType,
    personId,
    applicationId,
    hrEmployeeId,
    loadExistingBundle,
    loadPrefill,
  ]);

  async function handleSaveDraft(goToPreview: boolean) {
    setSavingDraft(true);
    setMissingFields([]);
    try {
      const payload = {
        ...draft,
        durationWeeks: draft.durationWeeks ? Number(draft.durationWeeks) : undefined,
        stipendAmount: draft.stipendAmount ? Number(draft.stipendAmount) : 0,
        annualCtcDigits: draft.annualCtcDigits ? Number(draft.annualCtcDigits) : undefined,
      };
      const url = letterId
        ? `/api/v2/people/internships/letters/${letterId}`
        : "/api/v2/people/internships/letters";
      const method = letterId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.missingFields) setMissingFields(json.missingFields);
        throw new Error(json.error || "Cannot save draft");
      }
      const savedId = json.draft?.id || letterId;
      toast.success("Draft saved (no number allocated, no email sent)");
      onSuccess?.();
      if (goToPreview && savedId) {
        await loadExistingBundle(savedId);
      } else {
        onOpenChange(false);
      }
    } catch (e: any) {
      toast.error(e?.message || "Draft validation failed");
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleApproveExecute() {
    if (!letterId) return;
    setApproving(true);
    try {
      const res = await fetch(`/api/v2/people/internships/letters/${letterId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sendEmail: confirmDialog.sendEmail,
          emailOverrides: emailForm,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.missingFields) setMissingFields(json.missingFields);
        throw new Error(json.error || "Approval failed");
      }

      setConfirmDialog({ open: false, sendEmail: true });
      if (confirmDialog.sendEmail) {
        if (json.letter?.status === "APPROVED_SENT") {
          toast.success(`Approved & Emailed (${json.letter.letterNo})`);
        } else {
          toast.warning(
            `Approved as ${json.letter?.letterNo}, but email failed (${json.letter?.lastEmailError || "check settings"}). Use Retry Send.`
          );
        }
      } else {
        toast.success(`Approved for hand delivery (${json.letter?.letterNo}) — no email sent`);
      }

      await loadExistingBundle(letterId);
      onSuccess?.();
    } catch (e: any) {
      toast.error(e?.message || "Approval failed");
    } finally {
      setApproving(false);
    }
  }

  async function handleSendOrRetry() {
    if (!letterId) return;
    setResending(true);
    try {
      const res = await fetch(`/api/v2/people/internships/letters/${letterId}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailOverrides: emailForm }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.error || "Email dispatch failed");
      } else {
        toast.success(`Sent stored PDF (${json.letterNo}) successfully`);
        await loadExistingBundle(letterId);
        onSuccess?.();
      }
    } catch (e: any) {
      toast.error(e?.message || "Email dispatch failed");
    } finally {
      setResending(false);
    }
  }

  const docLabel = DOC_TYPE_LABELS[draft.documentType as LetterDocumentType] || draft.documentType;
  const isApproved =
    letterRecord &&
    letterRecord.status !== "DRAFT";

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {letterRecord?.letterNo
                  ? `${docLabel} — ${letterRecord.letterNo}`
                  : `Draft: ${docLabel}`}
              </span>
              {letterRecord?.status && (
                <Badge variant="outline">{letterRecord.status}</Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" /> Loading document workspace...
            </div>
          ) : step === "FORM" && !isApproved ? (
            <div className="space-y-4 text-xs">
              {missingFields.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Required fields missing (block saving until filled):
                  </div>
                  <ul className="list-disc pl-5">
                    {missingFields.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Selector Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border">
                <div>
                  <Label className="text-xs">Document Type *</Label>
                  <select
                    value={draft.documentType}
                    onChange={(e) => {
                      const next = e.target.value as LetterDocumentType;
                      loadPrefill(next, draft.personId, draft.applicationId, draft.hrEmployeeId);
                    }}
                    className="w-full h-9 rounded border bg-white px-2"
                  >
                    <option value="INTERNSHIP_OFFER">Internship Offer (TTPL/INT)</option>
                    <option value="FULL_TIME_OFFER">Full-Time Offer (TTPL/OFR)</option>
                    <option value="INTERNSHIP_CERTIFICATE">Internship Certificate (TTPL/ICERT)</option>
                    <option value="EXPERIENCE_CERTIFICATE">Experience Certificate (TTPL/EXP)</option>
                    <option value="BONAFIDE_LETTER">Bonafide Letter (TTPL/BON)</option>
                  </select>
                </div>

                <div>
                  <Label className="text-xs">Prefill from People Registry</Label>
                  <select
                    value={draft.personId || ""}
                    onChange={(e) =>
                      loadPrefill(draft.documentType, e.target.value, draft.applicationId, draft.hrEmployeeId)
                    }
                    className="w-full h-9 rounded border bg-white px-2"
                  >
                    <option value="">-- Manual / Current --</option>
                    {peopleList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.personNo} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {draft.documentType === "EXPERIENCE_CERTIFICATE" ? (
                  <div>
                    <Label className="text-xs">Prefill Read-Only HR Employee</Label>
                    <select
                      value={draft.hrEmployeeId || ""}
                      onChange={(e) =>
                        loadPrefill(draft.documentType, draft.personId, null, e.target.value)
                      }
                      className="w-full h-9 rounded border bg-white px-2"
                    >
                      <option value="">-- Enter Manually --</option>
                      {hrEmployees.map((emp) => (
                        <option key={emp.id} value={emp.employeeId}>
                          {emp.employeeId} — {emp.fullName} ({emp.designation})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <Label className="text-xs">Authorized Signatory *</Label>
                    <select
                      value={draft.signatoryChoice || "A"}
                      onChange={(e) =>
                        setDraft({ ...draft, signatoryChoice: e.target.value })
                      }
                      className="w-full h-9 rounded border bg-white px-2"
                    >
                      {signatories.map((s) => (
                        <option key={s.id} value={s.id}>
                          Signatory {s.id}: {s.name} ({s.designation})
                        </option>
                      ))}
                      <option value="BOTH">Both Signatories (Side by Side)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Common Identity & Salutation/Pronoun */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <Label className="text-xs">Salutation *</Label>
                  <select
                    value={draft.salutation}
                    onChange={(e) => setDraft({ ...draft, salutation: e.target.value })}
                    className="w-full h-9 rounded border bg-white px-2"
                  >
                    <option value="">Select...</option>
                    <option value="Mr.">Mr.</option>
                    <option value="Ms.">Ms.</option>
                    <option value="Mrs.">Mrs.</option>
                    <option value="Dr.">Dr.</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs">Full Name *</Label>
                  <Input
                    value={draft.fullNameOnly}
                    onChange={(e) => setDraft({ ...draft, fullNameOnly: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">Pronoun *</Label>
                  <select
                    value={draft.pronoun || "they"}
                    onChange={(e) => setDraft({ ...draft, pronoun: e.target.value })}
                    className="w-full h-9 rounded border bg-white px-2"
                  >
                    <option value="he">he / him / his</option>
                    <option value="she">she / her / her</option>
                    <option value="they">they / them / their</option>
                  </select>
                </div>
                <div>
                  <Label className="text-xs">Email</Label>
                  <Input
                    type="email"
                    value={draft.candidateEmail || ""}
                    onChange={(e) => setDraft({ ...draft, candidateEmail: e.target.value })}
                  />
                </div>
              </div>

              {draft.documentType === "EXPERIENCE_CERTIFICATE" && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Authorized Signatory *</Label>
                    <select
                      value={draft.signatoryChoice || "A"}
                      onChange={(e) =>
                        setDraft({ ...draft, signatoryChoice: e.target.value })
                      }
                      className="w-full h-9 rounded border bg-white px-2"
                    >
                      {signatories.map((s) => (
                        <option key={s.id} value={s.id}>
                          Signatory {s.id}: {s.name} ({s.designation})
                        </option>
                      ))}
                      <option value="BOTH">Both Signatories (Side by Side)</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Employee ID (e.g. TT-EMP-001) *</Label>
                    <Input
                      value={draft.employeeId || ""}
                      onChange={(e) => setDraft({ ...draft, employeeId: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* INTERNSHIP_OFFER / BONAFIDE_LETTER / INTERNSHIP_CERTIFICATE FIELDS */}
              {(draft.documentType === "INTERNSHIP_OFFER" ||
                draft.documentType === "BONAFIDE_LETTER" ||
                draft.documentType === "INTERNSHIP_CERTIFICATE") && (
                <div className="space-y-3 border-t pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Register Number *</Label>
                      <Input
                        value={draft.registerNumber || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, registerNumber: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Institution *</Label>
                      <Input
                        value={draft.institution || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, institution: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">City</Label>
                      <Input
                        value={draft.city || ""}
                        onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Degree *</Label>
                      <Input
                        placeholder="B.E."
                        value={draft.degree || ""}
                        onChange={(e) => setDraft({ ...draft, degree: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Department *</Label>
                      <Input
                        value={draft.department || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, department: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Year of Study *</Label>
                      <Input
                        placeholder="III Year"
                        value={draft.yearOfStudy || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, yearOfStudy: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Role *</Label>
                      <Input
                        value={draft.role || ""}
                        onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Duration (Weeks) *</Label>
                      <Input
                        type="number"
                        min={1}
                        value={draft.durationWeeks || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, durationWeeks: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Start Date *</Label>
                      <Input
                        type="date"
                        value={draft.startDate || ""}
                        onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                      />
                    </div>
                  </div>

                  {(draft.documentType === "INTERNSHIP_OFFER" ||
                    draft.documentType === "BONAFIDE_LETTER") ? (
                    <div className="flex flex-wrap gap-4 items-center bg-slate-50 p-2.5 rounded border">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={draft.showModeRow}
                          onChange={(e) =>
                            setDraft({ ...draft, showModeRow: e.target.checked })
                          }
                        />
                        Show Mode ({draft.modeLabel || "Onsite"})
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={draft.showStipendRow}
                          onChange={(e) =>
                            setDraft({ ...draft, showStipendRow: e.target.checked })
                          }
                        />
                        Show Stipend ({draft.isPaid ? `Rs.${draft.stipendAmount}` : "Unpaid"})
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={draft.ndaRequired}
                          onChange={(e) =>
                            setDraft({ ...draft, ndaRequired: e.target.checked })
                          }
                        />
                        Include Confidentiality Clause
                      </label>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs">End Date *</Label>
                        <Input
                          type="date"
                          value={draft.endDate || ""}
                          onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Performance (Optional)</Label>
                        <Input
                          value={draft.performanceText || ""}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              performanceText: e.target.value,
                              showPerformanceRow: Boolean(e.target.value.trim()),
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="text-xs">Project(s) Worked On *</Label>
                        <Input
                          value={draft.projectsText || ""}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              projectsText: e.target.value,
                              projectSummary: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Conduct *</Label>
                        <select
                          value={draft.conductText || "good"}
                          onChange={(e) =>
                            setDraft({ ...draft, conductText: e.target.value })
                          }
                          className="w-full h-9 rounded border bg-white px-2"
                        >
                          <option value="good">good</option>
                          <option value="very good">very good</option>
                          <option value="excellent">excellent</option>
                          <option value="exemplary">exemplary</option>
                        </select>
                      </div>
                      <div>
                        <Label className="text-xs">
                          Completion Override Note (only if application not yet COMPLETED)
                        </Label>
                        <Input
                          value={draft.completedOverrideNote || ""}
                          onChange={(e) =>
                            setDraft({ ...draft, completedOverrideNote: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* FULL_TIME_OFFER FIELDS */}
              {draft.documentType === "FULL_TIME_OFFER" && (
                <div className="space-y-3 border-t pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Designation *</Label>
                      <Input
                        value={draft.designation || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, designation: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Department *</Label>
                      <Input
                        value={draft.department || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, department: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Work Location *</Label>
                      <Input
                        value={draft.workLocation || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, workLocation: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Date of Joining *</Label>
                      <Input
                        type="date"
                        value={draft.dateOfJoining || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, dateOfJoining: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Employment Type *</Label>
                      <Input
                        value={draft.employmentType || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, employmentType: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Annual CTC (Rs. Digits) *</Label>
                      <Input
                        type="number"
                        value={draft.annualCtcDigits || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, annualCtcDigits: e.target.value })
                        }
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Annual CTC (In Words) *</Label>
                      <Input
                        placeholder="Rupees Six Lakhs Only"
                        value={draft.annualCtcWords || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, annualCtcWords: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Accept By Date *</Label>
                      <Input
                        type="date"
                        value={draft.acceptBy || ""}
                        onChange={(e) => setDraft({ ...draft, acceptBy: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Probation Period *</Label>
                      <Input
                        value={draft.probationPeriod || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, probationPeriod: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Notice Period *</Label>
                      <Input
                        value={draft.noticePeriod || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, noticePeriod: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Reporting To *</Label>
                      <Input
                        value={draft.reportingTo || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, reportingTo: e.target.value })
                        }
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Label className="text-xs">Working Days / Hours *</Label>
                      <Input
                        value={draft.workingDaysHours || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, workingDaysHours: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  {/* Optional Annexure A Salary Breakup */}
                  <div className="border rounded-lg p-3 bg-slate-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        Annexure A Salary Breakup (Optional Page 2 — only included if rows added)
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            salaryBreakupRows: [
                              ...(draft.salaryBreakupRows || []),
                              { component: "Basic Salary", monthlyRupees: 0, annualRupees: 0 },
                            ],
                          })
                        }
                      >
                        <Plus className="w-3 h-3 mr-1" /> Add Row
                      </Button>
                    </div>
                    {(draft.salaryBreakupRows || []).map((row: any, idx: number) => (
                      <div key={idx} className="grid grid-cols-7 gap-2 items-center">
                        <Input
                          className="col-span-3 bg-white"
                          placeholder="Component"
                          value={row.component}
                          onChange={(e) => {
                            const next = [...draft.salaryBreakupRows];
                            next[idx] = { ...row, component: e.target.value };
                            setDraft({ ...draft, salaryBreakupRows: next });
                          }}
                        />
                        <Input
                          className="col-span-2 bg-white"
                          type="number"
                          placeholder="Monthly"
                          value={row.monthlyRupees}
                          onChange={(e) => {
                            const next = [...draft.salaryBreakupRows];
                            const m = Number(e.target.value || 0);
                            next[idx] = { ...row, monthlyRupees: m, annualRupees: m * 12 };
                            setDraft({ ...draft, salaryBreakupRows: next });
                          }}
                        />
                        <Input
                          className="col-span-1 bg-white"
                          type="number"
                          placeholder="Annual"
                          value={row.annualRupees}
                          onChange={(e) => {
                            const next = [...draft.salaryBreakupRows];
                            next[idx] = { ...row, annualRupees: Number(e.target.value || 0) };
                            setDraft({ ...draft, salaryBreakupRows: next });
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const next = draft.salaryBreakupRows.filter(
                              (_: any, i: number) => i !== idx
                            );
                            setDraft({ ...draft, salaryBreakupRows: next });
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-500" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* EXPERIENCE_CERTIFICATE FIELDS */}
              {draft.documentType === "EXPERIENCE_CERTIFICATE" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t pt-3">
                  <div>
                    <Label className="text-xs">Designation *</Label>
                    <Input
                      value={draft.designation || ""}
                      onChange={(e) =>
                        setDraft({ ...draft, designation: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Department *</Label>
                    <Input
                      value={draft.department || ""}
                      onChange={(e) =>
                        setDraft({ ...draft, department: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Date of Joining *</Label>
                    <Input
                      type="date"
                      value={draft.joiningDate || ""}
                      onChange={(e) =>
                        setDraft({ ...draft, joiningDate: e.target.value })
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-4">
                    <input
                      type="checkbox"
                      checked={draft.isCurrentEmployee}
                      onChange={(e) =>
                        setDraft({ ...draft, isCurrentEmployee: e.target.checked })
                      }
                    />
                    <span>Currently Employed (&quot;since JoiningDate&quot;)</span>
                  </div>
                  {!draft.isCurrentEmployee && (
                    <div>
                      <Label className="text-xs">Date of Relieving *</Label>
                      <Input
                        type="date"
                        value={draft.relievingDate || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, relievingDate: e.target.value })
                        }
                      />
                    </div>
                  )}
                  <div className="sm:col-span-3">
                    <Label className="text-xs">Conduct (default: good) *</Label>
                    <select
                      value={draft.conductText || "good"}
                      onChange={(e) =>
                        setDraft({ ...draft, conductText: e.target.value })
                      }
                      className="w-full h-9 rounded border bg-white px-2"
                    >
                      <option value="good">good</option>
                      <option value="very good">very good</option>
                      <option value="excellent">excellent</option>
                      <option value="exemplary">exemplary</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button
                  variant="outline"
                  disabled={savingDraft}
                  onClick={() => handleSaveDraft(false)}
                >
                  Save Draft Only
                </Button>
                <Button
                  disabled={savingDraft}
                  onClick={() => handleSaveDraft(true)}
                  className="bg-[#1F2A44] hover:bg-[#162036] text-white"
                >
                  {savingDraft && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                  Save Draft &amp; Side-by-Side Preview
                </Button>
              </div>
            </div>
          ) : (
            /* STEP B: SIDE-BY-SIDE A4 PREVIEW + EMAIL COMPOSER */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
              {/* Left: PDF Preview / Stored PDF */}
              <div className="lg:col-span-7 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1F2A44]">
                    {isApproved
                      ? `Official Stored PDF (${letterRecord?.letterNo})`
                      : "Draft Preview (DRAFT – NOT VALID, Signature applied only on approval)"}
                  </span>
                  {!isApproved && (
                    <Button size="sm" variant="outline" onClick={() => setStep("FORM")}>
                      Edit Draft Fields
                    </Button>
                  )}
                </div>
                {letterId && (
                  <iframe
                    src={
                      isApproved
                        ? `/api/v2/people/internships/letters/${letterId}/download`
                        : `/api/v2/people/internships/letters/${letterId}/preview-pdf`
                    }
                    title="Document PDF Preview"
                    className="w-full h-[640px] rounded-lg border bg-slate-100"
                  />
                )}
              </div>

              {/* Right: Email Preview + Approval / Send Controls */}
              <div className="lg:col-span-5 space-y-4">
                <div className="border rounded-xl p-4 space-y-3 bg-slate-50/70">
                  <div className="flex items-center gap-2 font-semibold text-sm text-[#1F2A44]">
                    <Mail className="w-4 h-4 text-[#E87722]" />
                    Email Dispatch (Sent ONLY on Manual Approve)
                  </div>

                  <div>
                    <Label className="text-xs">To (Candidate / Employee) *</Label>
                    <Input
                      value={emailForm.to}
                      onChange={(e) => setEmailForm({ ...emailForm, to: e.target.value })}
                      className="bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">CC (Auto includes Guardian if minor)</Label>
                      <Input
                        value={emailForm.cc}
                        onChange={(e) => setEmailForm({ ...emailForm, cc: e.target.value })}
                        className="bg-white"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">BCC (Office Archive)</Label>
                      <Input
                        value={emailForm.bcc}
                        onChange={(e) => setEmailForm({ ...emailForm, bcc: e.target.value })}
                        className="bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Subject</Label>
                    <Input
                      value={emailForm.subject}
                      onChange={(e) =>
                        setEmailForm({ ...emailForm, subject: e.target.value })
                      }
                      className="bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Email Body</Label>
                    <textarea
                      rows={6}
                      value={emailForm.body}
                      onChange={(e) => setEmailForm({ ...emailForm, body: e.target.value })}
                      className="w-full border rounded-md p-2 bg-white"
                    />
                  </div>

                  {!isApproved ? (
                    <div className="space-y-2 pt-2">
                      <Button
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                        disabled={approving}
                        onClick={() => setConfirmDialog({ open: true, sendEmail: true })}
                      >
                        <Send className="w-3.5 h-3.5 mr-1.5" />
                        Approve &amp; Send Email
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full"
                        disabled={approving}
                        onClick={() => setConfirmDialog({ open: true, sendEmail: false })}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        Approve Only (Don&apos;t Send Email — Hand Delivery)
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-2">
                      {letterRecord?.lastEmailError && (
                        <div className="rounded bg-amber-50 border border-amber-200 p-2 text-amber-800">
                          Last email error: {letterRecord.lastEmailError}
                        </div>
                      )}
                      {letterRecord?.status !== "REVOKED" && (
                        <Button
                          className="w-full bg-[#1F2A44] text-white"
                          disabled={resending}
                          onClick={handleSendOrRetry}
                        >
                          {resending ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          {letterRecord?.status === "APPROVED_SENT"
                            ? "Resend Same Stored PDF"
                            : "Retry Send Stored PDF"}
                        </Button>
                      )}
                      <div className="flex gap-2">
                        <a
                          href={`/api/v2/people/internships/letters/${letterId}/download`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1"
                        >
                          <Button variant="outline" className="w-full">
                            <Download className="w-3.5 h-3.5 mr-1" /> Download PDF
                          </Button>
                        </a>
                        {letterRecord?.verificationId && (
                          <a
                            href={`/people-public/verify/letter/${letterRecord.verificationId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1"
                          >
                            <Button variant="outline" className="w-full">
                              <ExternalLink className="w-3.5 h-3.5 mr-1" /> Verify Page
                            </Button>
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* EXPLICIT CONFIRMATION DIALOG */}
      <Dialog
        open={confirmDialog.open}
        onOpenChange={(v) => setConfirmDialog((p) => ({ ...p, open: v }))}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmDialog.sendEmail
                ? "Confirm Approval & Email Dispatch"
                : "Confirm Approval (No Email)"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-slate-700">
            {confirmDialog.sendEmail ? (
              <p>
                Send <strong>{docLabel}</strong> to{" "}
                <strong className="text-[#1F2A44]">{emailForm.to || "(no recipient set)"}</strong> for{" "}
                <strong>
                  {draft.salutation} {draft.fullNameOnly}
                </strong>
                ?
              </p>
            ) : (
              <p>
                Approve <strong>{docLabel}</strong> for{" "}
                <strong>
                  {draft.salutation} {draft.fullNameOnly}
                </strong>{" "}
                without emailing? An official reference number and signed PDF will be created.
              </p>
            )}
            <p className="text-xs text-slate-500">
              This allocates an immutable sequential reference number, composites the
              encrypted server signatory image(s), locks PDF editing, and stores the SHA-256 hash.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setConfirmDialog((p) => ({ ...p, open: false }))}
              >
                Cancel
              </Button>
              <Button
                disabled={approving || (confirmDialog.sendEmail && !emailForm.to.trim())}
                onClick={handleApproveExecute}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {approving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                OK, Confirm
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
