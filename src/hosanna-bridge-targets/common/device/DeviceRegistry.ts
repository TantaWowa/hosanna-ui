/* eslint-disable @typescript-eslint/no-explicit-any */
import { IDeviceRegistry } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { ISGRORegistry, ISGRORegistrySection } from '@hs-src/hosanna-bridge-core/brs-api';

/**
 * `DeviceRegistry` provides an implementation of the `IDeviceRegistry` interface for managing
 * persistent key-value storage using the Roku registry API. It supports reading, writing,
 * deleting, and enumerating registry sections and keys, with JSON serialization for values.
 */
export class DeviceRegistry implements IDeviceRegistry {
  /**
   * Injected developer utilities for mocking and flag management.
   */
  @inject({ eager: true }) developerUtils!: IDeveloperUtils;

  /**
   * The underlying registry object.
   */
  private registry: ISGRORegistry = CreateObject('roRegistry');

  /**
   * Reads and deserializes a value from the registry.
   * @param sectionName - The section to read from.
   * @param key - The key to read.
   * @returns The deserialized value, or undefined if not found.
   */
  read<T = unknown | undefined>(sectionName: string, key: string): T {
    const mockedResult = this.getMockedResultIfExists(sectionName, key);
    if (typeof mockedResult !== 'undefined') {
      return mockedResult;
    }
    sectionName = sectionName?.toLowerCase();
    key = key?.toLowerCase();
    if (!sectionName || !key) {
      console.warn(`Invalid section or key: ${sectionName}, ${key}`);
      return undefined as T;
    }
    const section = this.getSection(sectionName);

    if (section?.Exists?.(key)) {
      try {
        return JSON.parse(section.Read(key));
      } catch (error) {
        console.error(
          `Failed to parse JSON from registry: ${sectionName}.${key}`,
          error
        );
        return undefined as T;
      }
    } else {
      return undefined as T;
    }
  }

  /**
   * Serializes and writes a value to the registry.
   * @param sectionName - The section to write to.
   * @param key - The key to write.
   * @param value - The value to serialize and store.
   */
  write(sectionName: string, key: string, value: any): void {
    sectionName = sectionName?.toLowerCase();
    key = key?.toLowerCase();
    if (!sectionName || !key) {
      console.warn(`Invalid section or key: ${sectionName}, ${key}`);
      return;
    }
    const section = this.getSection(sectionName);

    if (section) {
      section.Write(key, JSON.stringify(value));
      section.Flush();
    }
  }

  /**
   * Deletes a key from a registry section.
   * @param sectionName - The section containing the key.
   * @param key - The key to delete.
   */
  delete(sectionName: string, key: string): void {
    sectionName = sectionName?.toLowerCase();
    key = key?.toLowerCase();
    if (!sectionName || !key) {
      console.warn(`Invalid section or key: ${sectionName}, ${key}`);
      return;
    }
    const section = this.getSection(sectionName);

    if (section?.Exists?.(key)) {
      section.Delete(key);
    }
  }

  /**
   * Reads all sections and keys from the registry into an object.
   * @returns An object mapping section names to their key-value pairs.
   */
  readAll(): Record<string, JsonData> {
    const data: Record<string, JsonData> = {};
    const sections = this.registry.GetSectionList();

    for (const sectionName of sections) {
      const section = this.getSection(sectionName);
      const keys = section.GetKeyList();
      const sectionData: JsonData = {};

      for (const key of keys) {
        const raw = section.Read(key);
        // Web registry Read() uses `|| ''`; JSON.parse('') throws. Roku may also yield empty strings.
        if (raw === '' || raw == null) {
          sectionData[key] = null;
          continue;
        }
        try {
          sectionData[key] = JSON.parse(raw);
        } catch {
          sectionData[key] = raw as unknown as JsonData;
        }
      }

      data[sectionName] = sectionData;
    }

    return data;
  }

  getKeysInSection(sectionName: string): string[] {
    const section = this.getSection(sectionName);
    return section.GetKeyList();
  }

  getAllKeys(): string[] {
    const keys: string[] = [];
    for (const sectionName of this.registry.GetSectionList()) {
      keys.push(...this.getKeysInSection(sectionName));
    }
    return keys;
  }

  /**
   * Writes all sections and keys from an object to the registry.
   * @param data - The object containing section and key-value data.
   */
  writeAll(data: Record<string, JsonData>): void {
    if (data) {
      for (const sectionName in data) {
        if (Object.keys(data).includes(sectionName)) {
          const sectionData = data[sectionName];
          const section = this.getSection(sectionName.toLowerCase());

          for (const key in sectionData) {
            if (Object.keys(sectionData).includes(key)) {
              section.Write(
                key.toLowerCase(),
                JSON.stringify(sectionData[key])
              );
            }
          }

          section.Flush();
        }
      }

      this.registry.Flush();
    }
  }

  /**
   * Deletes all sections from the registry.
   */
  deleteAll(): void {
    const sections = this.registry.GetSectionList();
    for (const sectionName of sections) {
      this.registry.Delete(sectionName);
    }
    this.registry.Flush();
  }

  /**
   * Helper function to get a registry section object.
   * @param sectionName - The section name.
   * @returns The registry section object.
   */
  private getSection(sectionName: string): ISGRORegistrySection {
    const section = CreateObject<ISGRORegistrySection>(
      'roRegistrySection',
      sectionName
    );
    return section;
  }

  /**
   * Checks for a mocked result using developer utilities.
   * @param sectionName - The section name.
   * @param key - The key name.
   * @returns The mocked result if it exists, otherwise undefined.
   */
  private getMockedResultIfExists(sectionName: string, key: string): any | undefined {
    return this.developerUtils.getFlag(`registry.${sectionName}.${key}`);
  }
}
