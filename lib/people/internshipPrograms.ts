import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";

export interface SeedInternshipProgram {
  slug: string;
  title: string;
  domain: string;
  duration: string;
  mode: "ONSITE_COIMBATORE" | "REMOTE" | "HYBRID";
  isPaid: boolean;
  stipendAmount: number;
  seats: number;
  aliases: string[];
}

export const DEFAULT_INTERNSHIP_PROGRAMS: SeedInternshipProgram[] = [
  {
    slug: "pcb-design-development-intern-6m",
    title: "PCB Design Development Intern (6-Month Unpaid)",
    domain: "PCB Design",
    duration: "6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["pcb design development intern", "pcb design development"],
  },
  {
    slug: "stem-kit-development-intern-6m",
    title: "STEM Kit Development Intern (6-Month Unpaid)",
    domain: "Robotics & STEM",
    duration: "6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["stem kit development intern", "stem kit"],
  },
  {
    slug: "pcb-design-hardware-architecture",
    title: "PCB Design & Hardware Architecture",
    domain: "PCB & Hardware",
    duration: "3-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["pcb design", "hardware architecture", "kicad", "altium"],
  },
  {
    slug: "embedded-systems-firmware",
    title: "Embedded Systems & Firmware (STM32/ESP32)",
    domain: "Embedded Systems",
    duration: "3-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 8,
    aliases: ["embedded", "firmware", "stm32", "esp32"],
  },
  {
    slug: "robotics-hardware-mechanical-design",
    title: "Robotics Hardware & Mechanical Design",
    domain: "Robotics & Mechanical",
    duration: "3-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["robotics hardware", "mechanical design", "cad", "solidworks"],
  },
  {
    slug: "iot-smart-connected-devices",
    title: "IoT & Smart Connected Devices",
    domain: "IoT",
    duration: "3-6 Months",
    mode: "HYBRID",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["iot & smart connected devices", "smart connected devices"],
  },
  {
    slug: "industrial-automation-plc-scada",
    title: "Industrial Automation & PLC/SCADA",
    domain: "Industrial Automation",
    duration: "3-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 4,
    aliases: ["industrial automation", "plc", "scada"],
  },
  {
    slug: "ai-computer-vision",
    title: "AI & Computer Vision",
    domain: "AI & Vision",
    duration: "3-6 Months",
    mode: "HYBRID",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["ai & computer vision", "computer vision", "ai vision"],
  },
  {
    slug: "autonomous-mobile-robots-ros",
    title: "Autonomous Mobile Robots & ROS (AMR/AGV)",
    domain: "ROS & Autonomous Robotics",
    duration: "3-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["autonomous mobile robots", "ros", "amr", "agv"],
  },
  {
    slug: "drone-technology-uav",
    title: "Drone Technology & UAV",
    domain: "Drones & UAV",
    duration: "3-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 4,
    aliases: ["drone technology", "uav", "drones"],
  },
  {
    slug: "full-stack-web-cloud",
    title: "Full Stack Web & Cloud",
    domain: "Software & Cloud",
    duration: "3-6 Months",
    mode: "HYBRID",
    isPaid: false,
    stipendAmount: 0,
    seats: 6,
    aliases: ["full stack", "web & cloud"],
  },
  {
    slug: "sales-marketing-bd",
    title: "Sales/Marketing & BD",
    domain: "Business Development",
    duration: "3-6 Months",
    mode: "HYBRID",
    isPaid: false,
    stipendAmount: 0,
    seats: 4,
    aliases: ["sales/marketing", "marketing", "business development"],
  },
  {
    slug: "internship-student-project-trainee",
    title: "Internship / Student Project Trainee",
    domain: "Student Projects",
    duration: "1-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 12,
    aliases: ["student project trainee", "project trainee"],
  },
  {
    slug: "robotics-internship-offline",
    title: "Robotics Internship (Offline)",
    domain: "Robotics",
    duration: "1-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 10,
    aliases: ["robotics internship (offline)", "robotics internship"],
  },
  {
    slug: "iot-smart-connected-systems-offline",
    title: "IoT & Smart Connected Systems Internship (Offline)",
    domain: "IoT",
    duration: "1-6 Months",
    mode: "ONSITE_COIMBATORE",
    isPaid: false,
    stipendAmount: 0,
    seats: 10,
    aliases: ["iot & smart connected systems", "iot internship"],
  },
  {
    slug: "other-open-application",
    title: "Other / Open Application",
    domain: "General",
    duration: "Flexible",
    mode: "HYBRID",
    isPaid: false,
    stipendAmount: 0,
    seats: 10,
    aliases: ["other / open application", "open application"],
  },
];

export async function ensureSeededInternshipPrograms() {
  const db = await getMongoDb();
  const col = db.collection(PEOPLE_COLLECTIONS.INTERNSHIP_PROGRAMS);
  const now = new Date();

  for (const prog of DEFAULT_INTERNSHIP_PROGRAMS) {
    await col.updateOne(
      { slug: prog.slug },
      {
        $setOnInsert: {
          ...prog,
          status: "ACTIVE",
          description: `${prog.title} at Tamizh Tech Robotics Company, Coimbatore.`,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true }
    );
  }

  const docs = await col.find({}).sort({ title: 1 }).toArray();
  return docs.map((d) => ({
    ...d,
    id: d._id.toString(),
    slug: String(d.slug || ""),
    title: String(d.title || ""),
    aliases: Array.isArray(d.aliases) ? (d.aliases as string[]) : [],
    _id: undefined,
  }));
}

export function matchInternshipProgramByRole(
  roleText: string | null | undefined,
  programs: Array<{ id?: string; slug: string; title: string; aliases?: string[] }> = DEFAULT_INTERNSHIP_PROGRAMS
): {
  programId: string | null;
  mappedProgramName: string;
  isUnmappedRole: boolean;
} {
  const raw = (roleText || "").trim();
  if (!raw) {
    return {
      programId: null,
      mappedProgramName: "Unmapped: (Empty role)",
      isUnmappedRole: true,
    };
  }

  const norm = raw.toLowerCase().replace(/\s+/g, " ");

  // 1. Exact title match
  const exact = programs.find((p) => p.title.toLowerCase() === norm);
  if (exact) {
    return {
      programId: exact.id || null,
      mappedProgramName: exact.title,
      isUnmappedRole: false,
    };
  }

  // 2. Substring or alias match
  for (const prog of programs) {
    const aliases = [prog.title.toLowerCase(), ...(prog.aliases || [])];
    if (
      aliases.some(
        (alias) =>
          norm.includes(alias.toLowerCase()) || alias.toLowerCase().includes(norm)
      )
    ) {
      return {
        programId: prog.id || null,
        mappedProgramName: prog.title,
        isUnmappedRole: false,
      };
    }
  }

  return {
    programId: null,
    mappedProgramName: `Unmapped: ${raw}`,
    isUnmappedRole: true,
  };
}
