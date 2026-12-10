import { test, expect } from '../fixture';
import { semanticValue, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

async function focusById(hs: Parameters<typeof openRig>[0], id: string): Promise<void> {
  await hs.wait.forData(
    () => hs.focus.current(),
    focus => focus?.id === id,
    { description: `${id} to receive focus` },
  );
  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 750,
    description: `${id} transition to settle`,
  });
}

test('opens and dismisses a simple dialog while restoring focus', async ({ hs }) => {
  await openRig(hs, 'DialogRigView', 'simpleButton');
  const initialFocus = await hs.focus.current();
  if (initialFocus?.id !== 'simpleButton') {
    await hs.remote.press('Right');
  }
  await focusById(hs, 'simpleButton');
  await hs.remote.press('Select');

  await focusById(hs, 'okButton');
  await waitForText(hs, hs.control.byId('okButton'), 'OK');
  await waitForText(hs, hs.control.byId('cancelButton'), 'Cancel');
  const backdrop = await hs.control.byId('simpleDialogBackdrop').state();
  expect(semanticValue(backdrop, 'color')).toBe('#24364A');

  await hs.remote.press('Select');
  await focusById(hs, 'simpleButton');
});

test('stacks a second dialog and returns to the first dialog', async ({ hs }) => {
  await openRig(hs, 'DialogRigView', 'simpleButton');
  const initialFocus = await hs.focus.current();
  if (initialFocus?.id !== 'simpleButton') await hs.remote.press('Right');
  await focusById(hs, 'simpleButton');
  await hs.remote.press('Select');
  await focusById(hs, 'okButton');
  await hs.remote.press('Right');
  await focusById(hs, 'moreButton');
  await hs.remote.press('Select');
  await focusById(hs, 'okButton');

  await hs.remote.press('Select');
  await focusById(hs, 'moreButton');
  await hs.remote.press('Left');
  await focusById(hs, 'okButton');
  await hs.remote.press('Select');
  await focusById(hs, 'simpleButton');
});

test('removes and hides the complete dialog stack', async ({ hs }) => {
  await openRig(hs, 'DialogManagerDismissModesRig', 'openDemoDialog');
  await focusById(hs, 'openDemoDialog');
  await hs.remote.press('Select');
  await focusById(hs, 'btnRemoveStackOnly');
  await hs.remote.press('Right');
  await focusById(hs, 'btnRemoveStackAndHide');
  await hs.remote.press('Select');
  await focusById(hs, 'openDemoDialog');
});
