import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectDirectory = resolve(scriptDirectory, '..');
const riveRuntimeDirectory = resolve(
  process.argv[2] || process.env.RIVE_RUNTIME_DIRECTORY || '../rive-runtime'
);
const definitionsDirectory = join(riveRuntimeDirectory, 'dev/defs');
const outputPath = join(
  projectDirectory,
  'src/hosanna-ui/lib/rive/RiveCoreSchema.generated.ts'
);

if (!existsSync(definitionsDirectory)) {
  throw new Error(
    `Rive core definitions not found at ${definitionsDirectory}. ` +
      'Pass the rive-runtime checkout path as the first argument.'
  );
}

const definitionFiles = [];
walk(definitionsDirectory, definitionFiles);

const definitions = new Map();
for (const filePath of definitionFiles) {
  const fileName = toPosix(relative(definitionsDirectory, filePath));
  definitions.set(fileName, {
    ...JSON.parse(readFileSync(filePath, 'utf8')),
    fileName,
  });
}

const objectDefinitions = new Map();
const propertyDefinitions = new Map();

for (const definition of definitions.values()) {
  collectProperties(definition);
  if (
    definition.key?.int !== undefined &&
    definition.abstract !== true &&
    definition.runtime !== false
  ) {
    objectDefinitions.set(definition.key.int, {
      name: definition.name,
      bases: collectBaseNames(definition),
    });
  }
}

const sourceRevision = getRevision();
const output = `/* eslint-disable */
/**
 * Generated from the official Rive runtime core definitions.
 *
 * Source: https://github.com/rive-app/rive-runtime
 * Revision: ${sourceRevision}
 * License: MIT, Copyright (c) 2020 Rive
 *
 * Regenerate with:
 *   node scripts/generate-rive-core-schema.mjs /path/to/rive-runtime
 */

export type RiveCoreFieldKind = 'uint' | 'string' | 'float' | 'color' | 'bytes';

export interface RiveCorePropertyDefinition {
  name: string;
  kind: RiveCoreFieldKind;
}

export interface RiveCoreObjectDefinition {
  name: string;
  bases: string[];
}

export const RIVE_CORE_OBJECTS: Record<number, RiveCoreObjectDefinition> = ${serializeMap(
  objectDefinitions
)};

export const RIVE_CORE_PROPERTIES: Record<number, RiveCorePropertyDefinition> = ${serializeMap(
  propertyDefinitions
)};
`;

writeFileSync(outputPath, output);
console.info(
  `Generated ${outputPath} from ${objectDefinitions.size} object types and ` +
    `${propertyDefinitions.size} property keys (${sourceRevision})`
);

function walk(directory, files) {
  for (const entry of readdirSync(directory)) {
    const entryPath = join(directory, entry);
    if (statSync(entryPath).isDirectory()) {
      walk(entryPath, files);
    } else if (entry.endsWith('.json')) {
      files.push(entryPath);
    }
  }
}

function collectBaseNames(definition) {
  const bases = [];
  let current = definition;
  const visited = new Set();
  while (current.extends && !visited.has(current.fileName)) {
    visited.add(current.fileName);
    const parent = resolveDefinition(current.fileName, current.extends);
    if (!parent) {
      throw new Error(
        `Unable to resolve ${current.extends} inherited by ${current.fileName}`
      );
    }
    bases.push(parent.name);
    current = parent;
  }
  return bases;
}

function collectProperties(definition, visited = new Set()) {
  if (visited.has(definition.fileName)) return;
  visited.add(definition.fileName);

  if (definition.extends) {
    const parent = resolveDefinition(definition.fileName, definition.extends);
    if (!parent) {
      throw new Error(
        `Unable to resolve ${definition.extends} inherited by ${definition.fileName}`
      );
    }
    collectProperties(parent, visited);
  }

  for (const [name, property] of Object.entries(definition.properties || {})) {
    if (property.runtime === false || property.key?.int === undefined) continue;
    const kind = fieldKind(property);
    if (!kind) continue;
    const keys = [property.key, ...(property.key.alternates || [])];
    for (const key of keys) {
      propertyDefinitions.set(key.int, { name, kind });
    }
  }
}

function resolveDefinition(sourceFile, inheritedFile) {
  return (
    definitions.get(inheritedFile) ||
    definitions.get(
      toPosix(normalize(join(dirname(sourceFile), inheritedFile)))
    )
  );
}

function fieldKind(property) {
  const type = String(property.typeRuntime || property.type || '').toLowerCase();
  if (type === 'uint' || type === 'uint64' || type === 'bool' || type === 'id') {
    return 'uint';
  }
  if (type === 'string') return 'string';
  if (type === 'double') return 'float';
  if (type === 'color') return 'color';
  if (type === 'bytes') return 'bytes';
  return undefined;
}

function serializeMap(map) {
  const object = {};
  for (const key of [...map.keys()].sort((left, right) => left - right)) {
    object[key] = map.get(key);
  }
  return JSON.stringify(object, null, 2);
}

function getRevision() {
  const headPath = join(riveRuntimeDirectory, '.git/HEAD');
  if (!existsSync(headPath)) return 'unknown';
  const head = readFileSync(headPath, 'utf8').trim();
  if (!head.startsWith('ref: ')) return head;
  const refPath = join(riveRuntimeDirectory, '.git', head.substring(5));
  return existsSync(refPath) ? readFileSync(refPath, 'utf8').trim() : head.substring(5);
}

function toPosix(pathValue) {
  return sep === '/' ? pathValue : pathValue.split(sep).join('/');
}
