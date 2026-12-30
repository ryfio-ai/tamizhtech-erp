import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireAuth } from "@/lib/rbac";
import { isValidStatusForType } from "@/lib/validations/submissions";
import { invalidateCachePrefix } from "@/lib/cache";
import { deletePrivateAttachment } from "@/lib/storage/submissionStorage";

export const revalidate = 0;

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = params;

    const submission = await prisma.inboundSubmission.findUnique({
      where: { id },
      include: {
        assignedTo: { select: { id: true, name: true, email: true } },
        client: { select: { id: true, clientCode: true, name: true, phone: true } },
        lead: { select: { id: true, leadCode: true, status: true } },
        events: { orderBy: { createdAt: "asc" } },
        auditLogs: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!submission) {
      return NextResponse.json({ success: false, error: "Submission not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: submission });
  } catch (error: any) {
    console.error("[SUBMISSION_DETAIL_ERROR]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = params;
    const body = await req.json();
    const { status, assignedToId } = body;

    const existing = await prisma.inboundSubmission.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "Submission not found" }, { status: 404 });
    }

    const updateData: any = {};
    const auditActions: Array<{ action: string; details: any }> = [];

    if (status !== undefined) {
      if (!isValidStatusForType(existing.type, status)) {
        return NextResponse.json(
          {
            success: false,
            error: `Invalid status '${status}' for submission type '${existing.type}'.`,
          },
          { status: 400 }
        );
      }

      if (status !== existing.status) {
        updateData.status = status;
        auditActions.push({
          action: "STATUS_CHANGED",
          details: { previousStatus: existing.status, newStatus: status },
        });
      }
    }

    if (assignedToId !== undefined) {
      updateData.assignedToId = assignedToId || null;
      auditActions.push({
        action: "ASSIGNED",
        details: { assignedToId: assignedToId || null },
      });
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ success: true, data: existing });
    }

    const user = session.user as any;

    const updated = await prisma.$transaction(async (tx) => {
      const sub = await tx.inboundSubmission.update({
        where: { id },
        data: updateData,
        include: {
          assignedTo: { select: { id: true, name: true, email: true } },
          client: { select: { id: true, clientCode: true, name: true } },
          events: true,
        },
      });

      for (const audit of auditActions) {
        await tx.submissionAuditLog.create({
          data: {
            submissionId: id,
            action: audit.action,
            actorType: "ADMIN",
            performedByUserId: user?.id || null,
            performedByName: user?.name || user?.email || "ERP Admin",
            details: audit.details,
          },
        });
      }

      return sub;
    });

    await invalidateCachePrefix("submissions:");

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error("[SUBMISSION_PATCH_ERROR]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    if (auth.context.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only SUPER_ADMIN can delete inbound submissions." },
        { status: 403 }
      );
    }

    const { id } = params;
    const existing = await prisma.inboundSubmission.findUnique({
      where: { id },
      select: {
        id: true,
        submissionNo: true,
        type: true,
        name: true,
        email: true,
        status: true,
        clientId: true,
        leadId: true,
        attachmentMetadata: true,
      },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "Submission not found" }, { status: 404 });
    }

    if (existing.clientId || existing.leadId) {
      return NextResponse.json(
        {
          success: false,
          error: "Cannot delete a submission already linked to a Customer or Lead.",
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.submissionEvent.deleteMany({ where: { submissionId: id } });
      await tx.submissionAuditLog.deleteMany({ where: { submissionId: id } });
      await tx.inboundSubmission.delete({ where: { id } });
    });

    const meta = existing.attachmentMetadata as Record<string, any> | null;
    if (meta && typeof meta.storageKey === "string" && meta.storageKey) {
      await deletePrivateAttachment(meta.storageKey).catch((err) => {
        console.warn("[SUBMISSION_DELETE_BLOB_WARN]:", err);
      });
    }

    try {
      await prisma.auditLog.create({
        data: {
          userId: auth.context.userId,
          action: "SUBMISSION_DELETED",
          module: "SUBMISSION",
          entityId: id,
          oldData: JSON.stringify({
            submissionNo: existing.submissionNo,
            type: existing.type,
            name: existing.name,
            email: existing.email,
            status: existing.status,
          }),
        },
      });
    } catch (auditErr) {
      console.warn("[SUBMISSION_DELETE_AUDIT_WARN]:", auditErr);
    }

    await invalidateCachePrefix("submissions:");

    return NextResponse.json({
      success: true,
      data: null,
      message: `Submission ${existing.submissionNo} deleted.`,
    });
  } catch (error: any) {
    console.error("[SUBMISSION_DELETE_ERROR]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
