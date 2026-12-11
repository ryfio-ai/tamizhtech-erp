import { NextRequest, NextResponse } from "next/server";
import { savePrivateAttachment } from "@/lib/storage/submissionStorage";
import { checkSubmissionRateLimit, extractClientIp } from "@/lib/security/submissionRateLimit";

export const revalidate = 0;

function getCorsHeaders(req: NextRequest) {
  const allowedOriginsEnv = process.env.PUBLIC_ALLOWED_ORIGINS || "http://localhost:3000,http://localhost:3001,https://tamizhtech.in,https://www.tamizhtech.in";
  const allowedOrigins = allowedOriginsEnv.split(",").map(o => o.trim().toLowerCase());
  const origin = (req.headers.get("origin") || "").toLowerCase();

  const isAllowed = allowedOrigins.includes(origin) || process.env.NODE_ENV === "development";
  const allowOrigin = isAllowed && origin ? req.headers.get("origin")! : allowedOrigins[0] || "*";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-idempotency-key",
    "Access-Control-Max-Age": "86400",
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(req),
  });
}

export async function POST(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);

  try {
    // 1. Rate Limiting Check
    const ip = extractClientIp(req);
    const rateCheck = await checkSubmissionRateLimit(ip);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many upload requests. Rate limit is 10 requests per minute per IP.",
          code: "RATE_LIMIT_EXCEEDED",
        },
        { status: 429, headers: corsHeaders }
      );
    }

    // 2. Parse Multipart Form Data
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: "No file provided." },
        { status: 400, headers: corsHeaders }
      );
    }

    // 3. Size and Type Validation
    const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: "File size exceeds the 5MB maximum limit." },
        { status: 400, headers: corsHeaders }
      );
    }

    const ALLOWED_MIME_TYPES = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return NextResponse.json(
        { success: false, error: "Invalid file format. Only PDF, DOC, or DOCX files are allowed." },
        { status: 400, headers: corsHeaders }
      );
    }

    const idempotencyKey = (
      (formData.get("idempotencyKey") as string) ||
      req.headers.get("x-idempotency-key") ||
      ""
    ).trim();

    // 4. Save to Private Storage (Vercel Private Blob with local fallback)
    const buffer = Buffer.from(await file.arrayBuffer());
    const metadata = await savePrivateAttachment(buffer, file.name, file.type, idempotencyKey || undefined);

    return NextResponse.json(
      {
        success: true,
        attachment: metadata,
        message: "File uploaded securely.",
      },
      { status: 201, headers: corsHeaders }
    );
  } catch (error: any) {
    console.error("[PUBLIC_UPLOAD_ERROR]:", error?.message);
    return NextResponse.json(
      { success: false, error: "Unable to process upload. Please try again later." },
      { status: 500, headers: corsHeaders }
    );
  }
}
