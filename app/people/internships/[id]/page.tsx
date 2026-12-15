"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Download, ExternalLink, FileCheck2, FileText, Plus } from "lucide-react";
import { INTERNSHIP_STAGES } from "@/lib/people/internshipService";
import { LetterWorkflowModal } from "@/components/people/LetterWorkflowModal";
import type { LetterDocumentType } from "@/lib/people/letterSettingsService";

export default function InternshipApplicationDetailPage() {
  const params = useParams();
  const id = String(params?.id || "");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [programs, setPrograms] = useState<any[]>([]);
  const [issuedLetters, setIssuedLetters] = useState<any[]>([]);
  const [letterModalOpen, setLetterModalOpen] = useState(false);
  const [letterModalId, setLetterModalId] = useState<string | null>(null);
  const [letterModalType, setLetterModalType] = useState<LetterDocumentType>("INTERNSHIP_OFFER");

  // Form states
  const [interview, setInterview] = useState({
    scheduledAt: "",
    mode: "ONSITE_COIMBATORE",
    interviewer: "",
    technicalScore: "",
    communicationScore: "",
    recommendation: "YES",
    notes: "",
  });
  const [mentorName, setMentorName] = useState("");
  const [mentorEmployeeId, setMentorEmployeeId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [weekSummary, setWeekSummary] = useState("");
  const [weekNo, setWeekNo] = useState("1");
  const [mentorReviewNotes, setMentorReviewNotes] = useState("");
  const [rubric, setRubric] = useState({
    technical: "20",
    punctuality: "20",
    teamwork: "20",
    learning: "20",
    remarks: "",
  });

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [detailRes, progRes, ltrRes] = await Promise.all([
        fetch(`/api/v2/people/internships/applications/${id}`),
        fetch("/api/v2/people/internships/programs"),
        fetch(`/api/v2/people/internships/letters?applicationId=${encodeURIComponent(id)}`),
      ]);
      const [detailJson, progJson, ltrJson] = await Promise.all([
        detailRes.json(),
        progRes.json(),
        ltrRes.json(),
      ]);
      if (ltrJson.success) {
        setIssuedLetters(ltrJson.letters || []);
      }
      if (detailJson.success) {
        setData(detailJson);
        const app = detailJson.application;
        setMentorName(app.mentorName || "");
        setMentorEmployeeId(app.mentorEmployeeId || "");
        setStartDate(app.startDate || "");
        setEndDate(app.endDate || "");
        if (app.interview) {
          setInterview({
            scheduledAt: app.interview.scheduledAt || "",
            mode: app.interview.mode || "ONSITE_COIMBATORE",
            interviewer: app.interview.interviewer || "",
            technicalScore: String(app.interview.technicalScore || ""),
            communicationScore: String(app.interview.communicationScore || ""),
            recommendation: app.interview.recommendation || "YES",
            notes: app.interview.notes || "",
          });
        }
        if (app.evaluation) {
          setRubric({
            technical: String(app.evaluation.technical ?? 20),
            punctuality: String(app.evaluation.punctuality ?? 20),
            teamwork: String(app.evaluation.teamwork ?? 20),
            learning: String(app.evaluation.learning ?? 20),
            remarks: app.evaluation.remarks || "",
          });
        }
      }
      if (progJson.success) setPrograms(progJson.programs || []);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const patchApplication = async (payload: Record<string, any>, okMsg: string) => {
    const res = await fetch(`/api/v2/people/internships/applications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      toast.error(json.error || "Update failed");
      return;
    }
    toast.success(okMsg);
    load();
  };

  if (loading) return <LoadingSkeleton type="card" />;
  if (!data?.application) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <p className="text-sm">Application not found.</p>
      </div>
    );
  }

  const { application: app, person, employees = [], siblingApplications = [] } = data;
  const checklist = app.joiningChecklist || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/people/internships">
            <Button variant="outline" size="sm">
              <ArrowLeft className="w-4 h-4 mr-1" /> Pipeline
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{person?.name}</h1>
              <Badge variant="outline" className="font-mono">
                {app.applicationNo}
              </Badge>
              <Badge>{app.stage}</Badge>
            </div>
            <p className="text-xs text-slate-500">
              <Link href={`/people/registry/${app.personId}`} className="underline">
                {person?.personNo}
              </Link>{" "}
              • {app.mappedProgramName || app.targetRole} • Source: {app.source}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={app.stage}
            onChange={(e) =>
              patchApplication({ stage: e.target.value }, `Moved to ${e.target.value}`)
            }
            className="h-9 rounded-md border bg-white px-3 text-xs font-medium"
          >
            {INTERNSHIP_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <a
            href={`/api/v2/people/internships/applications/${id}/offer-pdf`}
            target="_blank"
            rel="noreferrer"
          >
            <Button size="sm" variant="outline">
              <FileText className="w-4 h-4 mr-1.5" /> Offer Letter PDF
            </Button>
          </a>
          <a
            href={`/api/v2/people/internships/applications/${id}/college-letter-pdf?type=BONAFIDE`}
            target="_blank"
            rel="noreferrer"
          >
            <Button size="sm" variant="outline">
              Bonafide PDF
            </Button>
          </a>
          <a
            href={`/api/v2/people/internships/applications/${id}/college-letter-pdf?type=ATTENDANCE`}
            target="_blank"
            rel="noreferrer"
          >
            <Button size="sm" variant="outline">
              Attendance Letter PDF
            </Button>
          </a>
          <a
            href={`/api/v2/people/internships/applications/${id}/college-letter-pdf?type=COMPLETION`}
            target="_blank"
            rel="noreferrer"
          >
            <Button size="sm" variant="outline">
              Completion Letter PDF
            </Button>
          </a>
        </div>
      </div>

      {siblingApplications.length > 1 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs flex flex-wrap items-center gap-2">
          <span className="font-semibold text-blue-900">
            All applications from {person?.name}:
          </span>
          {siblingApplications.map((s: any) => (
            <Link
              key={s.id}
              href={`/people/internships/${s.id}`}
              className={`px-2.5 py-1 rounded border ${
                s.id === id
                  ? "bg-navy text-white border-navy"
                  : "bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {s.applicationNo} ({s.targetRole} • {s.stage})
            </Link>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Program Mapping, Dates & Mentor */}
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
          <h2 className="font-semibold text-sm">Program, Dates &amp; Mentor</h2>
          <div className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Mapped Internship Program</Label>
              <select
                value={app.programId || ""}
                onChange={(e) =>
                  patchApplication({ programId: e.target.value }, "Program mapped")
                }
                className="w-full h-9 rounded border px-2"
              >
                <option value="">-- Select Program --</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Start Date</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">End Date</Label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Link Existing Employee Mentor</Label>
                <select
                  value={mentorEmployeeId}
                  onChange={(e) => {
                    const emp = employees.find((x: any) => x.id === e.target.value);
                    setMentorEmployeeId(e.target.value);
                    if (emp) setMentorName(`${emp.firstName} ${emp.lastName}`);
                  }}
                  className="w-full h-9 rounded border px-2"
                >
                  <option value="">Free-text mentor</option>
                  {employees.map((e: any) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeId} — {e.firstName} {e.lastName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Mentor Name</Label>
                <Input
                  value={mentorName}
                  onChange={(e) => setMentorName(e.target.value)}
                />
              </div>
            </div>
            <Button
              size="sm"
              onClick={() =>
                patchApplication(
                  { startDate, endDate, mentorName, mentorEmployeeId },
                  "Dates & mentor saved"
                )
              }
            >
              Save Schedule &amp; Mentor
            </Button>
          </div>
        </div>

        {/* Interview & Scorecard */}
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-semibold text-sm">Interview Schedule &amp; Scorecard</h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <Label className="text-xs">Interview Date/Time</Label>
              <Input
                type="datetime-local"
                value={interview.scheduledAt}
                onChange={(e) =>
                  setInterview({ ...interview, scheduledAt: e.target.value })
                }
              />
            </div>
            <div>
              <Label className="text-xs">Interviewer</Label>
              <Input
                value={interview.interviewer}
                onChange={(e) =>
                  setInterview({ ...interview, interviewer: e.target.value })
                }
              />
            </div>
            <div>
              <Label className="text-xs">Technical Score (/10)</Label>
              <Input
                type="number"
                min={0}
                max={10}
                value={interview.technicalScore}
                onChange={(e) =>
                  setInterview({ ...interview, technicalScore: e.target.value })
                }
              />
            </div>
            <div>
              <Label className="text-xs">Recommendation</Label>
              <select
                value={interview.recommendation}
                onChange={(e) =>
                  setInterview({ ...interview, recommendation: e.target.value })
                }
                className="w-full h-9 rounded border px-2"
              >
                <option value="STRONG_YES">STRONG_YES</option>
                <option value="YES">YES</option>
                <option value="HOLD">HOLD</option>
                <option value="NO">NO</option>
              </select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Interview Notes</Label>
              <Input
                value={interview.notes}
                onChange={(e) => setInterview({ ...interview, notes: e.target.value })}
              />
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => patchApplication({ interview }, "Interview scorecard saved")}
          >
            Save Interview Scorecard
          </Button>
        </div>

        {/* Joining Checklist & NDA */}
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3 text-xs">
          <h2 className="font-semibold text-sm">
            Joining Checklist &amp; Confidentiality NDA
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["idProofVerified", "ID Proof Verified"],
              ["photoReceived", "Photo Received"],
              ["collegeLetterReceived", "College Letter Received"],
              ["safetyBriefingDone", "Lab Safety Briefing Done"],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(checklist[key])}
                  onChange={(e) =>
                    patchApplication(
                      {
                        joiningChecklist: {
                          ...checklist,
                          [key]: e.target.checked,
                        },
                      },
                      "Checklist updated"
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
            <label className="flex items-center gap-2 font-semibold text-amber-900">
              <input
                type="checkbox"
                checked={Boolean(app.ndaAccepted)}
                onChange={(e) =>
                  patchApplication(
                    { ndaAccepted: e.target.checked },
                    e.target.checked ? "NDA accepted" : "NDA unchecked"
                  )
                }
              />
              NDA Accepted (Customer design files, schematics &amp; BOMs are confidential)
            </label>
            {app.ndaAcceptedAt && (
              <div className="text-[11px] text-amber-800">
                Accepted on {new Date(app.ndaAcceptedAt).toLocaleString()}
              </div>
            )}
          </div>
        </div>

        {/* Final Evaluation Rubric */}
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm">Final Evaluation Rubric (/100)</h2>
            {app.evaluation && (
              <Badge className="bg-emerald-100 text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                {app.evaluation.totalScore}/100 ({app.evaluation.grade})
              </Badge>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["technical", "Technical (/25)"],
              ["punctuality", "Punctuality (/25)"],
              ["teamwork", "Teamwork (/25)"],
              ["learning", "Learning (/25)"],
            ].map(([field, label]) => (
              <div key={field}>
                <Label className="text-xs">{label}</Label>
                <Input
                  type="number"
                  min={0}
                  max={25}
                  value={(rubric as any)[field]}
                  onChange={(e) =>
                    setRubric({ ...rubric, [field]: e.target.value })
                  }
                />
              </div>
            ))}
            <div className="col-span-2">
              <Label className="text-xs">Remarks</Label>
              <Input
                value={rubric.remarks}
                onChange={(e) => setRubric({ ...rubric, remarks: e.target.value })}
              />
            </div>
          </div>
          <Button
            size="sm"
            onClick={() =>
              patchApplication(
                {
                  evaluationRubric: {
                    technical: Number(rubric.technical) || 0,
                    punctuality: Number(rubric.punctuality) || 0,
                    teamwork: Number(rubric.teamwork) || 0,
                    learning: Number(rubric.learning) || 0,
                    remarks: rubric.remarks,
                  },
                },
                "Final evaluation saved"
              )
            }
          >
            Save Evaluation Score
          </Button>
        </div>

        {/* Tasks & Weekly Reports */}
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3 text-xs">
          <h2 className="font-semibold text-sm">Assigned Tasks / Projects</h2>
          <div className="flex gap-2">
            <Input
              placeholder="New task title..."
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
            />
            <Input
              type="date"
              className="w-36"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
            />
            <Button
              size="sm"
              onClick={() => {
                if (!taskTitle.trim()) return;
                patchApplication(
                  { addTask: { title: taskTitle, dueDate: taskDue } },
                  "Task added"
                );
                setTaskTitle("");
              }}
            >
              <Plus className="w-3.5 h-3.5" />
            </Button>
          </div>
          <div className="space-y-1.5">
            {(app.tasks || []).map((t: any) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded border p-2"
              >
                <span>
                  {t.title} {t.dueDate ? `(Due: ${t.dueDate})` : ""}
                </span>
                <select
                  value={t.status}
                  onChange={(e) => {
                    const updated = (app.tasks || []).map((x: any) =>
                      x.id === t.id ? { ...x, status: e.target.value } : x
                    );
                    patchApplication({ tasks: updated }, "Task status updated");
                  }}
                  className="h-7 rounded border px-1.5 text-[11px]"
                >
                  <option value="TODO">TODO</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="DONE">DONE</option>
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3 text-xs">
          <h2 className="font-semibold text-sm">Weekly Reports &amp; Mentor Reviews</h2>
          <div className="flex gap-2">
            <Input
              type="number"
              min={1}
              className="w-16"
              value={weekNo}
              onChange={(e) => setWeekNo(e.target.value)}
              placeholder="Wk"
            />
            <Input
              placeholder="Weekly work summary..."
              value={weekSummary}
              onChange={(e) => setWeekSummary(e.target.value)}
            />
            <Input
              placeholder="Mentor review..."
              value={mentorReviewNotes}
              onChange={(e) => setMentorReviewNotes(e.target.value)}
            />
            <Button
              size="sm"
              onClick={() => {
                if (!weekSummary.trim()) return;
                patchApplication(
                  {
                    addWeeklyReport: {
                      weekNumber: Number(weekNo) || 1,
                      summary: weekSummary,
                      mentorComments: mentorReviewNotes,
                    },
                  },
                  "Weekly report added"
                );
                setWeekSummary("");
                setMentorReviewNotes("");
              }}
            >
              <Plus className="w-3.5 h-3.5" />
            </Button>
          </div>
              <div className="space-y-1.5">
            {(app.weeklyReports || []).map((w: any) => (
              <div key={w.id} className="rounded border p-2">
                <div className="font-semibold">
                  Week {w.weekNumber} ({w.weekStart})
                </div>
                <div>{w.summary}</div>
                {w.mentorComments && (
                  <div className="text-slate-500 mt-0.5">
                    Mentor review: {w.mentorComments}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Official Letters & Certificates Workspace */}
      <div className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-sm text-[#1F2A44]">
              Official Letters &amp; Certificates (Manual Approval Required Before Any Email)
            </h2>
            <p className="text-xs text-slate-500">
              Create Draft, preview side-by-side A4 PDF + Email, then confirm manual approval to allocate ref &amp; send.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLetterModalId(null);
                setLetterModalType("INTERNSHIP_OFFER");
                setLetterModalOpen(true);
              }}
            >
              <FileCheck2 className="w-3.5 h-3.5 mr-1.5" /> Create Internship Offer
            </Button>
            <Button
              size="sm"
              className="bg-[#1F2A44] hover:bg-[#162036] text-white"
              onClick={() => {
                setLetterModalId(null);
                setLetterModalType("INTERNSHIP_CERTIFICATE");
                setLetterModalOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Internship Certificate
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b text-left text-slate-600">
              <tr>
                <th className="p-2.5">Ref No.</th>
                <th className="p-2.5">Type &amp; Status</th>
                <th className="p-2.5">Signatory</th>
                <th className="p-2.5">Sent To</th>
                <th className="p-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {issuedLetters.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-slate-500">
                    No drafts or issued letters yet for this application.
                  </td>
                </tr>
              )}
              {issuedLetters.map((ltr) => (
                <tr key={ltr.id}>
                  <td className="p-2.5 font-mono font-semibold text-slate-900">
                    {ltr.letterNo || "DRAFT"}
                  </td>
                  <td className="p-2.5 space-x-1.5">
                    <Badge variant="outline">{ltr.documentType}</Badge>
                    <Badge variant="outline">{ltr.status}</Badge>
                  </td>
                  <td className="p-2.5 text-slate-600">
                    {ltr.signedByText || `Signatory ${ltr.signatoryChoice || "A"}`}
                  </td>
                  <td className="p-2.5 text-slate-600">
                    {(ltr.sentTo || []).join(", ") || "Not sent"}
                  </td>
                  <td className="p-2.5 text-right space-x-1.5 whitespace-nowrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setLetterModalId(ltr.id);
                        setLetterModalType(ltr.documentType);
                        setLetterModalOpen(true);
                      }}
                    >
                      {ltr.status === "DRAFT" ? "Preview / Approve" : "Open"}
                    </Button>
                    {ltr.status !== "DRAFT" && (
                      <>
                        <a
                          href={`/api/v2/people/internships/letters/${ltr.id}/download`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Button size="sm" variant="outline">
                            <Download className="w-3.5 h-3.5 mr-1" /> Stored PDF
                          </Button>
                        </a>
                        {ltr.verificationId && (
                          <a
                            href={`/people-public/verify/letter/${ltr.verificationId}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Button size="sm" variant="ghost">
                              <ExternalLink className="w-3.5 h-3.5 mr-1" /> Verify
                            </Button>
                          </a>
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

      <LetterWorkflowModal
        open={letterModalOpen}
        onOpenChange={setLetterModalOpen}
        initialLetterId={letterModalId}
        initialDocumentType={letterModalType}
        personId={person?.id}
        applicationId={id}
        onSuccess={load}
      />
    </div>
  );
}
