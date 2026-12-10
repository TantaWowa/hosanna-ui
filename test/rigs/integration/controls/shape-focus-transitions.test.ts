import { RemoteDebugCommand, type HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { openRig } from '../support/rig';

interface ViewNode {
  _hid: string;
  id?: string;
  children?: ViewNode[];
}

function findBackground(node: ViewNode): ViewNode | undefined {
  if (node.id === 'backgroundImage') return node;
  for (const child of node.children ?? []) {
    const found = findBackground(child);
    if (found) return found;
  }
  return undefined;
}

async function readBackground(hs: HosannaTestClient) {
  const tree = await hs.debug.command<{ data: ViewNode }>(RemoteDebugCommand.GetHsViews,
    { rootId: 'shapeFocusProvider', maxDepth: 3 });
  const background = findBackground(tree.data);
  if (!background) throw new Error('The production Button must render its generated Image background');
  const view = await hs.debug.command<{ data: { state: { imageUri: string }; _renderer: { _hid: string } } }>(
    RemoteDebugCommand.GetHsViewByHid, { _hid: background._hid, path: '', isFullObject: true });
  return { hid: background._hid, ...view.data };
}

test('keeps a solid generated background through repeated button focus changes', async ({ hs }) => {
  const provider = await openRig(hs, 'Shape Focus Transitions', 'shapeFocusProvider');
  const guest = hs.control.byId('shapeFocusGuest');
  await hs.wait.forFocus(provider);
  const initial = await readBackground(hs);
  expect(initial.state.imageUri).toMatch(/^pkg:\/assets\/generated\/shapes\/.+\.9\.png$/);
  let normalUri = '';
  await hs.proof.capture('shape-focus-initial', { controls: { provider, guest }, includeHierarchy: true });

  for (let index = 0; index < 12; index++) {
    const focused = index % 2 === 1;
    await hs.remote.press(focused ? 'Up' : 'Down');
    await hs.wait.forFocus(focused ? provider : guest);
    const background = await readBackground(hs);
    expect(background.hid).toBe(initial.hid);
    expect(background._renderer._hid).toBe(initial._renderer._hid);
    if (!focused && normalUri === '') {
      normalUri = background.state.imageUri;
      expect(normalUri).not.toBe(initial.state.imageUri);
    }
    expect(background.state.imageUri).toBe(focused ? initial.state.imageUri : normalUri);
    if (hs.config.platform === 'roku') {
      const result = await hs.debug.command<{ data: { loadSync: boolean; loadStatus: string; width: number; height: number; translation: number[] } }>(
        RemoteDebugCommand.GetSGViewById, { id: background._renderer._hid, path: '', isFullObject: true });
      expect(result.data).toMatchObject({ loadSync: true, loadStatus: 'ready', width: 588, height: 128, translation: [-4, 0] });
    }
  }

  await hs.proof.capture('shape-focus-after-repeated-transitions', { controls: { provider, guest }, includeHierarchy: true });
});
