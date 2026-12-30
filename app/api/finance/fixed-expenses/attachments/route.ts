import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import {
  canWriteFixedExpenses,
  readFixedExpenseAttachment,
  saveFixedExpenseAttachment,
} from "@/lib/fixedExpenseService";

export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth("reports.read");
    if (!auth.success) return auth.response;

    const { searchParams } = new URL(req.url);
    const key = searchParams.get("key")?.trim();
    const mimeType = searchParams.get("mimeType") || "application/pdf";
    const fileName = searchParams.get("fileName") || "bill-attachment.pdf";

    if (!key) {
      return NextResponse.json({ success: false, error: "Attachment key is required" }, { status: 400 });
    }

    const buffer = await readFixedExpenseAttachment(key);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `inline; filename="${fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Attachment not found" }, { status: 404 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.success) return auth.response;
    if (!canWriteFixedExpenses(auth.context.role)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only Admin and Accountant roles can upload bill attachments" },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ success: false, error: "File is required" }, { status: 400 });
    }

    const arrayBuf = await file.arrayBuffer();
    const saved = await saveFixedExpenseAttachment(
      Buffer.from(arrayBuf),
      file.name,
      file.type
    );

    return NextResponse.json({ success: true, data: saved }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
