import { ALL_MCP_TOOLS } from "@/lib/mcp/tools";
import { McpAuthContext } from "@/lib/mcp/oauth";
import { canUserAccessTool, zodObjectToJsonSchema } from "@/lib/mcp/types";

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, any>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"];

function safeJsonStringify(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, val) => (typeof val === "bigint" ? val.toString() : val),
    2
  );
}

export async function handleMcpJsonRpcRequest(
  req: JsonRpcRequest,
  auth: McpAuthContext
): Promise<JsonRpcResponse | null> {
  const isNotification = req.id === undefined || req.id === null;
  const id = req.id ?? null;

  if (!req || typeof req.method !== "string") {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid Request" },
    };
  }

  switch (req.method) {
    case "initialize": {
      const requestedVersion = req.params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
        ? requestedVersion
        : "2025-03-26";

      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "tamizhtech-erp-mcp",
            version: "1.0.0",
          },
          instructions: `Connected to TamizhTech ERP (read-only mode) as ${auth.name} (${auth.role}). All monetary amounts returned by MCP tools are in INR (rupees) unless explicitly suffixed with Paise.`,
        },
      };
    }

    case "notifications/initialized":
    case "notifications/cancelled":
    case "notifications/roots/list_changed": {
      return null;
    }

    case "ping": {
      return { jsonrpc: "2.0", id, result: {} };
    }

    case "resources/list": {
      return { jsonrpc: "2.0", id, result: { resources: [] } };
    }

    case "prompts/list": {
      return { jsonrpc: "2.0", id, result: { prompts: [] } };
    }

    case "tools/list": {
      const accessibleTools = ALL_MCP_TOOLS.filter((tool) =>
        canUserAccessTool(tool, auth.role)
      ).map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: zodObjectToJsonSchema(tool.inputSchema),
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
        },
      }));

      return {
        jsonrpc: "2.0",
        id,
        result: { tools: accessibleTools },
      };
    }

    case "tools/call": {
      const toolName = req.params?.name;
      const rawArgs = req.params?.arguments ?? {};

      if (typeof toolName !== "string" || !toolName) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Tool name is required." },
        };
      }

      const tool = ALL_MCP_TOOLS.find((t) => t.name === toolName);
      if (!tool) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unknown tool: ${toolName}` },
        };
      }

      if (!canUserAccessTool(tool, auth.role)) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: `Forbidden: Role '${auth.role}' does not have permission to run '${toolName}'.`,
              },
            ],
          },
        };
      }

      const parsed = tool.inputSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: `Invalid arguments for '${toolName}': ${parsed.error.issues
                  .map((i: { path: (string | number)[]; message: string }) => `${i.path.join(".") || "input"}: ${i.message}`)
                  .join("; ")}`,
              },
            ],
          },
        };
      }

      try {
        const result = await tool.handler(parsed.data, auth);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: safeJsonStringify(result),
              },
            ],
          },
        };
      } catch (err: any) {
        console.error(`[MCP] Tool '${toolName}' execution failed:`, err);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: `Tool '${toolName}' failed: ${err?.message || "Unexpected error"}`,
              },
            ],
          },
        };
      }
    }

    default: {
      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      };
    }
  }
}
