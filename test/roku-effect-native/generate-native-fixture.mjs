// This prepares JSON settings only. It does not compile shapes or create images.
import { readFile, writeFile } from 'node:fs/promises';
import { createNativeEffectFixture } from './shadow-effect-fixtures.mjs';
const source = JSON.parse(await readFile(new URL('./shadow-source.json', import.meta.url), 'utf8'));
await writeFile(new URL('./app/native-shadows.json', import.meta.url), JSON.stringify(createNativeEffectFixture(source), undefined, 2) + '\n');
console.log('Prepared native Effect settings; no images or masks generated.');
