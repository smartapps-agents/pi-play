/**
 * ============================================================
 * CORE TYPES - Minimal agent harness vocabulary
 * ============================================================
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * These interfaces define the contracts between the harness and
 * domain modules. All tools, skills, and souls must conform to
 * these types regardless of the deployment target.
 *
 * SAFE TO EXTEND:
 *   - Add new optional fields to ToolResult (e.g. metadata)
 *   - Add new parameter types to ToolParameter.type union
 *   - Add new fields to SoulDefinition (e.g. locale, context)
 *
 * DO NOT CHANGE:
 *   - Existing field names or types (breaks all tool implementations)
 *   - The execute() signatures (breaks orchestrator conversion)
 *   - The buildSystemPrompt() contract (breaks orchestrator)
 */

// --- TOOL ---
export interface ToolParameter {
  name: string;
  type: "string" | "number" | "boolean";
  description: string;
  required: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameter[];
  execute: (args: Record<string, unknown>) => Promise<ToolResult>;
}

export interface ToolResult {
  success: boolean;
  data: unknown;
  error?: string;
}

// --- SKILL ---
export interface SkillDefinition {
  name: string;
  description: string;
  execute: (input: string, callTool: CallToolFn) => Promise<string>;
}

export type CallToolFn = (
  name: string,
  args: Record<string, unknown>
) => Promise<ToolResult>;

// --- SOUL ---
export interface SoulDefinition {
  name: string;
  identity: string;
  personality: string[];
  instructions: string[];
  buildSystemPrompt: () => string;
}
