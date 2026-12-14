import { beforeAll, describe, expect, it } from 'vitest';
import { ViewStatus } from '../../hosanna-api';
import { ViewPhase } from '../../lib/renderer-api';
import { prepareUITestEnv } from '../../lib/test-utils';
import { ButtonView } from './Button';
import { CheckBoxView } from './CheckBox';
import { VoiceTextButtonView } from './VoiceTextButton';

describe('control focus', () => {
  beforeAll(() => {
    prepareUITestEnv({ __hs_container: { measurementUtils: {} } });
  });

  it.each([
    { name: 'Button', create: () => new ButtonView() },
    { name: 'CheckBox', create: () => new CheckBoxView() },
    { name: 'VoiceTextButton', create: () => new VoiceTextButtonView() },
  ])('$name keeps pre-mount focus outside pending view state', ({ create }) => {
    const control = create();
    control.isFocused = true;
    control.onFocus();

    expect(control['pendingState']).not.toHaveProperty('isFocused');
    control.viewPhase = ViewPhase.Mounted;
    expect(control['activeViewStatus']).toBe(ViewStatus.Focused);
  });

  it('redraws the unstyled voice prompt on focus, blur and refocus', () => {
    const button = new VoiceTextButtonView();
    button.viewPhase = ViewPhase.Mounted;

    for (const focused of [true, false, true]) {
      button['isDirty'] = false;
      button.isFocused = focused;
      if (focused) button.onFocus();
      else button.onBlur();

      expect(button['isDirty']).toBe(true);
    }
  });
});
