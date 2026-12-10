/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, expect, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { prepareUITestEnv } from '../../lib/test-utils';
vi.mock('./TextInput-generated-struct', () => ({ TextInputViewStruct: {}, TextInput: {} }));
import { ViewManager } from '../../lib/ViewManager';
import { TextInputView } from './TextInput';

describe('TextInputView animation bindings', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: {
          get: (_key: string, clazz: any) => new clazz(),
        },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'textToSpeechManager') {
            return {
              flush: vi.fn(),
            };
          }
          return undefined;
        }),
      },
    });
    // JSDOM confirm mock per repo rules
    (global as any).confirm = vi.fn().mockReturnValue(true);
  });

  it('maps backgroundColor to background subview color', () => {
    const view = new TextInputView();
    const bindings = view.getAnimationPropsForStateProperty('backgroundColor');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('maps focusIndicatorColor to focusIndicator subview color', () => {
    const view = new TextInputView();
    const bindings = view.getAnimationPropsForStateProperty('focusIndicatorColor');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('maps iconColor to secureIcon subview color', () => {
    const view = new TextInputView();
    const bindings = view.getAnimationPropsForStateProperty('iconColor');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('maps color to label subview color', () => {
    const view = new TextInputView();
    const bindings = view.getAnimationPropsForStateProperty('color');
    expect(bindings).toBeDefined();
    expect(bindings![0].field).toBe('color');
  });

  it('updates text when dialogEvent.text is not empty', () => {
    const view = new TextInputView();
    const originalText = 'original text';
    view.text = originalText;

    const mockShowKeyboardDialog = vi.fn();
    view.keyboardDialogUtil = { showKeyboardDialog: mockShowKeyboardDialog } as any;

    const mockHsInputEvent = {
      key: 'ok' as any,
      keyState: 'press' as any,
      isKeyPress: true,
      timestamp: Date.now(),
      direction: 'none' as any,
      view: view,
      type: 'key',
      preventDefault: false
    };

    view.onInputEvent(mockHsInputEvent);

    expect(mockShowKeyboardDialog).toHaveBeenCalled();

    const callback = mockShowKeyboardDialog.mock.calls[0][3];

    const newText = 'new text';
    callback({
      text: newText,
      result: 'Continue' as any
    });

    expect(view.text).toBe(newText);
  });

  it('mirrors dialog text while the TV keyboard is open and stops observing when it closes', () => {
    const view = new TextInputView();
    let textObserver: ((event: { getData: () => string }) => void) | undefined;
    const dialog = {
      observeFieldScoped: vi.fn((_field: string, observer: typeof textObserver) => {
        textObserver = observer;
      }),
      unobserveFieldScoped: vi.fn(),
    };
    const mockShowKeyboardDialog = vi.fn().mockReturnValue(dialog);
    view.keyboardDialogUtil = { showKeyboardDialog: mockShowKeyboardDialog } as any;

    view.onInputEvent({
      key: 'ok' as any,
      keyState: 'press' as any,
      isKeyPress: true,
      timestamp: Date.now(),
      direction: 'none' as any,
      view,
      type: 'key',
      preventDefault: false,
    });

    expect(dialog.observeFieldScoped).toHaveBeenCalledWith('text', expect.any(Function));
    textObserver?.({ getData: () => 'a' });
    expect(view.text).toBe('a');

    const closeCallback = mockShowKeyboardDialog.mock.calls[0][3];
    closeCallback({ dialog, text: 'a', result: 'Cancel' as any });
    expect(dialog.unobserveFieldScoped).toHaveBeenCalledWith('text');
  });

  it('keeps original text when dialogEvent.text is empty string', () => {
    const view = new TextInputView();
    const originalText = 'original text';
    view.text = originalText;

    const mockShowKeyboardDialog = vi.fn();
    view.keyboardDialogUtil = { showKeyboardDialog: mockShowKeyboardDialog } as any;

    // Create a mock key event
    const mockHsInputEvent = {
      key: 'ok' as any,
      keyState: 'press' as any,
      isKeyPress: true,
      timestamp: Date.now(),
      direction: 'none' as any,
      view: view,
      type: 'key',
      preventDefault: false
    };

    // Call onInputEvent to trigger the dialog
    view.onInputEvent(mockHsInputEvent);

    // Verify the dialog was called
    expect(mockShowKeyboardDialog).toHaveBeenCalled();

    // Get the callback function passed to showKeyboardDialog
    const callback = mockShowKeyboardDialog.mock.calls[0][3];

    // Test with empty string
    callback({
      text: '',
      result: 'Continue' as any
    });

    expect(view.text).toBe(originalText);
  });

  it('stops live keyboard text observation before dismissing on unmount', () => {
    const view = new TextInputView();
    const dialog = {
      observeFieldScoped: vi.fn(),
      unobserveFieldScoped: vi.fn(),
    };
    const dismissKeyboardDialog = vi.fn();
    view.keyboardDialogUtil = {
      dismissKeyboardDialog,
      showKeyboardDialog: vi.fn().mockReturnValue(dialog),
    } as any;

    view.onInputEvent({
      key: 'ok' as any,
      keyState: 'press' as any,
      isKeyPress: true,
      timestamp: Date.now(),
      direction: 'none' as any,
      view,
      type: 'key',
      preventDefault: false
    });
    view.onUnmount();

    expect(dialog.unobserveFieldScoped).toHaveBeenCalledWith('text');
    expect(dismissKeyboardDialog).toHaveBeenCalledTimes(1);
    expect(dialog.unobserveFieldScoped.mock.invocationCallOrder[0])
      .toBeLessThan(dismissKeyboardDialog.mock.invocationCallOrder[0]);
  });

  it('defaults to auto render mode and opens the keyboard dialog on OK', () => {
    const view = new TextInputView();
    const mockShowKeyboardDialog = vi.fn();
    view.keyboardDialogUtil = { showKeyboardDialog: mockShowKeyboardDialog } as any;

    view.onInputEvent({
      key: 'ok' as any,
      keyState: 'press' as any,
      isKeyPress: true,
      timestamp: Date.now(),
      direction: 'none' as any,
      view,
      type: 'key',
      preventDefault: false
    });

    // default is 'auto', which resolves to the keyboard dialog on lean-back
    expect(view.renderMode).toBe('auto');
    expect(mockShowKeyboardDialog).toHaveBeenCalled();
  });

  it('renders native text entry for web render mode and does not open the keyboard dialog', () => {
    const view = new TextInputView();
    const mockShowKeyboardDialog = vi.fn();
    view.keyboardDialogUtil = { showKeyboardDialog: mockShowKeyboardDialog } as any;
    view.renderMode = 'web';
    view.text = 'hello';
    view.placeholderText = 'Message';
    view.color = '#272728';
    view.backgroundColor = '#ffffff';
    view.backgroundUri = 'pkg:/assets/images/pixel_transparent.png';

    const views = view['getViews']();
    const nativeInput = views.find((child: any) => child.__viewClassName === 'TextEditBoxView') as any;
    view.onInputEvent({
      key: 'ok' as any,
      keyState: 'press' as any,
      isKeyPress: true,
      timestamp: Date.now(),
      direction: 'none' as any,
      view,
      type: 'key',
      preventDefault: false
    });

    expect(nativeInput).toBeDefined();
    expect(nativeInput.state).toMatchObject({
      hintTextColor: '#272728',
      backgroundColor: '#ffffff',
      backgroundUri: 'pkg:/assets/images/pixel_transparent.png',
    });
    expect(mockShowKeyboardDialog).not.toHaveBeenCalled();
  });

  it('dismisses its owned keyboard dialog before unmounting', () => {
    const view = new TextInputView();
    const dismissKeyboardDialog = vi.fn();
    view.keyboardDialogUtil = { dismissKeyboardDialog } as any;

    view.onUnmount();

    expect(dismissKeyboardDialog).toHaveBeenCalledTimes(1);
  });
});
