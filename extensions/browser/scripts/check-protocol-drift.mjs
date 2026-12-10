#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DEFAULT_SOURCES = {
  extension: path.resolve(REPO_ROOT, 'src/types/index.ts'),
  framework: path.resolve(REPO_ROOT, '../../src/hosanna-ui/lib/debugger/remote-debug-types.ts'),
  tools: path.resolve(REPO_ROOT, '../../packages/tools/src/support-tools/mcp-server/types.ts'),
};

const ALLOWED_EXTENSION_ONLY = [
  'ServerError',
  'Status',
  'GetDeviceInfo',
  'GetNativeViewHierarchy',
  'SetDebuggerHiddenSubtrees',
  'GetStyles',
  'GetFileSystemTree',
  'GetFileSystemEntry',
  'ReadFileSystemFile',
  'RenameFileSystemEntry',
  'DeleteFileSystemEntry',
  'SetLifecycleTracing',
  'VerifyOnScreen',
  'NotifyBatchReady',
  'GetCVBatch',
  'SetCVRecordingStream',
  'NotifyRecordingStopped',
];

function uniqueSorted(values) {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}

export function parseEnumValuesFromSource(source) {
  const enumMatch = source.match(/export\s+enum\s+\w+\s*\{([\s\S]*?)^\s*\}/m);
  if (!enumMatch) {
    return [];
  }

  const withoutBlockComments = enumMatch[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const withoutLineComments = withoutBlockComments
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/g, ''))
    .join('\n');
  const values = [];
  const valuePattern = /=\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = valuePattern.exec(withoutLineComments)) !== null) {
    values.push(match[1]);
  }
  return values;
}

export function compareProtocolCommands({ extension, upstreamGroups, allowedExtensionOnly }) {
  const upstreamUnion = uniqueSorted(Object.values(upstreamGroups).flat());
  const extensionSet = new Set(extension);
  const upstreamSet = new Set(upstreamUnion);
  const allowedSet = new Set(allowedExtensionOnly);

  const missingFromExtension = upstreamUnion.filter((command) => !extensionSet.has(command));
  const unexpectedExtensionOnly = uniqueSorted(
    extension.filter((command) => !upstreamSet.has(command) && !allowedSet.has(command))
  );

  return {
    ok: missingFromExtension.length === 0 && unexpectedExtensionOnly.length === 0,
    missingFromExtension,
    unexpectedExtensionOnly,
    upstreamUnion,
  };
}

function readEnumValues(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Protocol source not found: ${filePath}`);
  }
  return parseEnumValuesFromSource(fs.readFileSync(filePath, 'utf8'));
}

function formatList(values) {
  return values.length === 0 ? '  none' : values.map((value) => `  - ${value}`).join('\n');
}

export function runProtocolDriftCheck(sources = DEFAULT_SOURCES) {
  const extension = readEnumValues(sources.extension);
  const framework = readEnumValues(sources.framework);
  const tools = readEnumValues(sources.tools);

  return compareProtocolCommands({
    extension,
    upstreamGroups: { framework, tools },
    allowedExtensionOnly: ALLOWED_EXTENSION_ONLY,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = runProtocolDriftCheck();
    if (!result.ok) {
      console.error('Protocol drift detected.');
      console.error('\nCommands present upstream but missing from extension:');
      console.error(formatList(result.missingFromExtension));
      console.error('\nExtension-only commands not in allowlist:');
      console.error(formatList(result.unexpectedExtensionOnly));
      process.exit(1);
    }
    console.log(`Protocol commands are in sync (${result.upstreamUnion.length} upstream commands covered).`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
