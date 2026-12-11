import { NextRequest, NextResponse } from "next/server";
import { requirePeopleAccess } from "@/lib/people/auth";
import { PEOPLE_ACTIONS } from "@/lib/people/config";
import {
  listTrcBookings,
  createTrcBooking,
  updateTrcBookingStatus,
} from "@/lib/people/clubService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.VIEW);
  if (!auth.success) return auth.response;

  const bookings = await listTrcBookings();
  return NextResponse.json({ success: true, bookings });
}

export async function POST(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const booking = await createTrcBooking(body, auth.context.userId);
    return NextResponse.json({ success: true, booking }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to create booking" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePeopleAccess(PEOPLE_ACTIONS.CLUB_APPROVE);
  if (!auth.success) return auth.response;

  try {
    const body = await req.json();
    const booking = await updateTrcBookingStatus(
      body.id,
      body.status,
      auth.context.userId
    );
    return NextResponse.json({ success: true, booking });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update booking" },
      { status: 400 }
    );
  }
}
