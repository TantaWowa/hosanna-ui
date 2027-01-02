export interface IWebPersistentStore {
  clear(): void;
  read(section: string, key: string): string | null;
  readMulti(section: string, keys: string[]): { [key: string]: string };
  write(section: string, key: string, value: string): boolean | void;
  writeMulti(section: string, values: { [key: string]: string }): boolean | void;
  delete(section: string, key?: string): boolean;
  getSectionList(): string[];
  getSpaceAvailable?(): number;
  getKeyList(section: string): string[];
  flush(): void;
}

export class WebPersistentStore implements IWebPersistentStore {
  private localStorage: Storage;

  constructor(localStorage: Storage = window.localStorage) {
    this.localStorage = localStorage;
  }

  clear(): void {
    this.localStorage.clear();
  }

  private getStorageKey(section: string, key: string): string {
    return `${section}.${key}`;
  }

  read(section: string, key: string): string | null {
    const storageKey = this.getStorageKey(section, key);
    return this.localStorage.getItem(storageKey);
  }

  readMulti(section: string, keys: string[]): { [key: string]: string } {
    const result: { [key: string]: string } = {};
    keys.forEach((key) => {
      const value = this.read(section, key);
      if (value !== null) {
        result[key] = value;
      }
    });
    return result;
  }

  write(section: string, key: string, value: string): void {
    const storageKey = this.getStorageKey(section, key);
    this.localStorage.setItem(storageKey, value);
  }

  writeMulti(section: string, values: { [key: string]: string }): void {
    for (const key in values) {
      this.write(section, key, values[key]);
    }
  }

  delete(section: string, key?: string): boolean {
    if (key === undefined || key === '') {
      // Delete all keys in the section
      const keysToDelete: string[] = [];
      Object.keys(this.localStorage).forEach((storageKey) => {
        if (storageKey.startsWith(`${section}.`)) {
          keysToDelete.push(storageKey);
        }
      });
      keysToDelete.forEach((storageKey) => {
        this.localStorage.removeItem(storageKey);
      });
      return keysToDelete.length > 0;
    }

    const storageKey = this.getStorageKey(section, key);
    this.localStorage.removeItem(storageKey);
    return true;
  }

  getSectionList(): string[] {
    const sections = new Set<string>();
    Object.keys(this.localStorage).forEach((key) => {
      const section = key.split('.')[0];
      sections.add(section);
    });
    return Array.from(sections);
  }

  getKeyList(section: string): string[] {
    const keys: string[] = [];
    Object.keys(this.localStorage).forEach((key) => {
      if (key.startsWith(`${section}.`)) {
        keys.push(key.split('.')[1]);
      }
    });
    return keys;
  }

  flush(): void {
    // No action needed; localStorage is persistent.
  }
}