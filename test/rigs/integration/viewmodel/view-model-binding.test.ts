import { test, expect } from '../fixture';
import { semanticText, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

const RIG = 'ViewModelPerformanceRig';

const CONTROLS = ['viewModelRigShowRegular', 'viewModelRigShowModel', 'viewModelRigType', 'viewModelRigHighlight', 'viewModelRigPlayer', 'viewModelRigRun'];

/** Moves focus along the control row one press at a time, waiting for each move to land. */
async function focusControl(hs: Parameters<typeof openRig>[0], from: string, to: string) {
  let index = CONTROLS.indexOf(from);
  const target = CONTROLS.indexOf(to);
  while (index !== target) {
    await hs.remote.press(target < index ? 'Left' : 'Right');
    index += target < index ? -1 : 1;
    await hs.wait.forFocus(hs.control.byId(CONTROLS[index]));
  }
}

test('a view bound to a view model renders the model state and follows its actions', async ({ hs }) => {
  const run = await openRig(hs, RIG, 'viewModelRigRun');
  await waitForText(hs, hs.control.byId('viewModelRigRunState'), 'ready');
  await hs.wait.forFocus(run);

  await focusControl(hs, 'viewModelRigRun', 'viewModelRigShowModel');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigTitle'), 'ViewModel screen');
  await waitForText(hs, hs.control.byId('viewModelRigQuery'), 'Query: ""');
  await waitForText(hs, hs.control.byId('viewModelRigStatus'), 'Type at least 2 characters');

  // Each Select on Type sends the model the next query; the view only renders what the model reports.
  await focusControl(hs, 'viewModelRigShowModel', 'viewModelRigType');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigQuery'), 'Query: "h"');
  await waitForText(hs, hs.control.byId('viewModelRigStatus'), 'Type at least 2 characters');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigQuery'), 'Query: "ho"');
  await waitForText(hs, hs.control.byId('viewModelRigStatus'), '35 results for "ho"');

  // The model observes the shared player; a change there reaches the bound view.
  await focusControl(hs, 'viewModelRigType', 'viewModelRigPlayer');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigNowPlaying'), /10s of 600s$/);

  await hs.proof.capture('view-model-bound-screen', {
    description: 'A screen rendered from its view model after a query and a player update',
    includeHierarchy: true,
  });
});

test('a model passed in by its owner keeps its state while its view is replaced', async ({ hs }) => {
  const run = await openRig(hs, RIG, 'viewModelRigRun');
  await waitForText(hs, hs.control.byId('viewModelRigRunState'), 'ready');
  await hs.wait.forFocus(run);

  await focusControl(hs, 'viewModelRigRun', 'viewModelRigShowModel');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigTitle'), 'ViewModel screen');
  await focusControl(hs, 'viewModelRigShowModel', 'viewModelRigType');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigQuery'), 'Query: "h"');
  await hs.remote.press('Select');
  const status = await waitForText(hs, hs.control.byId('viewModelRigStatus'), '35 results for "ho"');

  // Replace the bound view with the regular screen, then bring a new bound view back onto the same model.
  await focusControl(hs, 'viewModelRigType', 'viewModelRigShowRegular');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigTitle'), 'Regular screen');
  await waitForText(hs, hs.control.byId('viewModelRigQuery'), 'Query: ""');

  await focusControl(hs, 'viewModelRigShowRegular', 'viewModelRigShowModel');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('viewModelRigTitle'), 'ViewModel screen');
  await waitForText(hs, hs.control.byId('viewModelRigQuery'), 'Query: "ho"');
  const restored = await waitForText(hs, hs.control.byId('viewModelRigStatus'), '35 results for "ho"');
  expect(semanticText(restored)).toBe(semanticText(status));
});
