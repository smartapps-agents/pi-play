/**
 * Soul Factory — builds a SoulDefinition from YAML config
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Takes a SoulConfig (parsed from YAML) and produces a SoulDefinition
 * that satisfies the harness interface. Supports placeholder interpolation.
 *
 * SAFE TO EXTEND:
 *   - Add new {{placeholder}} variables (e.g. {{assignedChapter}}, {{locale}})
 *   - Add new fields to the interpolation vars parameter
 *
 * DO NOT CHANGE:
 *   - makeSoulFromConfig() return type (must be SoulDefinition)
 *   - buildSystemPrompt() output format (Identity / Personality / Instructions)
 */

import type { SoulDefinition } from "../harness/types.js";
import type { SoulConfig } from "./tenant-config.js";

function interpolate(
  template: string,
  vars: { userName: string; tenantName: string },
): string {
  return template
    .replace(/\{\{userName\}\}/g, vars.userName)
    .replace(/\{\{tenantName\}\}/g, vars.tenantName);
}

export function makeSoulFromConfig(
  config: SoulConfig,
  userName: string,
  tenantName: string,
): SoulDefinition {
  const vars = { userName, tenantName };

  const name = interpolate(config.name, vars);
  const identity = interpolate(config.identity, vars);
  const personality = config.personality.map((p) => interpolate(p, vars));
  const instructions = config.instructions.map((i) => interpolate(i, vars));

  return {
    name,
    identity,
    personality,
    instructions,

    buildSystemPrompt() {
      return [
        `# Identity\n${this.identity}`,
        `# Personality\n${this.personality.map((t) => `- ${t}`).join("\n")}`,
        `# Instructions\n${this.instructions.map((i) => `- ${i}`).join("\n")}`,
      ].join("\n\n");
    },
  };
}
