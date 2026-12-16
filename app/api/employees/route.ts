import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { employeeSchema } from "@/lib/validations";
import { requireAuth } from "@/lib/rbac";
import { z } from "zod";

export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const employees = await prisma.employee.findMany({
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true, status: true },
        },
      },
      orderBy: { employeeId: 'asc' }
    });

    return NextResponse.json({ success: true, data: employees });
  } catch (error: any) {
    console.error("GET Employees Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

import { hash } from "bcryptjs";
import { UserRole } from "@prisma/client";
import { generateEmployeeId } from "@/lib/sequence";
import { ensureSparseUniqueField } from "@/lib/mongoIndexes";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth("admin.users.manage");
    if (!auth.success) return auth.response;

    const body = await req.json();
    const validated = employeeSchema.parse(body);

    // Concurrency-safe atomic employee ID (TT-EMP-XXXX)
    await ensureSparseUniqueField("Employee", "userId", "Employee_userId_key");
    const employeeId = await generateEmployeeId();

    const result = await prisma.$transaction(async (tx) => {
      let userId: string | undefined = undefined;

      // 1. Create User if credentials provided
      if (validated.email && validated.password) {
        const hashedPassword = await hash(validated.password, 12);
        const user = await tx.user.create({
          data: {
            name: `${validated.firstName} ${validated.lastName}`,
            email: validated.email,
            passwordHash: hashedPassword,
            role: (validated.role as UserRole) || "VIEWER",
            status: "ACTIVE"
          }
        });
        userId = user.id;
      }

      const resolvedUserId = (userId || validated.userId || "").trim();

      // 2. Create Employee — never write null userId; omit when empty so sparse unique allows multiple employees
      const employee = await tx.employee.create({
        data: {
          employeeId,
          firstName: validated.firstName,
          lastName: validated.lastName,
          designation: validated.designation,
          department: validated.department,
          status: validated.status || "ACTIVE",
          ...(resolvedUserId ? { userId: resolvedUserId } : {}),
        },
        include: {
          user: {
            select: { id: true, name: true, email: true, role: true, status: true },
          },
        },
      });

      return employee;
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error: any) {
    console.error("POST Employee Error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
