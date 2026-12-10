import { readFile, writeFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';

const appConfigPath = process.argv[2] ??
  'platforms/roku/src/assets/meta/app.config.roku.json';
const maxBytes = 500_000;

const parsed = JSON.parse(await readFile(appConfigPath, 'utf8'));
const compact = `${JSON.stringify(parsed)}\n`;
const compactBytes = Buffer.byteLength(compact);

if (compactBytes > maxBytes) {
  throw new Error(
    `Compacted Roku AppConfig is ${compactBytes} bytes; expected at most ${maxBytes}.`
  );
}

await writeFile(appConfigPath, compact);
console.log(`Compacted Roku AppConfig: ${appConfigPath} (${compactBytes} bytes)`);
