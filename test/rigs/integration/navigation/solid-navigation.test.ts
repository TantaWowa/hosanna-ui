import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test } from '../fixture';
import { waitForText } from '../support/assertions';
import { withBrowserPage } from '../support/browser';
import { openRig } from '../support/rig';

// TSX children are native SceneGraph nodes, outside the Hosanna control tree.
async function checkPage(hs: HosannaTestClient, opens: number, panelActions?: number) {
  if (!hs.descriptor.browserCdpEndpoint) return;
  await withBrowserPage(hs, async page => {
    await page.getByText('Details opened ' + opens, { exact: true }).waitFor({ state: 'visible' });
    const panel = page.getByText('DETAILS', { exact: true });
    if (panelActions === undefined) {
      await panel.waitFor({ state: 'hidden' });
      await page.getByText('OK Open details', { exact: true }).waitFor({ state: 'visible' });
    } else {
      await panel.waitFor({ state: 'visible' });
      await page.getByText('Panel actions ' + panelActions, { exact: true }).waitFor({ state: 'visible' });
      await page.getByText('Return here', { exact: true }).waitFor({ state: 'visible' });
    }
  });
}

test('Solid pages retain Home through a panel, modal Back, repeated visits and one root Back', async ({ hs }) => {
  const screen = await openRig(hs, 'Solid Navigation', 'solidNavigation');
  await hs.wait.forFocus(screen);
  await checkPage(hs, 0);
  await hs.remote.press('Right');
  await hs.screenshot.capture('harbour-focused');
  const first = Date.now();
  await hs.remote.press('Select');
  await hs.wait.forLog({ since: first, message: /SolidNavigation.*open Harbour 1/ });
  await hs.wait.forLog({ since: first, message: /SolidNavigation.*covered.*Home released 0/ });
  await hs.remote.press('Select');
  await hs.wait.forLog({ since: first, message: /SolidNavigation.*panel input 1/ });
  await checkPage(hs, 1, 1);
  await hs.screenshot.capture('panel-action');

  await hs.remote.press('Play');
  await hs.wait.forFocus(hs.control.byId('dialogButton0'));
  await hs.screenshot.capture('modal');
  await hs.remote.press('Back');
  await hs.wait.forFocus(screen);
  await checkPage(hs, 1, 1);
  await hs.remote.press('Select');
  await hs.wait.forLog({ since: first, message: /SolidNavigation.*panel input 2/ });
  await checkPage(hs, 1, 2);
  await hs.screenshot.capture('panel-restored');

  await hs.remote.press('Back');
  await hs.wait.forLog({ since: first, message: /SolidNavigation.*uncovered.*Panels released 1.*Home released 0/ });
  await checkPage(hs, 1);
  await hs.screenshot.capture('harbour-restored');

  // No directional key here. The same control must open a fresh panel.
  const second = Date.now();
  await hs.remote.press('Select');
  await hs.wait.forLog({ since: second, message: /SolidNavigation.*open Harbour 2/ });
  await checkPage(hs, 2, 0);
  await hs.remote.press('Back');
  await hs.wait.forLog({ since: second, message: /SolidNavigation.*uncovered.*Panels released 2.*Home released 0/ });
  await hs.remote.press('Back');
  await hs.wait.forFocus(hs.control.byId('navigationReturn'));
  await waitForText(hs, hs.control.byId('navigationSummary'), /Root Back 1\s+Panels released 2\s+Home released 1/);
  await hs.screenshot.capture('navigation-cleanup');
});
