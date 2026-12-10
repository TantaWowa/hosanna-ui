#!/usr/bin/env node
/* eslint-disable no-console */
'use strict';

const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const moduleBuiltin = require('module');

const GIT_STDOUT_MAX_BUFFER = 64 * 1024 * 1024;

function requireFromProject(moduleName) {
  try {
    return require(moduleName);
  } catch (firstError) {
    const projectPackageJson = path.resolve(process.cwd(), 'package.json');
    if (fs.existsSync(projectPackageJson)) {
      try {
        return moduleBuiltin.createRequire(projectPackageJson)(moduleName);
      } catch (_secondError) {
        // Fall through to the original, clearer error from the skill location.
      }
    }
    throw firstError;
  }
}

const { SourceMapConsumer } = requireFromProject('source-map');

function readFlagValue(args, index, flagName) {
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${flagName} requires a value.`);
  }
  return value;
}

function parseIntegerFlag(value, flagName, validate) {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${flagName} must be an integer.`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !validate(parsed)) {
    throw new Error(`${flagName} has an invalid value: ${value}`);
  }
  return parsed;
}

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {
    mapRoot: 'platforms/roku/src/components',
    context: 4,
    maxSnippets: 200,
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--base') {
      out.base = readFlagValue(args, i, arg);
      i += 1;
    } else if (arg === '--map-root') {
      out.mapRoot = readFlagValue(args, i, arg);
      i += 1;
    } else if (arg === '--context') {
      out.context = parseIntegerFlag(readFlagValue(args, i, arg), arg, value => value >= 0);
      i += 1;
    } else if (arg === '--max-snippets') {
      out.maxSnippets = parseIntegerFlag(readFlagValue(args, i, arg), arg, value => value > 0);
      i += 1;
    }
    else if (arg === '--include-worktree') out.includeWorktree = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return out;
}

function usage() {
  console.log(`Usage:
  node .agents/skills/pr-brightscript-map-check/scripts/inspect-pr-brightscript.js --base <ref> [options]

Options:
  --map-root <dir>      Directory containing generated .brs.map files. Default: platforms/roku/src/components
  --context <n>         BrightScript context lines around mapped generated lines. Default: 4
  --max-snippets <n>    Maximum snippets to print. Default: 200
  --include-worktree    Also include uncommitted local changed lines against HEAD`);
}

function execGit(args) {
  return childProcess.execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: GIT_STDOUT_MAX_BUFFER,
  });
}

function repoRoot() {
  return execGit(['rev-parse', '--show-toplevel']).trim();
}

function normalizeAbs(filePath) {
  return path.resolve(filePath).replace(/\\/g, '/');
}

function addLineRange(changed, currentFile, start, count) {
  if (count === 0) return;
  const lines = changed.get(currentFile);
  for (let offset = 0; offset < count; offset += 1) {
    lines.add(start + offset);
  }
}

function parseDiffIntoChanged(diff, changed) {
  let currentFile = null;

  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice('+++ b/'.length);
      if (!currentFile.endsWith('.ts') && !currentFile.endsWith('.tsx')) currentFile = null;
      else if (!changed.has(currentFile)) changed.set(currentFile, new Set());
      continue;
    }

    if (!currentFile || !line.startsWith('@@')) continue;
    const match = line.match(/\+(\d+)(?:,(\d+))?/);
    if (!match) continue;

    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    addLineRange(changed, currentFile, start, count);
  }
}

function parseChangedLines(base, includeWorktree) {
  const changed = new Map();
  const branchDiff = execGit(['diff', '--unified=0', '--no-ext-diff', `${base}...HEAD`]);
  parseDiffIntoChanged(branchDiff, changed);

  if (includeWorktree) {
    const worktreeDiff = execGit(['diff', '--unified=0', '--no-ext-diff', 'HEAD']);
    parseDiffIntoChanged(worktreeDiff, changed);
  }

  return changed;
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(fullPath, predicate, out);
    else if (predicate(fullPath)) out.push(fullPath);
  }
  return out;
}

function lineAt(lines, lineNumber) {
  return lines[lineNumber - 1] || '';
}

function sourceCandidates(root, source) {
  const normalized = source.replace(/\\/g, '/');
  const candidates = new Set();
  if (path.isAbsolute(normalized)) candidates.add(normalizeAbs(normalized));
  candidates.add(normalizeAbs(path.resolve(root, normalized)));
  candidates.add(normalizeAbs(path.resolve(root, normalized.replace(/^\.\.\//, ''))));
  return candidates;
}

async function collectMappings(root, mapFiles, changed) {
  const changedByAbs = new Map();
  for (const [rel, lines] of changed) {
    changedByAbs.set(normalizeAbs(path.resolve(root, rel)), { rel, lines });
  }

  const hits = [];

  for (const mapFile of mapFiles) {
    const raw = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
    await SourceMapConsumer.with(raw, null, consumer => {
      consumer.eachMapping(mapping => {
        if (!mapping.source || !mapping.originalLine || !mapping.generatedLine) return;

        for (const candidate of sourceCandidates(root, mapping.source)) {
          const changedEntry = changedByAbs.get(candidate);
          if (!changedEntry || !changedEntry.lines.has(mapping.originalLine)) continue;

          const brsFile = mapFile.replace(/\.map$/, '');
          hits.push({
            sourceRel: changedEntry.rel,
            sourceAbs: candidate,
            sourceLine: mapping.originalLine,
            generatedFile: brsFile,
            generatedLine: mapping.generatedLine,
            generatedColumn: mapping.generatedColumn || 0,
            name: mapping.name || '',
          });
          break;
        }
      });
    });
  }

  hits.sort((a, b) => {
    const fileCompare = a.generatedFile.localeCompare(b.generatedFile);
    if (fileCompare !== 0) return fileCompare;
    return a.generatedLine - b.generatedLine || a.generatedColumn - b.generatedColumn;
  });

  const seen = new Set();
  return hits.filter(hit => {
    const key = `${hit.sourceAbs}:${hit.sourceLine}:${hit.generatedFile}:${hit.generatedLine}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function printSummary(root, changed, mapFiles, hits) {
  const changedFiles = Array.from(changed.keys());
  console.log(`Repository: ${root}`);
  console.log(`Changed TS files: ${changedFiles.length}`);
  console.log(`Source maps scanned: ${mapFiles.length}`);
  console.log(`Mapped generated line hits: ${hits.length}`);

  const mappedSources = new Set(hits.map(hit => hit.sourceRel));
  const unmapped = changedFiles.filter(file => !mappedSources.has(file));
  if (unmapped.length > 0) {
    console.log('\nChanged TS files with no mapped generated lines:');
    for (const file of unmapped) console.log(`- ${file}`);
  }
}

function printSnippets(hits, context, maxSnippets) {
  const lineCache = new Map();
  const printableHits = hits.filter(hit => fs.existsSync(hit.generatedFile));
  const missingGeneratedFiles = hits.length - printableHits.length;
  const hitsToPrint = printableHits.slice(0, maxSnippets);

  for (const hit of hitsToPrint) {
    let lines = lineCache.get(hit.generatedFile);
    if (!lines) {
      lines = fs.readFileSync(hit.generatedFile, 'utf8').split(/\r?\n/);
      lineCache.set(hit.generatedFile, lines);
    }

    const start = Math.max(1, hit.generatedLine - context);
    const end = Math.min(lines.length, hit.generatedLine + context);
    console.log('\n---');
    console.log(`Source: ${hit.sourceAbs}:${hit.sourceLine}`);
    console.log(`Generated: ${normalizeAbs(hit.generatedFile)}:${hit.generatedLine}${hit.name ? ` (${hit.name})` : ''}`);

    for (let lineNumber = start; lineNumber <= end; lineNumber += 1) {
      const marker = lineNumber === hit.generatedLine ? '>' : ' ';
      console.log(`${marker} ${String(lineNumber).padStart(5, ' ')} | ${lineAt(lines, lineNumber)}`);
    }
  }

  if (missingGeneratedFiles > 0) {
    console.log(`\nSkipped ${missingGeneratedFiles} mapped snippet${missingGeneratedFiles === 1 ? '' : 's'} because the generated .brs file was missing.`);
  }

  if (printableHits.length > hitsToPrint.length) {
    console.log(`\nTruncated: printed ${hitsToPrint.length} of ${printableHits.length} printable mapped snippets. Re-run with --max-snippets for more.`);
  }
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    usage();
    return;
  }
  if (!args.base) {
    usage();
    process.exitCode = 1;
    return;
  }

  const root = repoRoot();
  process.chdir(root);

  const changed = parseChangedLines(args.base, args.includeWorktree);
  const mapRoot = path.resolve(root, args.mapRoot);
  const mapFiles = walkFiles(mapRoot, file => file.endsWith('.brs.map'));
  const hits = await collectMappings(root, mapFiles, changed);

  printSummary(root, changed, mapFiles, hits);
  printSnippets(hits, args.context, args.maxSnippets);
}

main().catch(error => {
  console.error(error.stack || error.message || String(error));
  process.exit(1);
});
