import { test, expect } from '../fixture';
import { semanticValue, waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('preserves a button click handler across focus style changes', async ({ hs }) => {
  const button = await openRig(hs, 'ButtonRig', 'playButton');
  const status = hs.control.byId('buttonActivationStatus');
  await waitForText(hs, status, 'Activated: 0');

  await hs.wait.forFocus(button);
  await hs.remote.press('Select');

  await waitForText(hs, status, 'Activated: 1');
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('playButton2'));
  await hs.remote.press('Up');
  await hs.wait.forFocus(button);
  await hs.remote.press('Select');
  await waitForText(hs, status, 'Activated: 2');
  await expect(button).toBeFocused();
});

test('keeps native, hybrid and generated Button backgrounds stable through activation and resize', async ({ hs }) => {
  const native = await openRig(hs, 'Button Backgrounds', 'effectButton');
  const audit = hs.control.byId('buttonBackgroundAudit');
  const supportedAudit = 'effectButton: images=0 effects=5 | hybridButton: images=1 effects=4 | imageButton: images=1 effects=0';
  const expectedAudit = hs.config.platform === 'roku'
    ? /^(effectButton: images=0 effects=5 \| hybridButton: images=1 effects=4 \| imageButton: images=1 effects=0|effectButton: images=1 effects=0 \| hybridButton: images=1 effects=0 \| imageButton: images=1 effects=0)$/
    : supportedAudit;
  await waitForText(hs, audit, expectedAudit);
  await hs.wait.forFocus(native);
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('buttonActivationStatus'), 'Activated: 1');
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('shadowImageButton'));
  await hs.remote.press('Down');
  const resize = hs.control.byId('playButton');
  await hs.wait.forFocus(resize);
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('buttonActivationStatus'), 'Activated: 2');
  for (const id of ['effectButton', 'hybridButton', 'imageButton']) {
    await hs.wait.forData(() => hs.control.byId(id).state(), state => state.width === 400 && state.height === 80);
  }
  await waitForText(hs, audit, expectedAudit);
  await hs.image.within(hs.control.byId('imageButton'), { id: 'backgroundImage' }).waitForLoaded({
    uri: /^pkg:\/assets\/generated\/shapes\/.+\.9\.png$/, width: 416, height: 96,
  });
  await hs.proof.capture('button-backgrounds-resized', { controls: { native, audit }, includeHierarchy: true });
});

test('toggles both checkboxes and preserves their independent values', async ({ hs }) => {
  const first = await openRig(hs, 'CheckBoxRig', 'checkBox1');
  await hs.wait.forFocus(first);
  const second = hs.control.byId('checkBox2');
  expect(semanticValue(await first.state(), 'isChecked')).toBe(false);
  expect(semanticValue(await second.state(), 'isChecked')).toBe(false);
  await hs.remote.press('Select');
  await hs.wait.forData(() => first.state(), state => semanticValue(state, 'isChecked') === true);

  await hs.remote.press('Down');
  await hs.wait.forFocus(second);
  await hs.remote.press('Select');
  await hs.wait.forData(() => second.state(), state => semanticValue(state, 'isChecked') === true);

  await waitForText(hs, hs.control.byId('checkBoxStatus'), 'Checked: true, true');
});

test('opens a combo box and commits an exact option', async ({ hs }) => {
  const combo = await openRig(hs, 'ComboBoxRig', 'comboBox1');
  await hs.wait.forFocus(hs.control.byId('button'));
  expect(semanticValue(await combo.state(), 'selectedIndex')).toBe(0);
  await hs.remote.press('Select');
  await hs.wait.forData(
    () => combo.state(),
    state => semanticValue(state, 'isDropdownOpen') === true,
    { description: 'combo box dropdown to open' },
  );

  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('comboBoxCard_0'));
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId('comboBoxCard_1'));
  await hs.remote.press('Select');

  await waitForText(hs, hs.control.byId('comboSelectionStatus'), 'Selected: bar');
  expect(semanticValue(await combo.state(), 'selectedIndex')).toBe(1);
});

test('changes tab selection with canonical target input', async ({ hs }) => {
  const tabs = await openRig(hs, 'TabSelectorRig', 'tabBar');
  await waitForText(hs, hs.control.byId('tabSelectionStatus'), 'Selected tab index: 0');

  const secondTab = hs.control.byId('buttonGroup-1');

  await hs.wait.forFocus(hs.control.byId('buttonGroup-0'));
  await hs.remote.press('Right');
  await hs.wait.forFocus(secondTab);
  await hs.remote.press('Select');

  await waitForText(hs, hs.control.byId('tabSelectionStatus'), 'Selected tab index: 1');
  expect(semanticValue(await tabs.state(), 'selectedItemIndex')).toBe(1);
});
