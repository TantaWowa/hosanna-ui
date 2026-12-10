// Prepare fixture inputs through Hosanna Tools, then copy them into the proof app.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const fixtureArgument = process.argv.indexOf('--fixture-root');
const fixtureRoot = fixtureArgument === -1
  ? new URL('../../test/roku-effect-native/', import.meta.url)
  : pathToFileURL(resolve(process.argv[fixtureArgument + 1]) + '/');
execFileSync(process.execPath, [fileURLToPath(new URL('generate-shadow-assets.mjs', fixtureRoot))], { stdio: 'inherit' });
const nativeRoot = new URL('app/', fixtureRoot);
const configPath = new URL('../assets/meta/app.config.json', import.meta.url);
const source = JSON.parse(await readFile(new URL('shadows.json', nativeRoot), 'utf8'));
const configText = await readFile(configPath, 'utf8');
const config = JSON.parse(configText);
const effects = config.theme.effects;
for (const key of Object.keys(effects)) if (key.startsWith('buttonShadow-')) delete effects[key];
function effect(key, value) {
  effects[`buttonShadow-${key}`] = value;
  return `buttonShadow-${key}`;
}
const presets = source.presets.map(preset => {
  const { id, surface } = preset;
  const radius = surface.cornerRadius;
  const stroke = surface.strokeWidth;
  return {
    id, title: preset.title,
    text: preset.text, textColor: preset.textColor, surface,
    backdropProbe: preset.backdropProbe === true,
    icon: preset.icon,
    surfaceEffect: effect(`${id}-surface`, {
      borderRadius: [Math.max(0, radius - stroke)], borderWidth: stroke,
      borderPadding: 0, borderColor: surface.strokeColor,
    }),
    backdropEffect: effect(`${id}-backdrop`, { borderRadius: [radius] }),
    leftStripeEffect: effect(`${id}-stripe-left`, { borderRadius: [radius, 0, 0, radius] }),
    rightStripeEffect: effect(`${id}-stripe-right`, { borderRadius: [0, radius, radius, 0] }),
    shadows: [preset.outerShadows, preset.diagnosticOuterShadows].map((shadows, mode) =>
      shadows.map((shadow, index) => ({
        x: shadow.x, y: shadow.y, blur: shadow.blur, spread: shadow.spread,
        linearEffect: effect(`${id}-${mode}-${index}-linear`, shadow.linearEffect),
        radialEffect: effect(`${id}-${mode}-${index}-radial`, shadow.radialEffect),
      }))),
    rings: preset.bevel.rings.map((ring, index) => ({
      width: ring.width, effect: effect(`${id}-ring-${index}`, ring.effect),
    })),
    glowEffect: preset.bevel.glowEffect ? effect(`${id}-glow`, preset.bevel.glowEffect) : undefined,
  };
});
effect('arrow', { borderRadius: [4] });
// Preserve the native host's reviewed pixels; only their package location changes.
const assetUris = new Set();
function relocate(value) {
  if (typeof value === 'string' && value.startsWith('pkg:/images/shadow-comparison/')) {
    assetUris.add(value);
    return value.replace('pkg:/images/shadow-comparison/', 'pkg:/assets/images/rigs/button-shadows/');
  }
  if (Array.isArray(value)) return value.map(relocate);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, relocate(item)]));
  return value;
}
config.buttonShadowFixtures = relocate({ presets, compiled: source.compiled });
const destination = new URL('../assets/images/rigs/button-shadows/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const uri of assetUris) await copyFile(new URL(uri.slice(5), nativeRoot), new URL(uri.split('/').pop(), destination));
// Leave the rest of this hand-maintained config's formatting untouched.
const indent = (value, spaces) => JSON.stringify(value, undefined, 2).replace(/\n/g, '\n' + ' '.repeat(spaces));
const effectsBlock = /^    "effects": \{[\s\S]*?^    \}/m;
if (!effectsBlock.test(configText)) throw new Error('Expected theme.effects block is missing');
const ownedEffects = Object.entries(effects).filter(([key]) => key.startsWith('buttonShadow-'));
let output = configText.replace(effectsBlock, block => {
  const original = block.replace(/,\n      "buttonShadow-[^"]+": \{[\s\S]*?^      \}/gm, '');
  const additions = ownedEffects.map(([key, value]) => `,\n      "${key}": ` + indent(value, 6)).join('');
  return original.replace(/\n    \}$/, additions + '\n    }');
});
const fixtureBlock = /^  "buttonShadowFixtures": \{[\s\S]*?^  \}/m;
const fixtureText = '  "buttonShadowFixtures": ' + indent(config.buttonShadowFixtures, 2);
if (fixtureBlock.test(output)) output = output.replace(fixtureBlock, fixtureText);
else output = output.replace(/\n}\s*$/, ',\n' + fixtureText + '\n}\n');
JSON.parse(output);
await writeFile(configPath, output);
console.log(`Synced ${presets.length} button presets and ${assetUris.size} reviewed hybrid assets.`);
