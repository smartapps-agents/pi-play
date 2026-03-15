/**
 * FsStore — File-based DataStore for local dev.
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Stores data as JSON files under ~/.pi-agent/data/<key>.json.
 * Used for conversation history, auth tokens, and session state.
 *
 * For production deployments (e.g. Cloudflare Workers), implement
 * DataStore with KV, D1, or DO SQLite instead.
 *
 * SAFE TO EXTEND:
 *   - Change DATA_DIR via constructor parameter
 *
 * DO NOT CHANGE:
 *   - DataStore interface compliance
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { DataStore } from "./types.js";

const DATA_DIR = path.join(os.homedir(), ".pi-agent", "data");

export class FsStore implements DataStore {
  async load<T>(key: string, fallback: T): Promise<T> {
    const file = path.join(DATA_DIR, `${key}.json`);
    try {
      return JSON.parse(fs.readFileSync(file, "utf-8"));
    } catch {
      return fallback;
    }
  }

  async save(key: string, data: unknown): Promise<void> {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(DATA_DIR, `${key}.json`),
      JSON.stringify(data, null, 2)
    );
  }

  async delete(key: string): Promise<void> {
    const file = path.join(DATA_DIR, `${key}.json`);
    try {
      fs.unlinkSync(file);
    } catch {
      // File doesn't exist — that's fine
    }
  }
}
