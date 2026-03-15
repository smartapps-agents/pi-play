# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

**pi-play** — A simple CLI agent built on the pi-core agent harness framework. Demonstrates the full harness pattern (config-driven souls, modular tools, OAuth auth) in a minimal standalone project. Serves as the template/starter for deploying new AI assistants without touching the harness core.

For the full framework architecture and deployment guide, see:
- **FRAMEWORK-GUIDE.md** — What changes vs what stays, how to deploy for a new client, file-level change policies
- **GUIDE.md** — Auth setup, models, tools, skills, CLI usage

## Commands

```bash
# Run with OAuth (first time — opens browser)
npm start -- --login anthropic

# Run with saved OAuth credentials (subsequent runs)
npm start

# Run with direct API key
ANTHROPIC_API_KEY=sk-ant-... npm start

# List OAuth providers
npm start -- --providers

# Clear OAuth credentials
npm start -- --logout

# Type check
npx tsc --noEmit
```

## Architecture

```
config/tenant.yaml ──→ soul-resolver ──→ SoulDefinition (per-role personality)
                   ──→ tool-factories ──→ ToolDefinition[] (config-selected tools)
                              │
                        Entry Point (CLI REPL)
                          → Orchestrator (agentic LLM loop — FROZEN)
                            → Tool/Skill dispatch via registries
                            → Context management + session persistence
                            → Auth (API key + OAuth auto-refresh)
```

## Key Layers

| Layer | Location | Change Policy |
|-------|----------|---------------|
| Orchestrator | `src/harness/orchestrator.ts`, `types.ts` | **FROZEN** — never modify |
| Config loader | `src/config/tenant-config.ts` | Harness — extend only |
| Soul factory | `src/config/soul-factory.ts` | Harness — extend only |
| Soul resolver | `src/config/soul-resolver.ts` | Harness — extend only |
| Tool/Skill registries | `src/tools/registry.ts`, `src/skills/registry.ts` | Harness — extend only |
| DataStore | `src/stores/types.ts`, `fs-store.ts` | Harness — add implementations, don't change interface |
| Context manager | `src/memory/context-manager.ts` | Harness — tune config, don't change contract |
| Auth store | `src/llm/auth-store.ts` | Harness — extend only |
| **Tenant config** | `config/tenant.yaml` | **DOMAIN** — edit per deployment |
| **Tool factories** | `src/tools/tool-factories.ts` | **DOMAIN** — add entries per deployment |
| **Tool implementations** | `src/tools/<name>.ts` | **DOMAIN** — create per deployment |
| **Entry point** | `src/main.ts` | Replace for different targets (Worker, server) |

## Adding a Tool

1. Create `src/tools/my-tool.ts` → export factory returning `ToolDefinition`
2. Add entry to `toolFactories` map in `src/tools/tool-factories.ts`
3. Add `"my-tool"` to `tools` (flat list) or `tools.byRole.<role>` in `tenant.yaml`

## Adding a Skill

1. Create `src/skills/my-skill.ts` → export `SkillDefinition`
2. Register in `main.ts`: `skillRegistry.register(mySkill)`

## Adding a New Role

1. Add soul config in `tenant.yaml` under `souls.<role>`
2. Add tool list in `tools.byRole.<role>`
3. Optionally add alias in `roles` (e.g. `admin: "doctor"`)

## Auth

Two modes (checked in order):
1. **`ANTHROPIC_API_KEY` env var** — direct API key, no OAuth
2. **OAuth** — via `@mariozechner/pi-ai/oauth` providers (anthropic, openai-codex, github-copilot, google-gemini-cli, google-antigravity)

Credentials saved to `secrets/auth.json` or `~/.pi-agent/auth.json`. Tokens auto-refresh on expiry.

## Dependencies

| Package | Purpose |
|---------|---------|
| `@mariozechner/pi-agent-core` | Agentic LLM loop (Agent class, streaming, tool dispatch) |
| `@mariozechner/pi-ai` | Model registry, OAuth providers, streaming API |
| `@sinclair/typebox` | JSON schema generation for tool parameters |
| `yaml` | Parsing tenant.yaml |

## Framework Principles (DO NOT VIOLATE)

1. **Config-driven** — All tenant behavior in `tenant.yaml`. No hardcoded role names, prompts, or tool lists in code.
2. **Orchestrator is frozen** — `src/harness/orchestrator.ts` must never contain domain logic.
3. **Modular tools** — Each tool is a factory function. Registered by name in `tool-factories.ts`, selected in YAML.
4. **Thin entry point** — `main.ts` wires config → tools → orchestrator. No business logic.
5. **No hardcoded strings** — Role names, prompts, tool lists come from config.

## Conventions

- TypeScript via `tsx` — no build step, `tsc` for type-checking only
- ESM (`"type": "module"` in package.json)
- All persistence is JSON files in `~/.pi-agent/data/`
- Skills are exposed to the LLM as tools (prefixed `skill_<name>`)
- Soul placeholders: `{{userName}}` and `{{tenantName}}` interpolated at session creation
- Every source file has a header comment with change policy: `HARNESS FILE — DO NOT MODIFY` or `DOMAIN FILE — EDIT THIS`

## Scaling to Production

This is a CLI starter. To deploy as a production service (Telegram bot, API server, Cloudflare Worker), replace `main.ts` with the appropriate entry point. The harness core stays identical. See `bni-opspilot` project for the full Cloudflare Workers + Durable Objects reference implementation.
