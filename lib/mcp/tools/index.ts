import { McpToolDefinition } from "@/lib/mcp/types";
import { overviewTools } from "@/lib/mcp/tools/overview";
import { crmTools } from "@/lib/mcp/tools/crm";
import { salesTools } from "@/lib/mcp/tools/sales";
import { financeTools } from "@/lib/mcp/tools/finance";
import { inventoryMfgTools } from "@/lib/mcp/tools/inventory_mfg";
import { procurementTools } from "@/lib/mcp/tools/procurement";
import { deliveryProjectsTools } from "@/lib/mcp/tools/delivery_projects";
import { hrSupportAdminTools } from "@/lib/mcp/tools/hr_support_admin";

export const ALL_MCP_TOOLS: McpToolDefinition<any>[] = [
  ...overviewTools,
  ...crmTools,
  ...salesTools,
  ...financeTools,
  ...inventoryMfgTools,
  ...procurementTools,
  ...deliveryProjectsTools,
  ...hrSupportAdminTools,
];
