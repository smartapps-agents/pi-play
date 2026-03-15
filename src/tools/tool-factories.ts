/**
 * Tool Factory Registry
 *
 * DOMAIN FILE — EDIT THIS for each new tenant/deployment.
 *
 * FRAMEWORK PRINCIPLE: Config-Driven Tool Assembly
 * =================================================
 * Maps tool names (from tenant.yaml) → factory functions.
 * Tools are registered by name — tenant.yaml controls which tools are active.
 * The ToolContext provides session metadata so tools can adapt behavior
 * per-user without hardcoding role-specific logic.
 *
 * To add a new tool:
 *   1. Create the tool file (e.g. src/tools/my-tool.ts)
 *   2. Add one entry to toolFactories below
 *   3. Add the tool name to tenant.yaml under tools
 *
 * SAFE TO CHANGE:
 *   - Add/remove entries in the toolFactories Map
 *   - Add new fields to ToolContext for domain-specific dependencies
 *     (e.g. env: WorkerEnv, dbClient, apiClients)
 *   - Import new tool factory files
 *
 * DO NOT CHANGE:
 *   - ToolFactory signature (must return ToolDefinition)
 *   - ToolContext must remain a superset of { config, store, sessionMeta }
 */

import type { ToolDefinition } from "../harness/types.js";
import type { TenantConfig } from "../config/tenant-config.js";
import type { DataStore } from "../stores/types.js";

// Tool imports
import { createDateTimeTool, createCalculatorTool, createNotesTool } from "./demo-tools.js";

/** Everything a tool factory might need. Factories destructure what they need. */
export interface ToolContext {
  config: TenantConfig;
  store: DataStore;
  sessionMeta?: { roleName: string; userName: string };
}

export type ToolFactory = (ctx: ToolContext) => ToolDefinition;

/** Tool name → factory function. Add new tools here. */
export const toolFactories = new Map<string, ToolFactory>([
  ["datetime",    () => createDateTimeTool()],
  ["calculator",  () => createCalculatorTool()],
  ["notes",       () => createNotesTool()],
]);
