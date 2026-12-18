import { IndexDescription } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";

export const PEOPLE_INDEX_SPECS: Array<{ collection: string; indexes: IndexDescription[] }> = [
  {
    collection: PEOPLE_COLLECTIONS.PROFILES,
    indexes: [
      { key: { personNo: 1 }, unique: true, name: "uniq_personNo" },
      { key: { mobileNormalized: 1 }, name: "idx_mobileNormalized" },
      { key: { email: 1 }, name: "idx_email" },
      { key: { softDeletedAt: 1, createdAt: -1 }, name: "idx_active_created" },
      { key: { types: 1 }, name: "idx_types" },
      { key: { source: 1 }, name: "idx_source" },
      { key: { tags: 1 }, name: "idx_tags" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.CHANGE_HISTORY,
    indexes: [
      { key: { recordType: 1, recordId: 1, createdAt: -1 }, name: "idx_record_history" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.ACCESS_LOG,
    indexes: [
      { key: { personId: 1, accessedAt: -1 }, name: "idx_access_person" },
      { key: { actorId: 1, accessedAt: -1 }, name: "idx_access_actor" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.CONSENT_RECORDS,
    indexes: [
      { key: { personId: 1, grantedAt: -1 }, name: "idx_person_consent" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.DUPLICATE_QUEUE,
    indexes: [
      { key: { status: 1, createdAt: -1 }, name: "idx_dup_status" },
      { key: { candidatePersonId: 1 }, name: "idx_dup_candidate" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.INGEST_LOG,
    indexes: [
      {
        key: { submissionId: 1 },
        unique: true,
        partialFilterExpression: { submissionId: { $type: "string" } },
        name: "uniq_ingest_submissionId",
      },
      { key: { syncedAt: -1 }, name: "idx_ingest_synced" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.PROFILE_TOKENS,
    indexes: [
      { key: { token: 1 }, unique: true, name: "uniq_profile_token" },
      { key: { personId: 1, createdAt: -1 }, name: "idx_token_person" },
      { key: { expiresAt: 1 }, name: "idx_token_expires" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.NOTIFICATION_LOGS,
    indexes: [
      { key: { personId: 1, createdAt: -1 }, name: "idx_notif_person" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.INTERNSHIP_PROGRAMS,
    indexes: [{ key: { slug: 1 }, unique: true, name: "uniq_program_slug" }],
  },
  {
    collection: PEOPLE_COLLECTIONS.INTERNSHIP_APPLICATIONS,
    indexes: [
      { key: { applicationNo: 1 }, unique: true, name: "uniq_intern_app_no" },
      { key: { personId: 1, createdAt: -1 }, name: "idx_intern_person" },
      { key: { submissionId: 1 }, name: "idx_intern_submission" },
      { key: { stage: 1 }, name: "idx_intern_stage" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.INTERN_ATTENDANCE,
    indexes: [
      { key: { applicationId: 1, date: 1 }, unique: true, name: "uniq_intern_att_day" },
      { key: { date: -1 }, name: "idx_intern_att_date" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.INTERN_LEAVES,
    indexes: [
      { key: { applicationId: 1, startDate: -1 }, name: "idx_intern_leave_app" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.STIPEND_RUNS,
    indexes: [{ key: { monthKey: 1 }, unique: true, name: "uniq_stipend_month" }],
  },
  {
    collection: PEOPLE_COLLECTIONS.TRC_MEMBERSHIPS,
    indexes: [
      { key: { personId: 1, createdAt: -1 }, name: "idx_trc_person" },
      { key: { submissionId: 1 }, name: "idx_trc_submission" },
      { key: { status: 1 }, name: "idx_trc_status" },
      {
        key: { membershipNo: 1 },
        unique: true,
        partialFilterExpression: { membershipNo: { $type: "string" } },
        name: "uniq_trc_membershipNo",
      },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.TRC_BOOKINGS,
    indexes: [
      { key: { status: 1, createdAt: -1 }, name: "idx_trc_booking_status" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.PUBLIC_RATE_LIMITS,
    indexes: [
      { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "ttl_rate_limit" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.UPLOADS_META,
    indexes: [{ key: { storageKey: 1 }, unique: true, name: "uniq_upload_key" }],
  },
  {
    collection: PEOPLE_COLLECTIONS.ISSUED_LETTERS,
    indexes: [
      {
        key: { letterNo: 1 },
        unique: true,
        partialFilterExpression: { letterNo: { $type: "string" } },
        name: "uniq_issued_letterNo",
      },
      {
        key: { verificationId: 1 },
        unique: true,
        partialFilterExpression: { verificationId: { $type: "string" } },
        name: "uniq_issued_verificationId",
      },
      { key: { sha256Hash: 1 }, name: "idx_issued_sha256" },
      { key: { applicationId: 1, issuedAt: -1 }, name: "idx_issued_app" },
      { key: { personId: 1, documentType: 1, createdAt: -1 }, name: "idx_issued_person_type" },
      { key: { status: 1, createdAt: -1 }, name: "idx_issued_status" },
    ],
  },
  {
    collection: PEOPLE_COLLECTIONS.LETTER_EMAILS,
    indexes: [
      { key: { letterId: 1, sentAt: -1 }, name: "idx_letter_emails_letter" },
    ],
  },
];

let indexesEnsured = false;

export async function ensurePeopleIndexes(): Promise<void> {
  if (indexesEnsured) return;

  try {
    const db = await getMongoDb();

    await Promise.all(
      PEOPLE_INDEX_SPECS.map((spec) =>
        db.collection(spec.collection).createIndexes(spec.indexes)
      )
    );

    indexesEnsured = true;
  } catch (err) {
    console.warn("[PeopleIndexes] Index initialization warning:", err);
  }
}

export function resetPeopleIndexesCache(): void {
  indexesEnsured = false;
}
