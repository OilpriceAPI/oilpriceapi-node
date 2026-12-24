/**
 * Bounded in-memory LRU cache for HTTP ETag / If-None-Match (304 Not Modified)
 * conditional GET requests.
 *
 * Keeps memory bounded (default 256 entries) while letting polling clients send
 * `If-None-Match` automatically and reuse the last full response bytes on HTTP 304.
 */

export const DEFAULT_ETAG_CACHE_MAX_ENTRIES = 256;

export interface EtagCacheEntry {
  etag: string;
  rawBody: Buffer;
  text: string;
  headers: Record<string, string>;
  status: number;
}

export class EtagCache {
  private readonly maxEntries: number;
  private readonly entries = new Map<string, EtagCacheEntry>();

  constructor(maxEntries = DEFAULT_ETAG_CACHE_MAX_ENTRIES) {
    this.maxEntries = Number.isFinite(maxEntries) ? Math.max(0, Math.floor(maxEntries)) : 0;
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): EtagCacheEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    // Refresh recency for LRU ordering.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set(key: string, entry: EtagCacheEntry): void {
    if (this.maxEntries <= 0) return;
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, entry);
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }
}
