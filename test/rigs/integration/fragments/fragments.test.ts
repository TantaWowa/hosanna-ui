import { test, expect } from '../fixture';
import { expectPositiveBounds, semanticText, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('applies fragment callbacks, data changes, status, and variable width', async ({ hs }) => {
  const fragment = await openRig(hs, 'FragmentViewRig', 'callbackDemoFragment');
  expectPositiveBounds(await fragment.state());
  await hs.wait.forFocus(fragment);

  await waitForText(
    hs,
    hs.control.byId('fragmentCallbackStatus'),
    /^Mount: \d+ \| Unmount: \d+ \| Status: \d+ \| Data: \d+$/,
  );

  await hs.remote.press('Right');

  await waitForText(hs, hs.control.byId('fragmentDataTitleStatus'), 'Fragment Title: Data Changed (Right)');

  await hs.remote.press('Up');

  await waitForText(hs, hs.control.byId('fragmentPosterWidthStatus'), 'Poster Width: 434px');
  for (const id of ['variableWidthFragment1', 'variableWidthFragment2', 'variableWidthFragment3']) {
    expect((await hs.control.byId(id).state()).width).toBe(434);
  }
  const changed = await waitForText(
    hs,
    hs.control.byId('fragmentCallbackStatus'),
    /^Mount: \d+ \| Unmount: \d+ \| Status: \d+ \| Data: [1-9]\d*$/,
  );
  expect(semanticText(changed)).toMatch(/Data: [1-9]\d*$/);

  await fragment.activate();

  const statusAfterSelect = await waitForText(
    hs,
    hs.control.byId('fragmentCallbackStatus'),
    /^Mount: \d+ \| Unmount: \d+ \| Status: [1-9]\d* \| Data: \d+$/,
  );
  expect(semanticText(statusAfterSelect)).toMatch(/Status: [1-9]\d*/);
});

test('renders the constraint editor preview and deterministic fixture controls', async ({ hs }) => {
  const editor = await openRig(hs, 'ViewFragmentConstraintRig', 'fragmentConstraintEditor');
  expectPositiveBounds(await editor.state());
  expectPositiveBounds(await hs.control.byId('fragmentViewEditor0').waitFor({ visible: true }));
  const preview = await hs.control.byId('constraintRigFragmentPreview').waitFor({ visible: true });
  expectPositiveBounds(preview);
  expect(preview.label).toBe('FragmentViewView');
  expect(preview.state?.viewStatus).toBe('normal');

  const fixture = await hs.control.byId('constraintFixtureComboBox').state();
  expect(fixture.state?.selectedIndex ?? fixture.selectedIndex).toBe(0);
  await hs.control.byId('constraintRigJson0').waitFor({ visible: true });
});

test('renders computed variables and their resolved preview', async ({ hs }) => {
  const editor = await openRig(hs, 'ViewFragmentComputedRig', 'fragmentComputedEditor');
  expectPositiveBounds(await editor.state());
  const preview = await hs.control.byId('computedRigFragmentPreview').waitFor({ visible: true });
  expectPositiveBounds(preview);
  expect(preview.label).toBe('FragmentViewView');
  expect(preview.state?.viewStatus).toBe('normal');

  const fixture = await hs.control.byId('computedFixtureComboBox').state();
  expect(fixture.state?.selectedIndex ?? fixture.selectedIndex).toBe(0);
  await hs.control.byId('computedRigJson0').waitFor({ visible: true });
});

test('executes function-backed fragment rows with deterministic content', async ({ hs }) => {
  await openRig(hs, 'ViewFragmentFunctionsRig', 'collectionView');
  const state = await hs.collection.byId('collectionView').state();
  expect(state.totalRowCount).toBe(3);
  expect(state.rows.map(row => row.dataSourceSettingsKey)).toEqual([
    'rows.regularWithFunction',
    'rows.regularWithFunction',
    'rows.regularWithFunction',
  ]);
  expect(state.rows.map(row => row.dataSourceItemCount)).toEqual([12, 12, 12]);
  expect(JSON.stringify(state.rows)).toContain('Item 0: sample-00');
});
