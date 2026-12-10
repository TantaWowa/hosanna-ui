#!/usr/bin/env node

import { builtinModules } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';
import ts from 'typescript';
import validateNpmPackageName from 'validate-npm-package-name';
import { collectSourceArtifacts, matchFiles } from './source-artifact-manifest.mjs';

export const CONTRACT_FILENAME = 'hosanna-consumer-dependencies.json';
export const CONTRACT_SCHEMA_VERSION = 1;

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mts', '.cts']);
const DECLARATION_FILE_PATTERN = /\.d\.(?:ts|mts|cts)$/;
const TEST_FILE_PATTERN = /(?:^|\/)(?:__test__|__tests__)(?:\/|$)|\.(?:test|spec)(?:\.d)?\.[^.]+$/;

// These are project-owned TypeScript aliases, not npm packages. Keep this list
// explicit so a new external-looking prefix cannot bypass the contract audit.
const INTERNAL_MODULE_ROOTS = [
  '@hs-generated-async',
  '@hs-generated-reflection',
  '@hs-generated',
  '@hs-platform',
  '@hs-src',
];

// This file is a framework-supplied test helper. It ships with the source SDK,
// but it is not imported by application/runtime code and its Vitest dependency
// belongs to framework test tooling rather than every consuming application.
const EXCLUDED_SOURCE_FILES = new Map([
  ['src/hosanna-ui/lib/test-utils.ts', 'framework test helper'],
]);

// Consumer compile-time dependencies can be needed because a runtime package
// does not provide suitable declarations itself. Keep these exceptions as
// narrow and documented as host integration dependencies.
const CONSUMER_COMPILE_TIME_DEPENDENCIES = new Map([
  [
    '@types/node',
    'The browser emulator source references Node host globals and built-in crypto types while consumers compile the source SDK.',
  ],
  [
    '@types/crypto-js',
    'crypto-js requires its external declaration package when consumers compile the shipped TypeScript source.',
  ],
]);

// Although Node exposes these names as builtins, Hosanna deliberately bundles
// their npm implementations for the web emulator.
const BUNDLED_BUILTIN_PACKAGES = new Set(['buffer']);

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => name.replace(/^node:/, '')),
]);

function parseJsonFile(filePath, label) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`);
  }
}

function isStringRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === 'string' && entry.trim().length > 0);
}

function hasPackage(section, packageName) {
  return Boolean(section && Object.hasOwn(section, packageName));
}

function packageNameFromSpecifier(specifier) {
  if (specifier.startsWith('@')) {
    return specifier.split('/').slice(0, 2).join('/');
  }
  return specifier.split('/')[0];
}

function isNodeBuiltin(specifier) {
  if (BUNDLED_BUILTIN_PACKAGES.has(packageNameFromSpecifier(specifier))) return false;
  if (specifier.startsWith('node:')) return true;
  return NODE_BUILTINS.has(specifier) || NODE_BUILTINS.has(packageNameFromSpecifier(specifier));
}

function isInternalModule(specifier) {
  return INTERNAL_MODULE_ROOTS.some((root) => specifier === root || specifier.startsWith(`${root}/`));
}

function toPosixPath(path) {
  return path.split(sep).join('/');
}

function isSourceFile(file) {
  return SOURCE_EXTENSIONS.has(extname(file));
}

function isDeclarationFile(file) {
  return DECLARATION_FILE_PATTERN.test(file);
}

function collectSourceFiles(rootDir) {
  const sourceRoot = join(rootDir, 'src');
  const result = [];

  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== 'src-generated') walk(absolutePath);
        continue;
      }
      if (!entry.isFile() || !isSourceFile(absolutePath)) continue;

      const relativePath = toPosixPath(relative(rootDir, absolutePath));
      if (TEST_FILE_PATTERN.test(relativePath) || EXCLUDED_SOURCE_FILES.has(relativePath)) continue;
      result.push({
        absolutePath,
        relativePath,
        declarationOnly: isDeclarationFile(relativePath),
      });
    }
  }

  walk(sourceRoot);
  return result.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

function importDeclarationIsTypeOnly(node) {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  return ts.isNamedImports(clause.namedBindings) &&
    clause.namedBindings.elements.length > 0 &&
    clause.namedBindings.elements.every((element) => element.isTypeOnly);
}

function exportDeclarationIsTypeOnly(node) {
  if (node.isTypeOnly) return true;
  return Boolean(node.exportClause && ts.isNamedExports(node.exportClause) &&
    node.exportClause.elements.length > 0 &&
    node.exportClause.elements.every((element) => element.isTypeOnly));
}

function addImport(imports, specifier, file, syntax, typeOnly = false) {
  if (specifier.startsWith('.') || specifier.startsWith('/') || isInternalModule(specifier) || isNodeBuiltin(specifier)) {
    return;
  }
  imports.push({
    packageName: packageNameFromSpecifier(specifier),
    specifier,
    file,
    syntax,
    typeOnly,
  });
}

function collectFileImports(sourceFile) {
  const imports = [];
  const text = readFileSync(sourceFile.absolutePath, 'utf8');
  const parsed = ts.createSourceFile(
    sourceFile.absolutePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    sourceFile.absolutePath.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  function recordImport(specifier, syntax, typeOnly = false) {
    addImport(
      imports,
      specifier,
      sourceFile.relativePath,
      syntax,
      sourceFile.declarationOnly || typeOnly,
    );
  }

  // A bare triple-slash type name follows TypeScript's @types lookup
  // convention. Subpaths (for example vite/client) and scoped packages refer
  // to the package named by the directive itself.
  for (const directive of parsed.typeReferenceDirectives) {
    const specifier = directive.fileName.startsWith('@') || directive.fileName.includes('/')
      ? directive.fileName
      : `@types/${directive.fileName}`;
    recordImport(specifier, 'triple-slash-types', true);
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      recordImport(
        node.moduleSpecifier.text,
        'import',
        importDeclarationIsTypeOnly(node),
      );
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      recordImport(
        node.moduleSpecifier.text,
        'export',
        exportDeclarationIsTypeOnly(node),
      );
    } else if (ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteralLike(node.moduleReference.expression)) {
      recordImport(node.moduleReference.expression.text, 'import-equals');
    } else if (ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)) {
      recordImport(node.argument.literal.text, 'import-type', true);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        recordImport(node.arguments[0].text, 'dynamic-import');
      } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require') {
        recordImport(node.arguments[0].text, 'require');
      } else if (ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'require' &&
        node.expression.name.text === 'resolve') {
        recordImport(node.arguments[0].text, 'require-resolve');
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(parsed);
  return imports;
}

export function collectExternalSourceImports(rootDir) {
  return collectSourceFiles(rootDir).flatMap((sourceFile) => collectFileImports(sourceFile));
}

function validateContractShape(contract) {
  const errors = [];
  const expectedKeys = ['dependencies', 'devDependencies', 'schemaVersion'];
  const actualKeys = Object.keys(contract ?? {}).sort();

  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    errors.push(`contract keys must be exactly ${expectedKeys.join(', ')}; got ${actualKeys.join(', ')}`);
  }
  if (contract?.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${CONTRACT_SCHEMA_VERSION}; got ${JSON.stringify(contract?.schemaVersion)}`);
  }
  if (!isStringRecord(contract?.dependencies)) {
    errors.push('dependencies must be an object of non-empty package version strings');
  }
  if (!isStringRecord(contract?.devDependencies)) {
    errors.push('devDependencies must be an object of non-empty package version strings');
  }

  if (isStringRecord(contract?.dependencies) && isStringRecord(contract?.devDependencies)) {
    const duplicates = Object.keys(contract.dependencies)
      .filter((name) => hasPackage(contract.devDependencies, name));
    if (duplicates.length > 0) {
      errors.push(`packages cannot appear in both dependency sections: ${duplicates.sort().join(', ')}`);
    }
    for (const section of ['dependencies', 'devDependencies']) {
      const names = Object.keys(contract[section]);
      const sorted = [...names].sort((left, right) => left.localeCompare(right));
      if (JSON.stringify(names) !== JSON.stringify(sorted)) {
        errors.push(`${section} must be sorted by package name`);
      }
      for (const [name, version] of Object.entries(contract[section])) {
        const nameResult = validateNpmPackageName(name);
        const documentedExistingName = BUNDLED_BUILTIN_PACKAGES.has(name) && nameResult.validForOldPackages;
        if (!nameResult.validForNewPackages && !documentedExistingName) {
          const reasons = [...(nameResult.errors || []), ...(nameResult.warnings || [])];
          errors.push(
            `${section} contains invalid npm registry package name ${JSON.stringify(name)}: ` +
            `${reasons.join('; ') || 'name is not valid for registry packages'}`,
          );
        }
        const validRange = version === version.trim() ? semver.validRange(version) : null;
        if (validRange === null || semver.minVersion(validRange) === null) {
          errors.push(
            `${section}.${name} must use a satisfiable registry semver version or range; got ${JSON.stringify(version)}`,
          );
        }
      }
    }
  }
  return errors;
}

function validatePackageVersions(contract, packageJson) {
  const errors = [];
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(contract[section] ?? {})) {
      const packageVersion = hasPackage(packageJson.dependencies, name)
        ? packageJson.dependencies[name]
        : packageJson.devDependencies?.[name];
      if (packageVersion !== version) {
        errors.push(
          `${section}.${name} must match the canonical package.json version exactly: contract=${version}, package.json=${JSON.stringify(packageVersion)}`,
        );
      }
    }
  }
  return errors;
}

function validateSourceCoverage(contract, sourceImports) {
  const errors = [];
  const runtimeImportsByPackage = new Map();
  const typeImportsByPackage = new Map();

  for (const sourceImport of sourceImports) {
    const importMap = sourceImport.typeOnly ? typeImportsByPackage : runtimeImportsByPackage;
    const imports = importMap.get(sourceImport.packageName) ?? [];
    imports.push(sourceImport);
    importMap.set(sourceImport.packageName, imports);
  }

  for (const [packageName, imports] of [...runtimeImportsByPackage].sort(([left], [right]) => left.localeCompare(right))) {
    if (hasPackage(contract.dependencies, packageName)) continue;
    const locations = imports
      .map((sourceImport) => `${sourceImport.file} (${sourceImport.syntax}: ${sourceImport.specifier})`)
      .join(', ');
    const wrongSection = hasPackage(contract.devDependencies, packageName)
      ? ' It is runtime source, so move it from devDependencies to dependencies.'
      : '';
    errors.push(`missing runtime dependency ${packageName}: ${locations}.${wrongSection}`);
  }

  for (const [packageName, imports] of [...typeImportsByPackage].sort(([left], [right]) => left.localeCompare(right))) {
    if (runtimeImportsByPackage.has(packageName) ||
      hasPackage(contract.dependencies, packageName) ||
      hasPackage(contract.devDependencies, packageName)) continue;
    const locations = imports
      .map((sourceImport) => `${sourceImport.file} (${sourceImport.syntax}: ${sourceImport.specifier})`)
      .join(', ');
    errors.push(`missing type-only dependency ${packageName}: ${locations}.`);
  }

  for (const packageName of Object.keys(contract.dependencies ?? {})) {
    if (runtimeImportsByPackage.has(packageName)) continue;
    errors.push(
      `runtime dependency ${packageName} is not imported by shipped source`,
    );
  }

  for (const packageName of Object.keys(contract.devDependencies ?? {})) {
    if (typeImportsByPackage.has(packageName) || CONSUMER_COMPILE_TIME_DEPENDENCIES.has(packageName)) continue;
    errors.push(
      `development dependency ${packageName} is not a shipped type-only import or documented consumer compile-time dependency`,
    );
  }

  for (const packageName of CONSUMER_COMPILE_TIME_DEPENDENCIES.keys()) {
    if (!hasPackage(contract.devDependencies, packageName)) {
      errors.push(`missing documented consumer compile-time dependency ${packageName}`);
    }
  }
  return errors;
}

function validateSourcePackaging(rootDir) {
  const distributionPath = join(rootDir, 'distribution/manifest.json');
  const distribution = parseJsonFile(distributionPath, 'distribution/manifest.json');
  const errors = [];
  let sourceArtifacts;
  try {
    sourceArtifacts = collectSourceArtifacts(distribution);
  } catch (error) {
    return [`distribution/manifest.json source artifact configuration is invalid: ${error.message}`];
  }

  for (const [artifactName, spec] of sourceArtifacts) {
    let selected;
    try {
      selected = matchFiles(
        [CONTRACT_FILENAME],
        spec.include,
        spec.exclude,
        spec.forceInclude,
      );
    } catch (error) {
      errors.push(`source artifact ${artifactName} has invalid selection rules: ${error.message}`);
      continue;
    }
    if (!selected.includes(CONTRACT_FILENAME)) {
      errors.push(`source artifact ${artifactName} must select ${CONTRACT_FILENAME}`);
    }
  }
  return errors;
}

export function validateConsumerDependencyContract(rootDir = process.cwd()) {
  const absoluteRoot = resolve(rootDir);
  const contractPath = join(absoluteRoot, CONTRACT_FILENAME);
  const packagePath = join(absoluteRoot, 'package.json');
  const errors = [];

  if (!existsSync(contractPath)) return [`missing SDK consumer dependency contract: ${contractPath}`];
  const contract = parseJsonFile(contractPath, CONTRACT_FILENAME);
  const packageJson = parseJsonFile(packagePath, 'package.json');

  errors.push(...validateContractShape(contract));
  if (isStringRecord(contract?.dependencies) && isStringRecord(contract?.devDependencies)) {
    errors.push(...validatePackageVersions(contract, packageJson));
    errors.push(...validateSourceCoverage(contract, collectExternalSourceImports(absoluteRoot)));
  }
  errors.push(...validateSourcePackaging(absoluteRoot));
  return errors;
}

export function assertConsumerDependencyContract(rootDir = process.cwd()) {
  const errors = validateConsumerDependencyContract(rootDir);
  if (errors.length > 0) {
    throw new Error(`Consumer dependency contract validation failed:\n- ${errors.join('\n- ')}`);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    assertConsumerDependencyContract(process.cwd());
    console.log(`${CONTRACT_FILENAME} matches shipped source, package.json, and source distribution metadata.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
