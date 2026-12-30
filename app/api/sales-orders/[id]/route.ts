import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  getSalesOrderById,
  getOrderTraceabilityTimeline,
  confirmSalesOrder,
} from "@/lib/salesOrderService";
import prisma from "@/lib/prisma";

export const revalidate = 0;

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const order = await getSalesOrderById(params.id);
    if (!order) {
      return NextResponse.json(
        { success: false, error: "Sales Order not found" },
        { status: 404 }
      );
    }

    const timeline = await getOrderTraceabilityTimeline(params.id);

    return NextResponse.json({ success: true, data: { ...order, timeline } });
  } catch (error: any) {
    console.error("GET /api/sales-orders/[id] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch sales order" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const userId = (session.user as any).id;
    const existing = await prisma.salesOrder.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Sales Order not found" },
        { status: 404 }
      );
    }

    if (body.status !== undefined) {
      const nextStatus = String(body.status).toUpperCase();
      if (nextStatus === "CANCELLED") {
        return NextResponse.json(
          { success: false, error: "Use /cancel endpoint with a reason to cancel an order." },
          { status: 400 }
        );
      }

      if (nextStatus === "IN_PROGRESS" && existing.status === "PENDING") {
        await confirmSalesOrder(params.id, userId);
      } else if (["PENDING", "IN_PROGRESS", "FULFILLED"].includes(nextStatus)) {
        if (existing.status === "CANCELLED") {
          return NextResponse.json(
            { success: false, error: "Cancelled orders cannot be reopened." },
            { status: 400 }
          );
        }
        await prisma.salesOrder.update({
          where: { id: params.id },
          data: {
            status: nextStatus as any,
            notes: body.notes !== undefined ? body.notes : undefined,
          },
        });
        await prisma.auditLog
          .create({
            data: {
              userId,
              action: "SALES_ORDER_STATUS_UPDATED",
              module: "SALES_ORDER",
              entityId: params.id,
              oldData: JSON.stringify({ status: existing.status }),
              newData: JSON.stringify({ status: nextStatus }),
            },
          })
          .catch(() => {});
      }
    } else if (body.notes !== undefined) {
      await prisma.salesOrder.update({
        where: { id: params.id },
        data: { notes: body.notes },
      });
    }

    const fullOrder = await getSalesOrderById(params.id);
    return NextResponse.json({ success: true, data: fullOrder });
  } catch (error: any) {
    console.error("PATCH /api/sales-orders/[id] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update sales order" },
      { status: 400 }
    );
  }
}
