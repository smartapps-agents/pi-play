/**
 * Context Window Manager
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Prevents conversations from exceeding the LLM's context window.
 * Simple truncation — keeps recent N messages, drops oldest with a marker.
 * Persists conversation history via DataStore for session continuity.
 *
 * SAFE TO EXTEND:
 *   - Add LLM-based summarization of dropped messages
 *   - Add per-model context window config
 *   - Tune DEFAULT_CONFIG values
 *
 * DO NOT CHANGE:
 *   - load() / save() contract (orchestrator depends on trimmed return)
 *   - estimateTokens() (used by orchestrator for context decisions)
 */
import type { DataStore } from "../stores/types.js";

interface ContextManagerConfig {
  maxTokens: number;
  keepRecentCount: number;
  triggerRatio: number;
}

const DEFAULT_CONFIG: ContextManagerConfig = {
  maxTokens: 80000,
  keepRecentCount: 20,
  triggerRatio: 0.7,
};

export class ContextManager {
  private sessionName: string;
  private config: ContextManagerConfig;
  private store: DataStore;

  constructor(sessionName: string, store: DataStore, config?: Partial<ContextManagerConfig>) {
    this.sessionName = sessionName;
    this.store = store;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async load(): Promise<unknown[]> {
    return this.store.load<unknown[]>(`session-${this.sessionName}`, []);
  }

  async save(messages: unknown[]): Promise<{ trimmed?: unknown[] }> {
    await this.store.save(`session-${this.sessionName}`, messages);

    const tokens = this.estimateTokens(messages);
    const threshold = this.config.maxTokens * this.config.triggerRatio;

    if (tokens <= threshold) return {};

    const { keepRecentCount } = this.config;
    if (messages.length <= keepRecentCount) return {};

    const droppedCount = messages.length - keepRecentCount;
    const recent = messages.slice(-keepRecentCount);

    const summaryMarker = {
      role: "assistant",
      content: [
        {
          type: "text",
          text: `[Earlier conversation context: ${droppedCount} messages were summarized to stay within context limits.]`,
        },
      ],
      timestamp: Date.now(),
    };

    const trimmed = [summaryMarker, ...recent];
    await this.store.save(`session-${this.sessionName}`, trimmed);
    console.log(
      `[context] ${this.sessionName}: trimmed ${droppedCount} old messages (${tokens} → ~${this.estimateTokens(trimmed)} tokens)`
    );

    return { trimmed };
  }

  estimateTokens(messages: unknown[]): number {
    let chars = 0;
    for (const msg of messages) {
      chars += this.countChars(msg);
    }
    return Math.ceil(chars / 4);
  }

  private countChars(obj: unknown): number {
    if (typeof obj === "string") return obj.length;
    if (Array.isArray(obj))
      return obj.reduce((sum, item) => sum + this.countChars(item), 0);
    if (obj && typeof obj === "object") {
      let total = 0;
      for (const val of Object.values(obj as Record<string, unknown>)) {
        total += this.countChars(val);
      }
      return total;
    }
    return String(obj).length;
  }
}
