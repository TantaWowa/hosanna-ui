#!/usr/bin/env node
// emit-for: resolve a TypeScript source line to its emitted BrightScript.
//
// Usage:
//   node scripts/emit-for.mjs --file src/hosanna-ui/lib/BaseApp.ts --line 360 [--context 6] [--maps platforms/roku/src]
//
// Scans .brs.map files under the maps root (default: platforms/roku/src),
// finds the map whose `sources` contains the given TS file, then prints the
// generated BRS lines mapped from the requested source line.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { SourceMapConsumer } = require('source-map');

function parseArgs(argv) {
  const args = { context: 6, maps: 'platforms/roku/src' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file') args.file = argv[++i];
    else if (a === '--line') args.line = Number(argv[++i]);
    else if (a === '--context') args.context = Number(argv[++i]);
    else if (a === '--maps') args.maps = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function findMapFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (entry.endsWith('.brs.map')) out.push(p);
    }
  };
  walk(root);
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.file || !args.line) {
    console.log('Usage: node scripts/emit-for.mjs --file <ts-file> --line <n> [--context 6] [--maps platforms/roku/src]');
    process.exit(args.help ? 0 : 1);
  }

  const tsPath = resolve(args.file);
  const mapsRoot = resolve(args.maps);
  if (!existsSync(mapsRoot)) {
    console.error(`maps root not found: ${mapsRoot} (build the roku target first)`);
    process.exit(1);
  }

  let found = false;
  for (const mapPath of findMapFiles(mapsRoot)) {
    const raw = JSON.parse(readFileSync(mapPath, 'utf8'));
    if (!raw.sources?.some((s) => resolve(s) === tsPath)) continue;

    const consumer = await new SourceMapConsumer(raw);
    const source = raw.sources.find((s) => resolve(s) === tsPath);
    const positions = consumer.allGeneratedPositionsFor({ source, line: args.line });
    consumer.destroy();

    if (positions.length === 0) continue;
    found = true;

    const brsPath = mapPath.replace(/\.map$/, '');
    const brsLines = existsSync(brsPath) ? readFileSync(brsPath, 'utf8').split('\n') : null;
    const genLines = [...new Set(positions.map((p) => p.line).filter(Boolean))].sort((a, b) => a - b);

    console.log(`\n# ${args.file}:${args.line}  →  ${brsPath}`);
    console.log(`# generated lines: ${genLines.join(', ')}`);
    if (!brsLines) {
      console.log('# (brs file missing, cannot print content)');
      continue;
    }
    const lo = Math.max(1, genLines[0] - args.context);
    const hi = Math.min(brsLines.length, genLines[genLines.length - 1] + args.context);
    for (let n = lo; n <= hi; n++) {
      const marker = genLines.includes(n) ? '>' : ' ';
      console.log(`${marker} ${String(n).padStart(6)}  ${brsLines[n - 1]}`);
    }
  }

  if (!found) {
    console.error(`no generated positions found for ${args.file}:${args.line} under ${mapsRoot}`);
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
