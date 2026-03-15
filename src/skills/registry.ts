/**
 * SKILL REGISTRY - Collects skills.
 * Skills are exposed to the LLM as tools — no keyword matching.
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * SAFE TO EXTEND:
 *   - Add lookup/query methods
 *
 * DO NOT CHANGE:
 *   - register(), getDefinitions() signatures
 */

import type { SkillDefinition } from "../harness/types.js";

export class SkillRegistry {
  private skills: SkillDefinition[] = [];

  register(skill: SkillDefinition): void {
    this.skills.push(skill);
    console.log(`  [skills] registered skill: ${skill.name}`);
  }

  getDefinitions(): SkillDefinition[] {
    return this.skills;
  }
}
