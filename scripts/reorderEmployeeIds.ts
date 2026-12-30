import fs from "fs";
import path from "path";
import dns from "dns";
import { PrismaClient } from "@prisma/client";

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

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

async function main() {
  const apply = process.argv.includes("--apply");
  const useQa = process.argv.includes("--qa");
  const fixRnDDept = process.argv.includes("--fix-rnd-dept");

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

    const employees = await prisma.employee.findMany({
      orderBy: [{ id: "asc" }],
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
        department: true,
        status: true,
      },
    });

    // Founders (has userId / Founder / Director) first, then creation order
    const priorityRank = (e: (typeof employees)[number]) => {
      const d = `${e.designation} ${e.firstName}`.toLowerCase();
      if (d.includes("founder & ceo") || d.includes("tamizharasan")) return 1;
      if (d.includes("director") || d.includes("sathish")) return 2;
      return 3;
    };
    const ordered = [...employees].sort((a, b) => {
      const pa = priorityRank(a);
      const pb = priorityRank(b);
      if (pa !== pb) return pa - pb;
      return a.id.localeCompare(b.id);
    });

    const updates = ordered.map((e, idx) => {
      const targetId = `TT-EMP-${String(idx + 1).padStart(4, "0")}`;
      const fullName = `${e.firstName} ${e.lastName}`.trim();
      const targetDept =
        fixRnDDept && e.designation.trim().toUpperCase() === "R&D" && e.department !== "R&D"
          ? "R&D"
          : e.department;
      return {
        id: e.id,
        fullName,
        designation: e.designation,
        oldId: e.employeeId,
        newId: targetId,
        oldDept: e.department,
        newDept: targetDept,
      };
    });

    console.log(`\nEmployee reorder plan (${updates.length} records):`);
    for (const u of updates) {
      const idChanged = u.oldId !== u.newId ? `${u.oldId} -> ${u.newId}` : `${u.oldId} (unchanged)`;
      const deptChanged = u.oldDept !== u.newDept ? ` | dept: ${u.oldDept} -> ${u.newDept}` : ` | dept: ${u.oldDept}`;
      console.log(`  - ${idChanged} | ${u.fullName} (${u.designation})${deptChanged}`);
    }

    const seq = await prisma.businessSequence.findUnique({ where: { name: "EMPLOYEE" } });
    console.log(
      `\nBusinessSequence EMPLOYEE: ${seq?.lastNumber ?? "(missing)"} -> ${ordered.length}`
    );

    if (!apply) {
      console.log("\n[DRY-RUN] No changes written. Re-run with --apply to commit.");
      return;
    }

    const toRename = updates.filter((u) => u.oldId !== u.newId);
    for (const u of toRename) {
      await prisma.employee.update({
        where: { id: u.id },
        data: { employeeId: `TMP-EMP-${u.id}` },
      });
    }

    for (const u of updates) {
      if (u.oldId !== u.newId || u.oldDept !== u.newDept) {
        await prisma.employee.update({
          where: { id: u.id },
          data: { employeeId: u.newId, department: u.newDept },
        });
      }
      // Keep HR collections synchronized if any records exist
      for (const col of [
        "hr_staff_profiles",
        "hr_staff_attendance",
        "hr_staff_leaves",
        "hr_staff_payroll",
      ]) {
        await prisma.$runCommandRaw({
          update: col,
          updates: [
            {
              q: { employeeObjectId: u.id },
              u: { $set: { employeeId: u.newId, department: u.newDept } },
              multi: true,
            },
          ],
        }).catch(() => {});
      }
    }

    await prisma.businessSequence.upsert({
      where: { name: "EMPLOYEE" },
      create: {
        name: "EMPLOYEE",
        prefix: "TT-EMP",
        year: new Date().getFullYear(),
        lastNumber: ordered.length,
      },
      update: {
        prefix: "TT-EMP",
        lastNumber: ordered.length,
      },
    });

    console.log(`\n[APPLIED] Updated ${updates.length} employee record(s) and synced EMPLOYEE sequence to ${ordered.length}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
