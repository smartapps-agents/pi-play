# PI Agent Harness — Framework Guide

A config-driven AI agent framework. One YAML config + domain tool files = a deployed AI assistant. The harness (bones) never changes between deployments — only the config and domain modules change.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    REUSABLE HARNESS                      │
│              (never changes per tenant)                  │
│                                                          │
│  tenant.yaml ──→ soul-resolver ──→ SoulDefinition        │
│              ──→ tool-factories ──→ ToolDefinition[]     │
│              ──→ skill-factories ──→ SkillDefinition[]   │
│                                                          │
│  Entry Point (CLI / Worker / Server)                     │
│    → Orchestrator (agentic LLM loop — FROZEN)            │
│      → Tool/Skill dispatch via registries                │
│      → Context management + session persistence          │
│      → Auth (API key + OAuth auto-refresh)               │
└─────────────────────────────────────────────────────────┘
```

---

## What Changes vs What Stays

### NEVER CHANGES (The Harness Core)

These files are tenant-agnostic. A new deployment should not modify them.

| Layer | Files | Purpose |
|-------|-------|---------|
| **Orchestrator** | `src/harness/orchestrator.ts`, `types.ts` | Agentic LLM loop — injects soul, dispatches tools. **Frozen.** |
| **Config Loader** | `src/config/tenant-config.ts` | Parses YAML, validates, caches. Defines TypeScript interfaces for the config schema. |
| **Soul Factory** | `src/config/soul-factory.ts` | Converts YAML soul config → `SoulDefinition` with placeholder interpolation (`{{userName}}`, `{{tenantName}}`). |
| **Soul Resolver** | `src/config/soul-resolver.ts` | Maps role name → SoulDefinition at runtime. Resolves role aliases and per-role tool lists. |
| **Tool/Skill Registries** | `src/tools/registry.ts`, `src/skills/registry.ts` | Collect definitions, dispatch by name. |
| **Stores** | `src/stores/*.ts` | `DataStore` abstraction (filesystem for dev, extensible to KV/SQLite/DO). |
| **Memory** | `src/memory/context-manager.ts` | Context window management — persists and trims conversation history. |
| **LLM Auth** | `src/llm/auth-store.ts` | OAuth token management + auto-refresh + direct API key bypass. |

### ALWAYS CHANGES (Domain Modules)

These are what you create for each new tenant/industry.

| What | Where | Purpose |
|------|-------|---------|
| **Tenant Config** | `config/tenant.yaml` | Souls, tools, roles, model — the entire deployment shape |
| **Tools** | `src/tools/<tool-name>.ts` | LLM-callable tool implementations for the domain |
| **Tool Factory Map** | `src/tools/tool-factories.ts` | Register new tool names → factory functions |
| **Skills** | `src/skills/<skill-name>.ts` | Composed workflows that chain multiple tools |
| **Entry Point** | `src/main.ts` | CLI/Worker/Server — wires config → tools → orchestrator |

---

## Directory Structure

```
project-root/
├── config/
│   └── tenant.yaml              ← THE config file (start here)
├── secrets/
│   └── auth.json                ← OAuth credentials (auto-generated)
├── src/
│   ├── main.ts                  ← Entry point (thin wiring shell)
│   ├── harness/                 ← FROZEN — orchestrator + types
│   │   ├── orchestrator.ts      ←   Agentic LLM loop (DO NOT MODIFY)
│   │   └── types.ts             ←   Core contracts (DO NOT MODIFY)
│   ├── config/                  ← HARNESS — config loader + soul resolution
│   │   ├── tenant-config.ts     ←   YAML parser + TenantConfig types
│   │   ├── soul-factory.ts      ←   SoulConfig → SoulDefinition
│   │   └── soul-resolver.ts     ←   Role → Soul + Tool resolution
│   ├── tools/
│   │   ├── registry.ts          ← HARNESS — tool dispatch (DO NOT MODIFY)
│   │   ├── tool-factories.ts    ← DOMAIN — tool name → factory map (EDIT THIS)
│   │   └── <tool-name>.ts       ← DOMAIN — your tool implementations
│   ├── skills/
│   │   ├── registry.ts          ← HARNESS — skill dispatch (DO NOT MODIFY)
│   │   └── <skill-name>.ts      ← DOMAIN — your skill implementations
│   ├── stores/                  ← HARNESS — DataStore abstraction
│   ├── memory/                  ← HARNESS — context management
│   └── llm/                     ← HARNESS — auth + OAuth
```

---

## How to Deploy for a New Client/Industry

### Step 1: Create `config/tenant.yaml`

This is the single most important file. It defines the entire deployment.

```yaml
tenant: "ClinicBot"
model: "claude-sonnet-4-5"

souls:
  default: "doctor"

  doctor:
    name: "ClinicBot"
    identity: |
      I am ClinicBot, the AI assistant for {{userName}},
      a physician at {{tenantName}}.
    personality:
      - "Clinical and precise — leads with the critical info"
      - "Proactive about follow-ups and scheduling conflicts"
    instructions:
      - "{{userName}} is a DOCTOR — full visibility across all patients"
      - "Use patient_lookup tool for patient data"
      - "Always use tools for data — never make up patient details"
      - "Keep responses under 200 words"

  nurse:
    name: "ClinicBot"
    identity: |
      I am ClinicBot, the AI assistant for {{userName}},
      a nurse at {{tenantName}}.
    personality:
      - "Efficient and workflow-focused"
    instructions:
      - "{{userName}} is a NURSE"
      - "Use vitals_log tool to record observations"

roles:
  superuser: "doctor"      # alias → soul name
  admin: "doctor"

tools:
  common:
    - datetime
  byRole:
    doctor:
      - patient_lookup
      - schedule
      - analytics
    nurse:
      - vitals_log
      - patient_lookup
```

Flat tool list also works (all roles get the same tools):

```yaml
tools:
  - datetime
  - calculator
  - notes
```

### Step 2: Create Domain Tools

Each tool is a factory function returning a `ToolDefinition`.

```typescript
// src/tools/patient-lookup.ts
import type { ToolDefinition } from "../harness/types.js";
import type { ToolContext } from "./tool-factories.js";

export function makePatientLookupTool(ctx: ToolContext): ToolDefinition {
  return {
    name: "patient_lookup",
    description: "Look up patient records by name or ID",
    parameters: [
      { name: "query", type: "string", description: "Patient name or ID", required: true },
    ],
    execute: async (args) => {
      const query = args.query as string;
      // Your domain logic — call an API, query a DB, etc.
      // ctx.store, ctx.config, ctx.sessionMeta are available
      return { success: true, data: { patient: query, status: "stable" } };
    },
  };
}
```

### Step 3: Register in Factory Map

```typescript
// src/tools/tool-factories.ts — add your entries
import { makePatientLookupTool } from "./patient-lookup.js";
import { makeVitalsLogTool } from "./vitals-log.js";

export const toolFactories = new Map<string, ToolFactory>([
  // Generic tools (keep these)
  ["datetime",        () => createDateTimeTool()],
  ["calculator",      () => createCalculatorTool()],
  ["notes",           () => createNotesTool()],

  // Domain tools (add yours)
  ["patient_lookup",  (ctx) => makePatientLookupTool(ctx)],
  ["vitals_log",      (ctx) => makeVitalsLogTool(ctx)],
]);
```

### Step 4: Extend ToolContext (if needed)

If your tools need domain-specific dependencies:

```typescript
// src/tools/tool-factories.ts
export interface ToolContext {
  config: TenantConfig;
  store: DataStore;
  sessionMeta?: { roleName: string; userName: string };
  // Add domain-specific deps:
  dbClient?: DatabaseClient;
  env?: WorkerEnv;
}
```

### Step 5: Run

```bash
npm start -- --login anthropic
# or
ANTHROPIC_API_KEY=sk-ant-... npm start
```

That's it. The harness handles soul resolution, tool assembly, auth, context management, and the agentic loop.

---

## Authentication

Auth resolves in order: **API key → saved OAuth → login prompt**.

```bash
# Direct API key
ANTHROPIC_API_KEY=sk-ant-... npm start

# OAuth login (opens browser, saves to secrets/auth.json)
npm start -- --login anthropic

# Subsequent runs use saved credentials (auto-refresh on expiry)
npm start

# List providers
npm start -- --providers

# Clear credentials
npm start -- --logout
```

**OAuth providers:**

| Provider | Subscription | Command |
|---|---|---|
| `anthropic` | Claude Pro/Max | `--login anthropic` |
| `openai-codex` | ChatGPT Plus/Pro | `--login openai-codex` |
| `github-copilot` | GitHub Copilot | `--login github-copilot` |
| `google-gemini-cli` | Google Cloud | `--login google-gemini-cli` |
| `google-antigravity` | Antigravity | `--login google-antigravity` |

---

## Models

Set in `config/tenant.yaml`:

```yaml
model: "claude-sonnet-4-5"
```

When using OAuth with non-Anthropic providers, the model resolves automatically:

| OAuth Provider | Default Model |
|---|---|
| `anthropic` | `claude-sonnet-4-5` |
| `openai-codex` | `gpt-4o` |
| `github-copilot` | `gpt-4o` |
| `google-gemini-cli` | `gemini-2.5-flash` |
| `google-antigravity` | `gemini-2.5-flash` |

---

## Skills

Skills chain multiple tool calls. Exposed to the LLM as tools with `skill_` prefix.

```typescript
// src/skills/daily-briefing.ts
import type { SkillDefinition } from "../harness/types.js";

export const dailyBriefing: SkillDefinition = {
  name: "daily_briefing",
  description: "Generate a daily briefing with current time and notes",
  execute: async (input, callTool) => {
    const time = await callTool("datetime", {});
    const notes = await callTool("notes", { action: "list" });
    return `Time: ${JSON.stringify(time.data)}\nNotes: ${JSON.stringify(notes.data)}`;
  },
};
```

Register in `main.ts`: `skillRegistry.register(dailyBriefing);`

---

## Scaling to Production (Cloudflare Workers)

This CLI project demonstrates the harness pattern. To deploy as a production service
(like bni-opspilot), replace `main.ts` with a Cloudflare Worker entry point:

1. **Worker shell** (`src/worker.ts`) — routes webhooks, admin API, static assets
2. **ChatSession DO** — one Durable Object per user, owns the Orchestrator lifecycle
3. **Domain DOs** — per-entity SQLite (e.g. `PatientDO`, `ChapterDO`)
4. **Gateway** — Telegram/WhatsApp/Slack webhook client + streaming sender
5. **Admin routes** — REST API for dashboards

The harness core (`orchestrator.ts`, `types.ts`, registries, stores, auth, memory`) stays identical. Only the entry point and domain modules change.

---

## Framework Principles (DO NOT VIOLATE)

1. **Config-driven** — All tenant behavior expressed in `tenant.yaml`. No hardcoded role names, prompts, or branding in code.
2. **Orchestrator is frozen** — `src/harness/orchestrator.ts` must never contain tenant/domain logic.
3. **Modular tools** — Each tool is a factory function. Registered by name in `tool-factories.ts`, selected per-role in YAML.
4. **Thin entry point** — `main.ts` (or `worker.ts`) wires config → tools → orchestrator. No business logic.
5. **No hardcoded strings** — Role names, prompts, tool lists come from config. Use `config.tools` not `["datetime", "notes"]`.

---

## Quick Reference: Adding Things

| I want to... | Do this |
|---|---|
| Add a new tool | Create `src/tools/my-tool.ts`, register in `tool-factories.ts`, add to `tenant.yaml` tools section |
| Add a new role | Add soul in `tenant.yaml` souls section, add tool list in `tools.byRole`, optionally add alias in `roles` |
| Change personality | Edit `souls.<role>.personality` and `instructions` in `tenant.yaml` |
| Change model | Edit `model` in `tenant.yaml` |
| Switch auth provider | `npm start -- --login <provider>` |
| Add a skill | Create `src/skills/my-skill.ts`, register in entry point |
| Add a DataStore backend | Implement `DataStore` interface in `src/stores/`, pass to Orchestrator |
| Add a new gateway | Create new entry point wiring to the same Orchestrator + registries |
| Deploy to Cloudflare | Add `worker.ts`, ChatSession DO, `wrangler.jsonc` — harness stays the same |

---

## File-Level Change Guide

Every source file has a header comment indicating its change policy:

- **`HARNESS FILE — DO NOT MODIFY`** — frozen for all deployments. Read the "SAFE TO EXTEND" section for what you can add.
- **`DOMAIN FILE — EDIT THIS`** — expected to change per tenant. This is where your domain logic goes.
- **`ENTRY POINT`** — thin shell, replace entirely for different deployment targets.

When in doubt: if you're adding domain logic, it belongs in a tool, skill, or config. If you're tempted to edit the orchestrator, you're probably doing it wrong.
