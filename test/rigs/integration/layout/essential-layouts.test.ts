import { test, expect } from '../fixture';
import { expectPositiveBounds, semanticValue } from '../support/assertions';
import { openRig } from '../support/rig';

test('lays out aligned vertical and horizontal groups with stable geometry', async ({ hs }) => {
  const vertical = await openRig(hs, 'GroupAlignmentRigView', 'groupAlignmentPrimary');
  const horizontal = hs.control.byId('groupAlignmentHorizontal');
  const [verticalState, horizontalState] = await Promise.all([vertical.state(), horizontal.state()]);
  expectPositiveBounds(verticalState);
  expectPositiveBounds(horizontalState);
  expect(verticalState.height).toBe(400);
  expect(horizontalState.width).toBe(1000);
  expect(horizontalState.height).toBe(100);
});

test('lays out auto-sized and fixed-size grids', async ({ hs }) => {
  const auto = await openRig(hs, 'GridGroupAlignmentRigView', 'gridAlignmentAutoSize');
  const fixed = hs.control.byId('gridAlignmentFixedSize');
  const fixedBounds = hs.control.byId('gridAlignmentFixedSizeBounds');
  const [autoState, fixedState, fixedBoundsState] = await Promise.all([
    auto.state(),
    fixed.state(),
    fixedBounds.state(),
  ]);
  expectPositiveBounds(autoState);
  expectPositiveBounds(fixedState);
  expectPositiveBounds(fixedBoundsState);
  expect(fixedState.width).toBe(fixedBoundsState.width);
  expect(fixedState.height).toBe(fixedBoundsState.height);

  expect(fixedState.width).toBe(350);
  expect(fixedState.height).toBe(600);

});

test('scrolls content to its end and resets to the beginning', async ({ hs }) => {
  await openRig(hs, 'ScrollContainerRig', 'scroll-down-button');
  const indicator = hs.control.byId('scroll-indicator');
  const initial = await indicator.state();
  expectPositiveBounds(initial);
  const initialY = initial.y ?? 0;


  await hs.wait.forFocus(hs.control.byId('otherFocus'));
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('scroll-up-button'));
  await hs.remote.press('Right');
  const down = hs.control.byId('scroll-down-button');
  await hs.wait.forFocus(down);
  await hs.remote.press('Select');
  const moved = await hs.wait.forData(
    () => indicator.state(),
    state => state.y !== initialY,
    { description: 'scroll indicator to move after Scroll Down' },
  );
  expect(moved.y).not.toBe(initialY);
  await hs.remote.press('Right');
  const reset = hs.control.byId('reset-scroll-button');
  await hs.wait.forFocus(reset);
  await hs.remote.press('Select');
  await hs.wait.forData(() => indicator.state(), state => state.y === initialY);
});

test('reports non-zero native and Hosanna measurement surfaces', async ({ hs }) => {
  await openRig(hs, 'BoundsMeasurements', 'testLabel1');
  const readLabels = async (prefix: string, text: string) => Promise.all([1, 2, 3].map(async index => {
    const labels = await hs.control.allById(`${prefix}${index}`);
    expect(labels).toHaveLength(1);
    expect(semanticValue(labels[0], 'text')).toBe(text);
    expectPositiveBounds(labels[0]);
    return labels[0];
  }));
  const measured = await readLabels('measuredLabel', 'Measured Label');
  const plain = await readLabels('plainLabel', 'Label');
  expect(measured.map(state => state.width)).toEqual([800, 800, 800]);
  expect(new Set(plain.map(state => state.width)).size).toBe(1);
});

test('keeps both nested scroll controls distinct and visible', async ({ hs }) => {
  await openRig(hs, 'NestedFocusRig', 'va_1');
  for (const id of ['va_1', 'va_2', 'va_3', 'hab_3', 'hagb_3', 'sc-1', 'sc-2', 'sc-1-scroll-up-button', 'sc-2-scroll-up-button']) {
    expect(await hs.control.allById(id), id).toHaveLength(1);
  }
  const left = await hs.control.byId('sc-2-background').state();
  const right = await hs.control.byId('sc-1-background').state();
  expectPositiveBounds(left);
  expectPositiveBounds(right);
  if (left.x === undefined || left.width === undefined || right.x === undefined) {
    throw new Error('Expected both scroll areas to report their horizontal bounds');
  }
  expect(left.x + left.width).toBeLessThanOrEqual(right.x);
});
