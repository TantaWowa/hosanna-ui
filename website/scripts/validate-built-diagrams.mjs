import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import diagramManifest from '../diagrams/manifest.mjs';
import {
  hasResidualHtmlEntityText,
  scanDiagramReferences,
} from './diagram-references.mjs';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const buildDocsRoot = path.join(projectRoot, 'build', 'docs');
const generatedDocsRoot = path.join(
  projectRoot,
  '.docusaurus',
  'docusaurus-plugin-content-docs',
  'default',
);
const expectedEmbeds = new Map(diagramManifest.map((spec) => [spec.output, 0]));
const expectedByDocument = new Map();
const builtVariants = new Map(
  diagramManifest.map((spec) => [spec.output, {light: 0, dark: 0}]),
);
const problems = [];

for (const spec of diagramManifest) {
  for (const relativeDoc of spec.docs) {
    const source = await readFile(path.join(projectRoot, relativeDoc), 'utf8');
    const occurrences = scanDiagramReferences(source).filter(
      (reference) =>
        reference.output === spec.output && reference.title === `diagram:${spec.output}`,
    ).length;
    if (occurrences === 0) {
      problems.push(
        `${relativeDoc}: missing diagram "${spec.output}" with its stable identity marker`,
      );
    }
    expectedEmbeds.set(spec.output, expectedEmbeds.get(spec.output) + occurrences);
    if (!expectedByDocument.has(relativeDoc)) {
      expectedByDocument.set(relativeDoc, new Map());
    }
    expectedByDocument.get(relativeDoc).set(spec.output, occurrences);
  }
}

const builtPagesByPermalink = new Map();
for (const htmlFile of (await walk(buildDocsRoot)).filter((file) => file.endsWith('.html'))) {
  const source = await readFile(htmlFile, 'utf8');
  const relativeHtmlFile = path.relative(projectRoot, htmlFile);
  const permalink = extractPagePermalink(source);
  if (permalink) {
    if (builtPagesByPermalink.has(permalink)) {
      problems.push(`${relativeHtmlFile}: duplicate built permalink ${permalink}`);
    } else {
      builtPagesByPermalink.set(permalink, {file: relativeHtmlFile, source});
    }
  }
  for (const imageMatch of source.matchAll(/<img\b[^>]*>/gi)) {
    const imageTag = imageMatch[0];
    if (!/\/img\/diagrams\//i.test(imageTag)) {
      continue;
    }
    const alt = imageTag.match(/\balt="([^"]*)"/i)?.[1];
    if (!alt) {
      problems.push(`${relativeHtmlFile}: built diagram image has empty or missing alt text`);
    } else if (hasResidualHtmlEntityText(alt)) {
      problems.push(
        `${relativeHtmlFile}: built diagram alt contains residual encoded entity text: ${alt}`,
      );
    }
  }
  for (const match of source.matchAll(
    /\/img\/diagrams\/([a-z0-9/-]+)\.(light|dark)\.svg/g,
  )) {
    const output = match[1];
    const theme = match[2];
    const counts = builtVariants.get(output);
    if (!counts) {
      problems.push(`${relativeHtmlFile}: unknown built diagram "${output}"`);
      continue;
    }
    counts[theme] += 1;
  }
  for (const match of source.matchAll(
    /\/img\/diagrams\/([a-z0-9/-]+)\.svg(?:["?#])/g,
  )) {
    problems.push(
      `${relativeHtmlFile}: built page uses single-theme fallback "${match[1]}"`,
    );
  }
}

const permalinksByDocument = await readDocumentPermalinks();
for (const [relativeDoc, expectedOutputs] of expectedByDocument) {
  const permalink = permalinksByDocument.get(relativeDoc);
  if (!permalink) {
    problems.push(`${relativeDoc}: generated Docusaurus metadata has no permalink`);
    continue;
  }
  const builtPage = builtPagesByPermalink.get(permalink);
  if (!builtPage) {
    problems.push(`${relativeDoc}: no built HTML page has permalink ${permalink}`);
    continue;
  }
  for (const [output, expected] of expectedOutputs) {
    const escapedOutput = escapeRegExp(output);
    const light = countMatches(
      builtPage.source,
      new RegExp(`/img/diagrams/${escapedOutput}\\.light\\.svg`, 'g'),
    );
    const dark = countMatches(
      builtPage.source,
      new RegExp(`/img/diagrams/${escapedOutput}\\.dark\\.svg`, 'g'),
    );
    if (light !== expected || dark !== expected) {
      problems.push(
        `${builtPage.file}: diagram "${output}" expected ${expected} light and dark embeds; built ${light} light and ${dark} dark`,
      );
    }
  }
}

for (const spec of diagramManifest) {
  const expected = expectedEmbeds.get(spec.output);
  const actual = builtVariants.get(spec.output);
  if (actual.light !== expected || actual.dark !== expected) {
    problems.push(
      `${spec.output}: expected ${expected} light and dark embeds; built ${actual.light} light and ${actual.dark} dark`,
    );
  }
}

if (problems.length > 0) {
  console.error(`Built diagram validation failed (${problems.length}):`);
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  process.exitCode = 1;
} else {
  const totalEmbeds = [...expectedEmbeds.values()].reduce((sum, count) => sum + count, 0);
  console.log(
    `Built diagram validation passed for ${totalEmbeds} embeds and ${totalEmbeds * 2} themed image instances.`,
  );
}

async function readDocumentPermalinks() {
  const permalinks = new Map();
  for (const metadataFile of (await walk(generatedDocsRoot)).filter((file) =>
    file.endsWith('.json'),
  )) {
    let metadata;
    try {
      metadata = JSON.parse(await readFile(metadataFile, 'utf8'));
    } catch {
      continue;
    }
    if (
      typeof metadata.source !== 'string' ||
      !metadata.source.startsWith('@site/docs/') ||
      typeof metadata.permalink !== 'string'
    ) {
      continue;
    }
    const relativeDoc = metadata.source.slice('@site/'.length);
    const existing = permalinks.get(relativeDoc);
    if (existing && existing !== metadata.permalink) {
      problems.push(
        `${relativeDoc}: generated metadata declares conflicting permalinks ${existing} and ${metadata.permalink}`,
      );
    } else {
      permalinks.set(relativeDoc, metadata.permalink);
    }
  }
  return permalinks;
}

function extractPagePermalink(source) {
  const tag =
    source.match(/<meta\b(?=[^>]*\bproperty="og:url")[^>]*>/i)?.[0] ??
    source.match(/<link\b(?=[^>]*\brel="canonical")[^>]*>/i)?.[0];
  const value = tag?.match(/\b(?:content|href)="([^"]+)"/i)?.[1];
  if (!value) {
    return undefined;
  }
  try {
    return new URL(value).pathname;
  } catch {
    return value;
  }
}

function countMatches(source, pattern) {
  return [...source.matchAll(pattern)].length;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(entryPath)));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }
  return files.sort();
}
