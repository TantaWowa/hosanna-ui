import type { IWebPersistentStore } from './WebPersistentStore';

// One store per preview launch. Never inspect the browser's localStorage,
// even to discover section names. A section and key can both contain dots.
export class WebSessionStore implements IWebPersistentStore {
  private readonly sections = new Map<string, Map<string, string>>();
  private readonly encoder = new TextEncoder();
  private used = 0;

  clear(): void {
    this.sections.clear();
    this.used = 0;
  }

  read(section: string, key: string): string | null {
    return this.sections.get(section)?.get(key) ?? null;
  }

  readMulti(section: string, keys: string[]): Record<string, string> {
    const result = Object.create(null);
    for (const key of keys) {
      const value = this.read(section, key);
      if (value !== null) result[key] = value;
    }
    return result;
  }

  write(section: string, key: string, value: string): boolean {
    return this.writeMulti(section, { [key]: value });
  }

  writeMulti(section: string, values: Record<string, string>): boolean {
    const entries = this.sections.get(section) ?? new Map<string, string>();
    let needed = entries.size ? 0 : this.bytes(section);
    const changes = Object.entries(values);
    for (const [key, value] of changes) {
      if (typeof value !== 'string') return false;
      const previous = entries.get(key);
      needed += this.bytes(value) + (previous === undefined ? this.bytes(key) : -this.bytes(previous));
    }
    if (needed > this.getSpaceAvailable()) return false;
    for (const [key, value] of changes) entries.set(key, value);
    if (entries.size) {
      this.sections.set(section, entries);
      this.used += needed;
    }
    return true;
  }

  delete(section: string, key?: string): boolean {
    const entries = this.sections.get(section);
    if (!entries) return false;
    if (key === undefined) {
      for (const [name, value] of entries) this.used -= this.bytes(name) + this.bytes(value);
    } else {
      const value = entries.get(key);
      if (value === undefined) return false;
      this.used -= this.bytes(key) + this.bytes(value);
      entries.delete(key);
      if (entries.size) return true;
    }
    this.used -= this.bytes(section);
    return this.sections.delete(section);
  }

  getSectionList(): string[] {
    return Array.from(this.sections.keys());
  }

  getKeyList(section: string): string[] {
    return Array.from(this.sections.get(section)?.keys() ?? []);
  }

  // Estimate the 32 KiB budget from UTF-8 names and values. No hardware
  // registry is sampled, and the device's storage overhead can differ.
  getSpaceAvailable(): number {
    return 32 * 1024 - this.used;
  }

  private bytes(value: string): number {
    return this.encoder.encode(value).length;
  }

  flush(): void {
    // Writes are already visible to every handle in this launch.
  }
}
