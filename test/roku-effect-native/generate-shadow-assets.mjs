// Generate deterministic fixture images through the owning toolchain compiler.
// The native scene only composes Rectangle, Effect, Poster and Label nodes.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generation } from '@tantawowa/hosanna-tools';
import sharp from 'sharp';
import { createEffectPresets, createNativeEffectFixture, gain } from './shadow-effect-fixtures.mjs';

const source = JSON.parse(await readFile(new URL('./shadow-source.json', import.meta.url), 'utf8'));
const shapes = {};
for (const preset of source.presets) {
  shapes[`${preset.id}Surface`] = preset.surface;
  if (preset.backdropProbe) {
    shapes[`${preset.id}WideSurface`] = { ...preset.surface, width: 688 };
  }
  shapes[`${preset.id}Reference`] = { ...preset.surface, shadows: preset.shadows };
  shapes[`${preset.id}Shadow`] = {
    ...preset.surface,
    fillColor: '#00000000',
    strokeWidth: 0,
    shadows: preset.shadows.filter(shadow => !shadow.inset),
  };
  const stronger = preset.shadows.map(shadow => shadow.inset ? shadow : { ...shadow, color: gain(shadow.color, 4) });
  shapes[`${preset.id}DiagnosticReference`] = { ...preset.surface, shadows: stronger };
  shapes[`${preset.id}DiagnosticShadow`] = {
    ...shapes[`${preset.id}Shadow`], shadows: stronger.filter(shadow => !shadow.inset),
  };
}
const result = await generation.shapes.compile({
  shapes,
  bundleId: 'native-button-shadow-rig',
  defaultDelivery: 'embedded',
  embeddedAssetRoot: 'images/shadow-comparison',
});
const destination = new URL('./app/images/shadow-comparison/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const asset of result.generatedAssets) {
  await writeFile(new URL(basename(asset.path), destination), asset.buffer);
}
for (const preset of source.presets) {
  if (!preset.icon) continue;
  await sharp(fileURLToPath(new URL(preset.icon.source, import.meta.url)))
    .png().toFile(fileURLToPath(new URL(`./app/${preset.icon.uri.slice(5)}`, import.meta.url)));
}
const fixture = {

  compiled: result.compiledShapes,
  presets: createEffectPresets(source),
};
await writeFile(new URL('./app/shadows.json', import.meta.url), JSON.stringify(fixture, undefined, 2) + '\n');
await writeFile(new URL('./app/native-shadows.json', import.meta.url), JSON.stringify(createNativeEffectFixture(source), undefined, 2) + '\n');
console.log(`Generated ${result.generatedAssets.length} shadow comparison assets and native Effect fixture data.`);
