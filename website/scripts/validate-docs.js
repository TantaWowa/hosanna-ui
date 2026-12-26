const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const docsRoot = path.join(projectRoot, 'docs');
const snippetsPath = path.join(projectRoot, 'src/core/code-snippets.json');
const failures = [];
const warnings = [];

const allDocFiles = walk(docsRoot).filter((file) => /\.(md|mdx)$/.test(file));
const reviewedDocFiles = allDocFiles.filter((file) => !file.startsWith(path.join(docsRoot, 'collections') + path.sep));
const ids = new Map();

for (const file of reviewedDocFiles) {
  const source = fs.readFileSync(file, 'utf8');
  const relativeFile = path.relative(projectRoot, file);
  const frontMatter = parseFrontMatter(source);

  for (const field of ['id', 'title', 'description']) {
    if (!frontMatter[field] || frontMatter[field].trim().length === 0) {
      failures.push(`${relativeFile}: missing front-matter field "${field}"`);
    }
  }

  if (frontMatter.id) {
    const existing = ids.get(frontMatter.id);
    if (existing) {
      failures.push(`${relativeFile}: duplicate id "${frontMatter.id}" (also in ${existing})`);
    } else {
      ids.set(frontMatter.id, relativeFile);
    }
  }

  const placeholderPatterns = [
    /={5,}\s*[A-Z][A-Z0-9 _-]*\s*={5,}/,
    /\{\{[A-Z0-9_ -]+\}\}/,
    /\bPATH\.html\b/,
    /\bTEST DOCView\b/,
    /\bLorem ipsum\b/i,
  ];
  for (const pattern of placeholderPatterns) {
    if (pattern.test(source)) {
      failures.push(`${relativeFile}: contains template or placeholder text matching ${pattern}`);
    }
  }

  validateCodeBlocks(relativeFile, source);
  validateImages(relativeFile, source);
  validateApiLinks(relativeFile, source);
}

validateSnippetReferences(reviewedDocFiles);
validateGeneratedApiVersion();
validatePublishedRepositoryPrivacy();
validatePublishedSourceMaps();

if (warnings.length > 0) {
  console.warn(`Documentation validation warnings (${warnings.length}):`);
  for (const warning of warnings) {
    console.warn(`- ${warning}`);
  }
}

if (failures.length > 0) {
  console.error(`Documentation validation failed (${failures.length}):`);
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(`Documentation validation passed for ${reviewedDocFiles.length} non-Collection pages.`);

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(entryPath));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }
  return files;
}

function parseFrontMatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return {};
  }

  const result = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (field) {
      result[field[1]] = field[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return result;
}

function validateCodeBlocks(relativeFile, source) {
  const obsoleteCommands = [
    /\bhst\s+run:debugger\b/,
    /\bhst\s+app-config:compile\b/,
    /\bhst\s+app-config:clean\b/,
    /\bhst\s+test:ui\b/,
    /\bstart_test_recording\b/,
    /\brecord_step\b/,
    /\breplay_test_recording\b/,
  ];

  for (const block of source.matchAll(/```[^\n]*\n([\s\S]*?)```/g)) {
    for (const command of obsoleteCommands) {
      if (command.test(block[1])) {
        failures.push(`${relativeFile}: executable example contains obsolete command ${command}`);
      }
    }
  }
}

function validateImages(relativeFile, source) {
  for (const match of source.matchAll(/!\[[^\]]*]\((\/img\/[^)\s]+)[^)]*\)/g)) {
    const target = path.join(projectRoot, 'static', match[1]);
    if (!fs.existsSync(target)) {
      failures.push(`${relativeFile}: missing image ${match[1]}`);
    }
  }
}

function validateApiLinks(relativeFile, source) {
  for (const match of source.matchAll(/(?:href=|]\()['"]?(\/hosanna-ui\/api\/[^)'"\s>]+)/g)) {
    const targetPath = match[1].replace('/hosanna-ui/api/', '');
    const target = path.join(projectRoot, 'static/api', targetPath);
    if (!fs.existsSync(target)) {
      failures.push(`${relativeFile}: API link target does not exist: ${match[1]}`);
    }
  }
}

function validateSnippetReferences(files) {
  if (!fs.existsSync(snippetsPath)) {
    failures.push('src/core/code-snippets.json is missing');
    return;
  }

  const snippets = JSON.parse(fs.readFileSync(snippetsPath, 'utf8'));
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const relativeFile = path.relative(projectRoot, file);
    for (const match of source.matchAll(/<SnippetViewer\b[^>]*\bdataKey=['"]([^'"]+)['"][^>]*\/?>/g)) {
      const key = match[1];
      const snippet = snippets[key];
      if (!snippet) {
        failures.push(`${relativeFile}: SnippetViewer key "${key}" is missing`);
        continue;
      }
      for (const field of ['title', 'code', 'className']) {
        if (typeof snippet[field] !== 'string' || snippet[field].trim().length === 0) {
          failures.push(`${relativeFile}: snippet "${key}" has no ${field}`);
        }
      }
    }
  }
}

function validateGeneratedApiVersion() {
  const apiPage = path.join(projectRoot, 'static/api/modules.html');
  const uiPackage = path.resolve(projectRoot, process.env.HOSANNA_UI_SOURCE_ROOT ?? '..', 'package.json');
  if (!fs.existsSync(apiPage)) {
    failures.push('static/api/modules.html is missing; run npm run api:generate');
    return;
  }
  if (!fs.existsSync(uiPackage)) {
    warnings.push(`cannot check API version because ${uiPackage} is missing`);
    return;
  }

  const version = JSON.parse(fs.readFileSync(uiPackage, 'utf8')).version;
  const source = fs.readFileSync(apiPage, 'utf8');
  if (!source.includes(`v${version}`)) {
    failures.push(`static/api is not for Hosanna UI ${version}; run npm run api:generate`);
  }
}

function validatePublishedRepositoryPrivacy() {
  const allowedPublicLinks = new Set([
    'https://github.com/TantaWowa/hosanna-ui/blob/main/TRADEMARKS.md',
    'https://github.com/TantaWowa/hosanna-compiler',
    'https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/developer-tips.md',
    'https://github.com/TantaWowa/hosanna-compiler/blob/main/docs/developing/testing.md',
  ]);
  const repositoryPattern = /(?:https:\/\/)?github\.com\/tantawowa\/([a-z0-9._-]+)(?:\/[^\s"'<>()[\]]*)?/gi;
  const privateSiblingPathPattern = /\.\.\/hosanna-(?:ui(?!-)|tools|transpiler|lint)(?:\/|\\)/i;
  const generatedSourceLocationPattern = /<p>Defined in\s/i;
  const commitSourceLinkPattern = /github\.com\/[^/\s]+\/[^/\s]+\/(?:blob|tree)\/[0-9a-f]{7,40}\//i;
  const publishedRoots = [
    docsRoot,
    path.join(projectRoot, 'src'),
    path.join(projectRoot, 'static'),
  ];
  const publishedFiles = publishedRoots.flatMap((root) => (fs.existsSync(root) ? walk(root) : []));
  const configFiles = [
    path.join(projectRoot, 'docusaurus.config.ts'),
    path.join(projectRoot, 'sidebars.ts'),
    path.join(projectRoot, 'sidebars-public.ts'),
  ];
  const exposedLinks = [];

  for (const file of [...publishedFiles, ...configFiles]) {
    if (!fs.existsSync(file) || !/\.(css|html|js|json|md|mdx|ts|tsx)$/.test(file)) {
      continue;
    }
    const source = fs.readFileSync(file, 'utf8');
    const isGeneratedApiFile = file.startsWith(path.join(projectRoot, 'static/api') + path.sep);
    if (isGeneratedApiFile && privateSiblingPathPattern.test(source)) {
      exposedLinks.push(`${path.relative(projectRoot, file)} (private sibling-repository path)`);
    }
    if (
      isGeneratedApiFile &&
      (generatedSourceLocationPattern.test(source) || commitSourceLinkPattern.test(source))
    ) {
      exposedLinks.push(`${path.relative(projectRoot, file)} (generated source-location metadata)`);
    }
    for (const match of source.matchAll(repositoryPattern)) {
      const repository = match[1].toLowerCase().replace(/\.git$/, '');
      if (!allowedPublicLinks.has(match[0])) {
        exposedLinks.push(`${path.relative(projectRoot, file)} (${repository})`);
      }
    }
  }

  if (exposedLinks.length > 0) {
    failures.push(
      `published documentation exposes ${exposedLinks.length} non-public TantaWowa repository link(s), starting with ${exposedLinks[0]}`,
    );
  }
}

function validatePublishedSourceMaps() {
  const staticRoot = path.join(projectRoot, 'static');
  const sourceMaps = walk(staticRoot).filter((file) => file.endsWith('.map'));

  if (sourceMaps.length > 0) {
    failures.push(
      `static/ contains ${sourceMaps.length} publishable source-map file(s), starting with ${path.relative(projectRoot, sourceMaps[0])}`,
    );
  }

  for (const file of walk(staticRoot)) {
    if (!/\.(css|js)$/.test(file)) {
      continue;
    }
    const source = fs.readFileSync(file, 'utf8');
    if (/sourceMappingURL=.*\.map\b/.test(source)) {
      failures.push(`${path.relative(projectRoot, file)} references a publishable source map`);
    }
  }
}
