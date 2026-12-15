import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";

export const dynamic = "force-dynamic";

/**
 * Read-only HR Employee list for prefilling Experience Certificates and linking People profiles.
 * Does not touch or modify any existing HR endpoints or records.
 */
export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  try {
    const employees = await prisma.employee.findMany({
      include: { user: { select: { email: true } } },
      orderBy: { employeeId: "asc" },
    });
    return NextResponse.json({
      success: true,
      employees: employees.map((e: any) => ({
        id: e.id,
        employeeId: e.employeeId,
        firstName: e.firstName,
        lastName: e.lastName,
        fullName: `${e.firstName} ${e.lastName}`.trim(),
        designation: e.designation,
        department: e.department,
        status: e.status,
        email: e.user?.email || null,
      })),
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to fetch HR employees" },
      { status: 500 }
    );
  }
}
