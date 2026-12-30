import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";

const ALLOWED_LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "PROPOSAL",
  "WON",
  "LOST",
  "CONVERTED",
];

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("client.update");
    if (!auth.success) return auth.response;

    const existing = await prisma.lead.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
    }

    const body = await req.json();
    const dataToUpdate: Record<string, any> = {};

    if (body.status !== undefined) {
      const upper = String(body.status).trim().toUpperCase();
      if (!ALLOWED_LEAD_STATUSES.includes(upper)) {
        return NextResponse.json(
          { success: false, error: `Invalid lead stage: ${body.status}` },
          { status: 400 }
        );
      }
      dataToUpdate.status = upper;
    }

    if (body.notes !== undefined) dataToUpdate.notes = body.notes ? String(body.notes).trim() : null;
    if (body.name !== undefined) dataToUpdate.name = String(body.name).trim();
    if (body.email !== undefined) dataToUpdate.email = body.email ? String(body.email).trim() : null;
    if (body.phone !== undefined) dataToUpdate.phone = body.phone ? String(body.phone).trim() : null;

    const updated = await prisma.lead.update({
      where: { id: params.id },
      data: dataToUpdate,
    });

    await prisma.auditLog
      .create({
        data: {
          userId: auth.context.userId,
          action: "LEAD_UPDATED",
          module: "CRM",
          entityId: updated.id,
          oldData: JSON.stringify({ status: existing.status }),
          newData: JSON.stringify(dataToUpdate),
        },
      })
      .catch(() => {});

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error("PATCH /api/leads/[id] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update lead" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("client.delete");
    if (!auth.success) return auth.response;

    const existing = await prisma.lead.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lead not found" }, { status: 404 });
    }

    await prisma.lead.delete({ where: { id: params.id } });

    await prisma.auditLog
      .create({
        data: {
          userId: auth.context.userId,
          action: "LEAD_DELETED",
          module: "CRM",
          entityId: params.id,
          oldData: JSON.stringify({ leadCode: existing.leadCode, name: existing.name }),
        },
      })
      .catch(() => {});

    return NextResponse.json({ success: true, data: null });
  } catch (error: any) {
    console.error("DELETE /api/leads/[id] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete lead" },
      { status: 500 }
    );
  }
}
