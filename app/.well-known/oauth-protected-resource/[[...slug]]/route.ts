import { NextRequest, NextResponse } from "next/server";
import { corsHeaders, getPublicOrigin, jsonWithCors } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);

  return jsonWithCors(
    {
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
      scopes_supported: ["erp:read"],
      bearer_methods_supported: ["header"],
      resource_name: "TamizhTech ERP MCP Server",
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}
