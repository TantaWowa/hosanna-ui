import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('keeps shadowed Shape bounds stable through focus, resize, parent movement and restoration', async ({ hs }) => {
  const anchor = await openRig(hs, 'Shape Layout Bounds', 'shapeLayoutAnchor');
  const probe = hs.control.byId('shapeLayoutProbe');
  const resize = hs.control.byId('shapeLayoutResize');
  const move = hs.control.byId('shapeLayoutMove');
  const report = hs.control.byId('shapeLayoutReport');
  await hs.wait.forFocus(anchor, { stableMs: 250 });
  await waitForText(hs, report, 'PASS | 182x64 | normal | origin | activated 0');
  expect(await probe.state()).toMatchObject({ width: 182, height: 64 });
  await hs.proof.capture('shape-layout-initial-normal', { controls: { probe, report }, includeHierarchy: true });

  await hs.remote.press('Right');
  await hs.wait.forFocus(probe, { stableMs: 250 });
  await waitForText(hs, report, 'PASS | 182x64 | focused | origin | activated 0');
  await probe.activate();
  await waitForText(hs, report, 'PASS | 182x64 | focused | origin | activated 1');
  await hs.proof.capture('shape-layout-focused', { controls: { probe, report } });

  await hs.remote.press('Right');
  await hs.wait.forFocus(resize, { stableMs: 250 });
  await resize.activate();
  await waitForText(hs, report, 'PASS | 320x96 | normal | origin | activated 1');
  expect(await probe.state()).toMatchObject({ width: 320, height: 96 });
  await hs.remote.press('Right');
  await hs.wait.forFocus(move, { stableMs: 250 });
  await move.activate();
  await waitForText(hs, report, 'PASS | 320x96 | normal | moved | activated 1');
  await hs.remote.press('Left');
  await hs.wait.forFocus(resize, { stableMs: 250 });
  await hs.remote.press('Left');
  await hs.wait.forFocus(probe, { stableMs: 250 });
  await waitForText(hs, report, 'PASS | 320x96 | focused | moved | activated 1');
  await hs.proof.capture('shape-layout-resized-and-moved', { controls: { probe, report }, includeHierarchy: true });

  await hs.remote.press('Right');
  await hs.wait.forFocus(resize, { stableMs: 250 });
  await resize.activate();
  await waitForText(hs, report, 'PASS | 182x64 | normal | moved | activated 1');
  await hs.remote.press('Right');
  await hs.wait.forFocus(move, { stableMs: 250 });
  await move.activate();
  await waitForText(hs, report, 'PASS | 182x64 | normal | origin | activated 1');
  await hs.remote.press('Left');
  await hs.wait.forFocus(resize, { stableMs: 250 });
  await hs.remote.press('Left');
  await hs.wait.forFocus(probe, { stableMs: 250 });
  await hs.remote.press('Left');
  await hs.wait.forFocus(anchor, { stableMs: 250 });
  await waitForText(hs, report, 'PASS | 182x64 | normal | origin | activated 1');
  expect(await probe.state()).toMatchObject({ width: 182, height: 64 });
  await hs.proof.capture('shape-layout-restored', { controls: { probe, report }, includeHierarchy: true });
});
