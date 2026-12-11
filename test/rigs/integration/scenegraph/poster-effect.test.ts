import { RemoteDebugCommand, imageReadinessFailures, type HosannaImageState, type HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { test, expect } from '../fixture';
import { semanticText, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';
import { testTarget } from '../support/target';

interface PosterEffectReport {
  available: boolean;
  supported: boolean;
  defaultGradientRadius: number[];
  loaded: boolean;
  lateApplied: boolean;
  mode: string;
  samples: Array<{
    id: string;
    uri: string;
    loadStatus: string;
    width: number;
    height: number;
    bitmapWidth: number;
    bitmapHeight: number;
    shaderCompatible: boolean;
    hasEffect: boolean;
    borderRadius: number[];
    borderWidth: number;
    borderPadding: number;
    gradientStyle: string;
    gradientFillContent: boolean;
    gradientFillBorder: boolean;
  }>;
}

const isPosterEffectTarget = testTarget.matches({ platform: ['browser', 'roku'] });
const isBrowserPosterEffectTarget = testTarget.matches({ platform: 'browser' });

type Rgb = [number, number, number];

interface PosterEffectPixels {
  path: string;
  sample: (x: number, y: number) => Rgb;
}

async function readReport(hs: HosannaTestClient, mode: string): Promise<PosterEffectReport> {
  return hs.wait.forData(async () => {
    const text = semanticText(await hs.control.byId('posterEffectReport').state());
    return JSON.parse(text ?? '{}') as PosterEffectReport;
  }, value => value.loaded && value.mode === mode && (!value.available || value.lateApplied), {
    timeoutMs: 30_000,
    stableMs: 100,
    description: `Poster Effect images ready in ${mode} state`,
  });
}

interface RecipeNode {
  id?: string;
  subType: string;
  uri?: string;
  children?: RecipeNode[];
}
interface RecipeFixture {
  id: string;
  reference: { views: { base: RecipeNode[] } };
  candidate: { views: { base: RecipeNode[] } };
}
const recipes = (JSON.parse(readFileSync(new URL('../../assets/meta/app.config.json', import.meta.url), 'utf8')) as {
  effectRecipeFixtures: { cases: RecipeFixture[] };
}).effectRecipeFixtures.cases;

function recipePosters(nodes: RecipeNode[]): RecipeNode[] {
  return nodes.flatMap(node => [
    ...(node.subType === 'Poster' ? [node] : []),
    ...recipePosters(node.children ?? []),
  ]);
}

async function waitRecipeArtwork(hs: HosannaTestClient, index: number): Promise<void> {
  const recipe = recipes[index - 1];
  for (const side of ['reference', 'candidate'] as const) {
    const controlId = `effectRecipe${side === 'reference' ? 'Reference' : 'Candidate'}-${recipe.id}`;
    const control = await hs.control.byId(controlId).state();
    for (const poster of recipePosters(recipe[side].views.base)) {
      expect(poster.id, 'each recipe Poster has a stable diagnostic id').toBeTruthy();
      const image = await hs.wait.forData(async () => {
        const node = await hs.debug.command<{ data: { _hid: string } }>(RemoteDebugCommand.GetHsViewByHid, {
          _hid: control._hid, path: `viewFragment|viewsById|${poster.id}`, isFullObject: true,
        });
        const response = await hs.debug.command<{ data: HosannaImageState }>(RemoteDebugCommand.GetSGViewById, {
          id: node.data._hid, path: '', isFullObject: true,
        });
        return response.data;
      }, value => imageReadinessFailures(value, { uri: poster.uri }).length === 0, {
        timeoutMs: 30_000, stableMs: 100, description: `${controlId}/${poster.id} artwork ready`,
      });
      await hs.image.assertLoaded(image, { uri: poster.uri });
    }
  }
}

async function waitConfigArtwork(hs: HosannaTestClient): Promise<void> {
  await hs.image.byId('posterEffectImage').waitForLoaded({ uri: 'pkg:/assets/images/rigs/paris.jpg' });
  const collection = await hs.collection.byId('posterEffectCells').state();
  const cells = collection.rows[0].cells;
  expect(cells.length, 'collection must contain rendered cells before capture').toBeGreaterThan(0);
  for (const cell of cells) {
    await hs.image.inCollectionCell({ collectionId: 'posterEffectCells', contentId: cell.cellContentId, imageId: 'poster' })
      .waitForLoaded({ uri: 'pkg:/assets/images/rigs/paris.jpg' });
  }
}

async function capture(hs: HosannaTestClient, name: string, controlIds = ['posterEffectStatus', 'posterEffectReport']): Promise<PosterEffectPixels> {
  await hs.proof.capture(name, {
    controls: Object.fromEntries(controlIds.map(id => [id, hs.control.byId(id)])),
    includeHierarchy: true,
    includeLogs: true,
  });
  const path = await hs.screenshot.capture(`${name}-pixels`);
  const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(info.width / info.height, `16:9 scene capture: ${path}`).toBeCloseTo(1920 / 1080, 1);
  return {
    path,
    sample: (x, y) => {
      // Average a small interior patch, scaled from the authored scene. This
      // tolerates native screenshot scaling and JPEG compression at the edge.
      const left = Math.max(0, Math.floor((x - 1) * info.width / 1920));
      const right = Math.min(info.width - 1, Math.ceil((x + 1) * info.width / 1920));
      const top = Math.max(0, Math.floor((y - 1) * info.height / 1080));
      const bottom = Math.min(info.height - 1, Math.ceil((y + 1) * info.height / 1080));
      const rgb: Rgb = [0, 0, 0];
      let count = 0;
      for (let py = top; py <= bottom; py++) {
        for (let px = left; px <= right; px++) {
          const offset = (py * info.width + px) * info.channels;
          for (let channel = 0; channel < 3; channel++) rgb[channel] += data[offset + channel];
          count++;
        }
      }
      return [rgb[0] / count, rgb[1] / count, rgb[2] / count];
    },
  };
}

function colorDistance(actual: Rgb, expected: Rgb): number {
  return Math.max(...actual.map((channel, index) => Math.abs(channel - expected[index])));
}

function expectColor(actual: Rgb, expected: Rgb, description: string, tolerance = 28): void {
  expect(colorDistance(actual, expected), `${description}: ${actual.join(',')} vs ${expected.join(',')}`).toBeLessThan(tolerance);
}

function verifyInitialPixels(pixels: PosterEffectPixels): void {
  const { sample } = pixels;
  const background = sample(100, 270);
  if (isBrowserPosterEffectTarget) {
    const squareCorner = sample(125, 275);
    expect(colorDistance(squareCorner, background), `browser unprepared bitmap keeps a square corner: ${pixels.path}`).toBeGreaterThan(30);
    expectColor(sample(945, 275), squareCorner, 'browser late shaderCompatible assignment keeps the same square corner');
  } else {
    // Roku 3820EU2 OS 16.0.4/852 also rounds false/late preparations, including
    // distinct URI copies and Effects attached only after the bitmap was ready.
    console.info('Poster Effect native preparation observations', JSON.stringify({
      screenshot: pixels.path,
      background,
      shaderCompatibleFalseCorner: sample(125, 275),
      preparedBeforeUriCorner: sample(535, 275),
      enabledAfterReadyCorner: sample(945, 275),
      smallRadiusImageCorner: sample(1355, 275),
    }));
  }
  expectColor(sample(535, 275), background, 'prepared bitmap clips its rounded corner', 20);
  expectColor(sample(542, 282), background, 'initial dynamic corner is outside the rounded image', 20);
  expectColor(sample(680, 355), sample(270, 355), 'rounded effect preserves the center image');

  const topLeft = sample(1360, 280);
  expect(colorDistance(topLeft, background), 'small top-left radius retains image pixels').toBeGreaterThan(24);
  expect(Math.max(...topLeft) - Math.min(...topLeft), 'small top-left corner contains the grayscale image').toBeLessThan(20);
  expectColor(sample(1640, 280), background, 'large top-right radius clips its corner', 20);
  const bottomRight = sample(1640, 430);
  expect(colorDistance(bottomRight, background), 'small bottom-right radius retains image pixels').toBeGreaterThan(24);
  expect(Math.max(...bottomRight) - Math.min(...bottomRight), 'small bottom-right corner contains the grayscale image').toBeLessThan(20);
  expectColor(sample(1360, 430), background, 'large bottom-left radius clips its corner', 20);
  expectColor(sample(107, 620), [255, 255, 255], 'white border is visible');
  expectColor(sample(116, 620), background, 'border padding exposes the scene background', 22);

  const linear = sample(680, 620);
  expect(linear[1] - linear[0], 'linear gradient adds green to the grayscale image').toBeGreaterThan(35);
  expect(linear[2] - linear[0], 'linear gradient adds blue to the grayscale image').toBeGreaterThan(45);
  const radial = sample(1045, 594);
  const source = sample(225, 329);
  expect(radial[0] - source[0], 'radial gradient brightens its center over the same source pixels').toBeGreaterThan(45);
  expectColor(sample(1345, 620), [255, 0, 255], 'gradient border starts magenta', 40);
  expectColor(sample(1655, 620), [0, 255, 255], 'gradient border ends cyan', 40);
  expectColor(sample(1500, 620), sample(270, 355), 'border-only gradient leaves the content unchanged');
}

test.runIf(isPosterEffectTarget)('prepares Poster bitmaps before uri and updates, replaces and removes their Effect', async ({ hs, skip }) => {
  const mutate = await openRig(hs, 'Poster Effect', 'posterEffectMutate');
  const startedAt = Date.now();
  const initial = await readReport(hs, 'initial');
  expect(initial.samples).toHaveLength(8);
  for (const sample of initial.samples) {
    expect(sample.uri).toBe('pkg:/assets/images/rigs/paris.jpg');
    expect(sample.loadStatus).toBe('ready');
    expect(sample.width).toBe(300);
    expect(sample.height).toBe(170);
    expect(sample.bitmapWidth).toBeGreaterThan(0);
    expect(sample.bitmapHeight).toBeGreaterThan(0);
  }
  const initialPixels = await capture(hs, 'poster-effects-initial');
  if (!initial.available || !initial.supported) {
    const status = semanticText(await hs.control.byId('posterEffectStatus').state());
    expect(status).toMatch(/Effect unavailable|Effect.supported is false/);
    skip('Ordinary images and the capability explanation were verified; Effect rendering requires Roku OS 16 and a shader-capable GPU.');
  }
  expect(initial.samples.map(sample => sample.shaderCompatible)).toEqual([false, true, true, true, true, true, true, true]);
  expect(initial.defaultGradientRadius).toEqual([0.5, 0.5]);
  expect(initial.samples.every(sample => sample.hasEffect)).toBe(true);
  expect(initial.samples[1].borderRadius).toEqual([52]);
  expect(initial.samples[3].borderRadius).toEqual([12, 64, 24, 48]);
  expect(initial.samples[4]).toMatchObject({ borderWidth: 10, borderPadding: 8 });
  expect(initial.samples[5]).toMatchObject({ gradientStyle: 'linear', gradientFillContent: true });
  expect(initial.samples[6]).toMatchObject({ gradientStyle: 'radial', gradientFillContent: true });
  expect(initial.samples[7]).toMatchObject({ gradientStyle: 'linear', gradientFillContent: false, gradientFillBorder: true });
  verifyInitialPixels(initialPixels);

  await hs.wait.forFocus(mutate);
  await mutate.activate();
  const mutated = await readReport(hs, 'mutated');
  expect(mutated.samples[1]).toMatchObject({ borderRadius: [12, 54, 12, 54], borderWidth: 8, hasEffect: true });
  const mutatedPixels = await capture(hs, 'poster-effect-mutated');
  expectColor(mutatedPixels.sample(535, 275), mutatedPixels.sample(1355, 275), 'mutating the top-left radius reveals the former clipped image corner');
  expectColor(mutatedPixels.sample(526, 355), [255, 128, 64], 'mutated border is visible', 35);

  await hs.remote.press('Right');
  const replace = hs.control.byId('posterEffectReplace');
  await hs.wait.forFocus(replace);
  await replace.activate();
  const replaced = await readReport(hs, 'replaced');
  expect(replaced.samples[1]).toMatchObject({ borderRadius: [80], borderWidth: 12, hasEffect: true });
  const replacedPixels = await capture(hs, 'poster-effect-replaced');
  expectColor(replacedPixels.sample(542, 282), replacedPixels.sample(100, 270), 'replacement clips the larger corner', 22);
  expectColor(replacedPixels.sample(526, 355), [255, 0, 255], 'replacement changes the border to magenta', 35);

  await hs.remote.press('Right');
  const remove = hs.control.byId('posterEffectRemove');
  await hs.wait.forFocus(remove);
  await remove.activate();
  const removed = await readReport(hs, 'removed');
  expect(removed.samples[1]).toMatchObject({ borderRadius: [], borderWidth: 0, hasEffect: false });
  const removedPixels = await capture(hs, 'poster-effect-removed');
  expectColor(removedPixels.sample(535, 275), removedPixels.sample(1355, 275), 'removing the effect restores square image corners');
  expectColor(removedPixels.sample(542, 282), removedPixels.sample(1362, 282), 'removing the effect restores the former border pixels');
  expectColor(removedPixels.sample(526, 355), removedPixels.sample(100, 270), 'removing the effect removes its border', 22);

  await hs.remote.press('Right');
  const restore = hs.control.byId('posterEffectRestore');
  await hs.wait.forFocus(restore);
  await restore.activate();
  const restored = await readReport(hs, 'restored');
  expect(restored.samples[1]).toMatchObject({ borderRadius: [52], borderWidth: 0, hasEffect: true });
  expect(restored.samples[0].shaderCompatible).toBe(false);
  expect(restored.samples[2].shaderCompatible).toBe(true);
  const restoredPixels = await capture(hs, 'poster-effect-restored');
  expectColor(restoredPixels.sample(535, 275), restoredPixels.sample(100, 270), 'restoring the effect restores corner clipping', 20);
  expectColor(restoredPixels.sample(542, 282), initialPixels.sample(542, 282), 'restored radius matches the initial corner', 22);
  expectColor(restoredPixels.sample(526, 355), restoredPixels.sample(100, 270), 'restored zero-width border remains absent', 22);
  const errors = await hs.logs.find({ since: startedAt, message: /\[ERROR\]|uncaught|fatal|unhandled|runtime error|TypeError|ReferenceError|Function Call Operator/i });
  expect(errors).toEqual([]);
});

test.runIf(isPosterEffectTarget)('applies configured effects to images, shapes and recycled collection cells', async ({ hs, skip }) => {
  const change = await openRig(hs, 'Poster Effect Config', 'posterEffectChange');
  const mode = hs.control.byId('posterEffectMode');
  const collection = hs.collection.byId('posterEffectCells');
  const controls = ['posterEffectMode', 'posterEffectCells', 'posterEffectCapability'];
  const startedAt = Date.now();
  await waitConfigArtwork(hs);
  const initial = await capture(hs, 'poster-effects-initial', controls);
  const capability = semanticText(await hs.control.byId('posterEffectCapability').state());
  if (capability !== 'Effect.supported: true') {
    expect(capability).toMatch(/Effect unavailable|Effect.supported: false/);
    skip('Effect is unavailable on this device; the rig captured its unstyled fallback.');
  }
  const background = initial.sample(100, 270);
  expectColor(initial.sample(125, 275), background, 'configured Image clips its rounded corner', 20);
  expectColor(initial.sample(270, 655), initial.sample(270, 355), 'cell interior contains the same loaded artwork as the Image');
  expect(colorDistance(initial.sample(270, 655), background), 'cell interior is not the empty background').toBeGreaterThan(30);
  expectColor(initial.sample(125, 575), background, 'configured cell Poster clips its rounded corner', 20);
  expectColor(initial.sample(825, 275), background, 'asymmetric Rectangle clips its larger corner', 20);
  expectColor(initial.sample(945, 275), background, 'pill clips its corner', 20);
  expectColor(initial.sample(1355, 275), background, 'circle clips its corner', 20);
  expectColor(initial.sample(680, 355), [0, 200, 255], 'Rectangle retains its fill');
  expect((await collection.state()).rows[0].dataSourceItemCount).toBe(24);

  await hs.wait.forFocus(change);
  await change.activate();
  await hs.wait.forData(() => mode.state(), value => semanticText(value)?.includes('rigAsymmetric') === true);
  await waitConfigArtwork(hs);
  const changed = await capture(hs, 'poster-effects-changed', controls);
  expectColor(changed.sample(116, 355), [255, 128, 64], 'config change applies the Image border', 35);
  expect(colorDistance(changed.sample(130, 280), background), 'smaller radius reveals image pixels').toBeGreaterThan(24);

  await hs.remote.press('Right');
  const clear = hs.control.byId('posterEffectClear');
  await hs.wait.forFocus(clear);
  await clear.activate();
  await hs.wait.forData(() => mode.state(), value => semanticText(value)?.includes('Image style: none') === true);
  await waitConfigArtwork(hs);
  const cleared = await capture(hs, 'poster-effects-cleared', controls);
  expect(colorDistance(cleared.sample(125, 275), background), 'clearing the style restores square image corners').toBeGreaterThan(30);
  expectColor(cleared.sample(116, 355), background, 'clearing the style removes its border', 22);

  await hs.remote.press('Up');
  await hs.wait.forFocus(hs.control.byId('posterEffectCells'));
  for (let index = 1; index <= 18; index++) {
    await hs.remote.press('Right');
    await hs.wait.forData(() => collection.state(), value => value.focusedItemIndex === index, { stableMs: 100 });
    await hs.wait.forIdle({ stableMs: 100 });
  }
  const scrolled = await hs.wait.forData(() => collection.state(), value => value.focusedItemIndex >= 18);
  expect(scrolled.rows[0].dataSourceItemCount).toBe(24);
  await waitConfigArtwork(hs);
  const scrolledPixels = await capture(hs, 'poster-effects-scrolled', controls);
  expectColor(scrolledPixels.sample(270, 655), scrolledPixels.sample(270, 355), 'scrolled cell interior retains loaded artwork');
  expectColor(scrolledPixels.sample(116, 655), [255, 128, 64], 'recycled focused cell receives the configured border', 35);
  expectColor(scrolledPixels.sample(485, 575), background, 'neighboring cell retains its rounded corner', 22);

  await hs.remote.press('Down');
  await hs.wait.forFocus(clear);
  await hs.remote.press('Right');
  const rebind = hs.control.byId('posterEffectRebind');
  await hs.wait.forFocus(rebind);
  await rebind.activate();
  await hs.wait.forData(() => mode.state(), value => semanticText(value)?.includes('set 1') === true);
  const rebound = await collection.state();
  expect(rebound.rows[0].dataSourceItemCount).toBe(24);
  expect(rebound.rows[0].cells.every(cell => cell.cellContentId?.startsWith('effect-1-'))).toBe(true);
  await waitConfigArtwork(hs);
  const reboundPixels = await capture(hs, 'poster-effects-rebound', controls);
  expectColor(reboundPixels.sample(270, 655), reboundPixels.sample(270, 355), 'rebound cell interior contains loaded artwork');
  expectColor(reboundPixels.sample(125, 575), background, 'rebound cell restores its normal rounded corner', 22);
  expectColor(reboundPixels.sample(116, 655), background, 'rebound cell does not retain the focused border', 22);
  expect(await hs.logs.find({ since: startedAt, message: /\[ERROR\]|uncaught|fatal|unhandled|runtime error|TypeError|ReferenceError|Function Call Operator/i })).toEqual([]);
});

test.runIf(isPosterEffectTarget)('compares appearance recipes and demonstrates the fixed viewport mask boundary', async ({ hs, skip }) => {
  const next = await openRig(hs, 'Poster Effect Recipes', 'effectRecipeNext');
  const startedAt = Date.now();
  const title = hs.control.byId('effectRecipeTitle');
  const controls = ['effectRecipeTitle', 'effectRecipeClassification', 'effectRecipeNotes', 'effectRecipeCapability'];
  const capability = semanticText(await waitForText(
    hs, hs.control.byId('effectRecipeCapability'), /^(?:Effect unavailable on this OS|Effect\.supported: (?:true|false))$/,
  ));
  if (capability !== 'Effect.supported: true') {
    await waitRecipeArtwork(hs, 1);
    await capture(hs, 'poster-recipes-unsupported', controls);
    skip('Recipe rendering requires a shader-capable Roku OS 16 device.');
  }
  await hs.wait.forFocus(next);
  let viewportInitial: PosterEffectPixels | undefined;
  for (let index = 1; index <= 22; index++) {
    await hs.wait.forData(() => title.state(), value => semanticText(value)?.startsWith(`${index}/22 `) === true);
    await hs.wait.forIdle({ stableMs: 150 });
    await waitRecipeArtwork(hs, index);
    const pixels = await capture(hs, `poster-recipes-${String(index).padStart(2, '0')}`, controls);
    if (index === 1 || index === 2 || index === 3 || index === 18) {
      const height = index === 2 ? 180 : index === 3 ? 197 : 320;
      for (const fraction of [0.2, 0.5, 0.8]) {
        const y = 350 + height * fraction;
        expectColor(pixels.sample(340, y), pixels.sample(1260, y), `recipe ${index} preserves the reference gradient at ${fraction}`, 18);
      }
    }
    if (index === 4) {
      expectColor(pixels.sample(145, 450), pixels.sample(1065, 450), 'outside border preserves the generated stroke colour', 18);
      expectColor(pixels.sample(340, 450), pixels.sample(1260, 450), 'fill remains independent of the border colour', 18);
    }
    if (index === 5) {
      for (let alphaIndex = 0; alphaIndex < 4; alphaIndex++) {
        expectColor(pixels.sample(185 + alphaIndex * 120, 690), pixels.sample(1105 + alphaIndex * 120, 690), `Effect alpha control ${alphaIndex} matches ordinary source-over layers`, 18);
      }
      expectColor(pixels.sample(1280, 600), pixels.sample(100, 350), 'scaled Rectangle ends at its transformed height', 18);
    }
    if (index === 22) viewportInitial = pixels;
    if (index < 22) await next.activate();
  }
  await hs.remote.press('Right');
  const midpoint = hs.control.byId('effectRecipeMidpoint');
  await hs.wait.forFocus(midpoint);
  await midpoint.activate();
  await hs.wait.forData(() => midpoint.state(), value => semanticText(value) === 'Reset position');
  await waitRecipeArtwork(hs, 22);
  const moved = await capture(hs, 'poster-recipes-22-midpoint', controls);
  const background = moved.sample(100, 350);
  expectColor(moved.sample(145, 355), background, 'stationary mask retains its top-left clipped corner', 20);
  expectColor(moved.sample(120, 450), background, 'fixed viewport clips content moving past its left edge', 20);
  expectColor(moved.sample(730, 450), background, 'fixed viewport clips incoming content past its right edge', 20);
  expect(colorDistance(moved.sample(1065, 355), background), 'rounding moving Posters cannot retain the fixed viewport corner').toBeGreaterThan(30);
  await midpoint.activate();
  await hs.wait.forData(() => midpoint.state(), value => semanticText(value) === 'Move to midpoint');
  await waitRecipeArtwork(hs, 22);
  const reset = await capture(hs, 'poster-recipes-22-reset', controls);
  for (const x of [220, 420, 1140, 1340]) {
    expectColor(reset.sample(x, 450), viewportInitial!.sample(x, 450), 'reset returns both image strips to their initial position', 18);
  }
  expect(await hs.logs.find({ since: startedAt, message: /\[ERROR\]|uncaught|fatal|unhandled|runtime error|TypeError|ReferenceError|Function Call Operator/i })).toEqual([]);
});
