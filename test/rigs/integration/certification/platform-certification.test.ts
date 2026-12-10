import { test, expect } from '../fixture';
import {
  RemoteDebugCommand,
  type HosannaTestClient,
} from '@tantawowa/hosanna-tools/testing';
import {
  expectPositiveBounds,
  semanticText,
  semanticValue,
  waitForText,
} from '../support/assertions';
import { openRig } from '../support/rig';

const DEBUG_OVERLAY_BUBBLE_LABEL_ID = 'hs_hosannaDebugBubbleLabel';
const DEBUG_OVERLAY_PANEL_ID = 'hs_hosannaDebugPanel';
const DEBUG_OVERLAY_TITLE_ID = 'hs_hosannaDebugPanelTitle';
const DEBUG_OVERLAY_BODY_ID = 'hs_hosannaDebugPanelBody';
const DEBUG_OVERLAY_TITLE = 'Hosanna Debug';
const DEBUG_OVERLAY_REMOTE_TITLE = 'Hosanna Debug [REMOTE]';

interface DebugSceneGraphNode {
  id?: string;
  visible?: boolean;
  text?: string;
}

interface DebugSceneGraphNodeResponse {
  data?: DebugSceneGraphNode;
}

// TODO: Re-enable the browser journey after the variable-width fragment regression is fixed.
const fragmentVariableWidthTest =
  (process.env.HS_TEST_PLATFORM ?? 'browser') === 'browser' ? test.skip : test;

test('certifies canonical input and button activation', async ({ hs }) => {
  const button = await openRig(hs, 'ButtonRig', 'playButton');

  await hs.wait.forFocus(button);
  await hs.remote.press('Select');

  await waitForText(hs, hs.control.byId('buttonActivationStatus'), 'Activated: 1');
  await hs.proof.capture('certification-button', {
    description: 'Canonical target input activates a button and updates application state',
    controls: { button, status: hs.control.byId('buttonActivationStatus') },
    includeHierarchy: true,
  });
});

test('certifies label semantics and group layout', async ({ hs }) => {
  const group = await openRig(hs, 'GroupAlignmentRigView', 'groupAlignmentPrimary');
  const horizontal = hs.control.byId('groupAlignmentHorizontal');
  expectPositiveBounds(await group.state());
  expectPositiveBounds(await horizontal.state());
  await hs.proof.capture('certification-layout', {
    description: 'Vertical and horizontal group geometry is present and measurable',
    controls: { group, horizontal },
    includeHierarchy: true,
  });

  const label = await openRig(hs, 'HosannaLabelsRigView', 'fontLabelLarge');
  await waitForText(hs, label, 'Large valid key');
  expect(semanticValue(await label.state(), 'fontKey')).toBe('Large, 30');
  await hs.proof.capture('certification-label', {
    description: 'Configured label text and font semantics',
    controls: { label },
    includeHierarchy: true,
  });
});

test('certifies decoded local images and explicit load failure', async ({ hs }) => {
  await openRig(hs, 'ImageRig', 'localSuccess');
  const success = await hs.image.byId('localSuccess').waitForLoaded({
    uri: 'pkg:/assets/images/icons/eye@res.png',
  });
  const failure = await hs.wait.forData(
    () => hs.image.byId('localFail').state(),
    state => state.loadStatus === 'failed',
    { description: 'missing local image to fail explicitly' },
  );
  expect(success.loadStatus).toBe('ready');
  expect(success.width).toBeGreaterThan(0);
  expect(success.height).toBeGreaterThan(0);
  expect(success.bitmapWidth).toBeGreaterThan(0);
  expect(success.bitmapHeight).toBeGreaterThan(0);
  expect(failure.loadStatus).toBe('failed');
  await hs.proof.capture('certification-images', {
    description: 'Successful decoded image beside an intentional missing-image failure',
    images: {
      success: hs.image.byId('localSuccess'),
    },
    controls: { failure: hs.control.byId('localFail') },
    includeHierarchy: true,
  });
});

fragmentVariableWidthTest('certifies fragment lifecycle and variable-width layout', async ({ hs }) => {
  await openRig(hs, 'FragmentViewRig', 'callbackDemoFragment');
  await hs.remote.press('Up');
  await waitForText(hs, hs.control.byId('fragmentPosterWidthStatus'), 'Poster Width: 434px');
  expect((await hs.control.byId('variableWidthFragment1').state()).width).toBe(434);
  await hs.proof.capture('certification-fragment', {
    description: 'Fragment lifecycle surface after a deterministic variable-width update',
    controls: {
      fragment: hs.control.byId('callbackDemoFragment'),
      variable: hs.control.byId('variableWidthFragment1'),
      status: hs.control.byId('fragmentCallbackStatus'),
    },
    includeHierarchy: true,
  });
});

test('certifies mixed CollectionView rendering and target-native interaction', async ({ hs }) => {
  await openRig(hs, 'CollectionViewMixedRowsRig', 'collectionView-mixed-rows');
  const collection = hs.collection.byId('collectionView-mixed-rows');
  const initial = await collection.state();
  expect(initial.totalRowCount).toBe(7);
  expect(initial.rows.map(row => row.dataSourceSettingsKey)).toContain('rows.grid');

  await hs.wait.forFocus(hs.control.byId('btn1'));
  await hs.remote.press('Down');
  await hs.wait.forData(
    () => collection.state(),
    state => state.focusedRowIndex > initial.focusedRowIndex,
    { description: 'mixed CollectionView focus to move vertically' },
  );

  const interacted = await collection.state();
  expect(interacted.totalRowCount).toBe(7);
  expect(interacted.rows.map(row => row.dataSourceSettingsKey)).toContain('rows.grid');
  await hs.proof.capture('certification-collection', {
    description: 'Mixed hero, horizontal, grid, and list rows after target-native interaction',
    controls: { collection: hs.control.byId('collectionView-mixed-rows') },
    includeHierarchy: true,
  });
});

test('certifies navigation push, pop, and focus restoration', async ({ hs }) => {
  const pop = await openRig(hs, 'NavigationRigView', 'Button2');
  await hs.wait.forFocus(pop);
  await hs.remote.press('Down');
  const push = hs.control.byId('Button1');
  await hs.wait.forFocus(push);
  await hs.remote.press('Select');
  await hs.control.byId('navigationChildTitle-1').waitFor({ visible: true });
  await hs.remote.press('Back');
  await hs.wait.forFocus(push);
  await hs.proof.capture('certification-navigation', {
    description: 'Navigation returns to its root screen and restores the originating focus',
    controls: { push, pop },
    includeHierarchy: true,
  });
});

test('certifies dialog presentation, dismissal, and root focus restoration', async ({ hs }) => {
  await openRig(hs, 'DialogRigView', 'simpleButton');
  const initialFocus = await hs.focus.current();
  if (initialFocus?.id !== 'simpleButton') await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('simpleButton'));
  await hs.remote.press('Select');
  await hs.wait.forFocus(hs.control.byId('okButton'));
  await hs.proof.capture('certification-dialog', {
    description: 'Simple dialog visible with its deterministic backdrop and focused action',
    controls: {
      backdrop: hs.control.byId('simpleDialogBackdrop'),
      ok: hs.control.byId('okButton'),
      cancel: hs.control.byId('cancelButton'),
    },
    includeHierarchy: true,
  });
  await hs.remote.press('Select');
  await hs.wait.forFocus(hs.control.byId('simpleButton'));
});

test('certifies held Play capture, overlay navigation, and app focus return', async ({ hs }) => {
  const appFocus = await openRig(
    hs,
    'Focus Lifecycle Contract',
    'focusLifecycleChildA',
    { hosannaDebugOverlay: 'true' },
  );
  await hs.wait.forFocus(appFocus);

  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_BUBBLE_LABEL_ID,
    node => node.text === 'H',
    'enabled Hosanna debug overlay handle',
  );
  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_PANEL_ID,
    node => node.visible === false,
    'Hosanna debug overlay to start collapsed',
  );
  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_TITLE_ID,
    node => node.text === DEBUG_OVERLAY_TITLE,
    'Hosanna debug overlay to start outside remote capture',
  );

  await holdPlayUntilOverlayTitle(
    hs,
    DEBUG_OVERLAY_REMOTE_TITLE,
    'held Play to capture input in the Hosanna debug overlay',
  );
  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_TITLE_ID,
    node => node.text === DEBUG_OVERLAY_REMOTE_TITLE,
    'Hosanna debug overlay capture to remain active after Play release',
    300,
  );
  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_PANEL_ID,
    node => node.visible === true,
    'captured Hosanna debug overlay panel to be visible',
  );

  await hs.remote.press('Right');
  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_BODY_ID,
    node => typeof node.text === 'string' && node.text.includes('Design:'),
    'captured Right input to select the Hosanna debug Display page',
  );
  expect((await hs.focus.current())?.id).toBe('focusLifecycleChildA');

  await hs.proof.capture('certification-debug-overlay-remote-display', {
    description:
      'The H overlay captures remote input and selects Display without moving application focus',
    controls: { preservedAppFocus: appFocus },
    includeHierarchy: true,
  });

  await holdPlayUntilOverlayTitle(
    hs,
    DEBUG_OVERLAY_TITLE,
    'second held Play to return input to the application',
  );
  await waitForDebugSceneGraphNode(
    hs,
    DEBUG_OVERLAY_TITLE_ID,
    node => node.text === DEBUG_OVERLAY_TITLE,
    'Hosanna debug overlay capture to remain released after Play release',
    300,
  );
  await expect(appFocus).toBeFocused();

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('focusLifecycleExit'));
});

test('certifies parent focus lifecycle across sibling transitions', async ({ hs }) => {
  const firstChild = await openRig(
    hs,
    'Focus Lifecycle Contract',
    'focusLifecycleChildA',
  );
  await hs.wait.forFocus(firstChild);
  await waitForText(
    hs,
    hs.control.byId('focusLifecycleLastChild'),
    'Last child: focusLifecycleChildA',
  );
  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'initial parent focus lifecycle to settle',
  });
  const initial = await readFocusLifecycle(hs);

  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('focusLifecycleChildB'));
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('focusLifecycleChildC'));
  await hs.remote.press('Up');
  await hs.wait.forFocus(hs.control.byId('focusLifecycleChildB'));

  const afterSiblingMoves = await waitForFocusLifecycle(
    hs,
    state =>
      state.parentFocusCount === initial.parentFocusCount &&
      state.parentBlurCount === initial.parentBlurCount &&
      state.focusedChildChangeCount === initial.focusedChildChangeCount + 3 &&
      state.lastFocusedChildId === 'focusLifecycleChildB',
    'sibling transitions to preserve the parent focus lifecycle',
  );

  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('focusLifecycleExit'));
  const afterExit = await waitForFocusLifecycle(
    hs,
    state =>
      state.parentFocusCount === afterSiblingMoves.parentFocusCount &&
      state.parentBlurCount === afterSiblingMoves.parentBlurCount + 1 &&
      state.focusedChildChangeCount === afterSiblingMoves.focusedChildChangeCount,
    'exiting the parent to fire one blur',
  );

  await hs.remote.press('Left');
  await hs.wait.forFocus(hs.control.byId('focusLifecycleChildB'));
  const afterReentry = await waitForFocusLifecycle(
    hs,
    state =>
      state.parentFocusCount === afterExit.parentFocusCount + 1 &&
      state.parentBlurCount === afterExit.parentBlurCount &&
      state.focusedChildChangeCount > afterExit.focusedChildChangeCount &&
      state.lastFocusedChildId === 'focusLifecycleChildB',
    're-entering the parent to fire one focus and child-change notification',
  );

  expect(afterReentry.parentFocusCount).toBe(initial.parentFocusCount + 1);
  expect(afterReentry.parentBlurCount).toBe(initial.parentBlurCount + 1);
  expect(afterReentry.focusedChildChangeCount).toBeGreaterThanOrEqual(
    initial.focusedChildChangeCount + 4,
  );
  expect(afterReentry.lastFocusedChildId).toBe('focusLifecycleChildB');
  await hs.proof.capture('certification-focus-lifecycle', {
    description:
      'Sibling focus changes notify the parent without blurring or refocusing it; exit and re-entry each fire once',
    controls: {
      parent: hs.control.byId('focusLifecycleParent'),
      focusedChild: hs.control.byId('focusLifecycleChildB'),
      focusCount: hs.control.byId('focusLifecycleParentFocusCount'),
      blurCount: hs.control.byId('focusLifecycleParentBlurCount'),
      childChangeCount: hs.control.byId('focusLifecycleChildChangeCount'),
      lastChild: hs.control.byId('focusLifecycleLastChild'),
    },
    includeHierarchy: true,
  });
});

interface FocusLifecycleState {
  parentFocusCount: number;
  parentBlurCount: number;
  focusedChildChangeCount: number;
  lastFocusedChildId: string;
}

async function holdPlayUntilOverlayTitle(
  hs: HosannaTestClient,
  expectedTitle: string,
  description: string,
): Promise<void> {
  try {
    await hs.remote.keyDown('Play');
    await waitForDebugSceneGraphNode(
      hs,
      DEBUG_OVERLAY_TITLE_ID,
      node => node.text === expectedTitle,
      description,
    );
  } finally {
    await hs.remote.keyUp('Play');
  }
}

async function waitForDebugSceneGraphNode(
  hs: HosannaTestClient,
  id: string,
  predicate: (node: DebugSceneGraphNode) => boolean,
  description: string,
  stableMs = 0,
): Promise<DebugSceneGraphNode> {
  return hs.wait.forData(
    () => readDebugSceneGraphNode(hs, id),
    predicate,
    {
      timeoutMs: 10_000,
      intervalMs: 250,
      stableMs,
      description,
    },
  );
}

async function readDebugSceneGraphNode(
  hs: HosannaTestClient,
  id: string,
): Promise<DebugSceneGraphNode> {
  const response = await hs.debug.command<DebugSceneGraphNodeResponse>(
    RemoteDebugCommand.GetSGViewById,
    { id, path: '' },
  );
  const node = response.data;
  if (!node) {
    throw new Error(
      `Expected SceneGraph node ${id}; received ${JSON.stringify(response)}.`,
    );
  }
  return node;
}

async function waitForFocusLifecycle(
  hs: HosannaTestClient,
  predicate: (state: FocusLifecycleState) => boolean,
  description: string,
): Promise<FocusLifecycleState> {
  return hs.wait.forData(
    () => readFocusLifecycle(hs),
    predicate,
    { description },
  );
}

async function readFocusLifecycle(
  hs: HosannaTestClient,
): Promise<FocusLifecycleState> {
  const [focus, blur, childChange, lastChild] = await Promise.all([
    hs.control.byId('focusLifecycleParentFocusCount').state(),
    hs.control.byId('focusLifecycleParentBlurCount').state(),
    hs.control.byId('focusLifecycleChildChangeCount').state(),
    hs.control.byId('focusLifecycleLastChild').state(),
  ]);
  return {
    parentFocusCount: parseCount(semanticText(focus), 'Parent focus: '),
    parentBlurCount: parseCount(semanticText(blur), 'Parent blur: '),
    focusedChildChangeCount: parseCount(
      semanticText(childChange),
      'Child changes: ',
    ),
    lastFocusedChildId: parseText(
      semanticText(lastChild),
      'Last child: ',
    ),
  };
}

function parseCount(value: string | undefined, prefix: string): number {
  const parsed = Number(parseText(value, prefix));
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Expected ${prefix} to contain a non-negative integer; received ${String(value)}`);
  }
  return parsed;
}

function parseText(value: string | undefined, prefix: string): string {
  if (!value?.startsWith(prefix)) {
    throw new Error(`Expected text beginning ${prefix}; received ${String(value)}`);
  }
  return value.slice(prefix.length);
}
