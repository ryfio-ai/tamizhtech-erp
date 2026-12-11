import { z } from "zod";
import { UserRole } from "@prisma/client";
import { hasPermission, Permission } from "@/lib/rbac";
import { McpAuthContext } from "@/lib/mcp/oauth";

export interface McpToolDefinition<TSchema extends z.ZodObject<any> = z.ZodObject<any>> {
  name: string;
  description: string;
  requiredPermission?: Permission;
  allowedRoles?: readonly UserRole[];
  inputSchema: TSchema;
  handler: (input: z.infer<TSchema>, auth: McpAuthContext) => Promise<unknown>;
}

export function canUserAccessTool(
  tool: McpToolDefinition<any>,
  role: UserRole
): boolean {
  if (tool.requiredPermission && !hasPermission(role, tool.requiredPermission)) {
    return false;
  }
  if (tool.allowedRoles && !tool.allowedRoles.includes(role)) {
    return false;
  }
  return true;
}

export function clampLimit(
  limit: number | undefined,
  defaultVal = 25,
  maxVal = 100
): number {
  if (typeof limit !== "number" || Number.isNaN(limit)) return defaultVal;
  return Math.max(1, Math.min(maxVal, Math.floor(limit)));
}

export function defineMcpTool<TSchema extends z.ZodObject<any>>(
  def: McpToolDefinition<TSchema>
): McpToolDefinition<TSchema> {
  return def;
}

function unwrapZodType(schema: z.ZodTypeAny): {
  inner: z.ZodTypeAny;
  isOptional: boolean;
  defaultValue?: unknown;
  description?: string;
} {
  let current: z.ZodTypeAny = schema;
  let isOptional = false;
  let defaultValue: unknown = undefined;
  let description: string | undefined = current.description;

  while (true) {
    if (!description && current.description) {
      description = current.description;
    }
    const typeName = (current._def as any)?.typeName;
    if (typeName === "ZodOptional") {
      isOptional = true;
      current = (current as z.ZodOptional<any>)._def.innerType;
    } else if (typeName === "ZodNullable") {
      isOptional = true;
      current = (current as z.ZodNullable<any>)._def.innerType;
    } else if (typeName === "ZodDefault") {
      isOptional = true;
      defaultValue = (current as z.ZodDefault<any>)._def.defaultValue();
      current = (current as z.ZodDefault<any>)._def.innerType;
    } else {
      break;
    }
  }

  if (!description && current.description) {
    description = current.description;
  }

  return { inner: current, isOptional, defaultValue, description };
}

function zodFieldToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const { inner, defaultValue, description } = unwrapZodType(schema);
  const typeName = (inner._def as any)?.typeName;
  const out: Record<string, unknown> = {};

  switch (typeName) {
    case "ZodString":
      out.type = "string";
      break;
    case "ZodNumber":
      out.type = "number";
      break;
    case "ZodBoolean":
      out.type = "boolean";
      break;
    case "ZodEnum":
      out.type = "string";
      out.enum = (inner as z.ZodEnum<any>)._def.values;
      break;
    case "ZodArray":
      out.type = "array";
      out.items = zodFieldToJsonSchema((inner as z.ZodArray<any>)._def.type);
      break;
    case "ZodObject":
      return zodObjectToJsonSchema(inner as z.ZodObject<any>);
    default:
      out.type = "string";
      break;
  }

  if (description) out.description = description;
  if (defaultValue !== undefined) out.default = defaultValue;
  return out;
}

export function zodObjectToJsonSchema(
  schema: z.ZodObject<any>
): Record<string, unknown> {
  const shape = schema.shape;
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];

  for (const [key, fieldSchema] of Object.entries(shape)) {
    const typedField = fieldSchema as z.ZodTypeAny;
    const { isOptional } = unwrapZodType(typedField);
    properties[key] = zodFieldToJsonSchema(typedField);
    if (!isOptional) {
      required.push(key);
    }
  }

  return {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}
