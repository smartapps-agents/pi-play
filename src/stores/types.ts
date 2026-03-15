/**
 * DataStore — Abstract storage interface.
 *
 * HARNESS FILE — DO NOT MODIFY for tenant/domain customization.
 *
 * Implementations: FsStore (filesystem), and extensible to KvStore
 * (Cloudflare KV), DoStore (DO SQLite), or any key-value backend.
 *
 * SAFE TO EXTEND:
 *   - Add new DataStore implementations (never modify the interface)
 *   - Add optional methods via a sub-interface
 *
 * DO NOT CHANGE:
 *   - load(), save(), delete() signatures (all stores implement these)
 */

export interface DataStore {
  load<T>(key: string, fallback: T): Promise<T>;
  save(key: string, data: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}
