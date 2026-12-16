export const PEOPLE_COLLECTIONS = {
  SEQUENCES: "people_sequences",
  PROFILES: "people_profiles",
  CHANGE_HISTORY: "people_change_history",
  ACCESS_LOG: "people_access_log",
  CONSENT_RECORDS: "people_consent_records",
  DUPLICATE_QUEUE: "people_duplicate_queue",
  INGEST_LOG: "people_ingest_log",
  PROFILE_TOKENS: "people_profile_tokens",
  NOTIFICATION_LOGS: "people_notification_logs",
  INTERNSHIP_PROGRAMS: "people_internship_programs",
  INTERNSHIP_APPLICATIONS: "people_internship_applications",
  INTERN_ATTENDANCE: "people_intern_attendance",
  INTERN_LEAVES: "people_intern_leaves",
  STIPEND_RUNS: "people_stipend_runs",
  LETTER_SETTINGS: "people_letter_settings",
  ISSUED_LETTERS: "people_issued_letters",
  LETTER_EMAILS: "people_letter_emails",
  TRC_MEMBERSHIPS: "people_trc_memberships",
  TRC_SETTINGS: "people_trc_settings",
  TRC_PLANS: "people_trc_plans",
  TRC_TEAMS: "people_trc_teams",
  TRC_COMPETITIONS: "people_trc_competitions",
  TRC_BOOKINGS: "people_trc_bookings",
  CERTIFICATES: "people_certificates",
  PUBLIC_RATE_LIMITS: "people_public_rate_limits",
  UPLOADS_META: "people_uploads_meta",
} as const;

export const PEOPLE_ACTIONS = {
  VIEW: "people.view",
  CREATE: "people.create",
  EDIT: "people.edit",
  DELETE: "people.delete",
  EXPORT: "people.export",
  INTERN_MANAGE: "intern.manage",
  CLUB_APPROVE: "club.approve",
  COURSE_MANAGE: "course.manage",
  CERT_ISSUE: "cert.issue",
} as const;

export type PeopleAction = (typeof PEOPLE_ACTIONS)[keyof typeof PEOPLE_ACTIONS];

export const PERSON_TYPES = [
  "EMPLOYEE",
  "INTERN",
  "STUDENT",
  "WORKING_PROFESSIONAL",
  "TRAINER",
  "CLUB_MEMBER",
] as const;

export type PersonType = (typeof PERSON_TYPES)[number];

export const PERSON_SOURCES = [
  "WEBSITE_CAREERS",
  "WEBSITE_CLUB",
  "ADMIN_MANUAL",
  "PUBLIC_FORM",
  "IMPORT",
  "WALK_IN",
  "PHONE",
  "WHATSAPP",
  "COLLEGE_TIEUP",
] as const;

export type PersonSource = (typeof PERSON_SOURCES)[number];

export const CONSENT_METHODS = [
  "PUBLIC_FORM",
  "PAPER",
  "VERBAL",
  "WHATSAPP",
] as const;

export type ConsentMethod = (typeof CONSENT_METHODS)[number];

export const SKILL_LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const DPDP_POLICY_VERSION = "DPDP-2023-V1.0";

export const INTERNSHIP_STAGES = [
  "APPLIED",
  "SHORTLISTED",
  "INTERVIEW",
  "SELECTED",
  "OFFERED",
  "JOINED",
  "COMPLETED",
  "DROPPED",
  "REJECTED",
] as const;

export type InternshipStage = (typeof INTERNSHIP_STAGES)[number];

export function isPeopleModuleEnabled(): boolean {
  return process.env.PEOPLE_MODULE_ENABLED === "true";
}
