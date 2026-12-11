import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import {
  createAuthorizationCode,
  validateOAuthClientAndRedirect,
} from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      client_id,
      redirect_uri,
      response_type,
      code_challenge,
      code_challenge_method,
      state,
      scope,
      email,
      password,
      useExistingSession,
    } = body || {};

    if (response_type !== "code") {
      return NextResponse.json(
        { error: "unsupported_response_type", error_description: "Only response_type=code is supported." },
        { status: 400 }
      );
    }

    if (!code_challenge || (code_challenge_method && code_challenge_method !== "S256")) {
      return NextResponse.json(
        { error: "invalid_request", error_description: "PKCE with code_challenge_method=S256 is required." },
        { status: 400 }
      );
    }

    const clientCheck = await validateOAuthClientAndRedirect(client_id, redirect_uri);
    if (!clientCheck.valid) {
      return NextResponse.json(
        { error: "invalid_client", error_description: clientCheck.error || "Invalid OAuth client." },
        { status: 400 }
      );
    }

    let authorizedUser: {
      id: string;
      email: string;
      name: string;
      role: any;
      status: string;
    } | null = null;

    if (useExistingSession) {
      const session = await getServerSession(authOptions);
      if (session?.user) {
        const sessionUserId = (session.user as any).id;
        if (sessionUserId) {
          authorizedUser = await prisma.user.findUnique({
            where: { id: sessionUserId },
            select: { id: true, email: true, name: true, role: true, status: true },
          });
        }
      }
    }

    if (!authorizedUser) {
      if (!email || !password) {
        return NextResponse.json(
          { error: "access_denied", error_description: "ERP email and password are required." },
          { status: 401 }
        );
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const user = await prisma.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: "insensitive" } },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          passwordHash: true,
        },
      });

      if (!user || !user.passwordHash) {
        return NextResponse.json(
          { error: "access_denied", error_description: "Invalid ERP email or password." },
          { status: 401 }
        );
      }

      const isValid = await bcrypt.compare(String(password), user.passwordHash);
      if (!isValid) {
        return NextResponse.json(
          { error: "access_denied", error_description: "Invalid ERP email or password." },
          { status: 401 }
        );
      }

      authorizedUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
      };
    }

    if (!authorizedUser || authorizedUser.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "access_denied", error_description: "User account is inactive." },
        { status: 403 }
      );
    }

    const code = await createAuthorizationCode({
      clientId: client_id,
      redirectUri: redirect_uri,
      codeChallenge: code_challenge,
      codeChallengeMethod: "S256",
      userId: authorizedUser.id,
      email: authorizedUser.email,
      name: authorizedUser.name,
      role: authorizedUser.role,
      scope: typeof scope === "string" && scope.trim() ? scope.trim() : "erp:read",
    });

    const redirectUrl = new URL(redirect_uri);
    redirectUrl.searchParams.set("code", code);
    if (state) {
      redirectUrl.searchParams.set("state", state);
    }

    return NextResponse.json({
      success: true,
      redirectUrl: redirectUrl.toString(),
      clientName: clientCheck.clientName,
    });
  } catch (error: any) {
    console.error("[MCP OAuth] /api/oauth/authorize error:", error);
    return NextResponse.json(
      { error: "server_error", error_description: error?.message || "Authorization failed." },
      { status: 500 }
    );
  }
}
