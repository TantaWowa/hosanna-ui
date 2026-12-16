// A render mode selects the package at build time. Never branch in the app.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [build, output, mode, sample] = process.argv.slice(2);
const hermes = mode === 'hermes';
if (!build || !output || !['hsc', 'hsc-demand', 'hermes'].includes(mode) || process.argv.length > 6) {
  throw new Error('Supply BUILD NEW_OUTPUT hsc|hsc-demand|hermes [mixed|sticky|handover]');
}
const src = path.resolve(build, hermes ? 'hermes/dist-build/pkg-dir' : 'hsc/platforms/roku/src');
const dest = path.resolve(output);
const repo = path.resolve(import.meta.dirname, '../../../..');
if (dest === repo || dest.startsWith(repo + '/') || dest.startsWith(src + '/')) throw new Error('Use a new external directory');
const title = await readFile(path.join(src, 'live-title.txt'), 'utf8');
if (title === 'mixed' ? !['mixed', 'sticky', 'handover'].includes(sample) : title !== 'THE NIGHT SKY' || sample !== undefined) {
  throw new Error('Choose a named screen for --samples builds only');
}
await mkdir(dest);
await cp(src, dest, {recursive: true});
if (mode === 'hsc-demand') {
  await cp(path.join(import.meta.dirname, 'host/HscDemand.brs'), path.join(dest, 'components/Driver.brs'));
}
if (sample) await writeFile(path.join(dest, 'live-title.txt'), sample);
