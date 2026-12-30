import fs from "fs";
import path from "path";
import dns from "dns";
import { PrismaClient, Prisma, SubmissionType } from "@prisma/client";

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

const TARGET_DELETE_NOS = [
  "TTRC-RFQ-2026-0032",
  "TTRC-RFQ-2026-0033",
  "TTRC-CON-2026-0013",
] as const;

const TYPE_META: Record<
  SubmissionType,
  { code: string; seqPrefix: string }
> = {
  RFQ: { code: "RFQ", seqPrefix: "SUBMISSION_RFQ" },
  CONTACT: { code: "CON", seqPrefix: "SUBMISSION_CON" },
  CAREER: { code: "CAR", seqPrefix: "SUBMISSION_CAR" },
  CLUB_REGISTRATION: { code: "CLUB", seqPrefix: "SUBMISSION_CLUB" },
};

function loadEnvFile(envFile: string) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Env file not found: ${fullPath}`);
  }
  const raw = fs.readFileSync(fullPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function getArgValue(prefix: string): string | undefined {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const useQa = process.argv.includes("--qa");
  const scopeArg = getArgValue("--scope=") || "all";
  if (scopeArg !== "all" && scopeArg !== "rfq-contact") {
    throw new Error(`Invalid --scope=${scopeArg}. Expected 'all' or 'rfq-contact'.`);
  }

  const envFile = useQa ? ".env.qa" : ".env";
  loadEnvFile(envFile);

  const expectedDb = useQa ? "tamizhtech_erp_qa" : "tamizhtech";
  const dbUrl = new URL(process.env.DATABASE_URL || "");
  const dbName = dbUrl.pathname.replace(/^\//, "");
  if (dbName !== expectedDb) {
    throw new Error(`SAFETY ABORT: Expected database '${expectedDb}' from ${envFile}, got '${dbName}'`);
  }

  const prisma = new PrismaClient();
  try {
    const nsProbe: any = await prisma.$runCommandRaw({
      find: "User",
      limit: 1,
      projection: { _id: 1 },
    });
    const activeDb = String(nsProbe?.cursor?.ns || "").split(".")[0];
    if (activeDb !== expectedDb) {
      throw new Error(`SAFETY ABORT: Active Mongo DB '${activeDb}' !== '${expectedDb}'`);
    }

    console.log(`Database : ${activeDb} (${envFile})`);
    console.log(`Mode     : ${apply ? "APPLY" : "DRY-RUN"}`);
    console.log(`Scope    : ${scopeArg}`);

    const allSubs = await prisma.inboundSubmission.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        submissionNo: true,
        type: true,
        name: true,
        company: true,
        createdAt: true,
        clientId: true,
        leadId: true,
        attachmentMetadata: true,
      },
    });

    const deleteSet = new Set<string>(TARGET_DELETE_NOS);
    const toDelete = allSubs.filter(
      (s) => deleteSet.has(s.submissionNo) && s.name.includes("[PRE-RELEASE TEST]")
    );
    for (const row of toDelete) {
      if (row.clientId || row.leadId) {
        throw new Error(
          `SAFETY ABORT: Target ${row.submissionNo} is linked (clientId=${row.clientId}, leadId=${row.leadId})`
        );
      }
    }

    const deleteIds = toDelete.map((r) => r.id);
    const delEventCount = deleteIds.length
      ? await prisma.submissionEvent.count({ where: { submissionId: { in: deleteIds } } })
      : 0;
    const delAuditCount = deleteIds.length
      ? await prisma.submissionAuditLog.count({ where: { submissionId: { in: deleteIds } } })
      : 0;

    console.log(`\n1. Delete targets found (${toDelete.length}/${TARGET_DELETE_NOS.length}):`);
    for (const r of toDelete) {
      console.log(
        `   - ${r.submissionNo} | ${r.type} | ${r.createdAt.toISOString()} | ${r.name} | att=${Boolean(r.attachmentMetadata)}`
      );
    }
    console.log(`   Related rows to delete: SubmissionEvent=${delEventCount}, SubmissionAuditLog=${delAuditCount}`);

    const deleteIdSet = new Set(deleteIds);
    const remaining = allSubs.filter((s) => !deleteIdSet.has(s.id));
    const typesToReorder: SubmissionType[] =
      scopeArg === "all"
        ? ["RFQ", "CONTACT", "CAREER", "CLUB_REGISTRATION"]
        : ["RFQ", "CONTACT"];

    const renames: Array<{
      id: string;
      type: SubmissionType;
      oldNo: string;
      newNo: string;
      name: string;
      createdAt: string;
    }> = [];

    const seqUpdates: Array<{
      seqName: string;
      prefix: string;
      year: number;
      currentLast: number | null;
      nextLast: number;
    }> = [];

    const existingSeqs = await prisma.businessSequence.findMany({
      where: { name: { startsWith: "SUBMISSION_" } },
    });
    const seqMap = new Map(existingSeqs.map((s) => [s.name, s]));

    for (const subType of typesToReorder) {
      const meta = TYPE_META[subType];
      const byYear = new Map<number, typeof remaining>();
      for (const row of remaining) {
        if (row.type !== subType) continue;
        const m = row.submissionNo.match(new RegExp(`^TTRC-${meta.code}-(\\d{4})-\\d+$`));
        const year = m ? Number(m[1]) : row.createdAt.getFullYear();
        const list = byYear.get(year) || [];
        list.push(row);
        byYear.set(year, list);
      }

      for (const [year, rows] of Array.from(byYear.entries()).sort((a, b) => a[0] - b[0])) {
        const prefix = `TTRC-${meta.code}-${year}`;
        const seqName = `${meta.seqPrefix}_${year}`;
        rows.forEach((row, idx) => {
          const expectedNo = `${prefix}-${String(idx + 1).padStart(4, "0")}`;
          if (row.submissionNo !== expectedNo) {
            renames.push({
              id: row.id,
              type: subType,
              oldNo: row.submissionNo,
              newNo: expectedNo,
              name: row.name,
              createdAt: row.createdAt.toISOString(),
            });
          }
        });

        const seqDoc = seqMap.get(seqName);
        const maxNum = rows.length;
        if (!seqDoc || seqDoc.lastNumber !== maxNum) {
          seqUpdates.push({
            seqName,
            prefix,
            year,
            currentLast: seqDoc?.lastNumber ?? null,
            nextLast: maxNum,
          });
        }
      }
    }

    console.log(`\n2. Reference renumbering plan (${renames.length} submissions):`);
    for (const r of renames) {
      console.log(`   - ${r.oldNo} -> ${r.newNo} | ${r.createdAt} | ${r.name}`);
    }

    console.log(`\n3. BusinessSequence updates (${seqUpdates.length}):`);
    for (const s of seqUpdates) {
      console.log(`   - ${s.seqName}: ${s.currentLast ?? "(missing)"} -> ${s.nextLast}`);
    }

    if (!apply) {
      console.log("\n[DRY-RUN] No changes written. Re-run with --apply to commit.");
      return;
    }

    // Apply deletes
    let deletedSubs = 0;
    if (deleteIds.length > 0) {
      await prisma.submissionEvent.deleteMany({ where: { submissionId: { in: deleteIds } } });
      await prisma.submissionAuditLog.deleteMany({ where: { submissionId: { in: deleteIds } } });
      const res = await prisma.inboundSubmission.deleteMany({ where: { id: { in: deleteIds } } });
      deletedSubs = res.count;
    }

    // Two-phase rename to guarantee unique index on submissionNo never collides mid-update
    for (const r of renames) {
      await prisma.inboundSubmission.update({
        where: { id: r.id },
        data: { submissionNo: `TMP-REORDER-${r.id}` },
      });
    }

    let auditDetailsUpdated = 0;
    for (const r of renames) {
      await prisma.inboundSubmission.update({
        where: { id: r.id },
        data: { submissionNo: r.newNo },
      });

      const logs = await prisma.submissionAuditLog.findMany({
        where: { submissionId: r.id },
        select: { id: true, details: true },
      });
      for (const log of logs) {
        if (log.details && typeof log.details === "object" && !Array.isArray(log.details)) {
          const obj = { ...(log.details as Record<string, unknown>) };
          if (obj.submissionNo === r.oldNo) {
            obj.submissionNo = r.newNo;
            obj.previousSubmissionNo = r.oldNo;
            await prisma.submissionAuditLog.update({
              where: { id: log.id },
              data: { details: obj as Prisma.InputJsonValue },
            });
            auditDetailsUpdated++;
          }
        }
      }
    }

    for (const s of seqUpdates) {
      await prisma.businessSequence.upsert({
        where: { name: s.seqName },
        create: {
          name: s.seqName,
          prefix: s.prefix,
          year: s.year,
          lastNumber: s.nextLast,
        },
        update: {
          prefix: s.prefix,
          year: s.year,
          lastNumber: s.nextLast,
        },
      });
    }

    console.log(
      `\n[APPLIED] Deleted submissions=${deletedSubs}, renamed=${renames.length}, auditDetailsUpdated=${auditDetailsUpdated}, sequencesUpdated=${seqUpdates.length}`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
