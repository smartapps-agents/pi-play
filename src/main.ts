/**
 * ============================================================
 * PI-PLAY — CLI Agent using pi-core agent harness
 * ============================================================
 *
 * ENTRY POINT — Thin shell that wires config → tools → orchestrator.
 *
 * For a new deployment, this file typically stays the same or gets
 * replaced entirely with a different entry point (e.g. Cloudflare Worker,
 * Express server, Telegram webhook handler). The harness components
 * it wires together are what matter — not this file itself.
 *
 * Auth (checked in order):
 *   1. ANTHROPIC_API_KEY env var  — direct API key (primary)
 *   2. Saved OAuth credentials    — from previous --login (secondary)
 *   3. --login <provider>         — interactive OAuth flow
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-ant-... npm start
 *   npm start -- --login anthropic
 *   npm start -- --login openai-codex
 *   npm start -- --logout
 *   npm start -- --providers
 */

import readline from "node:readline";
import { getModel, getModels } from "@mariozechner/pi-ai";
import { loadTenantConfig } from "./config/tenant-config.js";
import { resolveSoul, resolveTools } from "./config/soul-resolver.js";
import { Orchestrator } from "./harness/orchestrator.js";
import { ToolRegistry } from "./tools/registry.js";
import { SkillRegistry } from "./skills/registry.js";
import { FsStore } from "./stores/fs-store.js";
import { toolFactories, type ToolContext } from "./tools/tool-factories.js";
import { AuthStore, createApiKeyConfig, type AuthConfig, type OAuthProviderId } from "./llm/auth-store.js";
import type { Model, Api } from "@mariozechner/pi-ai";

// ─── CLI arg helpers ───

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

function getFlagValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
  return process.argv[idx + 1];
}

function askQuestion(rl: readline.Interface, question: string): Promise<string> {
  return new Promise((resolve) => rl.question(question, resolve));
}

// ─── Provider → model resolution ───

const PROVIDER_DEFAULT_MODELS: Record<string, { provider: string; modelId: string }> = {
  "anthropic":          { provider: "anthropic",   modelId: "claude-sonnet-4-5" },
  "openai-codex":       { provider: "openai",      modelId: "gpt-4o" },
  "github-copilot":     { provider: "openai",      modelId: "gpt-4o" },
  "google-gemini-cli":  { provider: "google",      modelId: "gemini-2.5-flash" },
  "google-antigravity": { provider: "google",      modelId: "gemini-2.5-flash" },
};

function resolveModel(oauthProvider: string, configModelId?: string): Model<Api> | undefined {
  const defaults = PROVIDER_DEFAULT_MODELS[oauthProvider];
  if (!defaults) return undefined;

  if (configModelId) {
    // Try the config model with this provider first
    const model = getModel(defaults.provider as any, configModelId as any);
    if (model) return model;
  }

  return getModel(defaults.provider as any, defaults.modelId as any);
}

// ─── Main ───

async function main() {
  const store = new FsStore();

  // --- Handle --providers ---
  if (hasFlag("--providers")) {
    console.log("\nAvailable OAuth providers:\n");
    for (const p of AuthStore.listProviders()) {
      console.log(`  ${p.id.padEnd(22)} ${p.name}`);
    }
    console.log("\nUsage: npm start -- --login <provider-id>\n");
    process.exit(0);
  }

  // --- Auth resolution ---
  // No store passed → AuthStore uses filesystem fallback (secrets/auth.json or ~/.pi-agent/auth.json)
  const directApiKey = process.env.ANTHROPIC_API_KEY;
  const authStore = new AuthStore(undefined, directApiKey);
  let authConfig: AuthConfig;
  let model: Model<Api>;

  // --- Handle --logout ---
  if (hasFlag("--logout")) {
    await authStore.clear();
    console.log("OAuth credentials cleared. Use --login to re-authenticate.");
    process.exit(0);
  }

  // --- Handle --login ---
  const loginProvider = getFlagValue("--login");
  if (loginProvider) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      authConfig = await authStore.login(loginProvider as OAuthProviderId, (msg) => askQuestion(rl, `  ${msg}: `));
    } finally {
      rl.close();
    }
    console.log(`\n  [auth] logged in via ${loginProvider}. Credentials saved.\n`);
  }

  // --- Config ---
  const config = loadTenantConfig();
  const userName = process.env.USER || "User";

  // --- Resolve auth + model ---
  if (directApiKey) {
    // Primary: direct API key
    console.log("  [auth] using ANTHROPIC_API_KEY (direct)");
    authConfig ??= createApiKeyConfig(directApiKey, config.model);
    const modelId = config.model || "claude-sonnet-4-5";
    const m = getModel("anthropic", modelId as any);
    if (!m) {
      console.error(`Error: Model "${modelId}" not found in pi-ai registry.`);
      process.exit(1);
    }
    model = m;
  } else {
    // Secondary: OAuth
    authConfig ??= (await authStore.load())!;
    if (!authConfig) {
      console.error("No API key or OAuth credentials found.\n");
      console.error("Options:");
      console.error("  1. Set ANTHROPIC_API_KEY environment variable");
      console.error("  2. Run: npm start -- --login anthropic");
      console.error("  3. Run: npm start -- --providers  (list all OAuth providers)");
      process.exit(1);
    }

    console.log(`  [auth] using OAuth (${authConfig.provider})`);
    const m = resolveModel(authConfig.provider, config.model);
    if (!m) {
      console.error(`Error: Could not resolve a model for provider "${authConfig.provider}".`);
      process.exit(1);
    }
    model = m;
  }

  // --- Soul ---
  const roleName = "default";
  const soul = resolveSoul(roleName, userName, config);

  // --- Tools ---
  const toolCtx: ToolContext = { config, store, sessionMeta: { roleName, userName } };
  const toolNames = resolveTools(roleName, config);
  const toolRegistry = new ToolRegistry();
  for (const toolName of toolNames) {
    const factory = toolFactories.get(toolName);
    if (factory) {
      toolRegistry.register(factory(toolCtx));
    } else {
      console.warn(`  [warning] unknown tool in config: ${toolName}`);
    }
  }

  // --- Skills ---
  const skillRegistry = new SkillRegistry();

  // --- Orchestrator ---
  const boundAuthConfig = authConfig!;
  const orchestrator = new Orchestrator(
    soul,
    toolRegistry,
    skillRegistry,
    () => authStore.getApiKey(boundAuthConfig),
    model,
    "pi-play",
    "",
    store
  );

  await orchestrator.startSession();

  // --- REPL ---
  const authMode = directApiKey ? "API key" : `OAuth (${boundAuthConfig.provider})`;
  console.log(`\n${"─".repeat(50)}`);
  console.log(`  ${config.tenant} — ${model.id}`);
  console.log(`  Auth: ${authMode}`);
  console.log(`  Type your message, or "exit" to quit.`);
  console.log(`  Type "/new" to clear conversation history.`);
  console.log(`${"─".repeat(50)}\n`);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  // Graceful close on EOF (piped input)
  rl.on("close", () => process.exit(0));

  const prompt = () => {
    rl.question("you > ", async (input) => {
      const trimmed = input.trim();

      if (!trimmed) {
        prompt();
        return;
      }

      if (trimmed === "exit" || trimmed === "quit" || trimmed === "bye") {
        console.log("\nGoodbye!\n");
        rl.close();
        process.exit(0);
      }

      if (trimmed === "/new") {
        await store.delete("session-pi-play");
        console.log("[session cleared — starting fresh]\n");
        await orchestrator.startSession();
        prompt();
        return;
      }

      try {
        console.log();
        await orchestrator.processMessage(trimmed);
        console.log("\n");
      } catch (err) {
        console.error(`\n[error] ${(err as Error).message}\n`);
      }

      prompt();
    });
  };

  prompt();
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
