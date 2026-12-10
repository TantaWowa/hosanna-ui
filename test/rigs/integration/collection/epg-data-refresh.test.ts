import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('refreshes EPG rows and selection when the schedule changes', async ({ hs }) => {
  await openRig(hs, 'EPGCollectionViewRig', 'epgScheduleTv');
  const collection = hs.collection.byId('epgCV');

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('epgScheduleRadio'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('epgActiveScheduleLabel'), 'Active schedule: radio');
  const radioState = await hs.wait.forData(
    () => collection.state(),
    state => state.totalRowCount === 100 && state.rows[0]?.dataSourceRowId === 'radio-ch-0',
    { description: 'Radio rows to replace TV rows' },
  );
  expect(radioState.rows.some(row => row.dataSourceRowId?.startsWith('tv-') === true)).toBe(false);
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('epgCV'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('epgSelectedItemLabel'), /^Selected item: radio-/);
  await hs.proof.capture('epg-radio-data-refresh', {
    description: 'Radio rows and selection remain aligned after replacing TV data',
    controls: { schedule: hs.control.byId('epgActiveScheduleLabel'), collection: hs.control.byId('epgCV'), selection: hs.control.byId('epgSelectedItemLabel') },
    includeHierarchy: true,
  });

  await hs.remote.press('Up');
  await hs.wait.forFocus(hs.control.byId('epgScheduleRadio'));
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('epgScheduleAdoration'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('epgActiveScheduleLabel'), 'Active schedule: adoration');
  const adorationState = await hs.wait.forData(
    () => collection.state(),
    state => state.totalRowCount === 100 && state.rows[0]?.dataSourceRowId === 'adoration-ch-0',
    { description: 'Adoration rows to replace Radio rows' },
  );
  expect(adorationState.rows.some(row => row.dataSourceRowId?.startsWith('radio-') === true)).toBe(false);
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('epgCV'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('epgSelectedItemLabel'), /^Selected item: adoration-/);
  await hs.proof.capture('epg-adoration-data-refresh', {
    description: 'Adoration rows and selection remain aligned after replacing Radio data',
    controls: { schedule: hs.control.byId('epgActiveScheduleLabel'), collection: hs.control.byId('epgCV'), selection: hs.control.byId('epgSelectedItemLabel') },
    includeHierarchy: true,
  });
});
