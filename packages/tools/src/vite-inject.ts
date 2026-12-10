import fs from 'fs';
import path from 'path';
import ts from 'typescript';

export interface HosannaInjectPluginOptions {
  /** Override `transpileOptions.lazyInject`. When omitted, read from hsconfig JSON (default `false`). */
  lazyInject?: boolean;
  /** Explicit path to an hsconfig JSON file (relative to Vite `root` or absolute). */
  hsconfigPath?: string;
  /** Override the import specifier used for `AppUtils`. */
  appUtilsImportPath?: string;
}

export interface TransformEagerInjectOptions {
  lazyInject?: boolean;
  filePath?: string;
  appUtilsImportPath?: string;
}

type InjectTransformPlugin = {
  name: string;
  enforce: 'pre';
  configResolved?(config: { root: string }): void;
  transform(code: string, id: string): { code: string; map: null } | null;
};

const DEFAULT_HSCONFIG_CANDIDATES = [
  'hsconfig.json',
  'platforms/hsconfig-roku.dev.json',
  'platforms/hsconfig-roku.json',
  'platforms/hsconfig-roku.prod.json',
];

const APP_UTILS_ALIAS = '__hsInjectAppUtils';
const DEFAULT_APP_UTILS_IMPORT = '@hs-src/hosanna-bridge-core/AppUtils';
const DECORATOR_MODULE_RE = /(?:^|\/)decorators(?:\.[cm]?[jt]s)?$/;
const TS_FILE_RE = /\.[cm]?tsx?$/;
const EXCLUDE_FROM_ROKU_RE = /hs:exclude-from-platform\s+roku\b/i;
const WEB_BRIDGE_TARGET_RE = /(?:^|[\\/])hosanna-bridge-targets[\\/]web[\\/]/;

interface TextEdit {
  start: number;
  end: number;
  replacement: string;
}

export function resolveLazyInjectFromHsconfig(projectRoot: string, hsconfigPath?: string): boolean {
  const explicit = hsconfigPath?.trim()
    || process.env.HS_HSCONFIG?.trim()
    || process.env.HOSANNA_HSCONFIG?.trim();

  const candidates = explicit
    ? [path.resolve(projectRoot, explicit)]
    : DEFAULT_HSCONFIG_CANDIDATES.map((candidate) => path.resolve(projectRoot, candidate));

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
      continue;
    }
    try {
      const content = fs.readFileSync(candidate, 'utf8');
      const parsed = ts.parseConfigFileTextToJson(candidate, content);
      if (parsed.error || !parsed.config || typeof parsed.config !== 'object') {
        return false;
      }
      const transpileOptions = (parsed.config as { transpileOptions?: { lazyInject?: unknown } }).transpileOptions;
      return transpileOptions?.lazyInject === true;
    } catch {
      return false;
    }
  }
  return false;
}

function findInjectImports(sourceFile: ts.SourceFile): { localNames: Set<string>; specifier: string } | undefined {
  const localNames = new Set<string>();
  let firstSpecifier: string | undefined;

  for (const stmt of sourceFile.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) {
      continue;
    }
    const specifier = stmt.moduleSpecifier.text;
    if (!DECORATOR_MODULE_RE.test(specifier)) {
      continue;
    }
    const namedBindings = stmt.importClause?.namedBindings;
    if (!namedBindings || !ts.isNamedImports(namedBindings)) {
      continue;
    }
    for (const element of namedBindings.elements) {
      const importedName = element.propertyName?.text ?? element.name.text;
      if (importedName === 'inject') {
        localNames.add(element.name.text);
        if (!firstSpecifier) {
          firstSpecifier = specifier;
        }
      }
    }
  }

  return firstSpecifier ? { localNames, specifier: firstSpecifier } : undefined;
}

function resolveAppUtilsImportPath(injectSpecifier: string, filePath?: string, explicitOverride?: string): string {
  if (explicitOverride) {
    return explicitOverride;
  }
  if (injectSpecifier.startsWith('@hs-src/')) {
    return DEFAULT_APP_UTILS_IMPORT;
  }
  if (/\/hosanna-bridge-core\/decorators(?:\.[cm]?[jt]s)?$/.test(injectSpecifier)) {
    return injectSpecifier.replace(/\/decorators(\.[cm]?[jt]s)?$/, '/AppUtils$1');
  }
  if (/\/hosanna-bridge-lib\/decorators(?:\.[cm]?[jt]s)?$/.test(injectSpecifier)) {
    return injectSpecifier.replace(/\/hosanna-bridge-lib\/decorators(\.[cm]?[jt]s)?$/, '/hosanna-bridge-core/AppUtils$1');
  }
  if (injectSpecifier.startsWith('.') && filePath) {
    const resolvedDir = path.dirname(path.resolve(path.dirname(filePath), injectSpecifier));
    if (fs.existsSync(path.join(resolvedDir, 'AppUtils.ts')) || fs.existsSync(path.join(resolvedDir, 'AppUtils.js'))) {
      return injectSpecifier.replace(/decorators(\.[cm]?[jt]s)?$/, 'AppUtils$1');
    }
  }
  return DEFAULT_APP_UTILS_IMPORT;
}

function parseInjectDecoratorArgs(call: ts.CallExpression, propertyName: string): { key: string; eager: boolean } {
  const args = call.arguments;
  const firstArg = args[0];
  let key = propertyName;
  let optionsArg: ts.Expression | undefined;

  if (firstArg && (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg))) {
    key = firstArg.text || propertyName;
    optionsArg = args[1];
  } else if (firstArg && ts.isObjectLiteralExpression(firstArg)) {
    optionsArg = firstArg;
  } else {
    optionsArg = args[1];
  }

  let eager = false;
  if (optionsArg && ts.isObjectLiteralExpression(optionsArg)) {
    for (const prop of optionsArg.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const propName = ts.isIdentifier(prop.name)
        ? prop.name.text
        : ts.isStringLiteral(prop.name)
          ? prop.name.text
          : undefined;
      if (propName === 'eager') {
        eager = prop.initializer.kind === ts.SyntaxKind.TrueKeyword;
      }
    }
  }

  return { key, eager };
}

function hasDisallowedPropertyModifier(node: ts.PropertyDeclaration): boolean {
  const flags = ts.getCombinedModifierFlags(node);
  return Boolean(
    flags & (ts.ModifierFlags.Static | ts.ModifierFlags.Abstract | ts.ModifierFlags.Ambient)
  );
}

function hasFileLevelExcludeFromRoku(code: string): boolean {
  const lines = code.split(/\r?\n/);
  let inBlockComment = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (inBlockComment) {
      if (EXCLUDE_FROM_ROKU_RE.test(line)) return true;
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (EXCLUDE_FROM_ROKU_RE.test(line)) return true;
      inBlockComment = !trimmed.includes('*/');
      continue;
    }
    if (trimmed === '' || trimmed.startsWith('//')) {
      if (EXCLUDE_FROM_ROKU_RE.test(line)) return true;
      continue;
    }
    const beforeLineComment = line.split('//')[0];
    const codePart = beforeLineComment.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (codePart && codePart !== '*' && !codePart.startsWith('*')) {
      return false;
    }
    if (EXCLUDE_FROM_ROKU_RE.test(line)) return true;
  }
  return false;
}

function hasLeadingExcludeFromRoku(code: string, pos: number): boolean {
  const ranges = ts.getLeadingCommentRanges(code, pos);
  return Boolean(ranges?.some((range) => EXCLUDE_FROM_ROKU_RE.test(code.slice(range.pos, range.end))));
}

function preserveNewlines(slice: string): string {
  return slice.replace(/[^\r\n]/g, '');
}

export function transformEagerInjectSource(
  code: string,
  options: TransformEagerInjectOptions = {},
): { code: string; map: null } | null {
  if (!code.includes('@')) {
    return null;
  }
  if (options.filePath && WEB_BRIDGE_TARGET_RE.test(options.filePath)) {
    return null;
  }
  if (hasFileLevelExcludeFromRoku(code)) {
    return null;
  }

  const fileName = options.filePath ?? 'module.ts';
  const scriptKind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, scriptKind);
  const injectImports = findInjectImports(sourceFile);
  if (!injectImports) {
    return null;
  }

  const lazyInject = options.lazyInject === true;
  const edits: TextEdit[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isClassLike(node) && hasLeadingExcludeFromRoku(code, node.getFullStart())) {
      return;
    }
    if (ts.isPropertyDeclaration(node) && !hasDisallowedPropertyModifier(node)) {
      const propName = ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)
        ? node.name.text
        : undefined;
      const decorators = ts.getDecorators(node);
      if (propName && decorators?.length) {
        const injectDecorator = decorators.find((decorator) =>
          ts.isCallExpression(decorator.expression)
          && ts.isIdentifier(decorator.expression.expression)
          && injectImports.localNames.has(decorator.expression.expression.text)
        );
        if (
          injectDecorator
          && ts.isCallExpression(injectDecorator.expression)
          && !hasLeadingExcludeFromRoku(code, node.getFullStart())
          && !hasLeadingExcludeFromRoku(code, injectDecorator.getFullStart())
        ) {
          const { key, eager } = parseInjectDecoratorArgs(injectDecorator.expression, propName);
          if (!lazyInject || eager) {
            const decStart = injectDecorator.getStart(sourceFile);
            const decEnd = injectDecorator.getEnd();
            edits.push({
              start: decStart,
              end: decEnd,
              replacement: preserveNewlines(code.slice(decStart, decEnd)),
            });

            if (node.exclamationToken) {
              edits.push({
                start: node.exclamationToken.getStart(sourceFile),
                end: node.exclamationToken.getEnd(),
                replacement: '',
              });
            }

            const resolveExpr = `${APP_UTILS_ALIAS}.resolve(${JSON.stringify(key)})`;
            if (node.initializer) {
              edits.push({
                start: node.initializer.getStart(sourceFile),
                end: node.initializer.getEnd(),
                replacement: resolveExpr,
              });
            } else {
              const anchor = node.type ?? node.questionToken ?? node.exclamationToken ?? node.name;
              const insertPos = anchor.getEnd();
              edits.push({
                start: insertPos,
                end: insertPos,
                replacement: ` = ${resolveExpr}`,
              });
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  if (edits.length === 0) {
    return null;
  }

  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let output = code;
  for (const edit of edits) {
    output = output.slice(0, edit.start) + edit.replacement + output.slice(edit.end);
  }

  const appUtilsPath = resolveAppUtilsImportPath(injectImports.specifier, options.filePath, options.appUtilsImportPath);
  const trailingNewline = output.endsWith('\n') ? '' : '\n';
  output += `${trailingNewline}import { AppUtils as ${APP_UTILS_ALIAS} } from ${JSON.stringify(appUtilsPath)};\n`;

  return { code: output, map: null };
}

export function hosannaInjectPlugin(options: HosannaInjectPluginOptions = {}): InjectTransformPlugin {
  let lazyInject = options.lazyInject === true;
  const hasExplicitLazyInject = options.lazyInject !== undefined;

  return {
    name: 'hosanna-inject',
    enforce: 'pre',
    configResolved(config) {
      if (!hasExplicitLazyInject) {
        lazyInject = resolveLazyInjectFromHsconfig(config.root, options.hsconfigPath);
      }
    },
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if (!TS_FILE_RE.test(cleanId) || cleanId.endsWith('.d.ts')) {
        return null;
      }
      if (!code.includes('@')) {
        return null;
      }
      return transformEagerInjectSource(code, {
        lazyInject,
        filePath: cleanId,
        appUtilsImportPath: options.appUtilsImportPath,
      });
    },
  };
}
