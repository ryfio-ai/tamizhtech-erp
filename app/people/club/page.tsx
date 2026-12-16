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
  Award,
  CheckCircle2,
  Cpu,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Users,
  Wrench,
  XCircle,
} from "lucide-react";

type ClubTab = "APPROVALS" | "TEAMS" | "COMPETITIONS" | "BOOKINGS" | "SETTINGS";

const STATUS_BADGES: Record<string, string> = {
  PENDING_APPROVAL: "bg-amber-100 text-amber-800 border-amber-200",
  ACTIVE: "bg-emerald-100 text-emerald-800 border-emerald-200",
  EXPIRED: "bg-slate-100 text-slate-700 border-slate-200",
  SUSPENDED: "bg-orange-100 text-orange-800 border-orange-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

const CATEGORY_LABELS: Record<string, string> = {
  SCHOOL_STUDENT: "School Student",
  COLLEGE_STUDENT: "College Student",
  WORKING_PROFESSIONAL: "Working Professional",
  OTHER: "Other",
};

export default function RoboticsClubPage() {
  const [tab, setTab] = useState<ClubTab>("APPROVALS");
  const [loading, setLoading] = useState(true);

  // Members / approvals state
  const [members, setMembers] = useState<any[]>([]);
  const [peopleList, setPeopleList] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  // Club settings & plans
  const [settings, setSettings] = useState({
    whatsappGroupLink: "",
    communityGuidelines: "",
    defaultPlanName: "Standard Free Membership",
  });
  const [plans, setPlans] = useState<any[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);
  const [newPlan, setNewPlan] = useState({
    name: "",
    feeRupees: "0",
    durationMonths: "",
    description: "",
  });

  // Teams, competitions, bookings
  const [teams, setTeams] = useState<any[]>([]);
  const [competitions, setCompetitions] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);

  // Modals
  const [addOpen, setAddOpen] = useState(false);
  const [savingAdd, setSavingAdd] = useState(false);
  const [newMember, setNewMember] = useState({
    personId: "",
    category: "COLLEGE_STUDENT",
    status: "PENDING_APPROVAL",
    note: "",
    interestsText: "",
    purposeNotes: "",
    planName: "Standard Free Membership",
  });

  const [rejectModal, setRejectModal] = useState<{
    open: boolean;
    member: any | null;
    reason: string;
  }>({ open: false, member: null, reason: "" });

  const [welcomeModal, setWelcomeModal] = useState<{
    open: boolean;
    member: any | null;
    channel: "EMAIL" | "WHATSAPP" | "SMS";
    recipient: string;
    recipientType: string;
    subject: string;
    body: string;
    sending: boolean;
    loadingPreview: boolean;
  }>({
    open: false,
    member: null,
    channel: "EMAIL",
    recipient: "",
    recipientType: "PERSON",
    subject: "",
    body: "",
    sending: false,
    loadingPreview: false,
  });

  // Inline create forms for Teams / Competitions / Bookings
  const [newTeam, setNewTeam] = useState({
    name: "",
    domain: "Autonomous Robotics",
    leadName: "",
    memberNosText: "",
  });
  const [newComp, setNewComp] = useState({
    eventName: "",
    eventDate: "",
    venue: "Coimbatore",
    teamName: "",
    result: "PARTICIPATED",
  });
  const [newBooking, setNewBooking] = useState({
    bookingType: "TOOL_LENDING" as "ARENA_SLOT" | "TOOL_LENDING",
    itemOrArenaName: "",
    borrowerName: "",
    membershipNo: "",
    scheduledDate: "",
    dueReturnDate: "",
    notes: "",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (categoryFilter !== "ALL") params.set("category", categoryFilter);
      if (search.trim()) params.set("search", search.trim());

      const [mRes, pRes, sRes, plRes, tRes, cRes, bRes] = await Promise.all([
        fetch(`/api/v2/people/club/members?${params.toString()}`),
        fetch("/api/v2/people/profiles?limit=250"),
        fetch("/api/v2/people/club/settings"),
        fetch("/api/v2/people/club/plans"),
        fetch("/api/v2/people/club/teams"),
        fetch("/api/v2/people/club/competitions"),
        fetch("/api/v2/people/club/bookings"),
      ]);

      const [mJson, pJson, sJson, plJson, tJson, cJson, bJson] = await Promise.all([
        mRes.json(),
        pRes.json(),
        sRes.json(),
        plRes.json(),
        tRes.json(),
        cRes.json(),
        bRes.json(),
      ]);

      if (mJson.success) setMembers(mJson.members || []);
      if (pJson.success) setPeopleList(pJson.profiles || pJson.people || []);
      if (sJson.success && sJson.settings) {
        setSettings({
          whatsappGroupLink: sJson.settings.whatsappGroupLink || "",
          communityGuidelines: sJson.settings.communityGuidelines || "",
          defaultPlanName:
            sJson.settings.defaultPlanName || "Standard Free Membership",
        });
      }
      if (plJson.success) setPlans(plJson.plans || []);
      if (tJson.success) setTeams(tJson.teams || []);
      if (cJson.success) setCompetitions(cJson.competitions || []);
      if (bJson.success) setBookings(bJson.bookings || []);
    } catch (e: any) {
      toast.error(e?.message || "Failed to load Robotics Club data");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const counts = useMemo(() => {
    const pending = members.filter((m) => m.status === "PENDING_APPROVAL").length;
    const active = members.filter((m) => m.status === "ACTIVE").length;
    const minorsBlocked = members.filter(
      (m) => m.isMinor && !m.approvalAllowed
    ).length;
    const totalRegistrations = members.reduce(
      (sum, m) => sum + (m.registrationCount || 1),
      0
    );
    return { pending, active, minorsBlocked, totalRegistrations };
  }, [members]);

  async function openWelcomePreview(
    member: any,
    channel: "EMAIL" | "WHATSAPP" | "SMS" = "EMAIL",
    membershipNoOverride?: string | null
  ) {
    setWelcomeModal({
      open: true,
      member,
      channel,
      recipient: "",
      recipientType: "PERSON",
      subject: "",
      body: "",
      sending: false,
      loadingPreview: true,
    });
    try {
      const mNo = membershipNoOverride ?? member.membershipNo ?? "";
      const res = await fetch(
        `/api/v2/people/club/members/${member.id}/welcome-preview?channel=${channel}&personId=${encodeURIComponent(
          member.personId
        )}&membershipNo=${encodeURIComponent(mNo)}`
      );
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Preview failed");
      setWelcomeModal((prev) => ({
        ...prev,
        recipient: data.preview.recipient || "",
        recipientType: data.preview.recipientType || "PERSON",
        subject: data.preview.subject || "",
        body: data.preview.body || "",
        loadingPreview: false,
      }));
    } catch (e: any) {
      toast.error(e?.message || "Failed to load welcome message preview");
      setWelcomeModal((prev) => ({ ...prev, loadingPreview: false }));
    }
  }

  async function handleStatusAction(
    member: any,
    action: "APPROVE" | "SUSPEND" | "EXPIRE" | "REACTIVATE"
  ) {
    setActionBusy(member.id);
    try {
      const res = await fetch(`/api/v2/people/club/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Action failed");

      if (action === "APPROVE") {
        toast.success(`Approved! Assigned Member ID ${data.membershipNo}`);
        await loadAll();
        await openWelcomePreview(
          { ...member, membershipNo: data.membershipNo },
          "EMAIL",
          data.membershipNo
        );
      } else {
        toast.success(`Membership updated to ${data.status}`);
        await loadAll();
      }
    } catch (e: any) {
      toast.error(e?.message || "Failed to update membership");
    } finally {
      setActionBusy(null);
    }
  }

  async function handleRejectSubmit() {
    if (!rejectModal.member || !rejectModal.reason.trim()) {
      toast.error("Rejection reason is required.");
      return;
    }
    setActionBusy(rejectModal.member.id);
    try {
      const res = await fetch(
        `/api/v2/people/club/members/${rejectModal.member.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "REJECT",
            reason: rejectModal.reason.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Rejection failed");
      toast.success("Registration rejected");
      setRejectModal({ open: false, member: null, reason: "" });
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Failed to reject registration");
    } finally {
      setActionBusy(null);
    }
  }

  async function handleSendWelcome() {
    if (!welcomeModal.member) return;
    setWelcomeModal((p) => ({ ...p, sending: true }));
    try {
      const res = await fetch("/api/v2/people/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personId: welcomeModal.member.personId,
          channel: welcomeModal.channel,
          templateKey: "CLUB_APPROVED",
          subject: welcomeModal.subject,
          body: welcomeModal.body,
          recipientOverride: welcomeModal.recipient || undefined,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to send");
      toast.success(
        `Welcome message logged (${data.result?.status || "SENT"})`
      );
      setWelcomeModal((p) => ({ ...p, open: false, sending: false }));
    } catch (e: any) {
      toast.error(e?.message || "Failed to send welcome message");
      setWelcomeModal((p) => ({ ...p, sending: false }));
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!newMember.personId) {
      toast.error("Please select a person from the registry.");
      return;
    }
    if (newMember.status === "ACTIVE" && !newMember.note.trim()) {
      toast.error("A note is required when adding a club member directly as ACTIVE.");
      return;
    }
    setSavingAdd(true);
    try {
      const res = await fetch("/api/v2/people/club/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personId: newMember.personId,
          category: newMember.category,
          status: newMember.status,
          note: newMember.note,
          interests: newMember.interestsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          purposeNotes: newMember.purposeNotes,
          planName: newMember.planName,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to add member");
      toast.success(
        data.member?.membershipNo
          ? `Added ACTIVE member (${data.member.membershipNo})`
          : "Added to club approvals queue"
      );
      setAddOpen(false);
      setNewMember({
        personId: "",
        category: "COLLEGE_STUDENT",
        status: "PENDING_APPROVAL",
        note: "",
        interestsText: "",
        purposeNotes: "",
        planName: settings.defaultPlanName,
      });
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Could not create membership");
    } finally {
      setSavingAdd(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/v2/people/club/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Save failed");
      toast.success("Tamizh Robotics Club settings saved");
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Failed to save settings");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/v2/people/club/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newPlan.name,
          feeRupees: Number(newPlan.feeRupees || 0),
          durationMonths: newPlan.durationMonths
            ? Number(newPlan.durationMonths)
            : null,
          description: newPlan.description,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Plan creation failed");
      toast.success("Membership plan added");
      setNewPlan({ name: "", feeRupees: "0", durationMonths: "", description: "" });
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Failed to add plan");
    }
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/v2/people/club/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTeam.name,
          domain: newTeam.domain,
          leadName: newTeam.leadName,
          memberNos: newTeam.memberNosText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to create team");
      toast.success("Team created");
      setNewTeam({ name: "", domain: "Autonomous Robotics", leadName: "", memberNosText: "" });
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Error creating team");
    }
  }

  async function handleCreateCompetition(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/v2/people/club/competitions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newComp),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to record event");
      toast.success("Competition record saved");
      setNewComp({
        eventName: "",
        eventDate: "",
        venue: "Coimbatore",
        teamName: "",
        result: "PARTICIPATED",
      });
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Error saving competition");
    }
  }

  async function handleCreateBooking(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/v2/people/club/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newBooking),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to create booking");
      toast.success("Booking / lending recorded");
      setNewBooking({
        bookingType: "TOOL_LENDING",
        itemOrArenaName: "",
        borrowerName: "",
        membershipNo: "",
        scheduledDate: "",
        dueReturnDate: "",
        notes: "",
      });
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Error creating booking");
    }
  }

  async function handleBookingStatus(
    id: string,
    status: "RETURNED" | "COMPLETED" | "CANCELLED"
  ) {
    try {
      const res = await fetch("/api/v2/people/club/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Update failed");
      toast.success(`Marked as ${status}`);
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Failed to update booking");
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Tamizh Robotics Club (TRC)"
        description="Member approvals, minor guardian checks, TRC-0001 ID assignment, teams, competitions & arena/tool lending"
        actionLabel="Add Member"
        onAction={() => setAddOpen(true)}
      />

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {(
          [
            { key: "APPROVALS", label: "Approvals & Members", icon: Users },
            { key: "TEAMS", label: "Teams", icon: Cpu },
            { key: "COMPETITIONS", label: "Competitions & Results", icon: Award },
            { key: "BOOKINGS", label: "Arena & Tool Lending", icon: Wrench },
            { key: "SETTINGS", label: "Settings & Plans", icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
                active
                  ? "bg-slate-900 text-white"
                  : "bg-white border text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingSkeleton />
      ) : (
        <>
          {/* TAB 1: APPROVALS & MEMBERS */}
          {tab === "APPROVALS" && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-white border rounded-xl p-4">
                  <div className="text-xs text-slate-500">Pending Approval</div>
                  <div className="text-2xl font-bold text-amber-600">{counts.pending}</div>
                </div>
                <div className="bg-white border rounded-xl p-4">
                  <div className="text-xs text-slate-500">Active TRC Members</div>
                  <div className="text-2xl font-bold text-emerald-600">{counts.active}</div>
                </div>
                <div className="bg-white border rounded-xl p-4">
                  <div className="text-xs text-slate-500">Grouped Registrations</div>
                  <div className="text-2xl font-bold text-slate-900">
                    {members.length}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      ({counts.totalRegistrations} submissions)
                    </span>
                  </div>
                </div>
                <div className="bg-white border rounded-xl p-4">
                  <div className="text-xs text-slate-500">Minors Awaiting Guardian Consent</div>
                  <div className="text-2xl font-bold text-rose-600">{counts.minorsBlocked}</div>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="bg-white border rounded-xl p-4 flex flex-wrap gap-3 items-center">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, TRC-0001, mobile, TTRC-CLUB, college..."
                    className="pl-9"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="border rounded-md px-3 py-2 text-sm bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="ACTIVE">Active</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="EXPIRED">Expired</option>
                </select>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="border rounded-md px-3 py-2 text-sm bg-white"
                >
                  <option value="ALL">All Categories</option>
                  <option value="SCHOOL_STUDENT">School Student</option>
                  <option value="COLLEGE_STUDENT">College Student</option>
                  <option value="WORKING_PROFESSIONAL">Working Professional</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              {/* Grouped Members Table */}
              <div className="bg-white border rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b text-slate-600 text-left">
                      <tr>
                        <th className="p-3 font-medium">TRC ID & Status</th>
                        <th className="p-3 font-medium">Applicant / Member</th>
                        <th className="p-3 font-medium">Category & Interests</th>
                        <th className="p-3 font-medium">Source & Links</th>
                        <th className="p-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {members.length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-slate-500">
                            No club members or pending registrations match the filters.
                          </td>
                        </tr>
                      )}
                      {members.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/60 align-top">
                          <td className="p-3 whitespace-nowrap space-y-1.5">
                            <div className="font-mono font-semibold text-slate-900">
                              {m.membershipNo || (
                                <span className="text-xs text-slate-400 font-sans">
                                  Assigned on approval
                                </span>
                              )}
                            </div>
                            <Badge
                              variant="outline"
                              className={STATUS_BADGES[m.status] || "bg-slate-100"}
                            >
                              {m.status}
                            </Badge>
                          </td>

                          <td className="p-3 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/people/registry/${m.personId}`}
                                className="font-semibold text-slate-900 hover:text-orange-600 underline-offset-2 hover:underline"
                              >
                                {m.person?.name || m.personNo}
                              </Link>
                              <span className="text-xs font-mono text-slate-500">
                                {m.personNo}
                              </span>
                              {m.registrationCount > 1 && (
                                <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 hover:bg-indigo-100">
                                  {m.registrationCount} registrations
                                </Badge>
                              )}
                              {m.isMinor && (
                                <Badge className="bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-100">
                                  MINOR
                                </Badge>
                              )}
                            </div>

                            <div className="text-xs text-slate-600">
                              {m.person?.mobileNormalized || "No phone"} ·{" "}
                              {m.person?.email || "No email"} ·{" "}
                              {m.person?.city || "Coimbatore"}
                            </div>

                            {m.person?.institution && (
                              <div className="text-xs text-slate-500">
                                {m.person.institution}
                                {m.person.department ? ` · ${m.person.department}` : ""}
                                {m.person.yearOrStandard ? ` · ${m.person.yearOrStandard}` : ""}
                              </div>
                            )}

                            {m.isMinor && !m.approvalAllowed && (
                              <div className="mt-1.5 inline-flex items-start gap-1.5 rounded-md bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-xs text-rose-800">
                                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-medium">Approval blocked:</span>{" "}
                                  {m.approvalBlockedReason}. Messages route to guardian only.{" "}
                                  <Link
                                    href={`/people/registry/${m.personId}`}
                                    className="underline font-medium"
                                  >
                                    Add guardian consent
                                  </Link>
                                </div>
                              </div>
                            )}

                            {m.isMinor && m.approvalAllowed && m.person?.guardian && (
                              <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-1 inline-block">
                                Guardian verified: {m.person.guardian.name} ({m.person.guardian.phone})
                              </div>
                            )}

                            {m.rejectionReason && (
                              <div className="text-xs text-red-700">
                                Rejection reason: {m.rejectionReason}
                              </div>
                            )}
                          </td>

                          <td className="p-3 space-y-1.5">
                            <div className="text-xs font-medium text-slate-800">
                              {CATEGORY_LABELS[m.category] || m.category}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(m.interests || []).map((tag: string, idx: number) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                            {m.purposeNotes && (
                              <div className="text-xs text-slate-500 line-clamp-2 max-w-xs">
                                {m.purposeNotes}
                              </div>
                            )}
                          </td>

                          <td className="p-3 space-y-1">
                            <div className="text-xs text-slate-600">{m.source}</div>
                            <div className="flex flex-wrap gap-1">
                              {(m.submissionNos || []).map((subNo: string) => (
                                <Badge
                                  key={subNo}
                                  variant="outline"
                                  className="font-mono text-[11px]"
                                >
                                  {subNo}
                                </Badge>
                              ))}
                            </div>
                          </td>

                          <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                            {m.status === "PENDING_APPROVAL" && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={!m.approvalAllowed || actionBusy === m.id}
                                  title={
                                    m.approvalBlockedReason ||
                                    "Approve and assign next TRC-XXXX Member ID"
                                  }
                                  onClick={() => handleStatusAction(m, "APPROVE")}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  {actionBusy === m.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                  )}
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={actionBusy === m.id}
                                  onClick={() =>
                                    setRejectModal({ open: true, member: m, reason: "" })
                                  }
                                  className="text-red-600 border-red-200 hover:bg-red-50"
                                >
                                  <XCircle className="w-3.5 h-3.5 mr-1" />
                                  Reject
                                </Button>
                              </>
                            )}

                            {m.status === "ACTIVE" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openWelcomePreview(m, "EMAIL")}
                                >
                                  <MessageSquare className="w-3.5 h-3.5 mr-1" />
                                  Welcome Msg
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={actionBusy === m.id}
                                  onClick={() => handleStatusAction(m, "SUSPEND")}
                                >
                                  Suspend
                                </Button>
                              </>
                            )}

                            {(m.status === "SUSPENDED" || m.status === "EXPIRED") && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!m.approvalAllowed || actionBusy === m.id}
                                onClick={() => handleStatusAction(m, "REACTIVATE")}
                              >
                                Reactivate
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TEAMS */}
          {tab === "TEAMS" && (
            <div className="grid md:grid-cols-3 gap-6">
              <form
                onSubmit={handleCreateTeam}
                className="bg-white border rounded-xl p-5 space-y-4 h-fit"
              >
                <h3 className="font-semibold text-slate-900">Create Robotics Team</h3>
                <div>
                  <Label>Team Name *</Label>
                  <Input
                    required
                    value={newTeam.name}
                    onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })}
                    placeholder="e.g. Kovai Autonomous Rover Squad"
                  />
                </div>
                <div>
                  <Label>Domain</Label>
                  <Input
                    value={newTeam.domain}
                    onChange={(e) => setNewTeam({ ...newTeam, domain: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Team Lead Name</Label>
                  <Input
                    value={newTeam.leadName}
                    onChange={(e) => setNewTeam({ ...newTeam, leadName: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Member TRC IDs (comma-separated)</Label>
                  <Input
                    value={newTeam.memberNosText}
                    onChange={(e) =>
                      setNewTeam({ ...newTeam, memberNosText: e.target.value })
                    }
                    placeholder="TRC-0001, TRC-0002"
                  />
                </div>
                <Button type="submit" className="w-full">
                  Create Team
                </Button>
              </form>

              <div className="md:col-span-2 bg-white border rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b text-left">
                    <tr>
                      <th className="p-3">Team</th>
                      <th className="p-3">Domain</th>
                      <th className="p-3">Lead</th>
                      <th className="p-3">Members</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {teams.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          No teams created yet.
                        </td>
                      </tr>
                    )}
                    {teams.map((t) => (
                      <tr key={t.id}>
                        <td className="p-3 font-medium">{t.name}</td>
                        <td className="p-3 text-slate-600">{t.domain}</td>
                        <td className="p-3 text-slate-600">{t.leadName || "—"}</td>
                        <td className="p-3 font-mono text-xs">
                          {(t.memberNos || []).join(", ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: COMPETITIONS */}
          {tab === "COMPETITIONS" && (
            <div className="grid md:grid-cols-3 gap-6">
              <form
                onSubmit={handleCreateCompetition}
                className="bg-white border rounded-xl p-5 space-y-4 h-fit"
              >
                <h3 className="font-semibold text-slate-900">
                  Log Competition Participation
                </h3>
                <div>
                  <Label>Event / Competition Name *</Label>
                  <Input
                    required
                    value={newComp.eventName}
                    onChange={(e) =>
                      setNewComp({ ...newComp, eventName: e.target.value })
                    }
                    placeholder="e.g. Robofest South India 2026"
                  />
                </div>
                <div>
                  <Label>Event Date *</Label>
                  <Input
                    required
                    type="date"
                    value={newComp.eventDate}
                    onChange={(e) =>
                      setNewComp({ ...newComp, eventDate: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Venue</Label>
                  <Input
                    value={newComp.venue}
                    onChange={(e) => setNewComp({ ...newComp, venue: e.target.value })}
                  />
                </div>
                <div>
                  <Label>TRC Team Name</Label>
                  <Input
                    value={newComp.teamName}
                    onChange={(e) => setNewComp({ ...newComp, teamName: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Result / Position</Label>
                  <Input
                    value={newComp.result}
                    onChange={(e) => setNewComp({ ...newComp, result: e.target.value })}
                    placeholder="WINNER / FINALIST / PARTICIPATED"
                  />
                </div>
                <Button type="submit" className="w-full">
                  Save Record
                </Button>
              </form>

              <div className="md:col-span-2 bg-white border rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b text-left">
                    <tr>
                      <th className="p-3">Event</th>
                      <th className="p-3">Date & Venue</th>
                      <th className="p-3">Team</th>
                      <th className="p-3">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {competitions.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          No competition records yet.
                        </td>
                      </tr>
                    )}
                    {competitions.map((c) => (
                      <tr key={c.id}>
                        <td className="p-3 font-medium">{c.eventName}</td>
                        <td className="p-3 text-slate-600">
                          {c.eventDate} · {c.venue}
                        </td>
                        <td className="p-3 text-slate-600">{c.teamName || "—"}</td>
                        <td className="p-3">
                          <Badge variant="outline">{c.result}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: ARENA & TOOL LENDING */}
          {tab === "BOOKINGS" && (
            <div className="grid md:grid-cols-3 gap-6">
              <form
                onSubmit={handleCreateBooking}
                className="bg-white border rounded-xl p-5 space-y-4 h-fit"
              >
                <h3 className="font-semibold text-slate-900">
                  Arena Booking / Tool Lending
                </h3>
                <div>
                  <Label>Type</Label>
                  <select
                    value={newBooking.bookingType}
                    onChange={(e) =>
                      setNewBooking({
                        ...newBooking,
                        bookingType: e.target.value as "ARENA_SLOT" | "TOOL_LENDING",
                      })
                    }
                    className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                  >
                    <option value="TOOL_LENDING">Tool / Kit Lending</option>
                    <option value="ARENA_SLOT">Arena / Track Slot</option>
                  </select>
                </div>
                <div>
                  <Label>Item or Arena Name *</Label>
                  <Input
                    required
                    value={newBooking.itemOrArenaName}
                    onChange={(e) =>
                      setNewBooking({ ...newBooking, itemOrArenaName: e.target.value })
                    }
                    placeholder="e.g. Line Follower Track / Logic Analyzer"
                  />
                </div>
                <div>
                  <Label>Member / Borrower Name *</Label>
                  <Input
                    required
                    value={newBooking.borrowerName}
                    onChange={(e) =>
                      setNewBooking({ ...newBooking, borrowerName: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label>Member ID (Optional)</Label>
                  <Input
                    value={newBooking.membershipNo}
                    onChange={(e) =>
                      setNewBooking({ ...newBooking, membershipNo: e.target.value })
                    }
                    placeholder="TRC-0001"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Date *</Label>
                    <Input
                      required
                      type="date"
                      value={newBooking.scheduledDate}
                      onChange={(e) =>
                        setNewBooking({ ...newBooking, scheduledDate: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Due Return</Label>
                    <Input
                      type="date"
                      value={newBooking.dueReturnDate}
                      onChange={(e) =>
                        setNewBooking({ ...newBooking, dueReturnDate: e.target.value })
                      }
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full">
                  Record Entry
                </Button>
              </form>

              <div className="md:col-span-2 bg-white border rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b text-left">
                    <tr>
                      <th className="p-3">Type & Item</th>
                      <th className="p-3">Borrower</th>
                      <th className="p-3">Dates</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {bookings.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-500">
                          No arena bookings or tool loans recorded.
                        </td>
                      </tr>
                    )}
                    {bookings.map((b) => (
                      <tr key={b.id}>
                        <td className="p-3">
                          <div className="font-medium">{b.itemOrArenaName}</div>
                          <div className="text-xs text-slate-500">{b.bookingType}</div>
                        </td>
                        <td className="p-3">
                          <div>{b.borrowerName}</div>
                          {b.membershipNo && (
                            <div className="text-xs font-mono text-slate-500">
                              {b.membershipNo}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-xs text-slate-600">
                          Out: {b.scheduledDate}
                          {b.dueReturnDate ? ` · Due: ${b.dueReturnDate}` : ""}
                        </td>
                        <td className="p-3">
                          <Badge variant="outline">{b.status}</Badge>
                        </td>
                        <td className="p-3 text-right space-x-1">
                          {(b.status === "CHECKED_OUT" || b.status === "BOOKED") && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handleBookingStatus(
                                    b.id,
                                    b.bookingType === "TOOL_LENDING"
                                      ? "RETURNED"
                                      : "COMPLETED"
                                  )
                                }
                              >
                                {b.bookingType === "TOOL_LENDING"
                                  ? "Mark Returned"
                                  : "Complete"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleBookingStatus(b.id, "CANCELLED")}
                              >
                                Cancel
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: SETTINGS & PLANS */}
          {tab === "SETTINGS" && (
            <div className="grid md:grid-cols-2 gap-6">
              <form
                onSubmit={handleSaveSettings}
                className="bg-white border rounded-xl p-5 space-y-4"
              >
                <h3 className="font-semibold text-slate-900">
                  Club Welcome & Community Settings
                </h3>
                <p className="text-xs text-slate-500">
                  Stored in the standalone club settings collection. Used to build
                  the editable welcome message when approving members.
                </p>
                <div>
                  <Label>WhatsApp Group Invite Link</Label>
                  <Input
                    value={settings.whatsappGroupLink}
                    onChange={(e) =>
                      setSettings({ ...settings, whatsappGroupLink: e.target.value })
                    }
                    placeholder="https://chat.whatsapp.com/..."
                  />
                </div>
                <div>
                  <Label>Community Guidelines</Label>
                  <textarea
                    rows={6}
                    value={settings.communityGuidelines}
                    onChange={(e) =>
                      setSettings({ ...settings, communityGuidelines: e.target.value })
                    }
                    className="w-full border rounded-md p-2.5 text-sm"
                  />
                </div>
                <Button type="submit" disabled={savingSettings}>
                  {savingSettings && (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  )}
                  Save Club Settings
                </Button>
              </form>

              <div className="bg-white border rounded-xl p-5 space-y-4">
                <h3 className="font-semibold text-slate-900">
                  Membership Plans (Default Free — No Fees Collected Yet)
                </h3>
                <div className="space-y-2">
                  {plans.map((pl) => (
                    <div
                      key={pl.id}
                      className="border rounded-lg p-3 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-medium text-sm">{pl.name}</div>
                        <div className="text-xs text-slate-500">
                          {pl.description || "Community membership"}
                        </div>
                      </div>
                      <Badge variant="outline">
                        {pl.feeRupees ? `Rs ${pl.feeRupees}` : "FREE"}
                      </Badge>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleCreatePlan} className="border-t pt-4 space-y-3">
                  <div className="text-sm font-medium">Add Membership Plan</div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      required
                      placeholder="Plan Name"
                      value={newPlan.name}
                      onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
                    />
                    <Input
                      type="number"
                      min="0"
                      placeholder="Fee (default 0)"
                      value={newPlan.feeRupees}
                      onChange={(e) =>
                        setNewPlan({ ...newPlan, feeRupees: e.target.value })
                      }
                    />
                  </div>
                  <Button type="submit" size="sm" variant="outline">
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Plan
                  </Button>
                </form>
              </div>
            </div>
          )}
        </>
      )}

      {/* ADD MEMBER MODAL */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Tamizh Robotics Club Member</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-4">
            <div>
              <Label>Person from Registry *</Label>
              <select
                required
                value={newMember.personId}
                onChange={(e) =>
                  setNewMember({ ...newMember, personId: e.target.value })
                }
                className="w-full border rounded-md px-3 py-2 text-sm bg-white"
              >
                <option value="">Select person...</option>
                {peopleList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.personNo} — {p.name} ({p.mobileNormalized || p.email || "No contact"})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <select
                  value={newMember.category}
                  onChange={(e) =>
                    setNewMember({ ...newMember, category: e.target.value })
                  }
                  className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                >
                  <option value="SCHOOL_STUDENT">School Student</option>
                  <option value="COLLEGE_STUDENT">College Student</option>
                  <option value="WORKING_PROFESSIONAL">Working Professional</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <Label>Initial Status</Label>
                <select
                  value={newMember.status}
                  onChange={(e) =>
                    setNewMember({ ...newMember, status: e.target.value })
                  }
                  className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                >
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="ACTIVE">Active (Direct Join — generates TRC ID)</option>
                </select>
              </div>
            </div>

            {newMember.status === "ACTIVE" && (
              <div>
                <Label>Admin Note (Required for direct ACTIVE join) *</Label>
                <Input
                  required
                  value={newMember.note}
                  onChange={(e) => setNewMember({ ...newMember, note: e.target.value })}
                  placeholder="Reason / verified in person at Coimbatore lab"
                />
              </div>
            )}

            <div>
              <Label>Interests (comma-separated)</Label>
              <Input
                value={newMember.interestsText}
                onChange={(e) =>
                  setNewMember({ ...newMember, interestsText: e.target.value })
                }
                placeholder="ROS2, Drones, Embedded Systems"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingAdd}>
                {savingAdd && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                Save Member
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* REJECT MODAL */}
      <Dialog
        open={rejectModal.open}
        onOpenChange={(open) =>
          setRejectModal((p) => ({ ...p, open }))
        }
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Club Registration</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Provide a rejection reason for{" "}
              <span className="font-semibold">
                {rejectModal.member?.person?.name}
              </span>
              . No TRC Member ID will be assigned.
            </p>
            <div>
              <Label>Reason *</Label>
              <textarea
                rows={3}
                value={rejectModal.reason}
                onChange={(e) =>
                  setRejectModal((p) => ({ ...p, reason: e.target.value }))
                }
                className="w-full border rounded-md p-2.5 text-sm"
                placeholder="Reason for rejection..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  setRejectModal({ open: false, member: null, reason: "" })
                }
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={!rejectModal.reason.trim() || actionBusy !== null}
                onClick={handleRejectSubmit}
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* WELCOME MESSAGE PREVIEW & SEND MODAL */}
      <Dialog
        open={welcomeModal.open}
        onOpenChange={(open) => setWelcomeModal((p) => ({ ...p, open }))}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Preview & Send TRC Welcome Message ({welcomeModal.member?.membershipNo || "Approved"})
            </DialogTitle>
          </DialogHeader>
          {welcomeModal.loadingPreview ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Building preview...
            </div>
          ) : (
            <div className="space-y-4">
              {welcomeModal.recipientType === "GUARDIAN" && (
                <div className="rounded-md bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Minor profile: message is automatically addressed to the verified Guardian.
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Channel</Label>
                  <select
                    value={welcomeModal.channel}
                    onChange={(e) => {
                      const ch = e.target.value as "EMAIL" | "WHATSAPP" | "SMS";
                      if (welcomeModal.member) {
                        openWelcomePreview(welcomeModal.member, ch);
                      }
                    }}
                    className="w-full border rounded-md px-3 py-2 text-sm bg-white"
                  >
                    <option value="EMAIL">Email</option>
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="SMS">SMS</option>
                  </select>
                </div>
                <div>
                  <Label>
                    Recipient ({welcomeModal.recipientType === "GUARDIAN" ? "Guardian" : "Member"})
                  </Label>
                  <Input
                    value={welcomeModal.recipient}
                    onChange={(e) =>
                      setWelcomeModal((p) => ({ ...p, recipient: e.target.value }))
                    }
                  />
                </div>
              </div>

              {welcomeModal.channel === "EMAIL" && (
                <div>
                  <Label>Subject</Label>
                  <Input
                    value={welcomeModal.subject}
                    onChange={(e) =>
                      setWelcomeModal((p) => ({ ...p, subject: e.target.value }))
                    }
                  />
                </div>
              )}

              <div>
                <Label>Message Body (Includes WhatsApp Group Link & Guidelines)</Label>
                <textarea
                  rows={8}
                  value={welcomeModal.body}
                  onChange={(e) =>
                    setWelcomeModal((p) => ({ ...p, body: e.target.value }))
                  }
                  className="w-full border rounded-md p-2.5 text-sm font-mono"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setWelcomeModal((p) => ({ ...p, open: false }))}
                >
                  Close
                </Button>
                <Button onClick={handleSendWelcome} disabled={welcomeModal.sending}>
                  {welcomeModal.sending && (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  )}
                  Send Welcome Message
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
