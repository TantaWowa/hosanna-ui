import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import diagramManifest from '../diagrams/manifest.mjs';
import {constraintGeometry, renderDiagram} from '../diagrams/renderers.mjs';
import {diagramThemes} from '../diagrams/theme.mjs';
import {scanDiagramReferences} from './diagram-references.mjs';
import {parsePinnedSourceReference, PinnedSourceVerificationError, readPinnedSources, resolvePinnedCheckout} from './diagram-source-revisions.mjs';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const frameworkRoot = path.resolve(projectRoot, process.env.HOSANNA_UI_SOURCE_ROOT ?? '..');
const adjacentSourceRoot = process.env.DIAGRAM_SOURCE_ROOT
  ? path.resolve(projectRoot, process.env.DIAGRAM_SOURCE_ROOT)
  : path.resolve(frameworkRoot, '..');
const staticImageRoot = path.join(projectRoot, 'static', 'img');
const publishedRoot = path.join(staticImageRoot, 'diagrams');
const checkMode = process.argv.includes('--check');
const validateReferences = checkMode || process.argv.includes('--validate-references');
const requireSources = process.argv.includes('--require-sources');

const problems = [];
const warnings = [];
const unavailableAdjacentCheckouts = new Set();
const supportedRenderers = new Set([
  'flow',
  'lanes',
  'sequence',
  'hierarchy',
  'matrix',
  'constraint',
]);

class DiagramValidationError extends Error {}

try {
  await main();
} catch (error) {
  if (error instanceof DiagramValidationError) {
    process.exitCode = 1;
  } else {
    throw error;
  }
}

async function main() {
  validateThemeContrast();
  await validateManifest();
  if (problems.length > 0) {
    fail();
  }

  await mkdir(staticImageRoot, {recursive: true});
  const temporaryRoot = await mkdtemp(path.join(staticImageRoot, '.diagrams-generate-'));

  try {
    await renderAll(temporaryRoot);
    await validateGeneratedTree(temporaryRoot);
    if (validateReferences) {
      await validateDocumentationReferences();
    }
    if (problems.length > 0) {
      fail();
    }

    if (checkMode) {
      await compareTrees(temporaryRoot, publishedRoot);
      if (problems.length > 0) {
        fail();
      }
      console.log(
        `Diagram check passed for ${diagramManifest.length} manifest entries and ${diagramManifest.length * 3} generated SVG files.`,
      );
    } else {
      await replacePublishedTree(temporaryRoot);
      console.log(
        `Generated ${diagramManifest.length} diagrams (${diagramManifest.length * 3} light, dark, and fallback SVG files).`,
      );
    }

    if (warnings.length > 0) {
      console.warn(`Diagram warnings (${warnings.length}):`);
      for (const warning of warnings) {
        console.warn(`- ${warning}`);
      }
    }
  } finally {
    await rm(temporaryRoot, {recursive: true, force: true});
  }
}

async function validateManifest() {
  const ids = new Map();
  const outputs = new Map();
  const requiredTextFields = [
    'id',
    'output',
    'title',
    'description',
    'renderer',
    'reviewedBy',
    'lastVerified',
    'sourceVersion',
  ];

  if (diagramManifest.length === 0) {
    problems.push('diagram manifest is empty');
    return;
  }

  for (const spec of diagramManifest) {
    for (const field of requiredTextFields) {
      if (typeof spec[field] !== 'string' || spec[field].trim().length === 0) {
        problems.push(`${spec.id ?? '<unknown>'}: missing manifest field "${field}"`);
      }
    }
    if (!Array.isArray(spec.docs) || spec.docs.length === 0) {
      problems.push(`${spec.id}: docs must contain at least one embedding document`);
    }
    if (!Array.isArray(spec.sources) || spec.sources.length === 0) {
      problems.push(`${spec.id}: sources must contain at least one verification source`);
    }
    if (!supportedRenderers.has(spec.renderer)) {
      problems.push(`${spec.id}: unsupported renderer "${spec.renderer}"`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spec.lastVerified ?? '')) {
      problems.push(`${spec.id}: lastVerified must use YYYY-MM-DD`);
    }
    if (
      path.isAbsolute(spec.output ?? '') ||
      (spec.output ?? '').split(/[\\/]/).includes('..') ||
      !/^[a-z0-9][a-z0-9/-]*$/.test(spec.output ?? '')
    ) {
      problems.push(`${spec.id}: output must be a safe lowercase path without an extension`);
    }
    if (ids.has(spec.id)) {
      problems.push(`${spec.id}: duplicate diagram id (also used by ${ids.get(spec.id)})`);
    } else {
      ids.set(spec.id, spec.output);
    }
    if (outputs.has(spec.output)) {
      problems.push(
        `${spec.id}: duplicate output "${spec.output}" (also used by ${outputs.get(spec.output)})`,
      );
    } else {
      outputs.set(spec.output, spec.id);
    }

    for (const relativePath of [...(spec.docs ?? []), ...(spec.sources ?? [])]) {
      const checkoutPath = adjacentCheckoutPath(relativePath);
      if (checkoutPath && typeof spec.sourceVersion === 'string') {
        try {
          await access(resolveAdjacentCheckout(checkoutPath));
        } catch {
          unavailableAdjacentCheckouts.add(checkoutPath);
        }
        continue;
      }
      const resolved = resolveVerificationPath(relativePath);
      try {
        await access(resolved);
      } catch {
        if (checkoutPath) {
          try {
            await access(resolveAdjacentCheckout(checkoutPath));
            problems.push(`${spec.id}: verification path does not exist: ${relativePath}`);
          } catch {
            unavailableAdjacentCheckouts.add(checkoutPath);
          }
        } else {
          problems.push(`${spec.id}: verification path does not exist: ${relativePath}`);
        }
      }
    }
    await validateSourceRevisions(spec);
    validateRendererStructure(spec);
  }
  for (const checkout of unavailableAdjacentCheckouts) {
    const message = `adjacent verification checkout is unavailable: ${checkout}`;
    if (requireSources) {
      problems.push(message);
    } else {
      warnings.push(message);
    }
  }
}

function validateThemeContrast() {
  const textSurfaceKeys = [
    'background',
    'surface',
    'surfaceRaised',
    'primarySoft',
    'secondarySoft',
    'infoSoft',
    'successSoft',
    'warningSoft',
    'dangerSoft',
  ];
  const semanticRoles = ['primary', 'secondary', 'info', 'success', 'warning', 'danger'];

  for (const [themeName, theme] of Object.entries(diagramThemes)) {
    for (const textKey of ['text', 'muted', 'quiet']) {
      for (const surfaceKey of textSurfaceKeys) {
        assertContrast({
          themeName,
          foregroundName: textKey,
          foreground: theme[textKey],
          backgroundName: surfaceKey,
          background: theme[surfaceKey],
          minimum: 4.5,
        });
      }
    }

    for (const surfaceKey of ['background', 'surface', 'surfaceRaised']) {
      assertContrast({
        themeName,
        foregroundName: 'lineStrong',
        foreground: theme.lineStrong,
        backgroundName: surfaceKey,
        background: theme[surfaceKey],
        minimum: 3,
      });
    }

    for (const role of semanticRoles) {
      for (const surfaceKey of ['background', `${role}Soft`]) {
        assertContrast({
          themeName,
          foregroundName: role,
          foreground: theme[role],
          backgroundName: surfaceKey,
          background: theme[surfaceKey],
          minimum: 4.5,
        });
      }
    }
  }
}

function assertContrast({
  themeName,
  foregroundName,
  foreground,
  backgroundName,
  background,
  minimum,
}) {
  const ratio = contrastRatio(foreground, background);
  if (ratio < minimum) {
    problems.push(
      `${themeName} theme: ${foregroundName} on ${backgroundName} has ${ratio.toFixed(2)}:1 contrast; requires ${minimum}:1`,
    );
  }
}

function contrastRatio(first, second) {
  const luminances = [relativeLuminance(first), relativeLuminance(second)].sort(
    (left, right) => right - left,
  );
  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

function relativeLuminance(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? '')) {
    problems.push(`diagram theme contains an invalid color token: ${hex}`);
    return 0;
  }
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    .map((value) => Number.parseInt(value, 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

async function validateSourceRevisions(spec) {
  if (typeof spec.sourceVersion !== 'string') {
    return;
  }
  const pins = new Map();
  for (const entry of spec.sourceVersion.split(';')) {
    const trimmed = entry.trim();
    const match = trimmed.match(/^([a-z0-9][a-z0-9./-]*)@([0-9a-f]{7,40})$/i);
    if (!match) {
      problems.push(`${spec.id}: invalid sourceVersion entry "${trimmed}"`);
      continue;
    }
    const [, repository, revision] = match;
    if (pins.has(repository)) {
      problems.push(`${spec.id}: duplicate sourceVersion repository "${repository}"`);
    }
    pins.set(repository, revision.toLowerCase());
  }

  const requiredRepositories = new Set(
    (spec.sources ?? [])
      .map(adjacentCheckoutPath)
      .filter(Boolean)
      .map((checkoutPath) => checkoutPath.slice(3)),
  );

  for (const repository of requiredRepositories) {
    const expectedRevision = pins.get(repository);
    if (!expectedRevision) {
      problems.push(`${spec.id}: sourceVersion does not pin ${repository}`);
      continue;
    }

    const checkoutPath = `../${repository}`;
    const absoluteCheckoutPath = resolveAdjacentCheckout(checkoutPath);
    try {
      await access(absoluteCheckoutPath);
    } catch {
      unavailableAdjacentCheckouts.add(checkoutPath);
      continue;
    }

    const sourcePaths = (spec.sources ?? [])
      .filter((relativePath) => adjacentCheckoutPath(relativePath) === checkoutPath)
      .map((relativePath) => parsePinnedSourceReference(relativePath).sourcePath);
    try {
      await readPinnedSources({
        checkoutPath: absoluteCheckoutPath,
        revision: expectedRevision,
        sourcePaths,
      });
    } catch (error) {
      if (error instanceof PinnedSourceVerificationError && error.kind === 'source') {
        problems.push(
          `${spec.id}: cannot read ${parsePinnedSourceReference(checkoutPath).checkout}/${error.details.sourcePath} at ${expectedRevision}`,
        );
      } else {
        problems.push(
          `${spec.id}: ${repository} revision ${expectedRevision} is unavailable in ${checkoutPath}`,
        );
      }
    }
  }
}

function adjacentCheckoutPath(relativePath) {
  const reference = parsePinnedSourceReference(relativePath);
  return reference ? `../${reference.sourceId}` : undefined;
}

function resolveVerificationPath(relativePath) {
  const checkoutPath = adjacentCheckoutPath(relativePath);
  if (!checkoutPath) {
    return path.resolve(projectRoot, relativePath);
  }
  return path.resolve(resolveAdjacentCheckout(checkoutPath), parsePinnedSourceReference(relativePath).sourcePath);
}

function resolveAdjacentCheckout(checkoutPath) {
  return resolvePinnedCheckout({frameworkRoot, adjacentRoot: adjacentSourceRoot}, checkoutPath.slice(3));
}

function validateRendererStructure(spec) {
  if (spec.renderer === 'flow' && (!Array.isArray(spec.stages) || spec.stages.length === 0)) {
    problems.push(`${spec.id}: flow renderer requires at least one stage`);
  }

  if (spec.renderer === 'lanes') {
    if (!Array.isArray(spec.lanes) || spec.lanes.length === 0) {
      problems.push(`${spec.id}: lanes renderer requires at least one lane`);
      return;
    }
    const laneIds = new Set();
    for (const lane of spec.lanes) {
      if (!lane.id || laneIds.has(lane.id)) {
        problems.push(`${spec.id}: lane ids must be present and unique`);
      }
      laneIds.add(lane.id);
    }
    for (const bridge of spec.bridges ?? []) {
      if (!laneIds.has(bridge.fromLane) || !laneIds.has(bridge.toLane)) {
        problems.push(
          `${spec.id}: bridge references an unknown lane (${bridge.fromLane} → ${bridge.toLane})`,
        );
      }
    }
  }

  if (spec.renderer === 'sequence') {
    if (!Array.isArray(spec.participants) || spec.participants.length === 0) {
      problems.push(`${spec.id}: sequence renderer requires participants`);
      return;
    }
    if (!Array.isArray(spec.messages) || spec.messages.length === 0) {
      problems.push(`${spec.id}: sequence renderer requires messages`);
    }
    const participantIds = new Set();
    for (const participant of spec.participants) {
      if (!participant.id || participantIds.has(participant.id)) {
        problems.push(`${spec.id}: participant ids must be present and unique`);
      }
      participantIds.add(participant.id);
    }
    for (const message of spec.messages ?? []) {
      if (typeof message.label !== 'string' || message.label.trim().length === 0) {
        problems.push(`${spec.id}: every sequence message requires a label`);
      }
      if (!participantIds.has(message.from) || !participantIds.has(message.to)) {
        problems.push(
          `${spec.id}: message references an unknown participant (${message.from} → ${message.to})`,
        );
      }
      if (
        message.kind !== undefined &&
        !['sync', 'async', 'return'].includes(message.kind)
      ) {
        problems.push(
          `${spec.id}: sequence message kind must be "sync", "async", or "return"`,
        );
      }
    }
  }

  if (spec.renderer === 'hierarchy') {
    if (!Array.isArray(spec.levels) || spec.levels.length === 0) {
      problems.push(`${spec.id}: hierarchy renderer requires levels`);
      return;
    }
    const levelById = new Map();
    spec.levels.forEach((level, levelIndex) => {
      for (const item of level.items ?? []) {
        if (!item.id || levelById.has(item.id)) {
          problems.push(`${spec.id}: hierarchy item ids must be present and unique`);
        }
        levelById.set(item.id, levelIndex);
      }
    });
    spec.levels.forEach((level, childLevel) => {
      for (const item of level.items ?? []) {
        const parents = Array.isArray(item.parent)
          ? item.parent
          : item.parent
            ? [item.parent]
            : [];
        for (const parent of parents) {
          const parentLevel = levelById.get(parent);
          if (parentLevel === undefined) {
            problems.push(`${spec.id}: hierarchy item "${item.id}" has unknown parent "${parent}"`);
          } else if (parentLevel >= childLevel) {
            problems.push(
              `${spec.id}: hierarchy parent "${parent}" must be above child "${item.id}"`,
            );
          }
        }
      }
    });
  }

  if (spec.renderer === 'matrix') {
    if (!Array.isArray(spec.columns) || spec.columns.length === 0) {
      problems.push(`${spec.id}: matrix renderer requires columns`);
      return;
    }
    for (const row of spec.rows ?? []) {
      if (!Array.isArray(row.cells) || row.cells.length !== spec.columns.length) {
        problems.push(
          `${spec.id}: matrix row "${row.title}" must have ${spec.columns.length} cells`,
        );
      }
    }
  }

  if (spec.renderer === 'constraint') {
    const operations = new Set([
      'pin',
      'fill-x',
      'fill-y',
      'inset',
      'match-size',
      'match-frame',
      'aspect-ratio',
    ]);
    if (!operations.has(spec.operation)) {
      problems.push(`${spec.id}: constraint renderer has unknown operation "${spec.operation}"`);
    } else {
      validateConstraintGeometry(spec);
    }
  }
}

function validateConstraintGeometry(spec) {
  const panel = {x: 48, y: 112, width: 536, height: 340};
  const compact = constraintGeometry(spec.operation, panel);
  const expanded = constraintGeometry(spec.operation, panel, {expanded: true});
  const assertions = [];
  const expectEqual = (label, first, second) => {
    if (!approximatelyEqual(first, second)) {
      assertions.push(`${label} changed from ${first.toFixed(2)} to ${second.toFixed(2)}`);
    }
  };

  if (
    expanded.target.width <= compact.target.width ||
    expanded.target.height <= compact.target.height
  ) {
    assertions.push('expanded target must be larger on both axes');
  }

  if (spec.operation === 'pin') {
    for (const field of ['x', 'y', 'width', 'height']) {
      expectEqual(`pin result ${field}`, compact.result[field], expanded.result[field]);
    }
  } else if (spec.operation === 'fill-x') {
    expectEqual('FillX result y', compact.result.y, expanded.result.y);
    expectEqual('FillX result height', compact.result.height, expanded.result.height);
    expectEqual(
      'FillX left inset',
      compact.result.x - compact.target.x,
      expanded.result.x - expanded.target.x,
    );
    expectEqual(
      'FillX right inset',
      compact.target.x + compact.target.width - compact.result.x - compact.result.width,
      expanded.target.x + expanded.target.width - expanded.result.x - expanded.result.width,
    );
  } else if (spec.operation === 'fill-y') {
    expectEqual('FillY result x', compact.result.x, expanded.result.x);
    expectEqual('FillY result width', compact.result.width, expanded.result.width);
    expectEqual(
      'FillY top inset',
      compact.result.y - compact.target.y,
      expanded.result.y - expanded.target.y,
    );
    expectEqual(
      'FillY bottom inset',
      compact.target.y + compact.target.height - compact.result.y - compact.result.height,
      expanded.target.y + expanded.target.height - expanded.result.y - expanded.result.height,
    );
  } else if (spec.operation === 'inset') {
    const margins = (geometry) => [
      geometry.result.x - geometry.target.x,
      geometry.result.y - geometry.target.y,
      geometry.target.x + geometry.target.width - geometry.result.x - geometry.result.width,
      geometry.target.y + geometry.target.height - geometry.result.y - geometry.result.height,
    ];
    margins(compact).forEach((margin, index) => {
      expectEqual(`Inset margin ${index + 1}`, margin, margins(expanded)[index]);
    });
  } else if (spec.operation === 'match-size') {
    for (const field of ['width', 'height']) {
      expectEqual(
        `MatchSize compact result ${field}`,
        compact.result[field],
        compact.source[field],
      );
      expectEqual(
        `MatchSize expanded result ${field}`,
        expanded.result[field],
        expanded.source[field],
      );
      expectEqual(
        `MatchSize source ${field}`,
        compact.source[field],
        expanded.source[field],
      );
    }
  } else if (spec.operation === 'match-frame') {
    for (const field of ['x', 'y', 'width', 'height']) {
      expectEqual(
        `MatchFrame compact result ${field}`,
        compact.result[field],
        compact.source[field],
      );
      expectEqual(
        `MatchFrame expanded result ${field}`,
        expanded.result[field],
        expanded.source[field],
      );
      expectEqual(
        `MatchFrame source ${field}`,
        compact.source[field],
        expanded.source[field],
      );
    }
  } else if (spec.operation === 'aspect-ratio') {
    const compactRatio = compact.result.width / compact.result.height;
    const expandedRatio = expanded.result.width / expanded.result.height;
    expectEqual('AspectRatio result ratio', compactRatio, expandedRatio);
    if (expanded.result.width <= compact.result.width) {
      assertions.push('AspectRatio result must follow the expanded driving width');
    }
  }

  for (const assertion of assertions) {
    problems.push(`${spec.id}: invalid generated geometry: ${assertion}`);
  }
}

function approximatelyEqual(first, second) {
  return Math.abs(first - second) < 0.001;
}

async function renderAll(root) {
  for (const spec of diagramManifest) {
    const light = renderDiagram(spec, diagramThemes.light);
    const dark = renderDiagram(spec, diagramThemes.dark);
    await writeOutput(root, `${spec.output}.light.svg`, light);
    await writeOutput(root, `${spec.output}.dark.svg`, dark);
    await writeOutput(root, `${spec.output}.svg`, dark);
  }
}

async function writeOutput(root, relativePath, source) {
  const outputPath = path.join(root, relativePath);
  const normalisedSource = source.replace(/[ \t]+$/gm, '');
  await mkdir(path.dirname(outputPath), {recursive: true});
  await writeFile(outputPath, normalisedSource, 'utf8');
}

async function validateGeneratedTree(root) {
  const stalePatterns = [
    /\bhst run:debugger\b/i,
    /\bregisterFont\s*\(/,
    /\bgetFont\s*\(\s*\)/,
    /\bTransitionState class\b/i,
  ];

  for (const file of await walk(root)) {
    if (!file.endsWith('.svg')) {
      problems.push(`unexpected generated file: ${path.relative(root, file)}`);
      continue;
    }
    const source = await readFile(file, 'utf8');
    const relativeFile = path.relative(root, file);
    const requiredPatterns = [
      /<svg\b/,
      /\brole="img"/,
      /\baria-labelledby="[^"]+"/,
      /<title\b[^>]*>[^<]+<\/title>/,
      /<desc\b[^>]*>[^<]+<\/desc>/,
      /<metadata>[^<]+<\/metadata>/,
      /viewBox="0 0 1200 \d+"/,
    ];
    for (const pattern of requiredPatterns) {
      if (!pattern.test(source)) {
        problems.push(`${relativeFile}: generated SVG is missing ${pattern}`);
      }
    }
    if (
      /&quot;renderer&quot;:&quot;sequence&quot;/.test(source) &&
      !/<desc\b[^>]*>[^<]*Message transcript:/i.test(source)
    ) {
      problems.push(`${relativeFile}: sequence SVG description is missing its message transcript`);
    }
    for (const stalePattern of stalePatterns) {
      if (stalePattern.test(source)) {
        problems.push(`${relativeFile}: generated SVG contains stale term ${stalePattern}`);
      }
    }
  }
}

async function validateDocumentationReferences() {
  const docsRoot = path.join(projectRoot, 'docs');
  const docFiles = (await walk(docsRoot)).filter((file) => /\.(md|mdx)$/.test(file));
  const manifestByOutput = new Map(diagramManifest.map((spec) => [spec.output, spec]));
  const referencesByOutput = new Map();
  const declaredDocPairs = new Set();

  for (const spec of diagramManifest) {
    for (const doc of spec.docs) {
      declaredDocPairs.add(`${spec.output}\0${normalisePath(doc)}`);
    }
  }

  for (const docFile of docFiles) {
    const source = await readFile(docFile, 'utf8');
    const relativeDoc = normalisePath(path.relative(projectRoot, docFile));
    for (const reference of scanDiagramReferences(source)) {
      const {alt, output, title: embeddedIdentity} = reference;
      const location = `${relativeDoc}:${reference.line}`;
      if (!manifestByOutput.has(output)) {
        problems.push(`${location}: diagram reference has no manifest entry: ${output}`);
        continue;
      }
      const expectedMarker = `diagram:${output}`;
      if (embeddedIdentity !== expectedMarker) {
        problems.push(
          `${location}: diagram "${output}" must include the matching title marker "${expectedMarker}"`,
        );
      }
      if (!alt) {
        problems.push(`${location}: diagram "${output}" has empty alt text`);
      }
      if (/^(diagram|flow|classes|rendering flow|types and relationships)$/i.test(alt)) {
        problems.push(`${location}: diagram "${output}" has generic alt text "${alt}"`);
      }
      if (!referencesByOutput.has(output)) {
        referencesByOutput.set(output, new Set());
      }
      referencesByOutput.get(output).add(relativeDoc);
      if (!declaredDocPairs.has(`${output}\0${relativeDoc}`)) {
        problems.push(
          `${location}: diagram "${output}" is embedded here but the manifest does not declare it`,
        );
      }
    }
  }

  for (const spec of diagramManifest) {
    const references = referencesByOutput.get(spec.output) ?? new Set();
    if (references.size === 0 && !spec.allowOrphan) {
      problems.push(`${spec.id}: manifest output is not referenced by any documentation page`);
    }
    for (const doc of spec.docs) {
      const normalisedDoc = normalisePath(doc);
      if (!references.has(normalisedDoc)) {
        problems.push(`${spec.id}: declared embedding document does not reference it: ${doc}`);
      }
    }
  }
}

async function compareTrees(expectedRoot, actualRoot) {
  const expectedFiles = (await walk(expectedRoot)).map((file) =>
    normalisePath(path.relative(expectedRoot, file)),
  );
  let actualFiles = [];
  try {
    actualFiles = (await walk(actualRoot)).map((file) =>
      normalisePath(path.relative(actualRoot, file)),
    );
  } catch {
    problems.push('published diagram directory is missing; run npm run diagrams');
    return;
  }

  const expectedSet = new Set(expectedFiles);
  const actualSet = new Set(actualFiles);
  for (const file of expectedFiles) {
    if (!actualSet.has(file)) {
      problems.push(`published output is missing: static/img/diagrams/${file}`);
      continue;
    }
    const [expected, actual] = await Promise.all([
      readFile(path.join(expectedRoot, file)),
      readFile(path.join(actualRoot, file)),
    ]);
    if (!expected.equals(actual)) {
      problems.push(`published output is stale: static/img/diagrams/${file}`);
    }
  }
  for (const file of actualFiles) {
    if (!expectedSet.has(file)) {
      problems.push(`unrecorded published output: static/img/diagrams/${file}`);
    }
  }
}

async function replacePublishedTree(generatedRoot) {
  const backupRoot = path.join(
    staticImageRoot,
    `.diagrams-backup-${process.pid}-${Date.now().toString(36)}`,
  );
  let hadPublishedTree = false;
  try {
    hadPublishedTree = (await stat(publishedRoot)).isDirectory();
  } catch {
    hadPublishedTree = false;
  }

  if (hadPublishedTree) {
    await rename(publishedRoot, backupRoot);
  }
  try {
    await rename(generatedRoot, publishedRoot);
  } catch (error) {
    if (hadPublishedTree) {
      await rename(backupRoot, publishedRoot);
    }
    throw error;
  }
  if (hadPublishedTree) {
    await rm(backupRoot, {recursive: true, force: true});
  }
}

async function walk(directory) {
  const files = [];
  const entries = await readdir(directory, {withFileTypes: true});
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(entryPath)));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }
  return files.sort();
}

function normalisePath(value) {
  return value.split(path.sep).join('/');
}

function fail() {
  console.error(`Diagram validation failed (${problems.length}):`);
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  throw new DiagramValidationError('diagram validation failed');
}
