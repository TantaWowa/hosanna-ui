import { test, expect } from '../fixture';
import { semanticText, semanticValue, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('renders configured and custom font labels with exact content', async ({ hs }) => {
  const large = await openRig(hs, 'HosannaLabelsRigView', 'fontLabelLarge');
  const custom = hs.control.byId('fontLabelCustom');
  expect(semanticText(await large.state())).toBe('Large valid key');
  expect(semanticValue(await large.state(), 'fontKey')).toBe('Large, 30');
  expect(semanticText(await custom.state())).toBe('pkg:/assets/fonts/Roboto-Medium.ttf,42: valid key');
  expect(semanticValue(await custom.state(), 'fontKey')).toBe('pkg:/assets/fonts/Roboto-Medium.ttf,42');
});

test('preserves wrapping, max-lines, ellipsis, and alignment contracts', async ({ hs }) => {
  const noWrap = await openRig(hs, 'LabelWrappingRig', 'labelWrappingBody0');
  const wrapped = hs.control.byId('labelWrappingBody1');
  const capped = hs.control.byId('labelWrappingBody2');
  const centered = hs.control.byId('labelWrappingBody4');

  expect(await noWrap.state()).toMatchObject({
    state: { wrap: false, maxLines: 1, ellipsisText: '', ellipsizeOnBoundary: false },
  });
  expect(await wrapped.state()).toMatchObject({ state: { wrap: true, maxLines: 0 } });
  expect(await capped.state()).toMatchObject({ state: { wrap: true, maxLines: 2, ellipsisText: '…' } });
  expect(await centered.state()).toMatchObject({
    state: { wrap: true, maxLines: 3, horizontalAlignment: 1, verticalAlignment: 1 },
  });
});

test('updates ordinary and monospaced digit labels from the same clock', async ({ hs }) => {
  const ordinary = await openRig(hs, 'MonospacedDigitsLabelRig', 'counterLabel');
  const monospaced = hs.control.byId('monospacedCounterLabel');
  const ordinaryState = await waitForText(hs, ordinary, /^Count: \d+ : \d+ : monospacedDigits = false, custom font$/);
  const monoState = await waitForText(hs, monospaced, /^Count: \d+ : \d+ : monospacedDigits = true, custom font$/);
  expect(semanticValue(ordinaryState, 'monospacedDigits')).toBe(false);
  expect(semanticValue(monoState, 'monospacedDigits')).toBe(true);
});
