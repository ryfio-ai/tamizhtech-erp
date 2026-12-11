import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  authenticateMcpBearer,
  corsHeaders,
  getPublicOrigin,
  jsonWithCors,
} from "@/lib/mcp/oauth";
import { handleMcpJsonRpcRequest, JsonRpcRequest } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function unauthorizedResponse(req: NextRequest): NextResponse {
  const origin = getPublicOrigin(req);
  return jsonWithCors(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32001,
        message: "Authentication required. Obtain an OAuth 2.1 Bearer token.",
      },
    },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="erp:read"`,
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const auth = await authenticateMcpBearer(req);
  if (!auth) {
    return unauthorizedResponse(req);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonWithCors(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: Invalid JSON body" },
      },
      { status: 400 }
    );
  }

  const incomingSessionId = req.headers.get("mcp-session-id");

  if (Array.isArray(body)) {
    const responses = (
      await Promise.all(
        body.map((item) => handleMcpJsonRpcRequest(item as JsonRpcRequest, auth))
      )
    ).filter((r): r is NonNullable<typeof r> => r !== null);

    if (responses.length === 0) {
      return new NextResponse(null, { status: 202, headers: corsHeaders() });
    }

    return jsonWithCors(responses, {
      headers: incomingSessionId ? { "Mcp-Session-Id": incomingSessionId } : undefined,
    });
  }

  const rpcReq = body as JsonRpcRequest;
  const response = await handleMcpJsonRpcRequest(rpcReq, auth);

  if (!response) {
    return new NextResponse(null, {
      status: 202,
      headers: corsHeaders(
        incomingSessionId ? { "Mcp-Session-Id": incomingSessionId } : undefined
      ),
    });
  }

  const sessionId =
    rpcReq.method === "initialize"
      ? incomingSessionId || crypto.randomUUID()
      : incomingSessionId;

  return jsonWithCors(response, {
    headers: sessionId ? { "Mcp-Session-Id": sessionId } : undefined,
  });
}

export async function GET(req: NextRequest) {
  const auth = await authenticateMcpBearer(req);
  if (!auth) {
    return unauthorizedResponse(req);
  }

  return jsonWithCors(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32000,
        message: "Use POST for MCP Streamable HTTP JSON-RPC requests.",
      },
    },
    {
      status: 405,
      headers: { Allow: "POST, DELETE, OPTIONS" },
    }
  );
}

export async function DELETE() {
  return new NextResponse(null, { status: 200, headers: corsHeaders() });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}
