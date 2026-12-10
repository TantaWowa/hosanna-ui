import * as fs from 'fs';
import * as path from 'path';
import { SourceMapConsumer } from 'source-map';
import type { RawSourceMap } from 'source-map';

/** Matches stack lines like: at fn() As Dynamic (src/components/source_3.brs:6404) */
const STACK_LINE_RE = /(\s*at\s+.+?)\s*\(([^)]+):(\d+)\)\s*$/;

/** Matches Roku backtrace format: file/line: pkg:/components/source_0.brs(7475) */
const ROKU_FILE_LINE_RE = /^(\s*file\/line:\s*)(.+?\.brs)\((\d+)\)\s*$/;

/** Matches Roku compile error format: ... in pkg:/components/source_3.brs(4710) */
const ROKU_COMPILE_ERROR_RE = /^(.+?)\s+in\s+(.+?\.brs)\((\d+)\)\s*$/;

/** Matches generated BrightScript references anywhere in a line: source_0.brs:123 or pkg:/components/source_0.brs:123 */
const BRS_COLON_REF_RE = /((?:pkg:\/)?(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.brs):(\d+)\b/g;

export interface ResolvedPosition {
  source: string | null;
  line: number | null;
  column: number | null;
}

export async function resolvePosition(
  mapPath: string,
  line: number,
  column: number
): Promise<ResolvedPosition> {
  const absPath = path.isAbsolute(mapPath) ? mapPath : path.resolve(process.cwd(), mapPath);
  if (!fs.existsSync(absPath)) {
    return { source: null, line: null, column: null };
  }
  const raw = JSON.parse(fs.readFileSync(absPath, 'utf8')) as RawSourceMap;
  return SourceMapConsumer.with(raw, null, consumer => {
    const pos = consumer.originalPositionFor({
      line,
      column,
      bias: SourceMapConsumer.GREATEST_LOWER_BOUND,
    });
    return {
      source: pos.source,
      line: pos.line,
      column: pos.column,
    };
  });
}

export function resolveMapPath(stackPath: string, sourceRoot: string): string {
  const root = path.isAbsolute(sourceRoot) ? sourceRoot : path.resolve(process.cwd(), sourceRoot);
  const baseDir = path.dirname(root);
  let normalized = stackPath.replace(/\\/g, '/');

  // Strip pkg:/ prefix - Roku uses pkg:/path for packaged files; path is relative to package root
  if (normalized.startsWith('pkg:/')) {
    normalized = normalized.slice(5);
    const brsPath = path.join(root, normalized);
    return path.normalize(brsPath + '.map');
  }

  if (!normalized.includes('/')) {
    const directMapPath = path.normalize(path.join(root, normalized) + '.map');
    if (fs.existsSync(directMapPath)) return directMapPath;

    const componentsMapPath = path.normalize(path.join(root, 'components', normalized) + '.map');
    if (fs.existsSync(componentsMapPath)) return componentsMapPath;
  }

  const brsPath = path.isAbsolute(normalized)
    ? normalized
    : path.join(baseDir, normalized);
  return path.normalize(brsPath + '.map');
}

function formatMapping(brsPath: string, brsLine: number, pos: ResolvedPosition): string {
  if (!pos.source || pos.line == null) return '';
  const tsPath = pos.source.replace(/\\/g, '/');
  const tsRel = tsPath.includes('/src/') ? tsPath.replace(/^.*\/src\//, 'src/') : tsPath.split(/[/\\]/).pop() ?? tsPath;
  const tsCol = pos.column != null && pos.column > 0 ? `:${pos.column}` : '';
  const brsNorm = brsPath.replace(/\\/g, '/');
  const brsRel = brsNorm.includes('/src/') ? brsNorm.replace(/^.*\/src\//, 'src/') : brsNorm.split(/[/\\]/).pop() ?? brsNorm;
  return `${brsRel}:${brsLine} -> ${tsRel}:${pos.line}${tsCol}`;
}

export async function processLine(line: string, sourceRoot: string): Promise<string> {
  const stripped = line.replace(/\r/g, '');

  // Try Roku backtrace format first: file/line: pkg:/path.brs(line)
  const rokuMatch = stripped.match(ROKU_FILE_LINE_RE);
  if (rokuMatch) {
    const [, prefix, filePath, lineNum] = rokuMatch;
    const lineNo = parseInt(lineNum, 10);
    if (!isNaN(lineNo)) {
      const mapPath = resolveMapPath(filePath, sourceRoot);
      const pos = await resolvePosition(mapPath, lineNo, 0);
      const mapping = formatMapping(filePath, lineNo, pos);
      if (mapping) return `${prefix}${mapping}`;
    }
    return stripped;
  }

  // Try Roku compile error format: ... in pkg:/path.brs(line)
  const compileMatch = stripped.match(ROKU_COMPILE_ERROR_RE);
  if (compileMatch) {
    const [, prefix, filePath, lineNum] = compileMatch;
    const lineNo = parseInt(lineNum, 10);
    if (!isNaN(lineNo)) {
      const mapPath = resolveMapPath(filePath, sourceRoot);
      const pos = await resolvePosition(mapPath, lineNo, 0);
      const mapping = formatMapping(filePath, lineNo, pos);
      if (mapping) return `${prefix} in ${mapping}`;
    }
    return stripped;
  }

  // Fall back to at fn() (path:line) format
  const m = stripped.match(STACK_LINE_RE);
  if (!m) return replaceInlineColonRefs(stripped, sourceRoot);

  const [, prefix, filePath, lineNum] = m;
  const lineNo = parseInt(lineNum, 10);
  if (isNaN(lineNo)) return stripped;

  const mapPath = resolveMapPath(filePath, sourceRoot);
  const pos = await resolvePosition(mapPath, lineNo, 0);
  const mapping = formatMapping(filePath, lineNo, pos);

  return mapping ? `${prefix} (${mapping})` : stripped;
}

async function replaceInlineColonRefs(line: string, sourceRoot: string): Promise<string> {
  const matches = Array.from(line.matchAll(BRS_COLON_REF_RE));
  if (matches.length === 0) return line;

  let output = '';
  let lastIndex = 0;
  for (const match of matches) {
    const fullMatch = match[0];
    const filePath = match[1];
    const lineNum = match[2];
    const index = match.index ?? 0;
    output += line.slice(lastIndex, index);

    if (line.slice(index + fullMatch.length).startsWith(' -> ')) {
      output += fullMatch;
      lastIndex = index + fullMatch.length;
      continue;
    }

    const lineNo = parseInt(lineNum, 10);
    if (isNaN(lineNo)) {
      output += fullMatch;
      lastIndex = index + fullMatch.length;
      continue;
    }

    const mapPath = resolveMapPath(filePath, sourceRoot);
    const pos = await resolvePosition(mapPath, lineNo, 0);
    const mapping = formatMapping(filePath, lineNo, pos);
    output += mapping || fullMatch;
    lastIndex = index + fullMatch.length;
  }

  output += line.slice(lastIndex);
  return output;
}

export async function processText(text: string, sourceRoot: string): Promise<string> {
  const lines = text.split('\n');
  const processed: string[] = [];
  for (const line of lines) {
    processed.push(await processLine(line, sourceRoot));
  }
  return processed.join('\n');
}

export type StackResolverTransform = (line: string) => Promise<string>;

export function createStackResolverTransform(sourceRoot: string): StackResolverTransform {
  return (line: string) => processLine(line, sourceRoot);
}
