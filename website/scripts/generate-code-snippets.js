const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { createHash } = require('crypto');

const projectRoot = path.resolve(__dirname, '..');
const docsRoot = path.join(projectRoot, 'docs');
const collectionsRoot = path.join(docsRoot, 'collections');
const sampleInput = require('../source-inputs.json').samples;
const samplesRoot = path.resolve(projectRoot, process.env.HOSANNA_SAMPLES_SOURCE_ROOT ?? sampleInput.defaultDirectory, 'src/hosanna-ui-examples');
const manifestPath = path.join(__dirname, 'snippet-sources.json');
const outputPath = path.join(projectRoot, 'src/core/code-snippets.json');
const provenancePath = path.join(__dirname, 'snippet-provenance.json');
const checkOnly = process.argv.includes('--check');
const checkSnapshot = process.argv.includes('--check-snapshot');
const sha256 = value => createHash('sha256').update(value).digest('hex');

if (require.main === module) main();

module.exports = { validateSnapshot };

function validateSnapshot({snapshotText, mappingText, provenance, sourceInput, reviewedKeys}) {
  const keys = [...reviewedKeys].sort();
  if (provenance.schemaVersion !== 1
    || provenance.sourceRepository !== sourceInput.repository
    || provenance.sourceRevision !== sourceInput.revision
    || !/^[0-9a-f]{40}$/.test(provenance.sourceRevision)) {
    throw new Error('Snippet provenance does not match the reviewed source identity.');
  }
  if (provenance.snapshotSha256 !== sha256(snapshotText) || provenance.mappingSha256 !== sha256(mappingText)
    || JSON.stringify(provenance.reviewedKeys) !== JSON.stringify(keys)) {
    throw new Error('Snippet snapshot or mappings changed. Regenerate with an authorized source checkout and review the provenance update.');
  }
  const snippets = JSON.parse(snapshotText);
  const mappings = JSON.parse(mappingText);
  const paths = [...new Set(keys.map(key => mappings[key]?.source))].sort();
  if (!Array.isArray(provenance.sourceFiles)
    || JSON.stringify(provenance.sourceFiles.map(file => file.path)) !== JSON.stringify(paths)
    || provenance.sourceFiles.some(file => !/^[0-9a-f]{64}$/.test(file.sha256))) {
    throw new Error('Snippet source fingerprints do not cover the reviewed mappings.');
  }
  for (const key of keys) {
    const snippet = snippets[key];
    const mapping = mappings[key];
    if (!snippet || !mapping || typeof snippet.code !== 'string' || !snippet.code.trim()
      || snippet.title !== mapping.title || snippet.className !== mapping.className
      || snippet.sourcePath !== `hosanna-samples/src/hosanna-ui-examples/${mapping.source}`) {
      throw new Error(`Published snippet ${key} does not match its reviewed mapping.`);
    }
  }
}

function main() {
  const manifest = readJson(manifestPath);
  const existing = fs.existsSync(outputPath) ? readJson(outputPath) : {};
  const collectionKeys = findSnippetKeys(walkDocs(collectionsRoot));
  const reviewedDocs = walkDocs(docsRoot).filter((file) => !isInside(file, collectionsRoot));
  const reviewedKeys = findSnippetKeys(reviewedDocs);

  const missingMappings = [...reviewedKeys].filter((key) => !manifest[key]);
  if (missingMappings.length > 0) {
    throw new Error(
      `Snippet source manifest is missing mappings for: ${missingMappings.sort().join(', ')}`
    );
  }

  const unusedMappings = Object.keys(manifest).filter((key) => !reviewedKeys.has(key));
  if (unusedMappings.length > 0) {
    throw new Error(
      `Snippet source manifest contains unused mappings: ${unusedMappings.sort().join(', ')}`
    );
  }

  const output = {};

  // Collections are being maintained independently. Preserve every existing
  // Collection record byte-for-byte at the object-value level.
  for (const key of Object.keys(existing).filter((key) => key.startsWith('collections-')).sort()) {
    output[key] = existing[key];
  }
  for (const key of [...collectionKeys].sort()) {
    if (!existing[key]) {
      throw new Error(`Collection snippet "${key}" is referenced but missing from ${outputPath}`);
    }
    output[key] = existing[key];
  }

  if (checkSnapshot) {
    validateSnapshot({
      snapshotText: fs.readFileSync(outputPath, 'utf8'),
      mappingText: fs.readFileSync(manifestPath, 'utf8'),
      provenance: readJson(provenancePath), sourceInput: sampleInput, reviewedKeys,
    });
    console.log(`Committed snippet snapshot and provenance are current (${reviewedKeys.size} reviewed snippets; no external source access).`);
    return;
  }

  for (const key of [...reviewedKeys].sort()) {
    output[key] = buildSnippet(key, manifest[key]);
  }

  const serialized = `${JSON.stringify(output, null, 2)}\n`;
  const provenance = {
    schemaVersion: 1,
    sourceRepository: sampleInput.repository,
    sourceRevision: sampleInput.revision,
    snapshotSha256: sha256(serialized),
    mappingSha256: sha256(fs.readFileSync(manifestPath)),
    reviewedKeys: [...reviewedKeys].sort(),
    sourceFiles: [...new Set([...reviewedKeys].map(key => manifest[key].source))].sort()
      .map(source => ({path: source, sha256: sha256(fs.readFileSync(path.join(samplesRoot, source)))})),
  };
  if (checkOnly) {
    const current = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';
    if (current !== serialized) {
      throw new Error(
        `${outputPath} is stale. Run npm run generate-code-snippets and commit the result.`
      );
    }
    if (JSON.stringify(readJson(provenancePath)) !== JSON.stringify(provenance)) {
      throw new Error('Authorized source files differ from the committed snippet provenance. Regenerate and review the change.');
    }
    console.log(`Source-backed snippets are current (${reviewedKeys.size} checked).`);
  } else {
    writeTextAtomically(outputPath, serialized);
    writeTextAtomically(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`);
    console.log(
      `Generated ${reviewedKeys.size} source-backed snippets and preserved ` +
      `${Object.keys(output).length - reviewedKeys.size} Collection snippets.`
    );
  }
}

function buildSnippet(key, entry) {
  for (const field of ['title', 'source', 'className']) {
    if (typeof entry[field] !== 'string' || entry[field].trim().length === 0) {
      throw new Error(`Snippet mapping "${key}" has no ${field}`);
    }
  }

  const sourcePath = path.resolve(samplesRoot, entry.source);
  if (!isInside(sourcePath, samplesRoot) || !fs.statSync(sourcePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Snippet mapping "${key}" has an invalid source: ${entry.source}`);
  }

  const source = fs.readFileSync(sourcePath, 'utf8');
  const declaredClasses = [...source.matchAll(/\bexport\s+class\s+([A-Za-z_$][\w$]*)/g)]
    .map((match) => match[1]);
  if (!declaredClasses.includes(entry.className)) {
    throw new Error(
      `Snippet mapping "${key}" expects class ${entry.className}, but ${entry.source} ` +
      `exports: ${declaredClasses.join(', ') || '(none)'}`
    );
  }

  const code = extractCode(source, entry, sourcePath).trim();
  if (!code) {
    throw new Error(`Snippet mapping "${key}" extracted no code from ${entry.source}`);
  }

  return {
    title: entry.title,
    code,
    className: entry.className,
    sourcePath: `hosanna-samples/src/hosanna-ui-examples/${entry.source}`,
  };
}

function extractCode(source, entry, sourcePath) {
  const extraction = entry.extract || { kind: 'view-to-end' };
  if (extraction.kind === 'full-file') {
    return source;
  }
  if (extraction.kind === 'view-to-end') {
    const viewIndex = source.indexOf('@view(');
    if (viewIndex < 0) {
      throw new Error(`No @view decorator found in ${sourcePath}`);
    }
    return source.slice(viewIndex);
  }
  if (extraction.kind === 'class-method') {
    if (typeof extraction.member !== 'string' || !extraction.member) {
      throw new Error(`class-method extraction for ${sourcePath} requires "member"`);
    }
    const sourceFile = ts.createSourceFile(
      sourcePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    );
    const classNode = sourceFile.statements.find(
      (node) => ts.isClassDeclaration(node) && node.name?.text === entry.className
    );
    if (!classNode) {
      throw new Error(`Class ${entry.className} was not parsed in ${sourcePath}`);
    }
    const memberNode = classNode.members.find((member) => {
      const name = member.name;
      return name && ts.isIdentifier(name) && name.text === extraction.member;
    });
    if (!memberNode) {
      throw new Error(
        `Class ${entry.className} has no member ${extraction.member} in ${sourcePath}`
      );
    }
    return source.slice(memberNode.getStart(sourceFile), memberNode.end);
  }
  throw new Error(`Unknown snippet extraction kind "${extraction.kind}" for ${sourcePath}`);
}

function findSnippetKeys(files) {
  const keys = new Set();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(
      /<SnippetViewer\b[^>]*\bdataKey=['"]([^'"]+)['"][^>]*\/?>/g
    )) {
      keys.add(match[1]);
    }
  }
  return keys;
}

function walkDocs(root) {
  if (!fs.existsSync(root)) return [];
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkDocs(entryPath));
    } else if (entry.isFile() && /\.(md|mdx)$/.test(entry.name)) {
      files.push(entryPath);
    }
  }
  return files;
}

function isInside(candidate, root) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read JSON ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function writeTextAtomically(file, value) {
  const temporary = `${file}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(temporary, value, 'utf8');
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}
