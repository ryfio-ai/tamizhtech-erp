"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import type { UseFormReset, UseFormWatch, FieldValues } from "react-hook-form";

interface UseFormDraftOptions<T extends FieldValues> {
  storageKey: string;
  watch: UseFormWatch<T>;
  reset: UseFormReset<T>;
  defaultValues: T;
  isOpen: boolean;
  enabled?: boolean;
}

export function useFormDraft<T extends FieldValues>({
  storageKey,
  watch,
  reset,
  defaultValues,
  isOpen,
  enabled = true,
}: UseFormDraftOptions<T>) {
  const fullKey = `tt_form_draft_${storageKey}`;
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const restoredForOpenRef = useRef(false);
  const defaultsRef = useRef(defaultValues);
  defaultsRef.current = defaultValues;

  // Restore saved draft when modal opens
  useEffect(() => {
    if (!isOpen) {
      restoredForOpenRef.current = false;
      return;
    }
    if (!enabled || restoredForOpenRef.current) return;
    restoredForOpenRef.current = true;

    try {
      const raw = window.localStorage.getItem(fullKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.data) {
          reset({ ...defaultsRef.current, ...parsed.data });
          setHasRestoredDraft(true);
          return;
        }
      }
    } catch {
      // ignore corrupted draft
    }
    setHasRestoredDraft(false);
  }, [isOpen, enabled, fullKey, reset]);

  // Persist draft on changes while open
  useEffect(() => {
    if (!isOpen || !enabled) return;

    const subscription = watch((values) => {
      try {
        window.localStorage.setItem(
          fullKey,
          JSON.stringify({
            savedAt: Date.now(),
            data: values,
          })
        );
      } catch {
        // ignore storage quota errors
      }
    });

    return () => subscription.unsubscribe();
  }, [isOpen, enabled, fullKey, watch]);

  const clearDraft = useCallback(() => {
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // ignore
    }
    setHasRestoredDraft(false);
  }, [fullKey]);

  const discardAndReset = useCallback(() => {
    clearDraft();
    reset(defaultsRef.current);
  }, [clearDraft, reset]);

  return {
    hasRestoredDraft,
    clearDraft,
    discardAndReset,
  };
}
