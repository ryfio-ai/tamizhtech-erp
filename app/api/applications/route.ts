import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { CreateApplicationInput } from "@/types";
import { normalizeMobile } from "@/lib/phone";
import { requireAuth } from "@/lib/rbac";

export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;

    const applications = await prisma.application.findMany({
      orderBy: { createdAt: 'desc' }
    });

    const formatted = applications.map(a => ({
      ...a,
      createdAt: a.createdAt.toISOString()
    }));

    return NextResponse.json({ success: true, data: formatted });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;

    const body: CreateApplicationInput = await req.json();

    const count = await prisma.application.count();
    const appNo = `APP-${String(count + 1).padStart(6, '0')}`;

    let clientId = body.clientId;
    if (!clientId) {
      const rawPhone = body.phone || `987${Date.now().toString().slice(-7)}`;
      const mobileNormalized = normalizeMobile(rawPhone);

      let client = await prisma.client.findUnique({
        where: { mobileNormalized },
      });

      if (!client) {
        client = await prisma.client.create({
          data: {
            clientCode: `CL-${Date.now().toString().slice(-4)}`,
            name: body.name || "Student Applicant",
            email: body.email || null,
            phone: rawPhone,
            mobileNormalized,
            city: body.city || null,
            status: "STUDENT",
          },
        });
      }
      clientId = client.id;
    }

    const newApp = await prisma.application.create({
      data: {
        appNo,
        clientId,
        course: body.course || body.appliedFor || "Robotics Training",
        status: (body.status || "NEW").toUpperCase(),
      }
    });

    return NextResponse.json({ success: true, data: newApp }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
