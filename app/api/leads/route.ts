import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { leadSchema } from "@/lib/validations";
import { requireAuth } from "@/lib/rbac";
import { ensureSparseUniqueField } from "@/lib/mongoIndexes";
import { z } from "zod";

export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("client.read");
    if (!auth.success) return auth.response;

    const leads = await prisma.lead.findMany({
      include: {
        assignedTo: true,
        followUps: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json({ success: true, data: leads });
  } catch (error: any) {
    console.error("GET Leads Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("client.create");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = leadSchema.parse(body);

    await ensureSparseUniqueField("Lead", "externalId", "Lead_externalId_key");

    const latestLead = await prisma.lead.findFirst({
      orderBy: { leadCode: "desc" },
      select: { leadCode: true },
    });
    const lastNum = latestLead?.leadCode
      ? Number(latestLead.leadCode.replace(/\D/g, "")) || 0
      : 0;
    const count = await prisma.lead.count();
    const nextNum = Math.max(lastNum, count) + 1;
    const leadCode = `LEAD-${String(nextNum).padStart(5, "0")}`;

    const rawExternalId =
      typeof body?.externalId === "string" ? body.externalId.trim() : "";

    const newLead = await prisma.lead.create({
      data: {
        leadCode,
        name: validated.name,
        email: validated.email || null,
        phone: validated.phone || null,
        status: validated.status || "NEW",
        source: validated.source || "ONLINE",
        notes: validated.notes || null,
        assignedToId: validated.assignedToId || null,
        // Never pass externalId: null; omit when empty so sparse unique allows multiple leads
        ...(rawExternalId ? { externalId: rawExternalId } : {}),
      }
    });

    return NextResponse.json({ success: true, data: newLead }, { status: 201 });
  } catch (error: any) {
    console.error("POST Lead Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
