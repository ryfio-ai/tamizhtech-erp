"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  CalendarCheck2,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  Plus,
  Search,
} from "lucide-react";
import { INTERNSHIP_STAGES } from "@/lib/people/internshipService";

type TabKey = "PIPELINE" | "PROGRAMS" | "ATTENDANCE" | "STIPENDS";

export default function PeopleInternshipsPage() {
  const [tab, setTab] = useState<TabKey>("PIPELINE");
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState<any[]>([]);
  const [programs, setPrograms] = useState<any[]>([]);
  const [peopleList, setPeopleList] = useState<any[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [programFilter, setProgramFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [collegeFilter, setCollegeFilter] = useState("");
  const [unmappedOnly, setUnmappedOnly] = useState(false);

  // Add Application Modal
  const [addAppOpen, setAddAppOpen] = useState(false);
  const [savingApp, setSavingApp] = useState(false);
  const [newApp, setNewApp] = useState({
    personId: "",
    programId: "",
    targetRole: "",
    stage: "APPLIED",
    stageNote: "",
    source: "ADMIN_MANUAL",
    startDate: "",
    endDate: "",
  });

  // Add/Edit Program Modal
  const [progOpen, setProgOpen] = useState(false);
  const [savingProg, setSavingProg] = useState(false);
  const [progForm, setProgForm] = useState({
    id: "",
    title: "",
    domain: "",
    duration: "6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: "0",
    seats: "6",
  });

  // Attendance state
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attMap, setAttMap] = useState<Record<string, string>>({});
  const [savingAtt, setSavingAtt] = useState(false);
  const [leaves, setLeaves] = useState<any[]>([]);

  // Stipend state
  const [stipendMonth, setStipendMonth] = useState(
    new Date().toISOString().slice(0, 7)
  );
  const [workingDays, setWorkingDays] = useState("26");
  const [stipendSheet, setStipendSheet] = useState<any>(null);
  const [loadingStipend, setLoadingStipend] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (programFilter !== "ALL") params.set("programId", programFilter);
      if (sourceFilter !== "ALL") params.set("source", sourceFilter);
      if (collegeFilter.trim()) params.set("college", collegeFilter.trim());
      if (unmappedOnly) params.set("unmappedOnly", "true");

      const [appsRes, progRes, pplRes] = await Promise.all([
        fetch(`/api/v2/people/internships/applications?${params}`),
        fetch("/api/v2/people/internships/programs"),
        fetch("/api/v2/people/profiles?limit=200"),
      ]);
      const [appsJson, progJson, pplJson] = await Promise.all([
        appsRes.json(),
        progRes.json(),
        pplRes.json(),
      ]);

      if (appsJson.success) setApplications(appsJson.applications || []);
      if (progJson.success) setPrograms(progJson.programs || []);
      if (pplJson.success) setPeopleList(pplJson.profiles || []);
    } catch {
      toast.error("Failed to load internships data");
    } finally {
      setLoading(false);
    }
  }, [search, programFilter, sourceFilter, collegeFilter, unmappedOnly]);

  useEffect(() => {
    const t = setTimeout(loadAll, 200);
    return () => clearTimeout(t);
  }, [loadAll]);

  const loadAttendanceAndLeaves = useCallback(async () => {
    const [attRes, leavesRes] = await Promise.all([
      fetch(`/api/v2/people/internships/attendance?date=${attDate}`),
      fetch("/api/v2/people/internships/leaves"),
    ]);
    const [attJson, leavesJson] = await Promise.all([
      attRes.json(),
      leavesRes.json(),
    ]);
    if (attJson.success) {
      const map: Record<string, string> = {};
      for (const r of attJson.records || []) {
        map[r.applicationId] = r.status;
      }
      setAttMap(map);
    }
    if (leavesJson.success) setLeaves(leavesJson.leaves || []);
  }, [attDate]);

  useEffect(() => {
    if (tab === "ATTENDANCE") loadAttendanceAndLeaves();
  }, [tab, loadAttendanceAndLeaves]);

  const loadStipends = useCallback(async () => {
    setLoadingStipend(true);
    try {
      const res = await fetch(
        `/api/v2/people/internships/stipends?monthKey=${stipendMonth}&workingDays=${workingDays}`
      );
      const json = await res.json();
      if (json.success) setStipendSheet(json.sheet);
      else toast.error(json.error || "Failed to generate stipend sheet");
    } finally {
      setLoadingStipend(false);
    }
  }, [stipendMonth, workingDays]);

  useEffect(() => {
    if (tab === "STIPENDS") loadStipends();
  }, [tab, loadStipends]);

  const moveStage = async (appId: string, nextStage: string) => {
    const res = await fetch(`/api/v2/people/internships/applications/${appId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: nextStage }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      toast.error(json.error || "Failed to move stage");
      return;
    }
    toast.success(`Moved ${json.application?.applicationNo} to ${nextStage}`);
    loadAll();
  };

  const handleCreateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingApp(true);
    try {
      const res = await fetch("/api/v2/people/internships/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newApp),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to create application");
        return;
      }
      toast.success(`Created ${json.application?.applicationNo}`);
      setAddAppOpen(false);
      setNewApp({
        personId: "",
        programId: "",
        targetRole: "",
        stage: "APPLIED",
        stageNote: "",
        source: "ADMIN_MANUAL",
        startDate: "",
        endDate: "",
      });
      loadAll();
    } finally {
      setSavingApp(false);
    }
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProg(true);
    try {
      const isEdit = Boolean(progForm.id);
      const res = await fetch(
        isEdit
          ? `/api/v2/people/internships/programs/${progForm.id}`
          : "/api/v2/people/internships/programs",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: progForm.title,
            domain: progForm.domain,
            duration: progForm.duration,
            mode: progForm.mode,
            isPaid: progForm.isPaid,
            stipendAmount: progForm.isPaid ? Number(progForm.stipendAmount) || 0 : 0,
            seats: Number(progForm.seats) || 5,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to save program");
        return;
      }
      toast.success(isEdit ? "Program updated" : "Program created");
      setProgOpen(false);
      loadAll();
    } finally {
      setSavingProg(false);
    }
  };

  const activeInterns = useMemo(
    () => applications.filter((a) => a.stage === "JOINED"),
    [applications]
  );

  const handleSaveBulkAttendance = async () => {
    setSavingAtt(true);
    try {
      const entries = activeInterns.map((a) => ({
        applicationId: a.id,
        date: attDate,
        status: attMap[a.id] || "PRESENT",
      }));
      const res = await fetch("/api/v2/people/internships/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Saved attendance for ${json.savedCount} intern(s)`);
      } else {
        toast.error(json.error || "Failed to save attendance");
      }
    } finally {
      setSavingAtt(false);
    }
  };

  const handleLeaveDecision = async (leaveId: string, status: "APPROVED" | "REJECTED") => {
    const res = await fetch("/api/v2/people/internships/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leaveId, status }),
    });
    if ((await res.json()).success) {
      toast.success(`Leave ${status}`);
      loadAttendanceAndLeaves();
    }
  };

  // Group applications inside each stage column by personId
  const groupedColumns = useMemo(() => {
    const result: Record<string, Array<{ personId: string; person: any; apps: any[] }>> = {};
    for (const st of INTERNSHIP_STAGES) {
      const stageApps = applications.filter((a) => a.stage === st);
      const byPerson = new Map<string, { personId: string; person: any; apps: any[] }>();
      for (const app of stageApps) {
        const existing = byPerson.get(app.personId);
        if (existing) {
          existing.apps.push(app);
        } else {
          byPerson.set(app.personId, {
            personId: app.personId,
            person: app.person,
            apps: [app],
          });
        }
      }
      result[st] = Array.from(byPerson.values());
    }
    return result;
  }, [applications]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Internships & Pipeline"
        description="Manage internship programs, website & manual applicants, interviews, NDA, attendance, evaluations, letters, and monthly stipends."
        actionLabel="Add Application"
        onAction={() => setAddAppOpen(true)}
      />

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tab === "PIPELINE" ? "default" : "outline"}
          onClick={() => setTab("PIPELINE")}
        >
          <Layers className="w-4 h-4 mr-1.5" /> Pipeline Kanban ({applications.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "PROGRAMS" ? "default" : "outline"}
          onClick={() => setTab("PROGRAMS")}
        >
          Programs ({programs.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "ATTENDANCE" ? "default" : "outline"}
          onClick={() => setTab("ATTENDANCE")}
        >
          <CalendarCheck2 className="w-4 h-4 mr-1.5" /> Attendance &amp; Leaves
        </Button>
        <Button
          size="sm"
          variant={tab === "STIPENDS" ? "default" : "outline"}
          onClick={() => setTab("STIPENDS")}
        >
          <Banknote className="w-4 h-4 mr-1.5" /> Stipend Sheet
        </Button>
      </div>

      {tab === "PIPELINE" && (
        <>
          <div className="rounded-xl border bg-white p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <Input
                className="pl-9"
                placeholder="Search name, role, app no..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              className="h-10 rounded-md border border-slate-200 px-3 text-sm"
            >
              <option value="ALL">All Programs / Roles</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-10 rounded-md border border-slate-200 px-3 text-sm"
            >
              <option value="ALL">All Sources</option>
              <option value="WEBSITE_CAREERS">Website – Careers</option>
              <option value="ADMIN_MANUAL">Admin Manual</option>
              <option value="WALK_IN">Walk-in</option>
              <option value="COLLEGE_TIEUP">College Tie-up</option>
            </select>
            <Input
              placeholder="Filter by college..."
              value={collegeFilter}
              onChange={(e) => setCollegeFilter(e.target.value)}
            />
            <label className="flex items-center gap-2 text-xs text-slate-700 px-2">
              <input
                type="checkbox"
                checked={unmappedOnly}
                onChange={(e) => setUnmappedOnly(e.target.checked)}
              />
              Unmapped roles only
            </label>
          </div>

          {loading ? (
            <LoadingSkeleton type="table" />
          ) : (
            <div className="flex gap-4 overflow-x-auto pb-4">
              {INTERNSHIP_STAGES.map((stage) => {
                const groups = groupedColumns[stage] || [];
                const totalInStage = groups.reduce((s, g) => s + g.apps.length, 0);
                return (
                  <div
                    key={stage}
                    className="min-w-[290px] max-w-[290px] rounded-xl border bg-slate-50/80 p-3 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between border-b pb-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                        {stage}
                      </span>
                      <Badge variant="secondary">{totalInStage}</Badge>
                    </div>

                    <div className="space-y-2.5">
                      {groups.map((group) => {
                        const totalForPerson =
                          group.apps[0]?.personTotalApplications || group.apps.length;
                        return (
                          <div
                            key={`${stage}-${group.personId}`}
                            className="rounded-lg border bg-white p-3 shadow-sm space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <Link
                                  href={`/people/registry/${group.personId}`}
                                  className="font-semibold text-sm text-slate-900 hover:underline"
                                >
                                  {group.person?.name}
                                </Link>
                                <div className="text-[11px] text-slate-500">
                                  {group.person?.personNo} •{" "}
                                  {group.person?.institution || group.person?.city || "—"}
                                </div>
                              </div>
                              {(group.apps.length > 1 || totalForPerson > 1) && (
                                <Badge className="bg-blue-100 text-blue-800 text-[10px] shrink-0">
                                  {group.apps.length > 1
                                    ? `${group.apps.length} applications`
                                    : `${totalForPerson} total apps`}
                                </Badge>
                              )}
                            </div>

                            <div className="space-y-2">
                              {group.apps.map((app) => (
                                <div
                                  key={app.id}
                                  className="rounded border border-slate-100 bg-slate-50/70 p-2 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-1 text-[11px]">
                                    <span className="font-mono font-semibold text-navy">
                                      {app.applicationNo}
                                    </span>
                                    <Badge variant="outline" className="text-[10px]">
                                      {app.source === "WEBSITE_CAREERS"
                                        ? "Website – Careers"
                                        : app.source}
                                    </Badge>
                                  </div>
                                  <div className="text-xs font-medium text-slate-800">
                                    {app.mappedProgramName || app.targetRole}
                                  </div>
                                  {app.isUnmappedRole && (
                                    <div className="text-[10px] text-orange-700 flex items-center gap-1">
                                      <AlertTriangle className="w-3 h-3" /> Unmapped role
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-1 pt-1">
                                    <select
                                      value={app.stage}
                                      onChange={(e) => moveStage(app.id, e.target.value)}
                                      className="h-7 rounded border bg-white px-1.5 text-[11px] flex-1"
                                    >
                                      {INTERNSHIP_STAGES.map((s) => (
                                        <option key={s} value={s}>
                                          {s}
                                        </option>
                                      ))}
                                    </select>
                                    <Link href={`/people/internships/${app.id}`}>
                                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </Button>
                                    </Link>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      {groups.length === 0 && (
                        <div className="text-xs text-slate-400 text-center py-6">
                          Empty
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "PROGRAMS" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => {
                setProgForm({
                  id: "",
                  title: "",
                  domain: "",
                  duration: "6 Months",
                  mode: "ONSITE_COIMBATORE",
                  isPaid: false,
                  stipendAmount: "0",
                  seats: "6",
                });
                setProgOpen(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1.5" /> Add Program
            </Button>
          </div>

          <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-3 text-left">Title</th>
                  <th className="p-3 text-left">Domain</th>
                  <th className="p-3 text-left">Duration &amp; Mode</th>
                  <th className="p-3 text-left">Stipend</th>
                  <th className="p-3 text-left">Seats</th>
                  <th className="p-3 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {programs.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-medium">{p.title}</td>
                    <td className="p-3 text-xs text-slate-600">{p.domain}</td>
                    <td className="p-3 text-xs">
                      {p.duration} • {p.mode}
                    </td>
                    <td className="p-3 text-xs">
                      {p.isPaid && p.stipendAmount > 0
                        ? `₹${p.stipendAmount}/mo`
                        : "Unpaid (₹0)"}
                    </td>
                    <td className="p-3 text-xs">{p.seats}</td>
                    <td className="p-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setProgForm({
                            id: p.id,
                            title: p.title,
                            domain: p.domain,
                            duration: p.duration,
                            mode: p.mode,
                            isPaid: Boolean(p.isPaid),
                            stipendAmount: String(p.stipendAmount || 0),
                            seats: String(p.seats || 5),
                          });
                          setProgOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "ATTENDANCE" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl border bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label>Date:</Label>
                <Input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="w-44"
                />
              </div>
              <Button
                size="sm"
                disabled={savingAtt || activeInterns.length === 0}
                onClick={handleSaveBulkAttendance}
              >
                {savingAtt && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Save Daily Attendance ({activeInterns.length} Active Interns)
              </Button>
            </div>

            {activeInterns.length === 0 ? (
              <p className="text-sm text-slate-500">
                No interns currently at JOINED stage.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b text-xs">
                  <tr>
                    <th className="p-2 text-left">Intern</th>
                    <th className="p-2 text-left">Program</th>
                    <th className="p-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {activeInterns.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2">
                        <div className="font-medium">{a.person?.name}</div>
                        <div className="text-xs text-slate-500">{a.applicationNo}</div>
                      </td>
                      <td className="p-2 text-xs">{a.mappedProgramName}</td>
                      <td className="p-2">
                        <select
                          value={attMap[a.id] || "PRESENT"}
                          onChange={(e) =>
                            setAttMap((prev) => ({ ...prev, [a.id]: e.target.value }))
                          }
                          className="h-9 rounded border px-2 text-xs"
                        >
                          <option value="PRESENT">PRESENT</option>
                          <option value="HALF_DAY">HALF_DAY</option>
                          <option value="ABSENT">ABSENT</option>
                          <option value="ON_LEAVE">ON_LEAVE</option>
                          <option value="HOLIDAY">HOLIDAY</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
            <h3 className="font-semibold text-sm">Intern Leave Requests</h3>
            <div className="space-y-2 text-xs">
              {leaves.map((l) => (
                <div key={l.id} className="rounded border p-2.5 space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>{l.type}</span>
                    <Badge variant="outline">{l.status}</Badge>
                  </div>
                  <div>
                    {l.startDate} → {l.endDate}
                  </div>
                  <div className="text-slate-600">{l.reason}</div>
                  {l.status === "PENDING" && (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => handleLeaveDecision(l.id, "APPROVED")}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => handleLeaveDecision(l.id, "REJECTED")}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {leaves.length === 0 && (
                <p className="text-slate-400">No leave requests recorded.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "STIPENDS" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Label>Month:</Label>
              <Input
                type="month"
                value={stipendMonth}
                onChange={(e) => setStipendMonth(e.target.value)}
                className="w-40"
              />
              <Label>Working Days:</Label>
              <Input
                type="number"
                min={1}
                max={31}
                value={workingDays}
                onChange={(e) => setWorkingDays(e.target.value)}
                className="w-20"
              />
              <Button size="sm" onClick={loadStipends} disabled={loadingStipend}>
                Calculate
              </Button>
            </div>
            <div className="flex gap-2">
              <a
                href={`/api/v2/people/internships/stipends?monthKey=${stipendMonth}&workingDays=${workingDays}&export=xlsx`}
              >
                <Button size="sm" variant="outline">
                  <Download className="w-4 h-4 mr-1.5" /> Export Bank Sheet (.xlsx)
                </Button>
              </a>
              <a
                href={`/api/v2/people/internships/stipends?monthKey=${stipendMonth}&workingDays=${workingDays}&export=csv`}
              >
                <Button size="sm" variant="outline">
                  <Download className="w-4 h-4 mr-1.5" /> Export CSV
                </Button>
              </a>
            </div>
          </div>

          {loadingStipend ? (
            <LoadingSkeleton type="table" />
          ) : stipendSheet ? (
            <>
              <div className="text-sm font-semibold">
                Total Interns: {stipendSheet.totalInterns} • Total Payable: ₹
                {Number(stipendSheet.totalPayableRupees || 0).toLocaleString("en-IN")}
              </div>
              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="p-2 text-left">Intern</th>
                      <th className="p-2 text-left">Program</th>
                      <th className="p-2 text-left">Monthly Rate</th>
                      <th className="p-2 text-left">Payable Days</th>
                      <th className="p-2 text-left">Payable (INR)</th>
                      <th className="p-2 text-left">Bank / UPI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(stipendSheet.rows || []).map((r: any) => (
                      <tr key={r.applicationId}>
                        <td className="p-2">
                          <div className="font-medium">{r.name}</div>
                          <div className="text-slate-500">{r.personNo}</div>
                        </td>
                        <td className="p-2">{r.programTitle}</td>
                        <td className="p-2">
                          {r.isPaid ? `₹${r.monthlyStipendRupees}` : "Unpaid (₹0)"}
                        </td>
                        <td className="p-2">
                          {r.payableDays} / {r.workingDays}
                        </td>
                        <td className="p-2 font-semibold">
                          ₹{r.payableAmountRupees.toLocaleString("en-IN")}
                        </td>
                        <td className="p-2">
                          {r.bankName
                            ? `${r.bankName} • ${r.accountNumberMasked || "—"} (${r.ifscCode})`
                            : r.upiId || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Add Application Modal */}
      <Dialog open={addAppOpen} onOpenChange={setAddAppOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Internship Application</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateApplication} className="space-y-3 text-sm">
            <div>
              <Label>Person *</Label>
              <select
                required
                value={newApp.personId}
                onChange={(e) => setNewApp({ ...newApp, personId: e.target.value })}
                className="w-full h-10 rounded-md border px-3 text-sm"
              >
                <option value="">Select Person...</option>
                {peopleList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.personNo} — {p.name} ({p.mobileNormalized})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Program</Label>
              <select
                value={newApp.programId}
                onChange={(e) => setNewApp({ ...newApp, programId: e.target.value })}
                className="w-full h-10 rounded-md border px-3 text-sm"
              >
                <option value="">Select Program...</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Stage *</Label>
                <select
                  value={newApp.stage}
                  onChange={(e) => setNewApp({ ...newApp, stage: e.target.value })}
                  className="w-full h-10 rounded-md border px-3 text-sm"
                >
                  {INTERNSHIP_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Source</Label>
                <select
                  value={newApp.source}
                  onChange={(e) => setNewApp({ ...newApp, source: e.target.value })}
                  className="w-full h-10 rounded-md border px-3 text-sm"
                >
                  <option value="ADMIN_MANUAL">ADMIN_MANUAL</option>
                  <option value="WALK_IN">WALK_IN</option>
                  <option value="COLLEGE_TIEUP">COLLEGE_TIEUP</option>
                  <option value="REFERRAL">REFERRAL</option>
                </select>
              </div>
            </div>
            <div>
              <Label>
                Note {newApp.stage !== "APPLIED" ? "* (Required for direct stage)" : ""}
              </Label>
              <Input
                required={newApp.stage !== "APPLIED"}
                value={newApp.stageNote}
                onChange={(e) => setNewApp({ ...newApp, stageNote: e.target.value })}
                placeholder="Reason / walk-in remarks..."
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={newApp.startDate}
                  onChange={(e) => setNewApp({ ...newApp, startDate: e.target.value })}
                />
              </div>
              <div>
                <Label>End Date</Label>
                <Input
                  type="date"
                  value={newApp.endDate}
                  onChange={(e) => setNewApp({ ...newApp, endDate: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddAppOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingApp}>
                {savingApp && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Create
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Program Modal */}
      <Dialog open={progOpen} onOpenChange={setProgOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {progForm.id ? "Edit Internship Program" : "Add Internship Program"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProgram} className="space-y-3 text-sm">
            <div>
              <Label>Title *</Label>
              <Input
                required
                value={progForm.title}
                onChange={(e) => setProgForm({ ...progForm, title: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Domain *</Label>
                <Input
                  required
                  value={progForm.domain}
                  onChange={(e) => setProgForm({ ...progForm, domain: e.target.value })}
                />
              </div>
              <div>
                <Label>Duration *</Label>
                <Input
                  required
                  value={progForm.duration}
                  onChange={(e) => setProgForm({ ...progForm, duration: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Mode</Label>
                <select
                  value={progForm.mode}
                  onChange={(e) => setProgForm({ ...progForm, mode: e.target.value })}
                  className="w-full h-10 rounded-md border px-2 text-sm"
                >
                  <option value="ONSITE_COIMBATORE">ONSITE_COIMBATORE</option>
                  <option value="REMOTE">REMOTE</option>
                  <option value="HYBRID">HYBRID</option>
                </select>
              </div>
              <div>
                <Label>Seats</Label>
                <Input
                  type="number"
                  min={1}
                  value={progForm.seats}
                  onChange={(e) => setProgForm({ ...progForm, seats: e.target.value })}
                />
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={progForm.isPaid}
                onChange={(e) => setProgForm({ ...progForm, isPaid: e.target.checked })}
              />
              Paid Stipend Program
            </label>
            {progForm.isPaid && (
              <div>
                <Label>Monthly Stipend (INR)</Label>
                <Input
                  type="number"
                  min={0}
                  value={progForm.stipendAmount}
                  onChange={(e) =>
                    setProgForm({ ...progForm, stipendAmount: e.target.value })
                  }
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setProgOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingProg}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
