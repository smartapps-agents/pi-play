# PI Agent Harness — Framework Guide

A config-driven AI agent framework. One YAML config + domain tool files = a deployed AI assistant. The harness never changes between deployments.

---

## What Changes vs What Stays

### NEVER CHANGES (Harness Core)

| Layer | Files | Purpose |
|-------|-------|---------|
| **Orchestrator** | `src/harness/orchestrator.ts`, `types.ts` | Agentic LLM loop — injects soul, dispatches tools. **Frozen.** |
| **Config Loader** | `src/config/tenant-config.ts` | Parses YAML, validates, caches |
| **Soul Factory** | `src/config/soul-factory.ts` | YAML soul → `SoulDefinition` with `{{placeholder}}` interpolation |
| **Soul Resolver** | `src/config/soul-resolver.ts` | Maps role → soul at runtime, resolves role aliases |
| **Registries** | `src/tools/registry.ts`, `src/skills/registry.ts` | Collect definitions, dispatch by name |
| **Stores** | `src/stores/*.ts` | `DataStore` abstraction (filesystem, extensible to KV/SQLite) |
| **Memory** | `src/memory/context-manager.ts` | Context window trimming |
| **Auth** | `src/llm/auth-store.ts` | API key + OAuth token management + auto-refresh |
| **Entry Point** | `src/main.ts` | CLI REPL shell — reads config, assembles tools, starts orchestrator |

### ALWAYS CHANGES (Domain Modules)

| What | Where | Purpose |
|------|-------|---------|
| **Tenant Config** | `config/tenant.yaml` | Souls, tools, roles, model — the entire deployment shape |
| **Tools** | `src/tools/<tool-name>.ts` | LLM-callable tool implementations |
| **Tool Factory Map** | `src/tools/tool-factories.ts` | Register tool names → factory functions |
| **Skills** | `src/skills/<skill-name>.ts` | Composed workflows that chain tools |

---

## Directory Structure

```
project-root/
├── config/
│   └── tenant.yaml              ← THE config file (start here)
├── secrets/
│   └── auth.json                ← OAuth credentials (auto-generated)
├── src/
│   ├── main.ts                  ← CLI entry (thin shell)
│   ├── harness/                 ← FROZEN — orchestrator + types
│   ├── config/                  ← Config loader + soul factory + resolver
│   ├── tools/
│   │   ├── registry.ts          ← Harness (tool dispatch)
│   │   ├── tool-factories.ts    ← Map tool names → factories (EDIT THIS)
│   │   └── <tool-name>.ts       ← YOUR tools
│   ├── skills/                  ← Skill registry + your skills
│   ├── stores/                  ← DataStore abstraction
│   ├── memory/                  ← Context management
│   └── llm/                     ← OAuth token management
```

---

## How to Deploy for a New Client

### Step 1: Create `config/tenant.yaml`

```yaml
tenant: "ClinicBot"
model: "claude-sonnet-4-5"

souls:
  default: "doctor"

  doctor:
    name: "ClinicBot"
    identity: |
      I am ClinicBot, the AI assistant for {{userName}} at {{tenantName}}.
    personality:
      - "Clinical and precise"
      - "Proactive about follow-ups"
    instructions:
      - "Use patient_lookup tool for patient data — never make up details"
      - "Keep responses under 200 words"

  nurse:
    name: "ClinicBot"
    identity: |
      I am ClinicBot, assisting {{userName}} (nurse) at {{tenantName}}.
    personality:
      - "Efficient and workflow-focused"
    instructions:
      - "Use vitals_log tool to record observations"

roles:
  superuser: "doctor"    # alias → soul name

tools:
  common:
    - datetime
  byRole:
    doctor:
      - patient_lookup
      - schedule
    nurse:
      - vitals_log
      - patient_lookup
```

Flat tool list also works:

```yaml
tools:
  - datetime
  - calculator
  - notes
```

### Step 2: Create Tools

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
// src/tools/tool-factories.ts — add your entry
import { makePatientLookupTool } from "./patient-lookup.js";

export const toolFactories = new Map<string, ToolFactory>([
  ["datetime",        () => createDateTimeTool()],
  ["calculator",      () => createCalculatorTool()],
  ["notes",           () => createNotesTool()],
  ["patient_lookup",  (ctx) => makePatientLookupTool(ctx)],  // ← add
]);
```

### Step 4: Run

```bash
npm start -- --login anthropic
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

## ToolContext

Every tool factory receives a `ToolContext`:

```typescript
interface ToolContext {
  config: TenantConfig;           // parsed tenant.yaml
  store: DataStore;               // persistent storage
  sessionMeta?: {
    roleName: string;
    userName: string;
  };
}
```

Extend `ToolContext` in `tool-factories.ts` when your domain needs more (e.g. DB connections, API clients).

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

## Framework Principles

1. **Config-driven** — All tenant behavior in `tenant.yaml`. No hardcoded role names, prompts, or branding in code.
2. **Orchestrator is frozen** — `src/harness/orchestrator.ts` must never contain domain logic.
3. **Modular tools** — Each tool is a factory function. Registered by name in `tool-factories.ts`, selected in YAML.
4. **Thin entry point** — `main.ts` reads config, assembles tools, starts orchestrator. No business logic.

---

## Quick Reference

| I want to... | Do this |
|---|---|
| Add a new tool | Create `src/tools/my-tool.ts`, register in `tool-factories.ts`, add to `tenant.yaml` |
| Add a new role | Add soul in `tenant.yaml` souls section, add tool list in `tools.byRole` |
| Change personality | Edit `souls.<role>.personality` and `instructions` in `tenant.yaml` |
| Change model | Edit `model` in `tenant.yaml` |
| Switch provider | `npm start -- --login <provider>` |
| Add a skill | Create `src/skills/my-skill.ts`, register in `main.ts` |
| Add a gateway | Create new entry point that wires to the same Orchestrator (see bni-opspilot for Telegram/Cloudflare Workers pattern) |

---

## CLI Commands (In-Chat)

| Command | Action |
|---|---|
| `/new` | Clear conversation history |
| `exit` / `quit` / `bye` | Exit |

## Session Persistence

Conversations saved to `~/.pi-agent/data/session-pi-play.json`, restored on next run. Context auto-trimmed at ~56k tokens (keeps last 20 messages).
