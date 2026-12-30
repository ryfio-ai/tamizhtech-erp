"use client";

import React from "react";
import { AlertCircle, Loader2, RotateCcw } from "lucide-react";
import { ResponsiveDrawer } from "./ResponsiveDrawer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  onSubmit?: (e: React.FormEvent) => void;
  submitLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  submitDisabled?: boolean;
  error?: string | null;
  hasRestoredDraft?: boolean;
  onDiscardDraft?: () => void;
  footerExtra?: React.ReactNode;
  className?: string;
}

/**
 * FormModal: Standardized ERP Form Container
 * - Full screen on mobile (< 768px), centered spacious dialog on desktop
 * - Draft recovery notice with one-tap discard
 * - Built-in double-submit guard & accessible 44px touch targets
 */
export function FormModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  onSubmit,
  submitLabel = "Save",
  cancelLabel = "Cancel",
  submitting = false,
  submitDisabled = false,
  error,
  hasRestoredDraft = false,
  onDiscardDraft,
  footerExtra,
  className,
}: FormModalProps) {
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitDisabled) return;
    onSubmit?.(e);
  };

  const footerContent = onSubmit ? (
    <>
      {footerExtra}
      <Button
        type="button"
        variant="outline"
        onClick={() => onOpenChange(false)}
        disabled={submitting}
        className="w-full sm:w-auto min-h-[44px]"
      >
        {cancelLabel}
      </Button>
      <Button
        type="submit"
        form="erp-form-modal-form"
        disabled={submitting || submitDisabled}
        className="w-full sm:w-auto min-h-[44px]"
      >
        {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        {submitting ? "Saving..." : submitLabel}
      </Button>
    </>
  ) : (
    footerExtra
  );

  return (
    <ResponsiveDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={footerContent}
      className={className}
    >
      <div className="space-y-4">
        {hasRestoredDraft && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
            <span>Unsaved draft restored from earlier session.</span>
            {onDiscardDraft && (
              <button
                type="button"
                onClick={onDiscardDraft}
                className="inline-flex items-center gap-1 font-semibold underline hover:no-underline min-h-[36px] px-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs sm:text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {onSubmit ? (
          <form id="erp-form-modal-form" onSubmit={handleFormSubmit} noValidate className="space-y-4">
            {children}
          </form>
        ) : (
          children
        )}
      </div>
    </ResponsiveDrawer>
  );
}

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormField({
  label,
  htmlFor,
  required,
  error,
  hint,
  children,
  className,
}: FormFieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
      >
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
