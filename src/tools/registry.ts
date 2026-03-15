/**
 * TOOL REGISTRY - Collects tools and dispatches calls.
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Simple in-memory registry. Tools are registered at startup based on
 * tenant.yaml config. The orchestrator reads definitions from here and
 * converts them to pi-agent-core AgentTools.
 *
 * Skills also use callTool() to chain tool calls within a skill workflow.
 *
 * SAFE TO EXTEND:
 *   - Add lookup/query methods (e.g. hasTool(), getToolByName())
 *
 * DO NOT CHANGE:
 *   - register(), getDefinitions(), callTool() signatures
 */

import type { ToolDefinition, ToolResult } from "../harness/types.js";

export class ToolRegistry {
  private tools: ToolDefinition[] = [];

  register(tool: ToolDefinition): void {
    this.tools.push(tool);
    console.log(`  [registry] registered tool: ${tool.name}`);
  }

  getDefinitions(): ToolDefinition[] {
    return this.tools;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const tool = this.tools.find((t) => t.name === name);
    if (!tool) {
      return { success: false, data: null, error: `Unknown tool: ${name}` };
    }
    try {
      return await tool.execute(args);
    } catch (error) {
      return { success: false, data: null, error: (error as Error).message };
    }
  }
}
