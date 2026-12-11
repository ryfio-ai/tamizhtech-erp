import { NextRequest, NextResponse } from "next/server";
import {
  corsHeaders,
  jsonWithCors,
  registerOAuthClient,
} from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const redirectUris = Array.isArray(body?.redirect_uris)
      ? body.redirect_uris
      : [];

    const registered = await registerOAuthClient({
      clientName: body?.client_name,
      redirectUris,
      grantTypes: Array.isArray(body?.grant_types) ? body.grant_types : undefined,
      responseTypes: Array.isArray(body?.response_types)
        ? body.response_types
        : undefined,
      tokenEndpointAuthMethod: body?.token_endpoint_auth_method,
    });

    return jsonWithCors(
      {
        client_id: registered.clientId,
        client_name: registered.clientName,
        redirect_uris: registered.redirectUris,
        grant_types: registered.grantTypes,
        response_types: registered.responseTypes,
        token_endpoint_auth_method: registered.tokenEndpointAuthMethod,
        client_id_issued_at: Math.floor(registered.createdAt.getTime() / 1000),
      },
      { status: 201 }
    );
  } catch (error: any) {
    return jsonWithCors(
      {
        error: "invalid_client_metadata",
        error_description: error?.message || "Invalid client registration payload",
      },
      { status: 400 }
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}
