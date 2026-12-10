import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = resolve(root, 'src');
const assetsRoot = resolve(root, 'assets');
const scriptsRoot = resolve(root, 'scripts');
const platformsRoot = resolve(root, 'platforms');
const appConfigPath = resolve(assetsRoot, 'meta/app.config.json');
const appConfig = JSON.parse(readFileSync(appConfigPath, 'utf8'));
const assetManifest = JSON.parse(readFileSync(resolve(assetsRoot, 'meta/rig-assets.json'), 'utf8'));
const intentionalMissingConfigKeys = new Set([
  'cells.safeAreaCard',
  'cells.shapeRigCard',
  'controls.Button.fontButtonNonExisting',
  'focusableGroup',
  'focusableLabel',
  'rows.missingRowStyle',
  'titleLabel',
]);

function filesUnder(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...filesUnder(path));
    else files.push(path);
  }
  return files;
}

function configValue(path) {
  let value = appConfig;
  for (const segment of path.split('.')) {
    if (!value || typeof value !== 'object' || !(segment in value)) return undefined;
    value = value[segment];
  }
  return value;
}

const errors = [];
const sourceFiles = filesUnder(sourceRoot).filter((path) => extname(path) === '.ts');
const productionFiles = sourceFiles.filter((path) => !path.endsWith('.test.ts'));
const forbiddenSource = /(?:sample-apps|wow-samples|\bLumen\b|\bLuna\b|\bNinety\b|HosannaChannel|RokuHome)/i;

for (const path of productionFiles) {
  const source = readFileSync(path, 'utf8');
  if (forbiddenSource.test(source)) {
    errors.push(`forbidden application/showcase reference: ${relative(root, path)}`);
  }
}

const operationalFiles = [
  ...filesUnder(scriptsRoot).filter(
    (path) =>
      !path.endsWith('.test.ts') &&
      path !== fileURLToPath(import.meta.url)
  ),
  ...filesUnder(platformsRoot).filter((path) => /\.(?:json|mjs|ts|xml)$/i.test(path)),
];
for (const path of operationalFiles) {
  const source = readFileSync(path, 'utf8');
  if (forbiddenSource.test(source)) {
    errors.push(`forbidden application/showcase tooling reference: ${relative(root, path)}`);
  }
}

const configText = JSON.stringify(appConfig);
if (/(?:sample-apps|wow-samples|lumen|luna|ninety|hosannachannel|rokuhome)/i.test(configText)) {
  errors.push('app config contains an application, Wow, Luna, Lumen, NINETY, or client marker');
}

const configKeyPatterns = [
  /(?:styleKey|fragmentStyleKey|settingsKey|cellSettingsKey)\s*[:(]\s*['"]([^'"]+)['"]/g,
  /appConfig\.(?:get|getConfig)(?:<[^>]*>)?\(\s*['"]([^'"]+)['"]/g,
  /['"]~([^'"]+)['"]/g,
];
const referencedConfigKeys = new Set();
for (const path of productionFiles) {
  const source = readFileSync(path, 'utf8');
  for (const pattern of configKeyPatterns) {
    for (const match of source.matchAll(pattern)) {
      const key = match[1];
      if (!key.includes('${')) referencedConfigKeys.add(key);
    }
  }
}
for (const key of [...referencedConfigKeys].sort()) {
  if (configValue(key) === undefined && !intentionalMissingConfigKeys.has(key)) {
    errors.push(`missing app config key: ${key}`);
  }
}

function inspectConfig(value, path = '') {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => inspectConfig(entry, `${path}.${index}`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    const nextPath = path ? `${path}.${key}` : key;
    if (key === '$extends' && typeof entry === 'string' && configValue(entry) === undefined) {
      errors.push(`missing $extends target ${entry} at ${nextPath}`);
    }
    inspectConfig(entry, nextPath);
  }
}
inspectConfig(appConfig);

for (const [className, target] of Object.entries(appConfig.classMap ?? {})) {
  if (typeof target !== 'string' || !target.startsWith('@hs-src/hosanna-ui-examples/')) continue;
  const modulePath = target.split(',')[0].replace('@hs-src/', 'src/') + '.ts';
  if (!existsSync(resolve(root, modulePath))) {
    errors.push(`classMap ${className} targets missing ${modulePath}`);
  }
}

const assetReferences = new Set();
const assetPattern = /pkg:\/assets\/[^'"\s)]+/g;
for (const path of [...productionFiles, appConfigPath]) {
  const source = readFileSync(path, 'utf8');
  for (const match of source.matchAll(assetPattern)) {
    assetReferences.add(match[0].replace(/[},;]+$/, ''));
  }
}

const usedAssets = new Set();
for (const assetPath of assetManifest.dynamic) {
  const absolute = resolve(assetsRoot, assetPath);
  if (existsSync(absolute)) usedAssets.add(absolute);
  else errors.push(`missing dynamic asset: ${assetPath}`);
}
for (const assetPath of assetManifest.platformRequired) {
  const absolute = resolve(assetsRoot, assetPath);
  if (existsSync(absolute)) usedAssets.add(absolute);
  else errors.push(`missing platform-required asset: ${assetPath}`);
}
for (const reference of [...assetReferences].sort()) {
  const assetPath = reference.slice('pkg:/assets/'.length).split(',')[0].replace(/:$/, '');
  if (assetPath.includes('${')) continue;
  if (assetManifest.intentionalMissing.includes(assetPath)) continue;
  if (assetPath.includes('@res')) {
    const candidates = [assetPath.replace('@res', '-fhd'), assetPath.replace('@res', '-hd')];
    let found = false;
    for (const candidate of candidates) {
      const absolute = resolve(assetsRoot, candidate);
      if (existsSync(absolute)) {
        usedAssets.add(absolute);
        found = true;
      }
    }
    if (!found) errors.push(`missing responsive asset: ${reference}`);
  } else {
    const absolute = resolve(assetsRoot, assetPath);
    if (existsSync(absolute)) usedAssets.add(absolute);
    else errors.push(`missing asset: ${reference}`);
  }
}

const assetFiles = filesUnder(assetsRoot).filter((path) => {
  const rel = relative(assetsRoot, path);
  return !rel.startsWith('meta/') && !/\.(?:md|txt)$/i.test(rel)
    && rel !== 'component-libraries/.hosanna-static-asset-bundle-compiler.json'
    // Compiler-generated Roku theme bundle; ignored by git and rebuilt per Roku build.
    && !rel.startsWith('packaged-bundles/');
});
for (const path of assetFiles) {
  if (!usedAssets.has(path)) errors.push(`unreachable asset: assets/${relative(assetsRoot, path)}`);
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const bytes = assetFiles.reduce((total, path) => total + statSync(path).size, 0);
console.log(`Rig boundary valid: ${productionFiles.length} source files, ${referencedConfigKeys.size} config keys, ${assetFiles.length} reachable assets, ${bytes} bytes.`);
