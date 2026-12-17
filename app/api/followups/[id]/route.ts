import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await requireAuth("client.read");
    if (!auth.success) return auth.response;

    const followup = await prisma.followUp.findUnique({
      where: { id: params.id },
      include: { client: true }
    });

    if (!followup) throw new Error("Not found");

    return NextResponse.json({ 
      success: true, 
      data: { ...followup, clientName: followup.client?.name || "Client", clientPhone: followup.client?.phone || "" }
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await requireAuth("client.update");
    if (!auth.success) return auth.response;

    const body = await req.json();
    
    const updated = await prisma.followUp.update({
      where: { id: params.id },
      data: body
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await requireAuth("client.delete");
    if (!auth.success) return auth.response;

    await prisma.followUp.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true, data: null });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
