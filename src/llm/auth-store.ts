/**
 * ============================================================
 * AUTH STORE - OAuth credentials via pi-ai providers
 * ============================================================
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Uses pi-ai's OAuthProviderInterface for unified login/refresh.
 * Auto-refreshes expired tokens on subsequent runs (headless, no browser).
 *
 * Two modes:
 *   1. File-based (local dev) — reads ./secrets/auth.json or ~/.pi-agent/auth.json
 *   2. DataStore-based — reads from DataStore interface
 *
 * Token refresh overwrites the file in place on disk or store.
 * Resilient to permanent refresh failures — sets a flag to avoid infinite retry.
 *
 * Supported providers:
 * - anthropic     (Claude Pro/Max subscription)
 * - openai-codex  (ChatGPT Plus/Pro subscription)
 * - github-copilot
 * - google-gemini-cli
 * - google-antigravity
 *
 * SAFE TO EXTEND:
 *   - Add new OAuthProviderId values as pi-ai adds providers
 *   - Add new methods for auth health monitoring
 *
 * DO NOT CHANGE:
 *   - getApiKey() contract (orchestrator calls this per LLM request)
 *   - AuthConfig interface (serialized to disk/store)
 *   - File-system fallback paths (shared across deployments)
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  getOAuthProvider,
  getOAuthProviders,
  type OAuthCredentials,
  type OAuthPrompt,
} from "@mariozechner/pi-ai/oauth";
import type { DataStore } from "../stores/types.js";

export type OAuthProviderId = "openai-codex" | "anthropic" | "github-copilot" | "google-gemini-cli" | "google-antigravity";

export interface AuthConfig {
  provider: OAuthProviderId;
  credentials: OAuthCredentials;
  model?: string;
  savedAt: string;
}

const AUTH_STORE_KEY = "auth:config";
const AUTH_REFRESH_FAILED_KEY = "auth:refresh_failed";

/**
 * Create a synthetic AuthConfig for direct API key usage (no OAuth).
 * The credentials.expires is set far in the future so getApiKey() never tries to refresh.
 */
export function createApiKeyConfig(apiKey: string, model?: string): AuthConfig {
  return {
    provider: "anthropic",
    credentials: {
      access: apiKey,
      refresh: "",
      expires: Date.now() + 365 * 24 * 60 * 60 * 1000, // 1 year from now
    } as unknown as OAuthCredentials,
    model: model || "claude-sonnet-4-5",
    savedAt: new Date().toISOString(),
  };
}

/**
 * DataStore-based AuthStore.
 * Works with any DataStore implementation (FsStore, KvStore, etc.).
 */
export class AuthStore {
  private store: DataStore | null;
  /** When set, getApiKey() returns this directly — bypasses OAuth */
  private directApiKey: string | null;

  constructor(store?: DataStore, directApiKey?: string) {
    this.store = store ?? null;
    this.directApiKey = directApiKey ?? null;
  }

  /** Load auth config from the DataStore */
  async load(): Promise<AuthConfig | null> {
    if (!this.store) return this.loadFromFs();
    try {
      const config = await this.store.load<AuthConfig | null>(AUTH_STORE_KEY, null);
      if (!config) return null;
      console.log(`  [auth] loaded OAuth credentials (provider: ${config.provider}, source: store, saved: ${config.savedAt})`);
      return config;
    } catch {
      console.log("  [auth] auth data corrupted, will re-login");
      return null;
    }
  }

  /** Save auth config to the DataStore */
  async save(config: AuthConfig): Promise<void> {
    if (!this.store) return this.saveToFs(config);
    await this.store.save(AUTH_STORE_KEY, config);
    console.log(`  [auth] credentials saved to store`);
  }

  async clear(): Promise<void> {
    if (!this.store) return this.clearFs();
    await this.store.delete(AUTH_STORE_KEY);
    console.log("  [auth] credentials cleared from store");
  }

  hasCredentials(): boolean {
    // For sync check in local dev mode, fall back to fs check
    if (!this.store) return this.hasFsCredentials();
    // For async stores, caller should use load() instead
    return true;
  }

  /**
   * Get a valid API key from OAuth credentials.
   * Uses the provider's getApiKey + auto-refresh if expired.
   * Resilient to permanent refresh failures — sets store flag instead of infinite retry.
   */
  async getApiKey(config: AuthConfig): Promise<string> {
    // Direct API key mode — no OAuth, no refresh needed
    if (this.directApiKey) {
      return this.directApiKey;
    }

    const provider = getOAuthProvider(config.provider);
    if (!provider) {
      throw new Error(`Unknown OAuth provider: ${config.provider}`);
    }

    // Check if refresh has permanently failed
    if (this.store) {
      const failed = await this.store.load<{ error: string; since: string } | null>(AUTH_REFRESH_FAILED_KEY, null);
      if (failed) {
        throw new Error(
          "The AI connection needs re-authorization. " +
          `(Failed since: ${failed.since})`
        );
      }
    }

    // Check if token is expired
    if (Date.now() >= config.credentials.expires) {
      console.log("  [auth] token expired, refreshing...");
      try {
        config.credentials = await provider.refreshToken(config.credentials);
        config.savedAt = new Date().toISOString();
        await this.save(config);
        console.log("  [auth] tokens refreshed and saved");
      } catch (e) {
        const errMsg = e instanceof Error ? e.message : String(e);
        console.error(`  [auth] refresh FAILED permanently: ${errMsg}`);

        // Set failure flag so subsequent calls don't retry
        if (this.store) {
          await this.store.save(AUTH_REFRESH_FAILED_KEY, {
            error: errMsg,
            since: new Date().toISOString(),
          });
        }
        throw new Error(
          "The AI connection has expired and could not be refreshed. Run with --login to re-authenticate."
        );
      }
    }

    return provider.getApiKey(config.credentials);
  }

  /**
   * Check auth health — used by health endpoints and cron.
   * Returns status without triggering refresh.
   */
  async getAuthStatus(config: AuthConfig | null): Promise<{
    status: "ok" | "expiring_soon" | "expired" | "refresh_failed" | "missing";
    expiresInHours?: number;
    error?: string;
  }> {
    if (!config) return { status: "missing" };

    if (this.store) {
      const failed = await this.store.load<{ error: string; since: string } | null>(AUTH_REFRESH_FAILED_KEY, null);
      if (failed) return { status: "refresh_failed", error: failed.error };
    }

    const hoursLeft = (config.credentials.expires - Date.now()) / (1000 * 60 * 60);
    if (hoursLeft <= 0) return { status: "expired", expiresInHours: 0 };
    if (hoursLeft <= 24) return { status: "expiring_soon", expiresInHours: Math.round(hoursLeft) };
    return { status: "ok", expiresInHours: Math.round(hoursLeft) };
  }

  /**
   * Clear the refresh_failed flag (called after re-login).
   */
  async clearRefreshFailure(): Promise<void> {
    if (this.store) {
      await this.store.delete(AUTH_REFRESH_FAILED_KEY);
      console.log("  [auth] refresh failure flag cleared");
    }
  }

  /**
   * Attempt proactive token refresh if expiring within the given hours.
   * Returns true if refresh was performed, false if not needed.
   */
  async proactiveRefresh(config: AuthConfig, withinHours: number = 12): Promise<boolean> {
    const hoursLeft = (config.credentials.expires - Date.now()) / (1000 * 60 * 60);
    if (hoursLeft > withinHours) return false;

    const provider = getOAuthProvider(config.provider);
    if (!provider) return false;

    console.log(`  [auth] proactive refresh — token expires in ${Math.round(hoursLeft)}h`);
    try {
      config.credentials = await provider.refreshToken(config.credentials);
      config.savedAt = new Date().toISOString();
      await this.save(config);
      console.log("  [auth] proactive refresh succeeded");
      return true;
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      console.error(`  [auth] proactive refresh FAILED: ${errMsg}`);
      if (this.store) {
        await this.store.save(AUTH_REFRESH_FAILED_KEY, {
          error: errMsg,
          since: new Date().toISOString(),
        });
      }
      return false;
    }
  }

  /**
   * Interactive OAuth login using pi-ai's unified provider interface.
   * Opens browser for authorization, saves tokens to disk.
   */
  async login(
    providerId: OAuthProviderId,
    onPrompt: (message: string) => Promise<string>
  ): Promise<AuthConfig> {
    const provider = getOAuthProvider(providerId);
    if (!provider) {
      const available = getOAuthProviders().map(p => p.id).join(", ");
      throw new Error(`Unknown OAuth provider: ${providerId}\nAvailable: ${available}`);
    }

    console.log(`\n  [auth] starting OAuth login for ${provider.name}...`);

    const credentials = await provider.login({
      onAuth: (info) => {
        console.log(`\n  Open this URL in your browser to authorize:\n`);
        console.log(`  ${info.url}\n`);
        if (info.instructions) console.log(`  ${info.instructions}\n`);
      },
      onPrompt: async (prompt: OAuthPrompt) => {
        const suffix = prompt.placeholder ? ` (${prompt.placeholder})` : "";
        return onPrompt(`${prompt.message}${suffix}`);
      },
      onProgress: (message: string) => {
        console.log(`  [auth] ${message}`);
      },
    });

    const config: AuthConfig = {
      provider: providerId,
      credentials,
      savedAt: new Date().toISOString(),
    };

    await this.save(config);

    // Clear any previous refresh failure
    await this.clearRefreshFailure();

    return config;
  }

  /** List available OAuth providers */
  static listProviders(): { id: string; name: string }[] {
    return getOAuthProviders().map(p => ({ id: p.id, name: p.name }));
  }

  // ─── File-system fallback (local dev, no DataStore) ───

  private hasFsCredentials(): boolean {
    try {
      const localFile = path.resolve("secrets", "auth.json");
      const homeFile = path.join(os.homedir(), ".pi-agent", "auth.json");
      return fs.existsSync(localFile) || fs.existsSync(homeFile);
    } catch {
      return false;
    }
  }

  private loadFromFs(): AuthConfig | null {
    try {
      const localFile = path.resolve("secrets", "auth.json");
      const homeFile = path.join(os.homedir(), ".pi-agent", "auth.json");

      const authFile = fs.existsSync(localFile) ? localFile : fs.existsSync(homeFile) ? homeFile : null;
      if (!authFile) return null;

      const raw = fs.readFileSync(authFile, "utf-8");
      const config = JSON.parse(raw) as AuthConfig;
      const location = authFile === localFile ? "secrets/" : "~/.pi-agent";
      console.log(`  [auth] loaded OAuth credentials (provider: ${config.provider}, source: ${location}, saved: ${config.savedAt})`);
      return config;
    } catch {
      console.log("  [auth] auth file corrupted, will re-login");
      return null;
    }
  }

  private saveToFs(config: AuthConfig): void {
    try {
      const localFile = path.resolve("secrets", "auth.json");
      const homeFile = path.join(os.homedir(), ".pi-agent", "auth.json");

      // Use local secrets dir if it exists, else home dir
      const targetFile = fs.existsSync(path.dirname(localFile)) ? localFile : homeFile;
      const dir = path.dirname(targetFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      fs.writeFileSync(targetFile, JSON.stringify(config, null, 2), { mode: 0o600 });
      console.log(`  [auth] credentials saved to ${targetFile}`);
    } catch (e) {
      console.error(`  [auth] failed to save credentials: ${(e as Error).message}`);
    }
  }

  private clearFs(): void {
    try {
      const localFile = path.resolve("secrets", "auth.json");
      const homeFile = path.join(os.homedir(), ".pi-agent", "auth.json");

      for (const f of [localFile, homeFile]) {
        if (fs.existsSync(f)) {
          fs.unlinkSync(f);
          console.log(`  [auth] credentials cleared: ${f}`);
        }
      }
    } catch {
      // ignore
    }
  }
}
