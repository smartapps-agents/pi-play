/**
 * Soul Resolver — maps role name → SoulDefinition at runtime.
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Resolves role aliases (e.g. "superuser" → "doctor" via config.roles),
 * then builds the SoulDefinition from the matching soul config.
 * Falls back to config.souls["default"] if role not found.
 * Also resolves which tools a given role should have (flat or per-role).
 *
 * SAFE TO EXTEND:
 *   - Add new resolution logic (e.g. chapter-scoped souls)
 *   - Add resolveSkills() for per-role skill selection
 *
 * DO NOT CHANGE:
 *   - resolveSoul() / resolveTools() signatures
 *   - Fallback-to-default behavior
 */

import type { SoulDefinition } from "../harness/types.js";
import type { TenantConfig } from "./tenant-config.js";
import { makeSoulFromConfig } from "./soul-factory.js";

export function resolveSoul(
  roleName: string,
  userName: string,
  config: TenantConfig,
): SoulDefinition {
  // Resolve role aliases
  let resolvedRole = roleName;
  if (config.roles?.[roleName]) {
    resolvedRole = config.roles[roleName];
  }

  // Look up soul config
  const soulConfig = config.souls[resolvedRole] ?? config.souls["default"];
  if (!soulConfig) {
    throw new Error(`No soul config found for role "${roleName}" (resolved: "${resolvedRole}") and no default soul defined`);
  }

  return makeSoulFromConfig(soulConfig, userName, config.tenant);
}

/**
 * Resolve which tools a role should have.
 * Supports both flat list and per-role config.
 */
export function resolveTools(
  roleName: string,
  config: TenantConfig,
): string[] {
  // Flat list — all roles get the same tools
  if (Array.isArray(config.tools)) {
    return config.tools;
  }

  // Per-role config
  const common = config.tools.common ?? [];
  const roleTools = config.tools.byRole?.[roleName] ?? [];
  return [...common, ...roleTools];
}
