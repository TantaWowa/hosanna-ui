import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test } from '../fixture';
import { waitForText } from '../support/assertions';
import { withBrowserPage } from '../support/browser';
import { openRig } from '../support/rig';

// The restored pages are native SceneGraph children. Check their rendered text
// on the emulator and the same action counts and focus events on both targets.
async function restored(hs: HosannaTestClient, home: boolean) {
  if (!hs.descriptor.browserCdpEndpoint) return;
  await withBrowserPage(hs, async page => {
    await page.getByText(home ? 'HOME / DETAILS' : 'SEARCH / RESULT', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText(home ? 'Like 1' : 'Watch 1', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText(home ? 'SEARCH / RESULT' : 'HOME / DETAILS', { exact: true }).waitFor({ state: 'hidden' });
    if (home) await page.getByText('Updated while away', { exact: true }).waitFor({ state: 'visible' });
  });
}

test('Solid tabs retain each page and focus path, isolate a late result and release both histories', async ({ hs }) => {
  const screen = await openRig(hs, 'Solid Tabs', 'solidTabs');
  const summary = hs.control.byId('tabsSummary');
  const reopen = hs.control.byId('tabsReturn');
  await hs.wait.forFocus(screen);
  const press = async (key: 'Down' | 'Up' | 'Left' | 'Right' | 'Select' | 'Back', message: RegExp) => {
    const since = Date.now();
    await hs.remote.press(key);
    await hs.wait.forLog({ since, message });
  };
  await press('Down', /SolidTabs.*focus Home/);
  await press('Select', /SolidTabs.*focus Save 0/);
  await press('Right', /SolidTabs.*focus Like 0/);
  await press('Select', /SolidTabs.*focus Like 1/);
  await press('Up', /SolidTabs.*bar Home/);
  await press('Right', /SolidTabs.*bar Search/);
  await press('Down', /SolidTabs.*focus Search/);
  await press('Select', /SolidTabs.*late result/);
  await press('Select', /SolidTabs.*focus Watch 1/);

  await press('Up', /SolidTabs.*bar Search/);
  await press('Left', /SolidTabs.*bar Home/);
  await press('Down', /SolidTabs.*focus Like 1/);
  await restored(hs, true);
  await hs.screenshot.capture('home-details-restored');
  await press('Select', /SolidTabs.*focus Like 2/);
  await press('Up', /SolidTabs.*bar Home/);
  await press('Right', /SolidTabs.*bar Search/);
  await press('Down', /SolidTabs.*focus Watch 1/);
  await restored(hs, false);
  await hs.screenshot.capture('search-result-restored');
  await press('Select', /SolidTabs.*focus Watch 2/);
  await press('Back', /SolidTabs.*focus Search.*Details 0.*Result 1/);
  await hs.remote.press('Back');
  await hs.wait.forFocus(reopen);
  await waitForText(hs, summary, /Root Back 1.*Home 1.*Details 1.*Search 1.*Result 1/);

  // Release without popping either detail. A reused host must start fresh.
  await hs.remote.press('Select');
  await hs.wait.forFocus(screen);
  await press('Down', /SolidTabs.*focus Home/);
  await press('Select', /SolidTabs.*focus Save 0/);
  await press('Up', /SolidTabs.*bar Home/);
  await press('Right', /SolidTabs.*bar Search/);
  await press('Down', /SolidTabs.*focus Search/);
  await press('Select', /SolidTabs.*late result/);
  await hs.remote.press('Play');
  await hs.wait.forFocus(reopen);
  await waitForText(hs, summary, /Root Back 0.*Home 1.*Details 1.*Search 1.*Result 1/);
});
