import { describe, expect, it } from 'vitest';
import {
  compareProtocolCommands,
  parseEnumValuesFromSource,
} from '../../scripts/check-protocol-drift.mjs';

describe('protocol drift check helpers', () => {
  it('parses string-valued enum members from TypeScript source', () => {
    const values = parseEnumValuesFromSource(`
      export enum RemoteDebugCommand {
        GetHsViews = 'GetHsViews',
        GetAppStructure = "GetAppStructure",
        // ignored = 'Ignored'
        GetGameDebugState = 'GetGameDebugState',
      }
    `);

    expect(values).toEqual(['GetHsViews', 'GetAppStructure', 'GetGameDebugState']);
  });

  it('requires extension commands to cover the upstream union while allowing extension-only relay commands', () => {
    const result = compareProtocolCommands({
      extension: ['GetHsViews', 'GetAppStructure', 'NotifyBatchReady'],
      upstreamGroups: {
        framework: ['GetHsViews', 'GetAppStructure'],
        tools: ['GetHsViews'],
      },
      allowedExtensionOnly: ['NotifyBatchReady'],
    });

    expect(result.ok).toBe(true);
    expect(result.missingFromExtension).toEqual([]);
    expect(result.unexpectedExtensionOnly).toEqual([]);
  });

  it('reports missing upstream commands and unexpected local commands', () => {
    const result = compareProtocolCommands({
      extension: ['GetHsViews', 'LocalOnly'],
      upstreamGroups: {
        framework: ['GetHsViews', 'GetFocusGraph'],
        tools: ['GetGameDebugState'],
      },
      allowedExtensionOnly: [],
    });

    expect(result.ok).toBe(false);
    expect(result.missingFromExtension).toEqual(['GetFocusGraph', 'GetGameDebugState']);
    expect(result.unexpectedExtensionOnly).toEqual(['LocalOnly']);
  });
});
