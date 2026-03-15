/**
 * ============================================================
 * ORCHESTRATOR - The Agent Harness
 * ============================================================
 *
 * HARNESS FILE — FROZEN. DO NOT MODIFY for tenant/domain customization.
 *
 * This is the core engine that wraps pi-agent-core's Agent class.
 * It converts harness types (ToolDefinition, SkillDefinition, SoulDefinition)
 * into pi-agent-core's AgentTool format and manages the conversation lifecycle.
 *
 * Responsibilities:
 *   - Injects soul as system prompt
 *   - Converts tools + skills into AgentTools (TypeBox schemas)
 *   - Wires API key resolution (supports OAuth token refresh mid-conversation)
 *   - Manages conversation history via ContextManager
 *   - Compacts stale tool results to save context window
 *   - Logs events (tool calls, streaming text)
 *
 * SAFE TO EXTEND:
 *   - Add new event types to processMessageStreaming callback
 *   - Add new constructor parameters (append only, keep defaults)
 *   - Add new public methods for different processing modes
 *
 * DO NOT CHANGE:
 *   - convertTools() / convertSkills() — the AgentTool conversion contract
 *   - processMessage() / processMessageStreaming() signatures
 *   - compactToolResults() — context optimization logic
 *   - The constructor parameter order (callers depend on it)
 */

import { Agent, type AgentTool, type AgentEvent, type AgentMessage } from "@mariozechner/pi-agent-core";
import { type Model, type Api } from "@mariozechner/pi-ai";
import type { SoulDefinition } from "./types.js";
import { ToolRegistry } from "../tools/registry.js";
import { SkillRegistry } from "../skills/registry.js";
import { ContextManager } from "../memory/context-manager.js";
import type { DataStore } from "../stores/types.js";
import { Type, type TObject } from "@sinclair/typebox";

export type GetApiKeyFn = () => Promise<string>;

export class Orchestrator {
  private soul: SoulDefinition;
  private tools: ToolRegistry;
  private skills: SkillRegistry;
  private getApiKeyFn: GetApiKeyFn;
  private model: Model<Api>;
  private agent!: Agent;
  private sessionName: string;
  private promptSuffix: string;
  private contextManager!: ContextManager;
  private store: DataStore;

  constructor(
    soul: SoulDefinition,
    tools: ToolRegistry,
    skills: SkillRegistry,
    getApiKeyFn: GetApiKeyFn,
    model: Model<Api>,
    sessionName: string = "default",
    promptSuffix: string = "",
    store?: DataStore
  ) {
    this.soul = soul;
    this.tools = tools;
    this.skills = skills;
    this.getApiKeyFn = getApiKeyFn;
    this.model = model;
    this.sessionName = sessionName;
    this.promptSuffix = promptSuffix;
    this.store = store!;
  }

  async startSession(): Promise<void> {
    if (!this.store) {
      const { FsStore } = await import("../stores/fs-store.js");
      this.store = new FsStore();
    }

    const baseSysPrompt = this.soul.buildSystemPrompt();
    const systemPrompt = this.promptSuffix
      ? `${baseSysPrompt}\n\n${this.promptSuffix}`
      : baseSysPrompt;

    const agentTools = [...this.convertTools(), ...this.convertSkills()];
    const getApiKeyFn = this.getApiKeyFn;

    this.agent = new Agent({
      initialState: { systemPrompt, model: this.model, tools: agentTools },
      getApiKey: async () => getApiKeyFn(),
      transformContext: (messages) => this.compactToolResults(messages),
    });

    this.agent.subscribe((event) => this.logEvent(event));

    this.contextManager = new ContextManager(this.sessionName, this.store);
    const history = await this.contextManager.load() as AgentMessage[];
    if (history.length > 0) {
      this.agent.replaceMessages(history);
      console.log(`[memory] restored ${history.length} messages from last session`);
    }

    const toolNames = this.tools.getDefinitions().map((t) => t.name);
    const skillNames = this.skills.getDefinitions().map((s) => `skill:${s.name}`);
    console.log(`[harness] model: ${this.model.id}`);
    console.log(`[harness] tools: ${[...toolNames, ...skillNames].join(", ") || "(none)"}`);
  }

  async processMessage(userInput: string): Promise<string> {
    await this.agent.prompt(userInput);
    await this.agent.waitForIdle();

    const saveResult = await this.contextManager.save(this.agent.state.messages);
    if (saveResult.trimmed) {
      this.agent.replaceMessages(saveResult.trimmed as AgentMessage[]);
    }

    return this.extractLastResponse();
  }

  async processMessageStreaming(
    userInput: string,
    onEvent: (event:
      | { type: "text_delta"; delta: string }
      | { type: "tool_start"; toolName: string }
      | { type: "tool_end"; toolName: string }
    ) => void,
  ): Promise<string> {
    const unsubscribe = this.agent.subscribe((event: AgentEvent) => {
      switch (event.type) {
        case "message_update":
          if (event.assistantMessageEvent.type === "text_delta") {
            onEvent({
              type: "text_delta",
              delta: (event.assistantMessageEvent as any).delta,
            });
          }
          break;
        case "tool_execution_start":
          onEvent({ type: "tool_start", toolName: event.toolName });
          break;
        case "tool_execution_end":
          onEvent({ type: "tool_end", toolName: event.toolName });
          break;
      }
    });

    try {
      await this.agent.prompt(userInput);
      await this.agent.waitForIdle();

      const saveResult = await this.contextManager.save(this.agent.state.messages);
      if (saveResult.trimmed) {
        this.agent.replaceMessages(saveResult.trimmed as AgentMessage[]);
      }

      return this.extractLastResponse();
    } finally {
      unsubscribe();
    }
  }

  private extractLastResponse(): string {
    const last = [...this.agent.state.messages]
      .reverse()
      .find((m) => typeof m === "object" && m !== null && "role" in m && (m as any).role === "assistant");

    if (!last || !("content" in last)) return "(no response)";
    const content = (last as any).content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .filter((b: any) => b?.type === "text")
        .map((b: any) => b.text)
        .join("\n") || "(no response)";
    }
    return "(no response)";
  }

  private convertTools(): AgentTool[] {
    return this.tools.getDefinitions().map((tool): AgentTool => {
      const props: Record<string, any> = {};
      for (const p of tool.parameters) {
        const typeMap: Record<string, any> = { string: Type.String, number: Type.Number, boolean: Type.Boolean };
        const baseType = (typeMap[p.type] || Type.String)({ description: p.description });
        props[p.name] = p.required
          ? baseType
          : Type.Union([baseType, Type.Null()], { description: p.description });
      }
      const required = tool.parameters.filter((p) => p.required).map((p) => p.name);

      return {
        name: tool.name,
        label: tool.name,
        description: tool.description,
        parameters: Type.Object(props, { required }) as TObject,
        execute: async (_id, params) => {
          const result = await tool.execute(params as Record<string, unknown>);
          if (!result.success) throw new Error(result.error || "Tool failed");
          return {
            content: [{ type: "text" as const, text: JSON.stringify(result.data) }],
            details: result.data,
          };
        },
      };
    });
  }

  private convertSkills(): AgentTool[] {
    const tools = this.tools;
    return this.skills.getDefinitions().map((skill): AgentTool => ({
      name: `skill_${skill.name}`,
      label: skill.name,
      description: skill.description,
      parameters: Type.Object({
        input: Type.String({ description: "The user's full request" }),
      }),
      execute: async (_id, params) => {
        const callTool = (name: string, args: Record<string, unknown>) =>
          tools.callTool(name, args);
        const result = await skill.execute((params as { input: string }).input, callTool);
        return {
          content: [{ type: "text" as const, text: result }],
          details: { skill: skill.name },
        };
      },
    }));
  }

  private compactToolResults(messages: AgentMessage[]): Promise<AgentMessage[]> {
    const THRESHOLD = 500;

    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i] as any;
      if (m?.role === "user") {
        lastUserIdx = i;
        break;
      }
    }

    const result: AgentMessage[] = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i] as any;

      if (i >= lastUserIdx) {
        result.push(m);
        continue;
      }

      if (m?.role === "toolResult" && !m.isError) {
        const text = m.content?.[0]?.text;
        if (typeof text === "string" && text.length > THRESHOLD) {
          result.push({
            ...m,
            content: [{
              type: "text" as const,
              text: `[Tool '${m.toolName}' returned ${text.length} chars — DATA IS NOW STALE. Call this tool again if you need current data.]`,
            }],
          });
          continue;
        }
      }

      result.push(m);
    }

    return Promise.resolve(result);
  }

  private logEvent(event: AgentEvent): void {
    switch (event.type) {
      case "tool_execution_start":
        console.log(`  [tool] ${event.toolName}`);
        break;
      case "tool_execution_end":
        if (event.isError) console.log(`  [tool] ${event.toolName} failed`);
        break;
      case "message_update":
        if (event.assistantMessageEvent.type === "text_delta") {
          process.stdout.write(event.assistantMessageEvent.delta);
        }
        break;
    }
  }
}
