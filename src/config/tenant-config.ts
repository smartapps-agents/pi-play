/**
 * Tenant Config — types and YAML loader
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Defines the TypeScript interfaces that mirror the tenant.yaml schema.
 * The loader parses YAML once and caches the result.
 *
 * SAFE TO EXTEND:
 *   - Add new optional fields to TenantConfig (e.g. branding, locale, registration)
 *   - Add new optional fields to SoulConfig (e.g. context, locale)
 *   - Add loadTenantConfigFromString() for bundled YAML (Cloudflare Workers)
 *
 * DO NOT CHANGE:
 *   - Existing field names/types (breaks config parsing across deployments)
 *   - loadTenantConfig() signature (callers depend on it)
 */

import { parse } from "yaml";
import fs from "node:fs";
import path from "node:path";

export interface SoulConfig {
  name: string;
  identity: string;
  personality: string[];
  instructions: string[];
}

export interface TenantConfig {
  tenant: string;
  model?: string;
  souls: Record<string, SoulConfig>;
  roles?: Record<string, string>;        // alias → soul name
  tools: string[] | {                     // flat list or per-role
    common?: string[];
    byRole?: Record<string, string[]>;
  };
  skills?: { enabled?: string[] };
}

let cachedConfig: TenantConfig | null = null;

export function loadTenantConfig(configPath?: string): TenantConfig {
  if (cachedConfig) return cachedConfig;

  const file = configPath || path.resolve("config", "tenant.yaml");
  const raw = fs.readFileSync(file, "utf-8");
  cachedConfig = parse(raw) as TenantConfig;
  return cachedConfig;
}
