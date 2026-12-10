import { test } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';
import { isDesktopWebTarget } from '../support/target';

test.runIf(isDesktopWebTarget)('loads a component library and consumes its mock analytics API', async ({ hs }) => {
  const load = await openRig(hs, 'Component Library', 'componentLibraryLoad');
  await hs.wait.forFocus(load);
  await waitForText(hs, hs.control.byId('componentLibraryStatus'), 'Library: none');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryStatus'), 'Library: ready');
  await waitForText(hs, hs.control.byId('componentLibraryHistory'), 'History: none > loading > ready');
  await waitForText(hs, hs.control.byId('componentLibraryNamespace'), 'RigAnalytics:Tracker: available');
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('componentLibraryTrack'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryEventCount'), 'Events: 1');
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryEventCount'), 'Events: 2');
  await waitForText(hs, hs.control.byId('componentLibraryLastEvent'), 'screen_view (rig-key)');
  await hs.proof.capture('component-library-ready', {
    description: 'A loaded namespaced SDK receives calls and notifies field observers in the browser',
    controls: {
      status: hs.control.byId('componentLibraryStatus'),
      namespace: hs.control.byId('componentLibraryNamespace'),
      events: hs.control.byId('componentLibraryEventCount'),
    },
    includeHierarchy: true,
  });
});

test.runIf(isDesktopWebTarget)('fails an unknown library, retries and removes exports when unloaded', async ({ hs }) => {
  await openRig(hs, 'Component Library', 'componentLibraryLoad');
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('componentLibraryFail'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryStatus'), 'Library: failed');
  await waitForText(hs, hs.control.byId('componentLibraryHistory'), 'History: none > loading > failed');
  await waitForText(hs, hs.control.byId('componentLibraryNamespace'), 'RigAnalytics:Tracker: unavailable');
  await hs.proof.capture('component-library-failed', {
    description: 'An unregistered SDK reports failure and exposes no namespaced nodes',
    controls: { status: hs.control.byId('componentLibraryStatus'), history: hs.control.byId('componentLibraryHistory') },
  });
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('componentLibraryRetry'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryStatus'), 'Library: ready');
  await hs.remote.press('Left');
  await hs.wait.forFocus(hs.control.byId('componentLibraryFail'));
  await hs.remote.press('Left');
  await hs.wait.forFocus(hs.control.byId('componentLibraryLoad'));
  await hs.wait.forIdle();
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('componentLibraryTrack'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryEventCount'), 'Events: 1');
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('componentLibraryUnload'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryStatus'), 'Library: none');
  await waitForText(hs, hs.control.byId('componentLibraryNamespace'), 'RigAnalytics:Tracker: unavailable');
  await hs.remote.press('Up');
  await hs.wait.forFocus(hs.control.byId('componentLibraryLoad'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('componentLibraryStatus'), 'Library: ready');
  await waitForText(hs, hs.control.byId('componentLibraryEventCount'), 'Events: 0');
});
