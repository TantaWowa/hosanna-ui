const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createHash } = require('crypto');
const ts = require('typescript');

const projectRoot = path.resolve(__dirname, '..');
const uiSourceRoot = path.resolve(projectRoot, process.env.HOSANNA_UI_SOURCE_ROOT ?? '..');
const uiPackagePath = path.join(uiSourceRoot, 'package.json');
const sourceConfigPath = path.join(projectRoot, `.typedoc-source-${process.pid}.json`);
const typedocOptionsPath = path.join(projectRoot, `.typedoc-options-${process.pid}.json`);
const staticRoot = path.join(projectRoot, 'static');
const outputDirectory = path.join(staticRoot, 'api');
const stagingDirectory = fs.mkdtempSync(path.join(staticRoot, '.api-next-'));
const backupDirectory = path.join(staticRoot, `.api-previous-${process.pid}`);
const siteBaseUrl = normalizeBaseUrl(process.env.HOSANNA_DOCS_BASE_URL ?? '/hosanna-ui/');

let movedCurrentOutput = false;

try {
  if (!fs.existsSync(uiPackagePath)) {
    throw new Error(`Hosanna UI package not found: ${uiPackagePath}`);
  }

  const uiPackage = JSON.parse(fs.readFileSync(uiPackagePath, 'utf8'));
  assertRokuSource();
  const typedocExecutable = path.join(projectRoot, 'node_modules/typedoc/bin/typedoc');
  if (!fs.existsSync(typedocExecutable)) {
    throw new Error('TypeDoc is not installed; run npm ci first');
  }
  const template = JSON.parse(fs.readFileSync(path.join(projectRoot, 'tsconfig.typedoc.json'), 'utf8'));
  const sourceConfig = {
    ...template,
    extends: path.join(uiSourceRoot, 'tsconfig.json'),
    compilerOptions: { ...template.compilerOptions, baseUrl: uiSourceRoot },
    include: [path.join(projectRoot, 'src/shared/**/*.ts'), path.join(uiSourceRoot, 'src/**/*.ts'), path.join(uiSourceRoot, 'src-generated/types/**/*.ts')],
    exclude: template.exclude.map(value => path.join(uiSourceRoot, value)),
  };
  fs.writeFileSync(sourceConfigPath, JSON.stringify(sourceConfig, null, 2));
  assertCuratedImportsResolveToSource(sourceConfigPath);
  console.log(`API source: ${fs.realpathSync(uiSourceRoot)}`);
  console.log(`API source SHA-256: ${getSourceHash()}`);
  const typedocOptions = JSON.parse(fs.readFileSync(path.join(projectRoot, 'typedoc.json'), 'utf8'));
  fs.writeFileSync(typedocOptionsPath, JSON.stringify({ ...typedocOptions, tsconfig: sourceConfigPath }, null, 2));
  const result = spawnSync(
    process.execPath,
    [
      typedocExecutable,
      '--disableSources',
      '--options',
      typedocOptionsPath,
      '--readme',
      path.join(projectRoot, 'scripts/typedoc-readme.md'),
      '--out',
      stagingDirectory,
      '--name',
      `Hosanna UI API v${uiPackage.version}`,
    ],
    {
      cwd: projectRoot,
      env: process.env,
      stdio: 'inherit',
    },
  );

  fs.rmSync(sourceConfigPath, { force: true });
  fs.rmSync(typedocOptionsPath, { force: true });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`TypeDoc exited with status ${result.status}`);
  }

  const modulesPage = path.join(stagingDirectory, 'modules.html');
  if (!fs.existsSync(modulesPage)) {
    throw new Error('TypeDoc completed without producing modules.html');
  }

  rewriteAbsoluteApiLinks(stagingDirectory, siteBaseUrl);
  assertNoPrivateRepositoryLinks(stagingDirectory);

  const modulesHtml = fs.readFileSync(modulesPage, 'utf8');
  if (!modulesHtml.includes(`Hosanna UI API v${uiPackage.version}`)) {
    throw new Error('Generated API title does not contain the Hosanna UI version');
  }

  if (fs.existsSync(outputDirectory)) {
    fs.renameSync(outputDirectory, backupDirectory);
    movedCurrentOutput = true;
  }

  fs.renameSync(stagingDirectory, outputDirectory);

  if (movedCurrentOutput) {
    fs.rmSync(backupDirectory, { recursive: true, force: true });
  }

  console.log(`Generated API reference for Hosanna UI ${uiPackage.version}`);
} catch (error) {
  fs.rmSync(sourceConfigPath, { force: true });
  fs.rmSync(typedocOptionsPath, { force: true });
  if (fs.existsSync(stagingDirectory)) {
    fs.rmSync(stagingDirectory, { recursive: true, force: true });
  }

  if (movedCurrentOutput && !fs.existsSync(outputDirectory) && fs.existsSync(backupDirectory)) {
    fs.renameSync(backupDirectory, outputDirectory);
  }

  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

function normalizeBaseUrl(value) {
  const withLeadingSlash = value.startsWith('/') ? value : `/${value}`;
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`;
}

function assertRokuSource() {
  const apiPath = path.join(uiSourceRoot, 'src/hosanna-bridge-core/api.ts');
  const source = ts.createSourceFile(apiPath, fs.readFileSync(apiPath, 'utf8'), ts.ScriptTarget.Latest, true);
  const platform = source.statements.find(statement => ts.isEnumDeclaration(statement) && statement.name.text === 'PlatformType');
  const targets = platform?.members.map(member => member.initializer?.text).sort();
  if (JSON.stringify(targets) !== JSON.stringify(['roku', 'web'])) {
    throw new Error('API generation requires the Roku framework with its browser simulator; select the cleaned checkout with HOSANNA_UI_SOURCE_ROOT');
  }
}

function assertCuratedImportsResolveToSource(configPath) {
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, projectRoot);
  if (config.error || parsed.errors.length > 0) {
    throw new Error('Could not load the selected framework TypeScript configuration');
  }
  const sourceRoot = fs.realpathSync(uiSourceRoot);
  let count = 0;
  for (const file of walkFiles(path.join(projectRoot, 'src/shared'))) {
    if (!file.endsWith('.ts')) continue;
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/from\s+['"](@hs-src\/[^'"]+)['"]/g)) {
      const resolved = ts.resolveModuleName(match[1], file, parsed.options, ts.sys).resolvedModule;
      if (!resolved) throw new Error(`Cannot resolve curated API import ${match[1]} in ${file}`);
      const relative = path.relative(sourceRoot, fs.realpathSync(resolved.resolvedFileName));
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`Curated API import resolved outside the selected framework: ${match[1]}`);
      }
      count++;
    }
  }
  console.log(`Verified ${count} curated API imports against the selected framework`);
}

function getSourceHash() {
  const hash = createHash('sha256');
  const files = [uiPackagePath, path.join(uiSourceRoot, 'tsconfig.json')];
  for (const directory of ['src', 'src-generated']) {
    const root = path.join(uiSourceRoot, directory);
    if (fs.existsSync(root)) files.push(...walkFiles(root).filter(file => file.endsWith('.ts')));
  }
  for (const file of files.sort()) {
    hash.update(path.relative(uiSourceRoot, file));
    hash.update('\0');
    hash.update(fs.readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function rewriteAbsoluteApiLinks(directory, baseUrl) {
  const apiRoot = `${baseUrl}api/`;

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      rewriteAbsoluteApiLinks(entryPath, baseUrl);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.html')) {
      continue;
    }

    const source = fs.readFileSync(entryPath, 'utf8');
    const updated = source.replace(/(["'])\/api\//g, `$1${apiRoot}`);
    if (updated !== source) {
      fs.writeFileSync(entryPath, updated, 'utf8');
    }
  }
}

function assertNoPrivateRepositoryLinks(directory) {
  const allowedPublicRepositories = new Set();
  const repositoryPattern = /github\.com\/tantawowa\/([a-z0-9._-]+)/gi;
  const privateSiblingPathPattern = /\.\.\/hosanna-(?:ui(?!-)|tools|transpiler|lint)(?:\/|\\)/i;
  const generatedSourceLocationPattern = /<p>Defined in\s/i;
  const commitSourceLinkPattern = /github\.com\/[^/\s]+\/[^/\s]+\/(?:blob|tree)\/[0-9a-f]{7,40}\//i;

  for (const file of walkFiles(directory)) {
    if (!/\.(html|js|json)$/.test(file)) {
      continue;
    }
    const source = fs.readFileSync(file, 'utf8');
    if (privateSiblingPathPattern.test(source)) {
      throw new Error(`Generated API contains a private sibling-repository path: ${file}`);
    }
    if (generatedSourceLocationPattern.test(source) || commitSourceLinkPattern.test(source)) {
      throw new Error(`Generated API contains source-location metadata: ${file}`);
    }
    for (const match of source.matchAll(repositoryPattern)) {
      const repository = match[1].toLowerCase();
      if (!allowedPublicRepositories.has(repository)) {
        throw new Error(`Generated API contains a non-public TantaWowa repository link (${repository}): ${file}`);
      }
    }
  }
}

function walkFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(entryPath));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }
  return files;
}
