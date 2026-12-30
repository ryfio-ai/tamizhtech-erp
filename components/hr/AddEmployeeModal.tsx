"use client";

import React from "react";
import { StaffFormModal } from "@/components/hr/StaffFormModal";

interface AddEmployeeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function AddEmployeeModal({ open, onOpenChange, onSuccess }: AddEmployeeModalProps) {
  return <StaffFormModal open={open} onOpenChange={onOpenChange} onSuccess={onSuccess} />;
}
