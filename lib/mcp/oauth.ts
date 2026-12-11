import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getMongoDb } from "@/lib/mongodb";
import prisma from "@/lib/prisma";
import { UserRole } from "@prisma/client";

const OAUTH_CLIENTS_COLLECTION = "McpOAuthClient";
const OAUTH_CODES_COLLECTION = "McpOAuthCode";

const DEFAULT_FALLBACK_SECRET =
  "2588c5fd44fb0ef1766e4542e3d5610329423b0f04df86b3b996955468fbebda";

function getJwtSecret(): string {
  return (
    process.env.MCP_JWT_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    DEFAULT_FALLBACK_SECRET
  );
}

export function getPublicOrigin(req: Request | NextRequest): string {
  const headers = req.headers;
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers.get("host")?.split(",")[0]?.trim();

  if (host) {
    const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const isLocal =
      host.startsWith("localhost") ||
      host.startsWith("127.0.0.1") ||
      host.startsWith("[::1]");
    const proto = forwardedProto || (isLocal ? "http" : "https");
    return `${proto}://${host}`;
  }

  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }

  try {
    return new URL(req.url).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function corsHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version",
    "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
    ...extra,
  };
}

export function jsonWithCors(
  data: unknown,
  init?: { status?: number; headers?: Record<string, string> }
): NextResponse {
  return NextResponse.json(data, {
    status: init?.status ?? 200,
    headers: corsHeaders(init?.headers),
  });
}

// ─── Minimal HS256 JWT (Zero External Dependencies) ──────────────

export interface McpTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  scope: string;
  tokenType: "access" | "refresh";
  clientId: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

export function signJwt(
  payload: Omit<McpTokenPayload, "iat" | "exp">,
  expiresInSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: McpTokenPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };

  const headerSegment = base64UrlEncode(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  );
  const payloadSegment = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac("sha256", getJwtSecret())
    .update(signingInput)
    .digest("base64url");

  return `${signingInput}.${signature}`;
}

export function verifyJwt(token: string): McpTokenPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [headerSeg, payloadSeg, sigSeg] = parts;
    const signingInput = `${headerSeg}.${payloadSeg}`;
    const expectedSig = crypto
      .createHmac("sha256", getJwtSecret())
      .update(signingInput)
      .digest("base64url");

    const sigBuf = Buffer.from(sigSeg);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    const decoded = JSON.parse(
      base64UrlDecode(payloadSeg).toString("utf8")
    ) as McpTokenPayload;

    const now = Math.floor(Date.now() / 1000);
    if (!decoded.exp || decoded.exp < now) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}

export function verifyPkceS256(
  codeVerifier: string,
  codeChallenge: string
): boolean {
  if (!codeVerifier || !codeChallenge) return false;
  const computed = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const a = Buffer.from(computed);
  const b = Buffer.from(codeChallenge);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ─── OAuth Client Registry & CIMD Support ────────────────────────

export interface RegisteredOAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  tokenEndpointAuthMethod: string;
  createdAt: Date;
}

export function isValidRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function registerOAuthClient(input: {
  clientName?: string;
  redirectUris: string[];
  grantTypes?: string[];
  responseTypes?: string[];
  tokenEndpointAuthMethod?: string;
}): Promise<RegisteredOAuthClient> {
  const validUris = input.redirectUris.filter(isValidRedirectUri);
  if (validUris.length === 0) {
    throw new Error("At least one valid HTTPS or localhost redirect_uri is required.");
  }

  const clientId = `ttrc_mcp_${crypto.randomBytes(16).toString("hex")}`;
  const doc: RegisteredOAuthClient = {
    clientId,
    clientName: input.clientName?.trim() || "Claude MCP Client",
    redirectUris: validUris,
    grantTypes: input.grantTypes?.length
      ? input.grantTypes
      : ["authorization_code", "refresh_token"],
    responseTypes: input.responseTypes?.length ? input.responseTypes : ["code"],
    tokenEndpointAuthMethod: input.tokenEndpointAuthMethod || "none",
    createdAt: new Date(),
  };

  const db = await getMongoDb();
  await db.collection(OAUTH_CLIENTS_COLLECTION).insertOne(doc);
  return doc;
}

export async function validateOAuthClientAndRedirect(
  clientId: string,
  redirectUri: string
): Promise<{ valid: boolean; clientName: string; error?: string }> {
  if (!clientId || !redirectUri) {
    return { valid: false, clientName: "", error: "Missing client_id or redirect_uri." };
  }
  if (!isValidRedirectUri(redirectUri)) {
    return { valid: false, clientName: "", error: "Invalid redirect_uri." };
  }

  // 1. Check dynamically registered clients in MongoDB
  const db = await getMongoDb();
  const existing = await db
    .collection(OAUTH_CLIENTS_COLLECTION)
    .findOne({ clientId });

  if (existing) {
    const uris = Array.isArray(existing.redirectUris) ? existing.redirectUris : [];
    if (!uris.includes(redirectUri)) {
      return {
        valid: false,
        clientName: existing.clientName || clientId,
        error: "redirect_uri does not match registered client.",
      };
    }
    return { valid: true, clientName: existing.clientName || "MCP Client" };
  }

  // 2. Support Client ID Metadata Documents (CIMD, e.g., https://claude.ai/...)
  if (clientId.startsWith("https://")) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(clientId, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const meta = (await res.json()) as {
          client_name?: string;
          redirect_uris?: string[];
        };
        if (
          Array.isArray(meta.redirect_uris) &&
          meta.redirect_uris.includes(redirectUri)
        ) {
          return {
            valid: true,
            clientName: meta.client_name || new URL(clientId).hostname,
          };
        }
      }
    } catch {
      // Fall through to explicit allowlist check below
    }

    // Allow well-known Claude callback URLs when clientId is an HTTPS Claude metadata URL
    const parsedClient = new URL(clientId);
    const parsedRedirect = new URL(redirectUri);
    if (
      (parsedClient.hostname === "claude.ai" ||
        parsedClient.hostname.endsWith(".claude.ai") ||
        parsedClient.hostname === "claude.com" ||
        parsedClient.hostname.endsWith(".claude.com")) &&
      (parsedRedirect.hostname === "claude.ai" ||
        parsedRedirect.hostname === "claude.com")
    ) {
      return { valid: true, clientName: "Claude" };
    }
  }

  return {
    valid: false,
    clientName: "",
    error: "Unknown OAuth client_id. Please register via /api/oauth/register first.",
  };
}

// ─── Single-Use Authorization Codes ─────────────────────────────

export interface StoredAuthCode {
  code: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  scope: string;
  expiresAt: Date;
  createdAt: Date;
}

export async function createAuthorizationCode(
  input: Omit<StoredAuthCode, "code" | "expiresAt" | "createdAt">
): Promise<string> {
  const code = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes

  const db = await getMongoDb();
  await db.collection(OAUTH_CODES_COLLECTION).insertOne({
    code,
    ...input,
    expiresAt,
    createdAt: now,
  });

  return code;
}

export async function consumeAuthorizationCode(
  code: string
): Promise<StoredAuthCode | null> {
  if (!code) return null;
  const db = await getMongoDb();
  const doc = await db
    .collection(OAUTH_CODES_COLLECTION)
    .findOneAndDelete({ code });

  if (!doc) return null;
  if (doc.expiresAt && new Date(doc.expiresAt).getTime() < Date.now()) {
    return null;
  }

  return doc as unknown as StoredAuthCode;
}

// ─── Bearer Token Verification for /api/mcp ─────────────────────

export interface McpAuthContext {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  scope: string;
}

export async function authenticateMcpBearer(
  req: Request | NextRequest
): Promise<McpAuthContext | null> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const payload = verifyJwt(token);
  if (!payload || payload.tokenType !== "access" || !payload.sub) {
    return null;
  }

  // Verify user still exists and is active in ERP database
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, name: true, role: true, status: true },
  });

  if (!user || user.status !== "ACTIVE") {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    scope: payload.scope || "erp:read",
  };
}
