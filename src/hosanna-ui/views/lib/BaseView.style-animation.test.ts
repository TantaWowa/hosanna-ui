/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({ AsyncCommand: { inject: vi.fn() } }));

import { BaseView } from './BaseView';
import { ViewBuilder } from './ViewBuilder';
import { ViewStruct, type ViewState } from './view-api';
import type { IStatefulStyle } from './AppConfig';
import { ButtonView } from '../controls/Button';
import { LabelView } from '../primitives/Label';
import { InstancePool } from '../../lib/InstancePool';
import { ViewManager } from '../../lib/ViewManager';
import { prepareUITestEnv } from '../../lib/test-utils';
import { ViewPhase } from '../../lib/renderer-api';
import { ViewStatus } from '../../hosanna-api';
import { colorsEqual } from '../../../hosanna-bridge-core/color';
import { AnimState } from '../../lib/animation';

function createRenderer(): any {
  const renderer: any = {
    id: '', div: true, opacity: 1, scale: [1, 1], translation: [0, 0],
    width: 100, height: 40, visible: true,
    mount: vi.fn(), unmount: vi.fn(),
    appendChild: vi.fn(), insertChild: vi.fn(), removeChild: vi.fn(),
    getParent: vi.fn().mockReturnValue(undefined), getChildCount: vi.fn().mockReturnValue(0),
    hasField: vi.fn().mockReturnValue(false), observeField: vi.fn(), unobserveField: vi.fn(),
    observeFieldScoped: vi.fn(), unobserveFieldScoped: vi.fn(),
  };
  renderer.update = vi.fn((fields: Record<string, unknown>) => Object.assign(renderer, fields));
  renderer.isSameNode = (other: unknown) => other === renderer;
  return renderer;
}

class FocusControl extends BaseView<ViewState> {
  override compositeView = false;
  override canReceiveFocus = true;

  get committedState(): Readonly<ViewState> {
    return this.state;
  }
}

class RetainedControlStruct extends ViewStruct<ViewState> {
  constructor(private control: BaseView<ViewState>, state: ViewState) {
    super(state);
    this.__viewClassName = control.constructor.name;
  }

  override createHosannaView(): BaseView<ViewState> {
    return this.control;
  }
}

class ControlOwner extends BaseView<ViewState> {
  child?: BaseView<ViewState>;
  childState: ViewState = {};

  protected override getViews(): ViewStruct<ViewState>[] | undefined {
    if (!this.child) return undefined;
    return [new RetainedControlStruct(this.child, { ...this.childState, customData: this.customData })];
  }
}

function focusStyle(): IStatefulStyle {
  return {
    normal: { opacity: 0.4, scale: [1, 1] },
    focused: { opacity: 1, scale: [1.1, 1.1] },
    animated: { properties: ['opacity', 'scale'], focusInMs: 32, focusOutMs: 32 },
  };
}

describe('BaseView shared animation presentation', () => {
  let viewManager: ViewManager;
  let nodePool: { get: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
  let timerService: { registerTickable: ReturnType<typeof vi.fn>; unregisterTickable: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    viewManager = new ViewManager();
    nodePool = { get: vi.fn(createRenderer), release: vi.fn() };
    timerService = { registerTickable: vi.fn(), unregisterTickable: vi.fn() };
    const instancePool = new InstancePool();
    prepareUITestEnv({
      __hs_container: {
        viewManager, nodePool, timerService,
        instancePool,
        appConfig: { get: () => undefined },
        focusManager: { setFocus: vi.fn(), focusedView: undefined },
        fontManager: { getFontWithKey: () => ({}) },
        measurementUtils: { getTextSize: () => ({ width: 100, height: 30 }) },
      },
    });
    GetGlobalAA().__hs_container.viewBuilder = new ViewBuilder();
    const createObject = globalThis.CreateObject;
    vi.spyOn(globalThis, 'CreateObject').mockImplementation(((...args: any[]) => {
      if (args[0] === 'roTimespan') {
        let elapsed = 0;
        return { Mark: vi.fn(() => { elapsed = 0; }), TotalMilliseconds: vi.fn(() => { elapsed += 16; return elapsed; }) };
      }
      return (createObject as (...values: any[]) => unknown)(...args);
    }) as typeof CreateObject);
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mount<T extends BaseView<ViewState>>(view: T, state: ViewState): T {
    view.renderer = createRenderer();
    view.applyInitialState(state);
    view.applyStateChanges();
    viewManager._tick();
    return view;
  }

  function mountControl(style = focusStyle()): FocusControl {
    return mount(new FocusControl(), { id: 'control', width: 100, height: 40, style });
  }

  function mountOwnedControl(child: BaseView<ViewState>, childState: ViewState): ControlOwner {
    const owner = new ControlOwner();
    owner.child = child;
    owner.childState = childState;
    return mount(owner, { id: 'owner', width: 500, height: 200 });
  }

  it('commits the focus destination immediately while rendering the old, intermediate and final values', () => {
    const control = mountControl();
    const renderer = control.renderer!;
    expect(renderer.opacity).toBe(0.4);
    control.onFocus();

    expect(control.committedState.opacity).toBe(1);
    expect(control.committedState.scale).toEqual([1.1, 1.1]);
    expect(renderer.opacity).toBe(0.4);
    expect(renderer.scale).toEqual([1, 1]);
    const transition = control.activeAnimation!;
    transition._tick(16);
    expect(renderer.opacity).toBeCloseTo(0.7);
    expect(renderer.scale).toEqual([1.05, 1.05]);
    transition._tick(16);
    expect(renderer.opacity).toBe(1);
    expect(renderer.scale).toEqual([1.1, 1.1]);
    expect(control.activeAnimation).toBeUndefined();
    expect(control.committedState.opacity).toBe(1);
  });

  it('preserves animated presentation across parent reconciliation and later unrelated state updates', () => {
    const control = new FocusControl();
    const owner = mountOwnedControl(control, { id: 'control', width: 100, height: 40, style: focusStyle() });
    const renderer = control.renderer!;
    control.onFocus();
    const transition = control.activeAnimation!;
    transition._tick(16);

    owner.setState({ customData: 'during' });
    owner.applyStateChanges();
    viewManager._tick();
    expect(control.committedState.customData).toBe('during');
    expect(control.committedState.opacity).toBe(1);
    expect(renderer.opacity).toBeCloseTo(0.7);
    expect(renderer.scale).toEqual([1.05, 1.05]);

    transition._tick(16);
    owner.setState({ customData: 'after' });
    owner.applyStateChanges();
    viewManager._tick();
    expect(control.committedState.customData).toBe('after');
    expect(renderer.opacity).toBe(1);
    expect(renderer.scale).toEqual([1.1, 1.1]);
  });

  it('animates the real Button label binding without changing the logical destination or snapping on rerender', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { labelOpacity: 0.4 }, focused: { labelOpacity: 1 },
        animated: { properties: ['labelOpacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    expect(label.renderer!.opacity).toBe(0.4);
    button.onFocus();
    viewManager._tick();

    expect(button.labelOpacity).toBe(1);
    expect(label.getField('opacity')).toBe(1);
    expect(label.renderer!.opacity).toBe(0.4);
    const transition = button.activeAnimation!;
    transition._tick(16);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);
    button.setState({ text: 'Changed during focus animation' });
    button.applyStateChanges();
    viewManager._tick();
    expect(label.renderer!.opacity).toBeCloseTo(0.7);
    transition._tick(16);
    expect(label.renderer!.opacity).toBe(1);
    expect(label.activeAnimation).toBeUndefined();
    expect(button.activeAnimation).toBeUndefined();
  });

  it('preserves imperative wrapper and label samples during reconciliation until completion commits their logical values', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50, opacity: 0.4, labelOpacity: 0.4,
    });
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    const animation = button.animateViews({ button: { opacity: 1, labelOpacity: 1 } }, 32);
    animation._tick(16);
    expect(button.getField('opacity')).toBe(0.4);
    expect(button.labelOpacity).toBe(0.4);
    expect(button.renderer!.opacity).toBeCloseTo(0.7);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);

    button.setState({ text: 'Reconcile while animating' });
    button.applyStateChanges();
    viewManager._tick();
    expect(button.activeAnimation).toBe(animation);
    expect(label.activeAnimation).toBe(animation);
    expect(button.getField('opacity')).toBe(0.4);
    expect(label.getField('opacity')).toBe(0.4);
    expect(button.renderer!.opacity).toBeCloseTo(0.7);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);

    animation._tick(16);
    button.applyStateChanges();
    viewManager._tick();
    expect(button.getField('opacity')).toBe(1);
    expect(button.labelOpacity).toBe(1);
    expect(label.getField('opacity')).toBe(1);
    expect(button.renderer!.opacity).toBe(1);
    expect(label.renderer!.opacity).toBe(1);
    expect(button.activeAnimation).toBeUndefined();
    expect(label.activeAnimation).toBeUndefined();
  });

  it('keeps a chained imperative animation alive while the previous completion propagates to its child', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50, labelOpacity: 0.4,
    });
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    const completed = vi.fn(() => {
      expect(button.activeAnimation).toBeUndefined();
      expect(label.activeAnimation).toBeUndefined();
      button.animateViews({ button: { labelOpacity: 0.2 } }, 32);
    });
    const first = button.animateViews({ button: { labelOpacity: 1 } }, 32, completed);
    first._tick(16);
    first._tick(16);
    const second = button.activeAnimation!;
    expect(second).not.toBe(first);
    expect(label.activeAnimation).toBe(second);
    expect(button.labelOpacity).toBe(1);

    second._tick(16);
    expect(label.renderer!.opacity).toBeCloseTo(0.6);
    button.applyStateChanges();
    viewManager._tick();
    expect(label.getField('opacity')).toBe(1);
    expect(label.renderer!.opacity).toBeCloseTo(0.6);
    expect(button.activeAnimation).toBe(second);
    expect(label.activeAnimation).toBe(second);
    first._tick(16);
    second._tick(16);
    button.applyStateChanges();
    viewManager._tick();
    expect(label.renderer!.opacity).toBeCloseTo(0.2);
    expect(button.labelOpacity).toBeCloseTo(0.2);
    expect(completed).toHaveBeenCalledTimes(1);
    expect(button.activeAnimation).toBeUndefined();
    expect(label.activeAnimation).toBeUndefined();
  });

  it.each(['configured', 'imperative'] as const)('preserves %s Label presentation during layout', (entryPoint) => {
    const label = mount(new LabelView(), {
      id: 'label', width: 100, height: 40, translation: [0, 0], text: 'Animated label',
      style: {
        normal: { translation: [0, 0] }, focused: { translation: [40, 20] },
        animated: { properties: ['translation'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    if (entryPoint === 'configured') label.onFocus();
    else label.animateViews({ label: { translation: [40, 20], width: 200, height: 80 } }, 32);
    const animation = label.activeAnimation!;
    animation._tick(16);
    label.layoutAt(0, 0, 500, 200);
    expect(label.renderer!.translation).toEqual([20, 10]);
    expect(label._rendereredTranslation).toEqual([20, 10]);
    expect(label.getField('translation')).toEqual(entryPoint === 'configured' ? [40, 20] : [0, 0]);
    expect(label.width).toBe(100);
    expect(label.height).toBe(40);
    expect(label.renderer!.width).toBe(entryPoint === 'configured' ? 100 : 150);
    expect(label.renderer!.height).toBe(entryPoint === 'configured' ? 40 : 60);
    animation._tick(16);
    expect(label.getField('translation')).toEqual([40, 20]);
    expect(label.width).toBe(entryPoint === 'configured' ? 100 : 200);
    expect(label.height).toBe(entryPoint === 'configured' ? 40 : 80);
    expect(label.renderer!.translation).toEqual([40, 20]);
    expect(label.activeAnimation).toBeUndefined();
  });

  it('animates six Button properties together through layout and child reconciliation', () => {
    const button = mount(new ButtonView(), {
      id: 'complex', width: 300, height: 80,
      style: {
        normal: { opacity: 0.4, scale: [1, 1], translation: [0, 0], labelOpacity: 0.4,
          backgroundUri: 'pkg:/fixture.png', backgroundColor: '#0000FF80', color: '#FFFFFFFF' },
        focused: { opacity: 1, scale: [1.1, 1.1], translation: [40, 0], labelOpacity: 1,
          backgroundColor: '#FF0000FF', color: '#000000FF' },
        animated: { properties: ['opacity', 'scale', 'translation', 'labelOpacity', 'backgroundColor', 'color'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const renderer = button.renderer!;
    const background = button.getSubView<BaseView<ViewState>>('backgroundImage')!;
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    button.onFocus();
    viewManager._tick();
    const transition = button.activeAnimation!;
    expect(renderer.translation).toEqual([0, 0]);
    expect(background.renderer!.blendColor).toBe('#0000FF80');
    expect(label.renderer!.color).toBe('#FFFFFFFF');
    transition._tick(16);
    expect(renderer.opacity).toBeCloseTo(0.7);
    expect(renderer.scale).toEqual([1.05, 1.05]);
    expect(renderer.translation).toEqual([20, 0]);
    expect(button._rendereredTranslation).toEqual([20, 0]);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);
    expect(colorsEqual(background.renderer!.blendColor, 0x800080c0)).toBe(true);
    expect(colorsEqual(label.renderer!.color, 0x808080ff)).toBe(true);
    button.setState({ text: 'during six-field transition' });
    button.applyStateChanges();
    viewManager._tick();
    button.layoutAt(40, 0, 500, 200);
    expect(renderer.translation).toEqual([20, 0]);
    expect(colorsEqual(background.renderer!.blendColor, 0x800080c0)).toBe(true);
    expect(colorsEqual(label.renderer!.color, 0x808080ff)).toBe(true);
    expect(button.activeAnimation).toBe(transition);
    transition._tick(16);
    button.setState({ text: 'after six-field transition' });
    button.applyStateChanges();
    viewManager._tick();
    expect(renderer.translation).toEqual([40, 0]);
    expect(colorsEqual(background.renderer!.blendColor, '#FF0000FF')).toBe(true);
    expect(colorsEqual(label.renderer!.color, '#000000FF')).toBe(true);
    expect(button.activeAnimation).toBeUndefined();
  });

  it('reverses color and translation from their current samples without a stale write', () => {
    const button = mount(new ButtonView(), {
      id: 'reverseColors', width: 300, height: 80,
      style: {
        normal: { translation: [0, 0], backgroundUri: 'pkg:/fixture.png', backgroundColor: '#0000FF80', color: '#FFFFFFFF' },
        focused: { translation: [40, 0], backgroundColor: '#FF0000FF', color: '#000000FF' },
        animated: { properties: ['translation', 'backgroundColor', 'color'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const background = button.getSubView<BaseView<ViewState>>('backgroundImage')!;
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    button.onFocus();
    viewManager._tick();
    const incoming = button.activeAnimation!;
    incoming._tick(16);
    button.onBlur();
    viewManager._tick();
    const outgoing = button.activeAnimation!;
    incoming._tick(16);
    expect(button.renderer!.translation).toEqual([20, 0]);
    outgoing._tick(16);
    expect(button.renderer!.translation).toEqual([10, 0]);
    expect(colorsEqual(background.renderer!.blendColor, 0x4000c0a0)).toBe(true);
    expect(colorsEqual(label.renderer!.color, 0xc0c0c0ff)).toBe(true);
    button.setState({ text: 'reconcile reverse' });
    button.applyStateChanges();
    viewManager._tick();
    outgoing._tick(16);
    expect(button.renderer!.translation).toEqual([0, 0]);
    expect(colorsEqual(background.renderer!.blendColor, '#0000FF80')).toBe(true);
    expect(colorsEqual(label.renderer!.color, '#FFFFFFFF')).toBe(true);
  });

  it('reverses from current presentation and prevents the cancelled transition writing its old endpoint', () => {
    const control = mountControl();
    control.onFocus();
    const incoming = control.activeAnimation!;
    incoming._tick(16);
    control.onBlur();
    const outgoing = control.activeAnimation!;

    expect(outgoing).not.toBe(incoming);
    expect(control.committedState.opacity).toBe(0.4);
    expect(control.renderer!.opacity).toBeCloseTo(0.7);
    incoming._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.7);
    outgoing._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.55);
    outgoing._tick(16);
    expect(control.renderer!.opacity).toBe(0.4);
    expect(control.committedState.opacity).toBe(0.4);
    expect(control.activeAnimation).toBeUndefined();
  });

  it('gives an imperative animation sole ownership when it replaces a focus transition', () => {
    const control = mountControl();
    control.onFocus();
    const transition = control.activeAnimation!;
    transition._tick(16);
    const imperative = control.animateViews({ control: { opacity: 0.2 } }, 32);
    expect(control.activeAnimation).toBe(imperative);
    expect(transition.state).toBe(AnimState.Stopped);
    transition._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.7);
    imperative._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.45);
    transition._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.45);
    imperative._tick(16);
    control.applyStateChanges();
    expect(control.renderer!.opacity).toBe(0.2);
    expect(control.committedState.opacity).toBe(0.2);
  });

  it('gives a focus transition sole ownership when it replaces an imperative animation', () => {
    const control = mountControl();
    const imperative = control.animateViews({ control: { opacity: 0.1 } }, 32);
    imperative._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.25);
    control.onFocus();
    const transition = control.activeAnimation!;
    expect(transition).not.toBe(imperative);
    expect(imperative.state).toBe(AnimState.Stopped);
    expect(control.committedState.opacity).toBe(1);
    imperative._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.25);
    transition._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.625);
    transition._tick(16);
    expect(control.renderer!.opacity).toBe(1);
    expect(control.committedState.opacity).toBe(1);
  });

  it('hands a Button label to an imperative animation while settling unclaimed wrapper fields', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { opacity: 0.4, scale: [1, 1], labelOpacity: 0.4 },
        focused: { opacity: 1, scale: [1.1, 1.1], labelOpacity: 1 },
        animated: { properties: ['opacity', 'scale', 'labelOpacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    button.onFocus();
    viewManager._tick();
    const transition = button.activeAnimation!;
    transition._tick(16);
    expect(button.renderer!.opacity).toBeCloseTo(0.7);
    expect(button.renderer!.scale).toEqual([1.05, 1.05]);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);

    const imperative = button.animateViews({ button: { labelOpacity: 0.2 } }, 32);
    expect(button.activeAnimation).toBe(imperative);
    expect(label.activeAnimation).toBe(imperative);
    expect(button.renderer!.opacity).toBe(1);
    expect(button.renderer!.scale).toEqual([1.1, 1.1]);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);
    transition._tick(16);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);

    imperative._tick(16);
    expect(label.renderer!.opacity).toBeCloseTo(0.45);
    imperative._tick(16);
    button.applyStateChanges();
    viewManager._tick();
    expect(button.renderer!.opacity).toBe(1);
    expect(button.renderer!.scale).toEqual([1.1, 1.1]);
    expect(label.renderer!.opacity).toBe(0.2);
    expect(button.labelOpacity).toBe(0.2);
  });

  it('uses configured focusSelected and selected endpoints as selection changes on a focused Button', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { opacity: 0.4 }, focused: { opacity: 1 },
        selected: { opacity: 0.6 }, focusSelected: { opacity: 0.9 },
        animated: { properties: ['opacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    button.isFocused = true;
    button.onFocus();
    const focus = button.activeAnimation!;
    focus._tick(16);
    focus._tick(16);
    expect(button.renderer!.opacity).toBe(1);

    button.setState({ isSelected: true });
    button.applyStateChanges();
    expect(button.getField('opacity')).toBe(0.9);
    expect(button.renderer!.opacity).toBe(1);
    const selectedFocus = button.activeAnimation!;
    selectedFocus._tick(16);
    expect(button.renderer!.opacity).toBeCloseTo(0.95);
    selectedFocus._tick(16);
    expect(button.renderer!.opacity).toBe(0.9);

    button.isFocused = false;
    button.onBlur();
    expect(button.getField('opacity')).toBe(0.6);
    const blur = button.activeAnimation!;
    blur._tick(16);
    expect(button.renderer!.opacity).toBeCloseTo(0.75);
    blur._tick(16);
    expect(button.renderer!.opacity).toBe(0.6);
  });

  it.each(['configured', 'imperative'] as const)('stops %s animation before releasing a renderer and ignores queued ticks after reuse', (entryPoint) => {
    const control = mountControl();
    if (entryPoint === 'configured') control.onFocus();
    else control.animateViews({ control: { opacity: 1, scale: [1.1, 1.1] } }, 32);
    const transition = control.activeAnimation!;
    const releasedRenderer = control.renderer!;
    transition._tick(16);
    control.onUnmount();
    expect(nodePool.release).toHaveBeenCalledWith(releasedRenderer);
    expect(control.activeAnimation).toBeUndefined();
    expect(transition.state).toBe(AnimState.Stopped);

    releasedRenderer.opacity = 0.25;
    releasedRenderer.scale = [0.9, 0.9];
    control.onWillReuse();
    control.renderer = releasedRenderer;
    transition._tick(16);
    expect(releasedRenderer.opacity).toBe(0.25);
    expect(releasedRenderer.scale).toEqual([0.9, 0.9]);
  });

  it.each(['configured', 'imperative'] as const)('cancels %s animation when a bound child renderer is replaced', (entryPoint) => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { opacity: 0.4, labelOpacity: 0.4 },
        focused: { opacity: 1, labelOpacity: 1 },
        animated: { properties: ['opacity', 'labelOpacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const completed = vi.fn();
    if (entryPoint === 'configured') button.onFocus();
    else button.animateViews({ button: { opacity: 1, labelOpacity: 1 } }, 32, completed);
    viewManager._tick();
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    const oldRenderer = label.renderer!;
    const animation = button.activeAnimation!;
    animation._tick(16);
    expect(oldRenderer.opacity).toBeCloseTo(0.7);

    const replacement = createRenderer();
    replacement.opacity = 0.25;
    label.renderer = replacement;
    expect(animation.state).toBe(AnimState.Stopped);
    expect(button.activeAnimation).toBeUndefined();
    expect(label.activeAnimation).toBeUndefined();
    expect(button.renderer!.opacity).toBeCloseTo(entryPoint === 'configured' ? 1 : 0.7);
    const wrapperSample = button.renderer!.opacity;
    animation._tick(16);
    expect(oldRenderer.opacity).toBeCloseTo(0.7);
    expect(replacement.opacity).toBe(0.25);
    expect(button.renderer!.opacity).toBe(wrapperSample);
    expect(button.labelOpacity).toBe(entryPoint === 'configured' ? 1 : 0.4);
    expect(completed).not.toHaveBeenCalled();
  });

  it('settles surviving configured fields when a Button background is replaced', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { opacity: 0.4, labelOpacity: 0.4, backgroundUri: 'pkg:/fixture.png', backgroundColor: '#000000FF' },
        focused: { opacity: 1, labelOpacity: 1, backgroundColor: '#FFFFFFFF' },
        animated: { properties: ['opacity', 'labelOpacity', 'backgroundColor'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    button.onFocus();
    viewManager._tick();
    const animation = button.activeAnimation!;
    animation._tick(16);
    expect(button.renderer!.opacity).toBeCloseTo(0.7);
    button.setState({ backgroundRectangleStyleKey: 'rect' });
    button.applyStateChanges();
    viewManager._tick();
    expect(button.opacity).toBe(1);
    expect(button.renderer!.opacity).toBe(1);
    expect(button.getSubView<BaseView<ViewState>>('sgLabel')!.renderer!.opacity).toBe(1);
    expect(animation.state).toBe(AnimState.Stopped);
    animation._tick(16);
    expect(button.renderer!.opacity).toBe(1);
  });

  it.each(['missing descriptor', 'zero duration'])('applies focus immediately with %s', (kind) => {
    const style = focusStyle();
    if (kind === 'missing descriptor') delete style.animated;
    else style.animated!.focusInMs = 0;
    const control = mountControl(style);
    control.onFocus();
    expect(control.renderer!.opacity).toBe(1);
    expect(control.renderer!.scale).toEqual([1.1, 1.1]);
    expect(control.activeAnimation).toBeUndefined();
    expect(timerService.registerTickable).not.toHaveBeenCalled();
  });

  it('applies an initial focused style without starting a transition', () => {
    const control = mount(new FocusControl(), {
      id: 'control', width: 100, height: 40, style: focusStyle(), viewStatus: ViewStatus.Focused,
    });
    expect(control.viewPhase).toBe(ViewPhase.Mounted);
    expect(control.committedState.opacity).toBe(1);
    expect(control.renderer!.opacity).toBe(1);
    expect(control.activeAnimation).toBeUndefined();
    expect(timerService.registerTickable).not.toHaveBeenCalled();
  });

  it('applies an initially selected Button style without animating its first appearance', () => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50, isSelected: true,
      style: {
        normal: { opacity: 0.4 }, selected: { opacity: 0.6 },
        focused: { opacity: 1 }, focusSelected: { opacity: 0.9 },
        animated: { properties: ['opacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    expect(button.getField('opacity')).toBe(0.6);
    expect(button.renderer!.opacity).toBe(0.6);
    expect(button.activeAnimation).toBeUndefined();
    expect(timerService.registerTickable).not.toHaveBeenCalled();
  });

  it.each(['configured', 'imperative'] as const)('lets an explicit property update cancel %s presentation and restores authoritative state', (entryPoint) => {
    const control = mountControl();
    const completed = vi.fn();
    if (entryPoint === 'configured') control.onFocus();
    else control.animateViews({ control: { opacity: 1, scale: [1.1, 1.1] } }, 32, completed);
    const transition = control.activeAnimation!;
    transition._tick(16);
    control.setState({ opacity: 0.2 });
    control.applyStateChanges();
    expect(control.activeAnimation).toBeUndefined();
    expect(control.renderer!.opacity).toBe(0.2);
    expect(control.renderer!.scale).toEqual(entryPoint === 'configured' ? [1.1, 1.1] : [1, 1]);
    transition._tick(16);
    expect(control.renderer!.opacity).toBe(0.2);
    expect(control.committedState.opacity).toBe(0.2);
    expect(completed).not.toHaveBeenCalled();
  });

  it('cancels a same-view provider cascade when its final semantic property is explicitly changed', () => {
    class AliasedControl extends FocusControl {
      override getAnimationPropsForStateProperty(property: string) {
        if (property === 'customData') return [{ view: this, field: 'opacity' }];
        return super.getAnimationPropsForStateProperty(property);
      }
    }
    const control = mount(new AliasedControl(), {
      id: 'control', width: 100, height: 40, opacity: 0.4, customData: 0.4,
    });
    const completed = vi.fn();
    const animation = control.animateViews({ control: { customData: 1 } }, 32, completed);
    animation._tick(16);
    expect(control.renderer!.opacity).toBeCloseTo(0.7);
    control.setState({ opacity: 0.2 });
    control.applyStateChanges();
    expect(control.activeAnimation).toBeUndefined();
    expect(animation.state).toBe(AnimState.Stopped);
    expect(control.committedState.customData).toBe(0.4);
    expect(control.renderer!.opacity).toBe(0.2);
    animation._tick(16);
    expect(control.renderer!.opacity).toBe(0.2);
    expect(completed).not.toHaveBeenCalled();
  });

  it.each(['configured', 'imperative'] as const)('restores the Button wrapper when an explicit label override cancels %s animation', (entryPoint) => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { opacity: 0.4, scale: [1, 1], labelOpacity: 0.4 },
        focused: { opacity: 1, scale: [1.1, 1.1], labelOpacity: 1 },
        animated: { properties: ['opacity', 'scale', 'labelOpacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    if (entryPoint === 'configured') button.onFocus();
    else button.animateViews({ button: { opacity: 1, scale: [1.1, 1.1], labelOpacity: 1 } }, 32);
    viewManager._tick();
    const transition = button.activeAnimation!;
    transition._tick(16);
    expect(button.renderer!.opacity).toBeCloseTo(0.7);
    expect(button.renderer!.scale).toEqual([1.05, 1.05]);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);

    button.setState({ labelOpacity: 0.2 });
    button.applyStateChanges();
    viewManager._tick();
    expect(button.activeAnimation).toBeUndefined();
    expect(label.activeAnimation).toBeUndefined();
    expect(button.renderer!.opacity).toBe(entryPoint === 'configured' ? 1 : 0.4);
    expect(button.renderer!.scale).toEqual(entryPoint === 'configured' ? [1.1, 1.1] : [1, 1]);
    expect(label.renderer!.opacity).toBe(0.2);
    transition._tick(16);
    expect(label.renderer!.opacity).toBe(0.2);
  });

  it('cancels the old presentation when a replacement style key supplies a different endpoint', () => {
    const control = mountControl();
    control.onFocus();
    const transition = control.activeAnimation!;
    transition._tick(16);
    const replacement: IStatefulStyle = {
      normal: { opacity: 0.3, scale: [1, 1] },
      focused: { opacity: 0.8, scale: [1.2, 1.2] },
    };
    control.appConfig = { get: () => replacement } as any;
    control.setState({ styleKey: 'replacement' });
    control.applyStateChanges();
    viewManager._tick();
    expect(control.activeAnimation).toBeUndefined();
    expect(control.committedState.opacity).toBe(0.8);
    expect(control.renderer!.opacity).toBe(0.8);
    expect(control.renderer!.scale).toEqual([1.2, 1.2]);
    transition._tick(16);
    expect(control.renderer!.opacity).toBe(0.8);
  });

  it.each([false, true])('applies nonanimated replacement Button styles and settles retained fields (sparse: %s)', (sparse) => {
    const button = mount(new ButtonView(), {
      id: 'button', width: 300, height: 50,
      style: {
        normal: { opacity: 0.4, scale: [1, 1], labelOpacity: 0.4 },
        focused: { opacity: 1, scale: [1.1, 1.1], labelOpacity: 1 },
        animated: { properties: ['opacity', 'scale', 'labelOpacity'], focusInMs: 32, focusOutMs: 32 },
      },
    });
    const label = button.getSubView<BaseView<ViewState>>('sgLabel')!;
    button.onFocus();
    viewManager._tick();
    const transition = button.activeAnimation!;
    transition._tick(16);
    expect(button.renderer!.opacity).toBeCloseTo(0.7);
    expect(button.renderer!.scale).toEqual([1.05, 1.05]);
    expect(label.renderer!.opacity).toBeCloseTo(0.7);

    const replacement: IStatefulStyle = {
      normal: { opacity: 0.3, labelOpacity: 0.3, ...(sparse ? {} : { scale: [1, 1] }) },
      focused: { opacity: 0.8, labelOpacity: 0.3, ...(sparse ? {} : { scale: [1.2, 1.2] }) },
    };
    const expectedScale = sparse ? [1.1, 1.1] : [1.2, 1.2];
    button.appConfig = { get: () => replacement } as any;
    button.setState({ styleKey: 'replacement' });
    button.applyStateChanges();
    viewManager._tick();
    expect(button.activeAnimation).toBeUndefined();
    expect(label.activeAnimation).toBeUndefined();
    expect(button.getField('opacity')).toBe(0.8);
    expect(button.getField('scale')).toEqual(expectedScale);
    expect(button.renderer!.opacity).toBe(0.8);
    expect(button.renderer!.scale).toEqual(expectedScale);
    expect(label.renderer!.opacity).toBe(0.3);
    transition._tick(16);
    expect(button.renderer!.opacity).toBe(0.8);
    expect(button.renderer!.scale).toEqual(expectedScale);
    expect(label.renderer!.opacity).toBe(0.3);
  });

  it.each([false, true])('preserves imperative samples during parent reconciliation and respects parent ownership after completion (commit parent: %s)', (commitParent) => {
    const control = new FocusControl();
    const owner = mountOwnedControl(control, { id: 'control', width: 100, height: 40, opacity: 0.4 });
    const animation = owner.animateViews({ control: { opacity: 1 } }, 32, () => {
      if (commitParent) owner.childState.opacity = 1;
    });
    animation._tick(16);
    owner.setState({ customData: 'during animation' });
    owner.applyStateChanges();
    viewManager._tick();
    expect(control.committedState.opacity).toBe(0.4);
    expect(control.renderer!.opacity).toBeCloseTo(0.7);
    expect(control.activeAnimation).toBe(animation);

    animation._tick(16);
    viewManager._tick();
    expect(control.committedState.opacity).toBe(1);
    owner.setState({ customData: 'after animation' });
    owner.applyStateChanges();
    viewManager._tick();
    expect(control.committedState.opacity).toBe(commitParent ? 1 : 0.4);
    expect(control.renderer!.opacity).toBe(commitParent ? 1 : 0.4);
  });
});
