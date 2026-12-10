import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { semanticText } from '../support/assertions';
import { openRig } from '../support/rig';
import { testTarget } from '../support/target';

const isButtonShadowTarget = testTarget.matches({ platform: ['browser', 'roku'] });

interface ShadowReport {
  preset: string; gallery: boolean; nativeOnly: boolean; supported: boolean;
  forceFallback: boolean; wide: boolean; light: boolean; bevel: boolean; shadowMode: number;
  native: { assets: number; rectangles: number; effects: number; rotated: number }[];
}

async function report(hs: HosannaTestClient, predicate: (value: ShadowReport) => boolean): Promise<ShadowReport> {
  return hs.wait.forData(async () => JSON.parse(semanticText(await hs.control.byId('buttonShadowReport').state()) ?? '{}') as ShadowReport,
    value => Array.isArray(value.native) && predicate(value), { stableMs: 100, description: 'button shadow scene and native node audit' });
}

async function waitHybridImages(hs: HosannaTestClient, preset: string, fallback = false): Promise<void> {
  const reference = hs.image.byId(`buttonShadowPanel0Patch-${preset}Reference`);
  const surface = hs.image.byId(`buttonShadowPanel1Patch-${preset}Surface`);
  await reference.waitForLoaded({ uri: /^pkg:\/assets\/images\/rigs\/button-shadows\// });
  await surface.waitForLoaded({ uri: /^pkg:\/assets\/images\/rigs\/button-shadows\// });
  for (const panel of [3, 4]) await hs.image.byId(`buttonShadowPanel${panel}Patch-${preset}Surface`)
    .waitForLoaded({ uri: /^pkg:\/assets\/images\/rigs\/button-shadows\// });
  for (const panel of fallback ? [1, 3, 4] : [3]) await hs.image.byId(`buttonShadowPanel${panel}Patch-${preset}Shadow`)
    .waitForLoaded({ uri: /^pkg:\/assets\/images\/rigs\/button-shadows\// });
}

test.runIf(isButtonShadowTarget)('compares hybrid buttons with image-free native Effects and fallback', async ({ hs }) => {
  await openRig(hs, 'Button Shadows', 'buttonShadowStatus');
  await report(hs, value => value.gallery);
  await hs.remote.press('Right');
  await report(hs, value => value.gallery && value.preset === 'follow-primary-pill');
  await hs.remote.press('Select');
  const initial = await report(hs, value => !value.gallery && value.preset === 'follow-primary-pill' && value.native.length === 2);
  expect(initial.native.every(value => value.assets === 0)).toBe(true);
  if (initial.supported) expect(initial.native.every(value => value.rectangles > 0 && value.effects > 0)).toBe(true);
  await waitHybridImages(hs, initial.preset);
  await hs.proof.capture('hosanna-follow-hybrid-native', { controls: { status: hs.control.byId('buttonShadowStatus'), report: hs.control.byId('buttonShadowReport') }, includeHierarchy: true });

  await hs.remote.press('Play');
  const noBevel = await report(hs, value => !value.bevel && value.native.length === 2);
  if (initial.supported) expect(noBevel.native[0].effects).toBeLessThan(initial.native[0].effects);
  await hs.remote.press('Play');
  await report(hs, value => value.bevel);
  await hs.remote.press('Down');
  await report(hs, value => !value.light);
  await hs.remote.press('Down');
  await report(hs, value => value.light);

  await hs.remote.press('Select');
  await report(hs, value => value.wide && !value.gallery);
  await hs.remote.press('Up');
  const fallback = await report(hs, value => value.wide && value.forceFallback && value.native.length === 2);
  expect(fallback.native.every(value => value.assets === 0 && value.effects === 0)).toBe(true);
  await waitHybridImages(hs, initial.preset, true);
  await hs.proof.capture('hosanna-wide-image-fallback', { controls: { status: hs.control.byId('buttonShadowStatus'), report: hs.control.byId('buttonShadowReport') }, includeHierarchy: true });

  await hs.remote.press('Fwd');
  await report(hs, value => value.nativeOnly && !value.forceFallback);
  const presets = ['follow-primary-pill', 'watch-glass-pill', 'host-glass-surface', 'watch-full-video-dark-pill', 'follow-rounded-button', 'offer-glass-surface', 'offer-arrow-button', 'translucent-shadow-probe', 'feed-glass-pill'];
  for (let index = 0; index < presets.length; index++) {
    const native = await report(hs, value => value.nativeOnly && value.preset === presets[index] && value.native.length === 2);
    expect(native.native.every(value => value.assets === 0)).toBe(true);
    if (native.supported) expect(native.native.every(value => value.effects > 0 && value.rectangles > 0)).toBe(true);
    expect(native.native.map(value => value.rotated)).toEqual(native.supported && native.preset === 'offer-arrow-button' ? [2, 2] : [0, 0]);
    if (native.preset === 'translucent-shadow-probe') await hs.proof.capture('hosanna-native-translucent-after-arrow', {
      controls: { status: hs.control.byId('buttonShadowStatus'), report: hs.control.byId('buttonShadowReport') }, includeHierarchy: true,
    });
    if (index + 1 < presets.length) await hs.remote.press('Right');
  }
  await hs.remote.press('Rev');
  await report(hs, value => value.shadowMode === 1);
  await hs.remote.press('Rev');
  await report(hs, value => value.shadowMode === 2);
  await hs.remote.press('Rev');
  await report(hs, value => value.shadowMode === 3);
  for (const mode of [0, 1, 2]) {
    await hs.remote.press('Rev');
    await report(hs, value => value.shadowMode === mode);
  }
  await hs.remote.press('Back');
  const gallery = await report(hs, value => value.gallery && value.nativeOnly && value.native.length === 9);
  expect(gallery.native.every(value => value.assets === 0)).toBe(true);
  await hs.proof.capture('hosanna-native-gallery-shadows-off', { controls: { status: hs.control.byId('buttonShadowStatus'), report: hs.control.byId('buttonShadowReport') }, includeHierarchy: true });
});
