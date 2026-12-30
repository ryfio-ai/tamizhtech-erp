"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useFollowUps } from "@/hooks/useFollowUps";
import { useClients } from "@/hooks/useClients";
import { FollowUpTable } from "@/components/followups/FollowUpTable";
import { FollowUpForm } from "@/components/followups/FollowUpForm";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { FilterDropdown } from "@/components/shared/FilterDropdown";
import { ExportButton } from "@/components/shared/ExportButton";
import { KanbanBoard, KanbanColumn } from "@/components/shared/KanbanBoard";
import { FormModal, FormField } from "@/components/shared/FormModal";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Plus,
  CalendarDays,
  CheckCircle2,
  Kanban,
  UserPlus,
  List,
  Clock,
  ArrowRight,
  Phone,
  Mail,
} from "lucide-react";
import { FollowUp } from "@/types";
import { toast } from "sonner";

const LEAD_BOARD_COLUMNS: KanbanColumn[] = [
  { id: "NEW", title: "New", badgeColor: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/25" },
  { id: "CONTACTED", title: "Contacted", badgeColor: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/25" },
  { id: "QUALIFIED", title: "Qualified", badgeColor: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25" },
  { id: "PROPOSAL", title: "Proposal", badgeColor: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/25" },
  { id: "WON", title: "Won", badgeColor: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25" },
  { id: "LOST", title: "Lost", badgeColor: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25" },
];

const leadFormSchema = z.object({
  name: z.string().min(2, "Lead name is required (min 2 chars)"),
  email: z.string().email("Invalid email format").optional().or(z.literal("")),
  phone: z.string().min(6, "Phone / WhatsApp is required (min 6 digits)").optional().or(z.literal("")),
  source: z.string().min(1),
  status: z.enum(["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"]),
  notes: z.string().optional(),
});

type LeadFormValues = z.infer<typeof leadFormSchema>;

const LEAD_DEFAULT_VALUES: LeadFormValues = {
  name: "",
  email: "",
  phone: "",
  source: "WEBSITE",
  status: "NEW",
  notes: "",
};

function FollowUpsPageInner() {
  const searchParams = useSearchParams();
  const { followUps, loading, fetchFollowUps, createFollowUp, updateFollowUp, deleteFollowUp, markAsDone } = useFollowUps();
  const { clients, fetchClients } = useClients();

  const [leads, setLeads] = useState<any[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(true);
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [leadSubmitError, setLeadSubmitError] = useState<string | null>(null);
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<FollowUp | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteData, setDeleteData] = useState<{ open: boolean; task: FollowUp | null; loading: boolean }>({
    open: false,
    task: null,
    loading: false,
  });

  const [statusFilter, setStatusFilter] = useState("");
  const [viewMode, setViewMode] = useState<"pipeline" | "table" | "timeline">("pipeline");

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LeadFormValues>({
    resolver: zodResolver(leadFormSchema),
    defaultValues: LEAD_DEFAULT_VALUES,
  });

  const { hasRestoredDraft, clearDraft, discardAndReset } = useFormDraft({
    storageKey: "crm_new_lead",
    watch,
    reset,
    defaultValues: LEAD_DEFAULT_VALUES,
    isOpen: isLeadModalOpen,
  });

  const fetchLeads = useCallback(async () => {
    setLeadsLoading(true);
    try {
      const res = await fetch("/api/leads");
      const json = await res.json();
      if (json.success) {
        setLeads(json.data || []);
      }
    } catch {
      toast.error("Failed to load CRM leads");
    } finally {
      setLeadsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFollowUps();
    fetchClients();
    fetchLeads();
  }, [fetchFollowUps, fetchClients, fetchLeads]);

  useEffect(() => {
    if (searchParams.get("new") === "true") {
      setIsLeadModalOpen(true);
    }
    if (searchParams.get("stage")) {
      setViewMode("pipeline");
    }
  }, [searchParams]);

  const handleCreateLead = handleSubmit(async (values) => {
    setLeadSubmitError(null);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setLeadSubmitError(json.error || "Failed to create lead");
        return;
      }
      clearDraft();
      reset(LEAD_DEFAULT_VALUES);
      setIsLeadModalOpen(false);
      toast.success(`Lead ${json.data?.leadCode || ""} created`);
      fetchLeads();
    } catch {
      setLeadSubmitError("Network error saving lead");
    }
  });

  const handleLeadStageChange = async (lead: any, nextStatus: string) => {
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to move lead stage");
        return;
      }
      toast.success(`${lead.name} moved to ${nextStatus}`);
      fetchLeads();
    } catch {
      toast.error("Network error moving lead");
    }
  };

  const handleConvertLeadToClient = async (lead: any) => {
    if (convertingLeadId) return;
    setConvertingLeadId(lead.id);
    try {
      const res = await fetch("/api/leads/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Could not convert lead (ensure valid mobile number)");
        return;
      }
      toast.success(`Converted ${lead.name} to Customer (${json.data?.clientCode || "Linked"})`);
      fetchLeads();
      fetchClients();
    } catch {
      toast.error("Network error converting lead");
    } finally {
      setConvertingLeadId(null);
    }
  };

  const handleFormSubmit = async (data: any) => {
    setSaving(true);
    try {
      if (editingTask) {
        await updateFollowUp(editingTask.id, data);
      } else {
        await createFollowUp(data);
      }
      setIsFormOpen(false);
      setEditingTask(null);
    } catch {
      // Kept open on error
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteData.task) return;
    setDeleteData((prev) => ({ ...prev, loading: true }));
    try {
      await deleteFollowUp(deleteData.task.id);
      setDeleteData({ open: false, task: null, loading: false });
    } catch {
      setDeleteData((prev) => ({ ...prev, loading: false }));
    }
  };

  const handleMarkDone = async (task: FollowUp) => {
    try {
      await markAsDone(task.id, task);
      toast.success("Task marked as Done");
    } catch (e) {
      console.error(e);
    }
  };

  const filteredTasks = followUps.filter((f) => {
    if (statusFilter && f.status !== statusFilter) return false;
    return true;
  });

  const overdueCount = followUps.filter((f) => f.status === "Overdue").length;

  const exportColumns = [
    { header: "Client Name", key: "clientName" },
    { header: "Date", key: "date" },
    { header: "Time", key: "time" },
    { header: "Mode", key: "mode" },
    { header: "Summary", key: "summary" },
    { header: "Status", key: "status" },
  ];

  return (
    <div className="space-y-6 w-full max-w-7xl mx-auto pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-xl border border-purple-500/20">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              CRM Leads & Follow-ups
            </h1>
            <p className="text-sm text-muted-foreground">
              Interactive lead pipeline board, customer conversions, and scheduled tasks.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          {overdueCount > 0 && (
            <span className="hidden sm:inline-flex px-3 py-1.5 bg-red-500/10 text-red-600 dark:text-red-400 rounded-full text-xs font-bold border border-red-500/25">
              {overdueCount} Overdue
            </span>
          )}
          <Button
            variant="outline"
            onClick={() => setIsLeadModalOpen(true)}
            className="min-h-[44px] gap-1.5 text-xs font-semibold flex-1 sm:flex-none"
          >
            <UserPlus className="w-4 h-4 text-brand" />
            Add Lead
          </Button>
          <Button
            onClick={() => setIsFormOpen(true)}
            className="min-h-[44px] gap-1.5 text-xs font-semibold flex-1 sm:flex-none"
          >
            <Plus className="w-4 h-4" />
            Add Follow-up
          </Button>
        </div>
      </div>

      {/* View Switcher & Filters */}
      <div className="bg-card p-3.5 rounded-xl border border-border shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex items-center gap-1 bg-muted p-1 rounded-xl border border-border overflow-x-auto">
          <button
            type="button"
            onClick={() => setViewMode("pipeline")}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === "pipeline"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Kanban className="w-3.5 h-3.5 text-brand" />
            Leads Board ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === "table"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Tasks ({filteredTasks.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("timeline")}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === "timeline"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Timeline
          </button>
        </div>

        {viewMode !== "pipeline" && (
          <div className="flex flex-wrap gap-2 items-center justify-end">
            <FilterDropdown
              placeholder="All Statuses"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { label: "Pending", value: "Pending" },
                { label: "Overdue", value: "Overdue" },
                { label: "Done", value: "Done" },
              ]}
            />
            <ExportButton
              data={filteredTasks}
              filename="TamizhTech_FollowUps"
              columns={exportColumns}
            />
          </div>
        )}
      </div>

      {/* Content */}
      {viewMode === "pipeline" ? (
        leadsLoading ? (
          <div className="py-12 text-center text-sm text-muted-foreground bg-card rounded-xl border border-border">
            Loading leads pipeline...
          </div>
        ) : (
          <KanbanBoard
            columns={LEAD_BOARD_COLUMNS}
            items={leads}
            getStatus={(lead) =>
              LEAD_BOARD_COLUMNS.some((c) => c.id === lead.status) ? lead.status : "NEW"
            }
            onStatusChange={handleLeadStageChange}
            emptyText="No leads in this stage"
            renderCardBody={(lead) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-brand">
                    {lead.leadCode}
                  </span>
                  <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                    {lead.source || "ONLINE"}
                  </span>
                </div>
                <p className="text-sm font-bold text-foreground truncate">{lead.name}</p>
                {lead.phone && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                    <Phone className="w-3 h-3 shrink-0" /> {lead.phone}
                  </p>
                )}
                {lead.email && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                    <Mail className="w-3 h-3 shrink-0" /> {lead.email}
                  </p>
                )}
                {lead.status !== "CONVERTED" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={convertingLeadId === lead.id}
                    onClick={() => handleConvertLeadToClient(lead)}
                    className="w-full min-h-[36px] text-xs font-semibold text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                  >
                    {convertingLeadId === lead.id ? "Converting..." : "Convert to Customer"}
                    <ArrowRight className="w-3 h-3 ml-1" />
                  </Button>
                )}
              </div>
            )}
          />
        )
      ) : viewMode === "table" ? (
        <FollowUpTable
          data={filteredTasks}
          loading={loading}
          onEdit={(task) => {
            setEditingTask(task);
            setIsFormOpen(true);
          }}
          onDelete={(task) => setDeleteData({ open: true, task, loading: false })}
          onMarkDone={handleMarkDone}
        />
      ) : (
        <div className="bg-card p-4 sm:p-6 rounded-xl border border-border shadow-xs min-h-[360px]">
          {loading ? (
            <div className="flex items-center justify-center text-muted-foreground py-20 text-sm">
              Loading Timeline...
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground py-20">
              <CalendarDays className="w-12 h-12 opacity-30 mb-3" />
              <p className="text-sm">No follow-ups match criteria.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredTasks.map((fu) => (
                <div
                  key={fu.id}
                  className="bg-background p-4 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-foreground">{fu.clientName}</span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground">
                        {fu.mode}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                          fu.status === "Done"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : fu.status === "Overdue"
                            ? "bg-red-500/10 text-red-700 dark:text-red-400"
                            : "bg-blue-500/10 text-blue-700 dark:text-blue-400"
                        }`}
                      >
                        {fu.status}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{fu.summary}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-muted-foreground">
                      {fu.date} {fu.time ? `• ${fu.time}` : ""}
                    </span>
                    {fu.status !== "Done" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-[40px] gap-1 text-emerald-600 dark:text-emerald-400"
                        onClick={() => handleMarkDone(fu)}
                      >
                        <CheckCircle2 className="w-4 h-4" /> Done
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-[40px] text-brand"
                      onClick={() => {
                        setEditingTask(fu);
                        setIsFormOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Lead Modal (react-hook-form + zod + local draft persistence + double submit guard) */}
      <FormModal
        open={isLeadModalOpen}
        onOpenChange={setIsLeadModalOpen}
        title="Add CRM Lead"
        description="Capture a prospective hardware/robotics lead. Draft is kept locally if closed accidentally."
        onSubmit={handleCreateLead}
        submitLabel="Create Lead"
        submitting={isSubmitting}
        error={leadSubmitError}
        hasRestoredDraft={hasRestoredDraft}
        onDiscardDraft={discardAndReset}
      >
        <FormField label="Full Name / Company" htmlFor="lead-name" required error={errors.name?.message}>
          <Input
            id="lead-name"
            placeholder="e.g. Dr. K. Raman / PSG Robotics Lab"
            className="min-h-[44px]"
            {...register("name")}
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Mobile / WhatsApp" htmlFor="lead-phone" error={errors.phone?.message}>
            <Input
              id="lead-phone"
              placeholder="+91 9876543210"
              className="min-h-[44px]"
              {...register("phone")}
            />
          </FormField>

          <FormField label="Email" htmlFor="lead-email" error={errors.email?.message}>
            <Input
              id="lead-email"
              type="email"
              placeholder="name@company.com"
              className="min-h-[44px]"
              {...register("email")}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Lead Source" htmlFor="lead-source">
            <select
              id="lead-source"
              {...register("source")}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="WEBSITE">Website</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="PHONE">Phone Inquiry</option>
              <option value="REFERRAL">Referral</option>
              <option value="EXHIBITION">Exhibition / Event</option>
            </select>
          </FormField>

          <FormField label="Initial Stage" htmlFor="lead-status">
            <select
              id="lead-status"
              {...register("status")}
              className="w-full min-h-[44px] px-3 text-sm bg-background text-foreground border border-border rounded-md"
            >
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="QUALIFIED">Qualified</option>
              <option value="PROPOSAL">Proposal</option>
            </select>
          </FormField>
        </div>

        <FormField label="Requirement Notes" htmlFor="lead-notes">
          <textarea
            id="lead-notes"
            rows={3}
            placeholder="Custom robotics chassis, PCB assembly, 3D printing..."
            {...register("notes")}
            className="w-full p-3 text-sm bg-background text-foreground border border-border rounded-md"
          />
        </FormField>
      </FormModal>

      {/* Follow-up Task Drawer */}
      {isFormOpen && (
        <FollowUpForm
          initialData={
            editingTask
              ? {
                  ...editingTask,
                  notes: editingTask.notes || undefined,
                  clientId: editingTask.clientId || undefined,
                  leadId: editingTask.leadId || undefined,
                  time: editingTask.time || undefined,
                  summary: editingTask.summary || undefined,
                  nextAction: editingTask.nextAction || undefined,
                }
              : undefined
          }
          clients={clients}
          onSubmit={handleFormSubmit}
          onCancel={() => {
            setIsFormOpen(false);
            setEditingTask(null);
          }}
          isLoading={saving}
        />
      )}

      <ConfirmDialog
        open={deleteData.open}
        onOpenChange={(op) => setDeleteData((prev) => ({ ...prev, open: op }))}
        title="Delete Task?"
        description={`Are you sure you want to delete this scheduled task for ${deleteData.task?.clientName}?`}
        onConfirm={handleConfirmDelete}
        loading={deleteData.loading}
      />
    </div>
  );
}

export default function FollowUpsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading CRM & follow-ups...</div>}>
      <FollowUpsPageInner />
    </Suspense>
  );
}
