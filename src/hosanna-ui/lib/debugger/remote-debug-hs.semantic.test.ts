import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckBoxView } from '../../views/controls/CheckBox';
import { ImageView } from '../../views/primitives/Image';
import { LabelView } from '../../views/primitives/Label';
import { prepareUITestEnv } from '../test-utils';
import { getHSTreeData } from './remote-debug-hs';

describe('Hosanna hierarchy semantic state', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        fontManager: { getFontWithKey: vi.fn() },
        measurementUtils: { getTextSize: vi.fn(() => ({ width: 0, height: 0 })) },
      },
    });
  });
  it('serializes exact label and selection state without callbacks or implementation objects', () => {
    const label = new LabelView();
    label.id = 'status';
    label.text = 'Selected: 2';
    label.color = '#ffffff';
    expect(getHSTreeData(label)).toMatchObject({
      id: 'status',
      state: { text: 'Selected: 2', color: '#ffffff' },
    });

    const checkbox = new CheckBoxView();
    checkbox.id = 'check';
    checkbox.text = 'Enabled';
    checkbox.isChecked = true;
    expect(getHSTreeData(checkbox)).toMatchObject({
      state: { text: 'Enabled', isChecked: true },
    });
  });

  it('serializes image source, load state, and dimensions for Roku and web assertions', () => {
    const image = new ImageView();
    image.id = 'poster';
    image.imageUri = 'pkg:/assets/poster.png';
    image.loadStatus = 'ready' as never;
    image.width = 320;
    image.height = 180;
    expect(getHSTreeData(image)).toMatchObject({
      image: {
        uri: 'pkg:/assets/poster.png',
        loadStatus: 'ready',
        width: 320,
        height: 180,
      },
    });
  });
});
