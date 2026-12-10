import type { ISGRORegistrySection } from '@hs-src/hosanna-bridge-core/brs-api';
import { HS2D_DEFAULT_SETTINGS, hs2dNormalizeSettings, type Hs2dSettingsData } from './Hs2dSettingsTypes';

const HS2D_SETTINGS_SECTION = 'hsGameSettings';

export class Hs2dSettingsStore {
  load(): Hs2dSettingsData {
    const values: Record<string, unknown> = { ...HS2D_DEFAULT_SETTINGS };
    const section = this.getSection();
    const keys = section.GetKeyList();
    for (const key of keys) {
      values[key] = this.readKey(section, key);
    }
    return hs2dNormalizeSettings(values);
  }

  save(settings: Hs2dSettingsData): void {
    const section = this.getSection();
    const keys = Object.keys(settings);
    for (const key of keys) {
      section.Write(key, JSON.stringify(settings[key]));
    }
    section.Flush();
  }

  saveKey(key: string, value: unknown): void {
    const section = this.getSection();
    section.Write(key, JSON.stringify(value));
    section.Flush();
  }

  loadKey(key: string): unknown {
    return this.readKey(this.getSection(), key);
  }

  private readKey(section: ISGRORegistrySection, key: string): unknown {
    if (!section.Exists(key)) {
      return undefined;
    }
    const value = section.Read(key);
    if (value === '') {
      return undefined;
    }
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  private getSection(): ISGRORegistrySection {
    return CreateObject<ISGRORegistrySection>('roRegistrySection', HS2D_SETTINGS_SECTION);
  }
}
