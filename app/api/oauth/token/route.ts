import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  consumeAuthorizationCode,
  corsHeaders,
  jsonWithCors,
  signJwt,
  verifyJwt,
  verifyPkceS256,
} from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

async function parseTokenBody(req: NextRequest): Promise<Record<string, string>> {
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const json = await req.json();
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json || {})) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  }

  const rawText = await req.text();
  const params = new URLSearchParams(rawText);
  const out: Record<string, string> = {};
  params.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const body = await parseTokenBody(req);
    const grantType = body.grant_type;

    if (grantType === "authorization_code") {
      const { code, redirect_uri, client_id, code_verifier } = body;
      if (!code || !code_verifier) {
        return jsonWithCors(
          {
            error: "invalid_request",
            error_description: "code and code_verifier are required.",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const stored = await consumeAuthorizationCode(code);
      if (!stored) {
        return jsonWithCors(
          {
            error: "invalid_grant",
            error_description: "Authorization code is invalid or expired.",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (client_id && stored.clientId !== client_id) {
        return jsonWithCors(
          {
            error: "invalid_grant",
            error_description: "client_id does not match authorization code.",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (redirect_uri && stored.redirectUri !== redirect_uri) {
        return jsonWithCors(
          {
            error: "invalid_grant",
            error_description: "redirect_uri does not match authorization code.",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (!verifyPkceS256(code_verifier, stored.codeChallenge)) {
        return jsonWithCors(
          {
            error: "invalid_grant",
            error_description: "PKCE code_verifier verification failed.",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const user = await prisma.user.findUnique({
        where: { id: stored.userId },
        select: { id: true, email: true, name: true, role: true, status: true },
      });

      if (!user || user.status !== "ACTIVE") {
        return jsonWithCors(
          {
            error: "invalid_grant",
            error_description: "User account is no longer active.",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const accessToken = signJwt(
        {
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          scope: stored.scope || "erp:read",
          tokenType: "access",
          clientId: stored.clientId,
        },
        3600
      );

      const refreshToken = signJwt(
        {
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          scope: stored.scope || "erp:read",
          tokenType: "refresh",
          clientId: stored.clientId,
        },
        30 * 24 * 3600
      );

      return jsonWithCors(
        {
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: 3600,
          refresh_token: refreshToken,
          scope: stored.scope || "erp:read",
        },
        { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } }
      );
    }

    if (grantType === "refresh_token") {
      const { refresh_token, client_id } = body;
      if (!refresh_token) {
        return jsonWithCors(
          { error: "invalid_request", error_description: "refresh_token is required." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const payload = verifyJwt(refresh_token);
      if (!payload || payload.tokenType !== "refresh") {
        return jsonWithCors(
          { error: "invalid_grant", error_description: "Invalid or expired refresh_token." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (client_id && payload.clientId !== client_id) {
        return jsonWithCors(
          { error: "invalid_grant", error_description: "client_id mismatch." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, name: true, role: true, status: true },
      });

      if (!user || user.status !== "ACTIVE") {
        return jsonWithCors(
          { error: "invalid_grant", error_description: "User account is inactive." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const accessToken = signJwt(
        {
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          scope: payload.scope || "erp:read",
          tokenType: "access",
          clientId: payload.clientId,
        },
        3600
      );

      const newRefreshToken = signJwt(
        {
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          scope: payload.scope || "erp:read",
          tokenType: "refresh",
          clientId: payload.clientId,
        },
        30 * 24 * 3600
      );

      return jsonWithCors(
        {
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: 3600,
          refresh_token: newRefreshToken,
          scope: payload.scope || "erp:read",
        },
        { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } }
      );
    }

    return jsonWithCors(
      {
        error: "unsupported_grant_type",
        error_description: "Supported grant_types: authorization_code, refresh_token.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    console.error("[MCP OAuth] /api/oauth/token error:", error);
    return jsonWithCors(
      { error: "server_error", error_description: error?.message || "Token exchange failed." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}
