import * as z from 'zod';
import { isValidMobile } from './phone';

export const phoneRegex = /^\+?[0-9\s-]{7,15}$/;

// ─── CRM Validations ───────────────────────────────────────
export const clientSchema = z.object({
  name: z.string().trim().min(2, "Customer name must be at least 2 characters."),
  phone: z.string().trim().min(1, "Mobile / WhatsApp number is required.").refine(
    (val) => isValidMobile(val),
    "Please enter a valid mobile / WhatsApp number (e.g. +91 98765 43210, 9876543210, or international +country code)."
  ),
  email: z.string().trim().email("Please enter a valid email address.").optional().or(z.literal('')).nullable(),
  company: z.string().trim().optional().or(z.literal('')).nullable(),
  city: z.string().trim().optional().or(z.literal('')).nullable(),
  address: z.string().trim().optional().or(z.literal('')).nullable(),
  state: z.string().trim().optional().or(z.literal('')).nullable(),
  pincode: z.string().trim().optional().or(z.literal('')).nullable(),
  gstin: z.string().trim().optional().or(z.literal('')).nullable(),
  type: z.string().default("INDIVIDUAL"),
  status: z.string().default("LEAD"),
  serviceType: z.string().optional().or(z.literal('')).nullable(),
  source: z.string().optional().or(z.literal('')).nullable(),
  notes: z.string().optional().or(z.literal('')).nullable(),
  assignedToId: z.string().optional().or(z.literal('')).nullable(),
});

export const leadSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters."),
  email: z.string().trim().email("Please enter a valid email address.").optional().or(z.literal('')).nullable(),
  phone: z.string().trim().optional().or(z.literal('')).nullable().refine(
    (val) => !val || isValidMobile(val),
    "Please enter a valid mobile / WhatsApp number."
  ),
  status: z.string().default("NEW"),
  source: z.string().optional(),
  notes: z.string().optional(),
  assignedToId: z.string().optional(),
});

// ─── Sales Validations ─────────────────────────────────────
export const lineItemSchema = z.object({
  productId: z.string().optional(),
  description: z.string().min(1, "Description is required"),
  qty: z.coerce.number().min(1, "Quantity must be at least 1"),
  unitPrice: z.coerce.number().min(0, "Unit price cannot be negative"),
  configurationNotes: z.string().optional(),
});

export const invoiceSchema = z.object({
  clientId: z.string().min(1, "Client is required"),
  orderId: z.string().optional(),
  date: z.union([z.date(), z.string()]).default(() => new Date()),
  dueDate: z.union([z.date(), z.string()]),
  items: z.array(lineItemSchema).min(1, "At least one item is required"),
  gstPercent: z.coerce.number().default(18),
  discountPercent: z.coerce.number().default(0),
  shippingCharge: z.coerce.number().min(0, "Shipping charge cannot be negative").default(0),
  paymentMethod: z.string().optional(),
  notes: z.string().optional(),
  status: z.string().default("DRAFT"),
});

// ─── Finance Validations ───────────────────────────────────
export const paymentSchema = z.object({
  invoiceId: z.string().optional(),
  clientId: z.string().min(1, "Client is required"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  date: z.union([z.date(), z.string()]).default(() => new Date()),
  mode: z.string().default("UPI"),
  status: z.string().default("COMPLETED"),
  transactionId: z.string().optional(),
  referenceNo: z.string().optional(),
  notes: z.string().optional(),
});

// ─── CRM Follow-up Validations ─────────────────────────────
export const followUpSchema = z.object({
  clientId: z.string().optional(),
  leadId: z.string().optional(),
  date: z.union([z.date(), z.string()]).default(() => new Date()),
  time: z.string().optional(),
  mode: z.string().default("CALL"),
  status: z.string().default("PENDING"),
  notes: z.string().optional(),
  summary: z.string().optional(),
  nextAction: z.string().optional(),
});

// ─── Education Validations ─────────────────────────────────
export const ApplicationStatusEnum = z.enum(["New", "Contacted", "Waitlisted", "Enrolled", "Rejected"]);

export const applicationSchema = z.object({
  clientId: z.string().optional(),
  name: z.string().min(2, "Name is required").optional(),
  email: z.string().email("Invalid email").optional().or(z.literal('')),
  phone: z.string().optional(),
  city: z.string().optional(),
  appliedFor: z.string().optional(),
  course: z.string().optional(),
  source: z.string().optional(),
  notes: z.string().optional(),
  status: z.string().default("New"),
});

// ─── HR Validations ──────────────────────────────────────────
export const staffSalarySchema = z.object({
  compensationType: z.enum(["MONTHLY_SALARY", "MONTHLY_STIPEND", "UNPAID"]).optional(),
  basicSalary: z.coerce.number().min(0).optional(),
  hra: z.coerce.number().min(0).optional(),
  allowances: z.coerce.number().min(0).optional(),
  deductions: z.coerce.number().min(0).optional(),
  bankName: z.string().optional(),
  accountNo: z.string().optional(),
  ifscCode: z.string().optional(),
  upiId: z.string().optional(),
  panNo: z.string().optional(),
});

export const employeeSchema = z.object({
  firstName: z.string().min(2, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  staffType: z.enum(["FULL_TIME", "INTERN"]).default("FULL_TIME"),
  designation: z.string().min(2, "Designation is required"),
  department: z.string().min(2, "Department is required"),
  status: z.string().default("ACTIVE"),
  userId: z.string().optional(),
  phone: z.string().optional(),
  dob: z.string().optional(),
  gender: z.string().optional(),
  address: z.string().optional(),
  joiningDate: z.string().optional(),
  endDate: z.string().optional(),
  workMode: z.string().optional(),
  reportingManager: z.string().optional(),
  educationOrCollege: z.string().optional(),
  skills: z.string().optional(),
  notes: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  linkedPersonId: z.string().optional(),
  salary: staffSalarySchema.optional(),
  // For optional ERP login access
  email: z.union([z.string().email("Valid email required"), z.literal("")]).optional(),
  password: z.union([z.string().min(6, "Password must be at least 6 characters"), z.literal("")]).optional(),
  role: z.string().optional(),
});

export const employeeUpdateSchema = employeeSchema.partial();

// ─── Inventory Validations ──────────────────────────────────
export const productSchema = z.object({
  name: z.string().min(2, "Product name is required"),
  description: z.string().optional(),
  type: z.string().default("PHYSICAL"),
  status: z.string().default("ACTIVE"),
  basePrice: z.coerce.number().min(0),
  taxRate: z.coerce.number().default(18),
  stockQuantity: z.coerce.number().default(0),
});

// ─── Project Validations ────────────────────────────────────
export const projectSchema = z.object({
  name: z.string().min(2, "Project name is required"),
  clientId: z.string().min(1, "Client is required"),
  status: z.string().default("PLANNING"),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  budget: z.coerce.number().optional(),
});

export const taskSchema = z.object({
  projectId: z.string().min(1, "Project is required"),
  title: z.string().min(2, "Task title is required"),
  status: z.string().default("TODO"),
  priority: z.string().default("MEDIUM"),
  assignedToId: z.string().optional(),
  dueDate: z.coerce.date().optional(),
});

export type ClientFormValues = z.infer<typeof clientSchema>;
export type ProjectFormValues = z.infer<typeof projectSchema>;
export type TaskFormValues = z.infer<typeof taskSchema>;
export type ProductFormValues = z.infer<typeof productSchema>;
export type EmployeeFormValues = z.infer<typeof employeeSchema>;
export type LeadFormValues = z.infer<typeof leadSchema>;
export type InvoiceFormValues = z.infer<typeof invoiceSchema>;
export type PaymentFormValues = z.infer<typeof paymentSchema>;
export type FollowUpFormValues = z.infer<typeof followUpSchema>;
export type ApplicationFormValues = z.infer<typeof applicationSchema>;
