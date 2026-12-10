import type {
  HosannaCollectionState,
  HosannaTestClient,
} from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { hideBrowserElementById } from '../support/browser';
import { openRig } from '../support/rig';

const RIG = 'Supplementary Views';
const COLLECTION_ID = 'supplementaryViewCollection';
const CYCLE_BUTTON_ID = 'supplementaryViewCycleMode';
const STATUS_ID = 'supplementaryViewSelectionStatus';
const LAST_ROW_INDEX = 7;
const PHYSICAL_PRESS_SETTLE_MS = 200;

async function waitForRow(
  hs: HosannaTestClient,
  rowIndex: number,
  stableMs = 100,
): Promise<HosannaCollectionState> {
  return hs.wait.forData(
    () => hs.collection.byId(COLLECTION_ID).state(),
    state => state.focusedRowIndex === rowIndex,
    {
      timeoutMs: 10_000,
      intervalMs: 20,
      stableMs,
      description: `supplementary rig to reach row ${rowIndex}`,
    },
  );
}

async function waitForRows(
  hs: HosannaTestClient,
  rowCount: number,
): Promise<HosannaCollectionState> {
  return hs.wait.forData(
    () => hs.collection.byId(COLLECTION_ID).state(),
    state => state.rows.length === rowCount,
    {
      timeoutMs: 10_000,
      intervalMs: 20,
      stableMs: 100,
      description: `supplementary rig to expose ${rowCount} rows`,
    },
  );
}

async function confirmHeader(
  hs: HosannaTestClient,
  headerSelections: number,
  itemSelections: number,
  rowIndex: number,
): Promise<void> {
  await hs.remote.pressSequence(['Select'], PHYSICAL_PRESS_SETTLE_MS);
  await waitForText(
    hs,
    hs.control.byId(STATUS_ID),
    `Headers ${headerSelections} · Items ${itemSelections} · Header row ${rowIndex}`,
  );
}

async function confirmCell(
  hs: HosannaTestClient,
  headerSelections: number,
  itemSelections: number,
  rowIndex: number,
): Promise<void> {
  await hs.remote.pressSequence(['Select'], PHYSICAL_PRESS_SETTLE_MS);
  await waitForText(
    hs,
    hs.control.byId(STATUS_ID),
    new RegExp(`^Headers ${headerSelections} · Items ${itemSelections} · Item ${rowIndex}:\\d+$`),
  );
}

async function holdToBoundary(
  hs: HosannaTestClient,
  key: 'Down' | 'Up',
  rowIndex: number,
): Promise<HosannaCollectionState> {
  await hs.remote.keyDown(key);
  try {
    await waitForRow(hs, rowIndex, 0);
  } finally {
    await hs.remote.keyUp(key);
  }
  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: `${key} hold release to settle on row ${rowIndex}`,
  });
  return waitForRow(hs, rowIndex);
}

test('supplementary rig keeps README header and cell stops through vertical holds and boundary reversals', async ({ hs }) => {
  await openRig(hs, RIG, CYCLE_BUTTON_ID);
  if (hs.descriptor.browserCdpEndpoint) {
    await hideBrowserElementById(hs, 'cors-warning');
  }
  await hs.wait.forFocus(hs.control.byId(CYCLE_BUTTON_ID));
  await waitForRows(hs, LAST_ROW_INDEX + 1);

  // Entering from the cycle button primes the selectable first-row header.
  await hs.remote.pressSequence(['Down'], PHYSICAL_PRESS_SETTLE_MS);
  await hs.wait.forFocus(hs.control.byId(COLLECTION_ID));
  await waitForRow(hs, 0);
  await confirmHeader(hs, 1, 0, 0);

  // Short Down restores that header's remembered cell.
  await hs.remote.pressSequence(['Down'], PHYSICAL_PRESS_SETTLE_MS);
  await waitForRow(hs, 0);
  await confirmCell(hs, 1, 1, 0);

  // A completed Down hold from a cell crosses selectable and passive header rows
  // and settles on the last row's cell.
  let state = await holdToBoundary(hs, 'Down', LAST_ROW_INDEX);
  expect(state.rows[LAST_ROW_INDEX].dataSourceRowId).toBe('supplementary-7-passiveCustom');
  await confirmCell(hs, 1, 2, LAST_ROW_INDEX);

  // Held Up skips the selectable headers on the reverse journey and reaches the
  // first row's cell; short Up then takes that row's header.
  state = await holdToBoundary(hs, 'Up', 0);
  expect(state.rows[0].dataSourceRowId).toBe('supplementary-0-selectableCustom');
  await confirmCell(hs, 1, 3, 0);
  await hs.remote.pressSequence(['Up'], PHYSICAL_PRESS_SETTLE_MS);
  await waitForRow(hs, 0);
  await confirmHeader(hs, 2, 3, 0);

  // A hold beginning on the focused header must leave it and reach the last row.
  await holdToBoundary(hs, 'Down', LAST_ROW_INDEX);
  await confirmCell(hs, 2, 4, LAST_ROW_INDEX);

  // Reverse away from the boundary and back after the hold. Confirm each
  // physical focus stop so a transition cannot consume the following press.
  // The dedicated focus-transition journey retains the rapid input contract.
  await hs.remote.press('Up');
  await waitForRow(hs, LAST_ROW_INDEX - 1);
  await hs.remote.press('Down');
  await waitForRow(hs, LAST_ROW_INDEX);
  await confirmCell(hs, 2, 5, LAST_ROW_INDEX);

  await hs.proof.capture('supplementary-header-hold-and-boundary-reversal', {
    description: 'Selectable and passive supplementary rows retain README vertical hold and boundary focus semantics',
    controls: {
      collection: hs.control.byId(COLLECTION_ID),
      selectionStatus: hs.control.byId(STATUS_ID),
    },
    includeHierarchy: true,
    includeLogs: true,
  });
});
