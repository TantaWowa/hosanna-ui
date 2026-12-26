/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { FocusManager } from './FocusManager';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { NextViewFocus, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { NodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import { HsInputEvent, HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { SystemNotificationType, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { HGroupView } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';

function makeKeyInputEvent(key: Key, keyState: KeyState, timestamp = 1): HsInputEvent {
  return {
    type: HsInputEventType.Key,
    key,
    rawKey: key,
    keyState,
    direction: key === Key.Up ? Direction.Up :
      key === Key.Down ? Direction.Down :
        key === Key.Left ? Direction.Left :
          key === Key.Right ? Direction.Right : Direction.None,
    isKeyPress: keyState === KeyState.Press || keyState === KeyState.LongPress,
    isKeyRelease: keyState === KeyState.Release || keyState === KeyState.LongPressEnd,
    timestamp,
    preventDefault: false,
    sourceAdapter: 'test',
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    view: undefined as never,
  };
}

describe('FocusManager', () => {
  let fm!: FocusManager;
  let root!: BaseView<ViewState>;
  let a!: BaseView<ViewState>;
  let b!: BaseView<ViewState>;
  let notificationCenter!: { dispatch: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn>; unsubscribe: ReturnType<typeof vi.fn> };

  beforeAll(() => {
    notificationCenter = { dispatch: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() };
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        systemService: { now: () => Date.now() },
        textToSpeechManager: { sayAudioItem: vi.fn() },
        remoteDebugClient: { sendExternalDebugResponse: vi.fn() },
        notificationCenter,
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
        rowCallbacksProvider: { getCallbacksForRow: vi.fn().mockReturnValue(undefined) },
        hosannaDevice: {
          screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
          getScreenInfo: vi.fn(() => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } })),
        },
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn(),
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn(),
        },
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({})),
        },
      },
      __hs_ioc: { resolve: vi.fn().mockReturnValue(undefined) },
    });
    global.document.createElement = vi.fn().mockImplementation((tag: string) => ({
      tagName: tag,
      id: '',
      style: {},
      children: [] as any[],
      appendChild: vi.fn(),
      insertBefore: vi.fn(),
      remove: vi.fn(),
      setAttribute: vi.fn(),
      querySelector: vi.fn().mockReturnValue(undefined),
      parentElement: { removeChild: vi.fn() },
      getBoundingClientRect: vi.fn().mockReturnValue({ left: 0, top: 0, width: 0, height: 0 }),
    }) as any);
  });

  beforeEach(() => {
    notificationCenter.dispatch.mockClear();
    fm = new FocusManager();
    root = new BaseView<ViewState>(); root.id = 'root';
    a = new BaseView<ViewState>(); a.id = 'a';
    b = new BaseView<ViewState>(); b.id = 'b';
    const vm = new ViewManager();
    for (const v of [root, a, b]) {
      (v as any).viewManager = vm;
      (v as any).nodePool = new NodePool();
      (v as any).focusManager = fm as any;
      (v as any).renderer = (v as any).createRenderer();
      (v as any).viewOwner = root;
      v.canReceiveFocus = true;
      v.visible = true;
    }
    root.addChild(a);
    root.addChild(b);
  });

  function createView(id: string, viewOwner?: BaseView<ViewState>): BaseView<ViewState> {
    const view = new BaseView<ViewState>();
    view.id = id;
    (view as any).viewManager = (root as any).viewManager;
    (view as any).nodePool = new NodePool();
    (view as any).focusManager = fm;
    (view as any).renderer = (view as any).createRenderer();
    (view as any).viewOwner = viewOwner;
    view.canReceiveFocus = true;
    view.visible = true;
    return view;
  }

  it.each([
    { key: Key.Left, startIndex: 1, boundaryIndex: 0 },
    { key: Key.Right, startIndex: 0, boundaryIndex: 1 },
  ])('keeps a descendant HGroup button focused when held $key reaches a contained CollectionView boundary', ({
    key,
    startIndex,
    boundaryIndex,
  }) => {
    const collectionView = new CollectionViewView();
    collectionView.id = 'collection';
    (collectionView as any).viewManager = (root as any).viewManager;
    (collectionView as any).nodePool = new NodePool();
    (collectionView as any).focusManager = fm;
    collectionView.canReceiveFocus = true;
    collectionView.visible = true;
    const buttonLine = new HGroupView();
    buttonLine.id = 'button-line';
    (buttonLine as any).viewManager = (root as any).viewManager;
    (buttonLine as any).nodePool = new NodePool();
    (buttonLine as any).focusManager = fm;
    buttonLine.canReceiveFocus = true;
    buttonLine.visible = true;
    const buttons = [
      createView('primary-button', collectionView),
      createView('secondary-button', collectionView),
    ];

    buttonLine.viewOwner = collectionView;
    for (const button of buttons) {
      button.parent = buttonLine;
      button.viewOwner = collectionView;
      buttonLine.children.push(button);
      buttonLine.childrenById[button.id] = button;
      button.compositeView = false;
      button.findNextFocusable = vi.fn().mockReturnValue(NextViewFocus.None);
      vi.spyOn(button, 'isDescendantOf').mockImplementation(view => view === collectionView);
    }
    (buttonLine as any).state.nextFocusMap = { default: NextViewFocus.None };
    const findNextInButtonLine = HGroupView.prototype.findNextFocusable.bind(buttonLine);
    vi.spyOn(buttonLine, 'findNextFocusable').mockImplementation(event => {
      const target = findNextInButtonLine(event);
      // A CustomViewRow's embedded owner delegates an unresolved local edge to CollectionView.
      return target === undefined || target === NextViewFocus.None
        ? collectionView.findNextFocusable(event)
        : target;
    });

    const row = {
      focusedIndex: 0,
      layout: {
        getTargetItemIndexInHorizontalDirection: vi.fn().mockReturnValue(0),
      },
    };
    (collectionView as any).rows = [row];
    (collectionView as any).focusedIndices = [0, 0];
    (collectionView as any).blockInputEvents = false;
    (collectionView as any).focusedSupplementary = undefined;
    (collectionView as any).collectionViewDSLManager = {
      onInputEvent: vi.fn().mockReturnValue(false),
    };
    (collectionView as any).collectionViewFocusManager = {
      beginLongPressFocusTransition: vi.fn(),
      completeLongPressFocusTransition: vi.fn(),
      endLongPressFocusTransition: vi.fn(),
    };
    (collectionView as any).interactions.reset();
    collectionView.viewPhase = ViewPhase.Mounted;
    buttonLine.viewPhase = ViewPhase.Mounted;
    buttons.forEach(button => button.viewPhase = ViewPhase.Mounted);

    fm.setFocus(buttons[startIndex]);
    fm.handleInputEvent(makeKeyInputEvent(key, KeyState.Press, 100));

    expect(fm.focusedView === buttons[boundaryIndex]).toBe(true);
    expect((buttons[boundaryIndex] as any).activeViewStatus).toBe(ViewStatus.Focused);

    fm.handleInputEvent(makeKeyInputEvent(key, KeyState.LongPressUpdate, 300));

    expect(fm.focusedView === buttons[boundaryIndex]).toBe(true);
    expect(buttons[boundaryIndex].isFocused).toBe(true);
    expect((buttons[boundaryIndex] as any).activeViewStatus).toBe(ViewStatus.Focused);
  });

  it('setFocus switches focus and calls onFocus/onBlur appropriately', () => {
    const onFocusA = vi.spyOn(a as any, 'onFocus');
    const onBlurA = vi.spyOn(a as any, 'onBlur');
    const onFocusB = vi.spyOn(b as any, 'onFocus');

    fm.setFocus(a);
    expect(fm.focusedView).toBe(a);
    expect(onFocusA).toHaveBeenCalled();
    expect(a.isFocused).toBe(true);

    fm.setFocus(b);
    expect(fm.focusedView).toBe(b);
    expect(onBlurA).toHaveBeenCalled();
    expect(onFocusB).toHaveBeenCalled();
  });

  it('handles normalized directional input events by navigating focus', () => {
    fm.setFocus(a);
    (a as any).findNextFocusable = vi.fn().mockReturnValue(b);
    const navSpy = vi.spyOn(fm, 'focusOnNextControlInDirection');

    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.Press));

    expect(navSpy).toHaveBeenCalledWith(Direction.Right);
    expect(fm.focusedView).toBe(b);
  });

  it('does not navigate focus on lifecycle start events until the legacy press arrives', () => {
    fm.setFocus(a);
    (a as any).findNextFocusable = vi.fn().mockReturnValue(b);
    const aInput = vi.fn();
    (a as any).onInputEvent = aInput;
    const navSpy = vi.spyOn(fm, 'focusOnNextControlInDirection');

    const startEvent = makeKeyInputEvent(Key.Right, KeyState.None);
    startEvent.phase = 'start';
    fm.handleInputEvent(startEvent);

    expect(navSpy).not.toHaveBeenCalled();
    expect(aInput).toHaveBeenCalledWith(expect.objectContaining({
      key: Key.Right,
      keyState: KeyState.None,
      phase: 'start',
    }));
    expect(fm.focusedView).toBe(a);

    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.Press));

    expect(navSpy).toHaveBeenCalledWith(Direction.Right);
    expect(fm.focusedView).toBe(b);
  });

  it('repeats directional navigation on long-press updates no faster than the configured interval', () => {
    fm.setFocus(a);
    fm.setNavigationRepeatInterval(200);
    const navSpy = vi.spyOn(fm, 'focusOnNextControlInDirection').mockReturnValue(true as any);

    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPress, 100));
    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPressUpdate, 250));
    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPressUpdate, 299));
    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPressUpdate, 300));

    expect(navSpy).toHaveBeenCalledTimes(2);
    expect(navSpy).toHaveBeenNthCalledWith(1, Direction.Right);
    expect(navSpy).toHaveBeenNthCalledWith(2, Direction.Right);
  });

  it('uses the configured repeat interval for directional long-press updates', () => {
    fm.setFocus(a);
    fm.setNavigationRepeatInterval(50);
    const navSpy = vi.spyOn(fm, 'focusOnNextControlInDirection').mockReturnValue(true as any);

    fm.handleInputEvent(makeKeyInputEvent(Key.Down, KeyState.LongPress, 100));
    fm.handleInputEvent(makeKeyInputEvent(Key.Down, KeyState.LongPressUpdate, 149));
    fm.handleInputEvent(makeKeyInputEvent(Key.Down, KeyState.LongPressUpdate, 150));

    expect(navSpy).toHaveBeenCalledTimes(2);
    expect(navSpy).toHaveBeenNthCalledWith(1, Direction.Down);
    expect(navSpy).toHaveBeenNthCalledWith(2, Direction.Down);
  });

  it('marks only globally paced directional updates as focus resolution work', () => {
    fm.setFocus(a);
    fm.setNavigationRepeatInterval(200);
    const resolutionMarkers: Array<boolean | undefined> = [];
    (a as any).onInputEvent = vi.fn((event: HsInputEvent) => {
      resolutionMarkers.push(event.isNavigationFocusResolution);
    });

    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPress, 100));
    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPressUpdate, 250));
    fm.handleInputEvent(makeKeyInputEvent(Key.Right, KeyState.LongPressUpdate, 300));

    expect(resolutionMarkers).toEqual([true, false, true]);
  });

  it('does not apply navigation repeat throttling to non-directional long-press updates', () => {
    fm.setFocus(a);
    const aInput = vi.fn();
    (a as any).onInputEvent = aInput;

    fm.handleInputEvent(makeKeyInputEvent(Key.Ok, KeyState.LongPressUpdate, 100));

    expect(aInput).toHaveBeenCalled();
  });

  it('bubbles normalized non-directional input events up the focus chain', () => {
    fm.setFocus(a);
    const aInput = vi.fn();
    const rootInput = vi.fn();
    (a as any).onInputEvent = aInput;
    (root as any).onInputEvent = rootInput;

    fm.handleInputEvent(makeKeyInputEvent(Key.Back, KeyState.Press));

    expect(aInput).toHaveBeenCalled();
    expect(rootInput).toHaveBeenCalled();
  });

  it('stops bubbling when a view prevents default', () => {
    fm.setFocus(a);
    (a as any).onInputEvent = vi.fn().mockImplementation((event: HsInputEvent) => {
      event.preventDefault = true;
    });
    (root as any).onInputEvent = vi.fn();

    fm.handleInputEvent(makeKeyInputEvent(Key.Back, KeyState.Press));

    expect((a as any).onInputEvent).toHaveBeenCalled();
    expect((root as any).onInputEvent).not.toHaveBeenCalled();
  });

  it('mirrors cancellation and preventDefault mutations back to the dispatched event', () => {
    fm.setFocus(a);
    (a as any).onInputEvent = vi.fn().mockImplementation((event: HsInputEvent) => {
      event.isInputCancelled = true;
      event.preventDefault = true;
    });
    const inputEvent = makeKeyInputEvent(Key.Ok, KeyState.LongPressUpdate);
    inputEvent.longPress = {
      id: 'ok:1',
      thresholdMs: 500,
      elapsedMs: 650,
      progress: 1,
      completed: false,
    };

    fm.handleInputEvent(inputEvent);

    expect(inputEvent.isInputCancelled).toBe(true);
    expect(inputEvent.preventDefault).toBe(true);
    expect(inputEvent.longPress).toEqual(expect.objectContaining({ id: 'ok:1', elapsedMs: 650 }));
  });

  it('reuses its normalized input event object across dispatches', () => {
    fm.setFocus(a);
    const firstEvent = makeKeyInputEvent(Key.Back, KeyState.Press);

    fm.handleInputEvent(firstEvent);
    const reusedEvent = fm.inputEvent;
    fm.handleInputEvent(makeKeyInputEvent(Key.Ok, KeyState.Press));

    expect(fm.inputEvent).toBe(reusedEvent);
    expect(fm.inputEvent).not.toBe(firstEvent);
    expect(fm.inputEvent.key).toBe(Key.Ok);
  });

  it('reuses the key notification wrapper for input notifications', () => {
    fm.setFocus(a);

    fm.handleInputEvent(makeKeyInputEvent(Key.Back, KeyState.Press));
    fm.handleInputEvent(makeKeyInputEvent(Key.Ok, KeyState.Press));

    expect(notificationCenter.dispatch).toHaveBeenCalledTimes(2);
    expect(notificationCenter.dispatch.mock.calls[0][0]).toBe(notificationCenter.dispatch.mock.calls[1][0]);
    expect(notificationCenter.dispatch.mock.calls[0][0]).toEqual(expect.objectContaining({
      name: SystemNotificationType.KeyEvent,
      data: fm.inputEvent,
    }));
  });

  it('focus locking prevents focusing outside locked subtree', () => {
    fm.setFocus(a);
    fm._setFocusLocked(a);
    const res = fm.setFocus(b);
    expect(res.success).toBe(false);
    expect(fm.focusedView).toBe(a);
    fm._setFocusUnlocked();
    expect(fm.setFocus(b).success).toBe(true);
  });

  it('keeps the common parent in the focus chain when moving between siblings', () => {
    fm.setFocus(a);
    const aBlur = vi.spyOn(a, 'onBlur');
    const rootBlur = vi.spyOn(root, 'onBlur');
    const bFocus = vi.spyOn(b, 'onFocus');

    fm.setFocus(b);

    expect(aBlur).toHaveBeenCalledTimes(1);
    expect(rootBlur).not.toHaveBeenCalled();
    expect(bFocus).toHaveBeenCalledTimes(1);
    expect((root as any)._isInFocusChain).toBe(true);
  });

  it('reports sibling movement without blurring or refocusing the common parent', () => {
    const parent = createView('parent', root);
    const first = createView('first', root);
    const second = createView('second', root);
    root.addChild(parent);
    parent.addChild(first);
    parent.addChild(second);
    fm.setFocus(first);

    const calls: string[] = [];
    const childChanges: Array<{
      viewId: string;
      focusTargetId: string;
      isOwner: boolean;
    }> = [];
    const firstBlur = vi.spyOn(first, 'onBlur').mockImplementation(() => {
      calls.push('first:blur');
    });
    const parentBlur = vi.spyOn(parent, 'onBlur').mockImplementation(() => {
      calls.push('parent:blur');
    });
    const parentFocus = vi.spyOn(parent, 'onFocus').mockImplementation(() => {
      calls.push('parent:focus');
    });
    const secondFocus = vi.spyOn(second, 'onFocus').mockImplementation(() => {
      calls.push('second:focus');
    });
    const parentChildChange = vi.spyOn(parent, 'notifyOnFocusedChildChange');
    (parent as any).eventHandlers['onFocusedChildChange'] = (event: any) => {
      calls.push(`parent:child:${event.focusTarget.id}`);
      childChanges.push({
        viewId: event.view.id,
        focusTargetId: event.focusTarget.id,
        isOwner: event.isOwner,
      });
    };

    fm.setFocus(second);

    expect(calls).toEqual([
      'first:blur',
      'second:focus',
      'parent:child:second',
    ]);
    expect(firstBlur).toHaveBeenCalledTimes(1);
    expect(secondFocus).toHaveBeenCalledTimes(1);
    expect(parentBlur).not.toHaveBeenCalled();
    expect(parentFocus).not.toHaveBeenCalled();
    expect(parentChildChange).toHaveBeenCalledTimes(1);
    expect(childChanges).toEqual([{
      viewId: 'second',
      focusTargetId: 'second',
      isOwner: false,
    }]);
    expect((parent as any)._isInFocusChain).toBe(true);
  });

  it('blurs only the exited branch when moving across branches', () => {
    const left = createView('left', root);
    const right = createView('right', root);
    const leftLeaf = createView('left-leaf', root);
    const rightLeaf = createView('right-leaf', root);
    root.addChild(left);
    root.addChild(right);
    left.addChild(leftLeaf);
    right.addChild(rightLeaf);
    fm.setFocus(leftLeaf);

    const leftLeafBlur = vi.spyOn(leftLeaf, 'onBlur');
    const leftBlur = vi.spyOn(left, 'onBlur');
    const rootBlur = vi.spyOn(root, 'onBlur');
    const rightBlur = vi.spyOn(right, 'onBlur');

    fm.setFocus(rightLeaf);

    expect(leftLeafBlur).toHaveBeenCalledTimes(1);
    expect(leftBlur).toHaveBeenCalledTimes(1);
    expect(rootBlur).not.toHaveBeenCalled();
    expect(rightBlur).not.toHaveBeenCalled();
  });

  it('preserves ancestor and descendant focus transition behavior', () => {
    const branch = createView('branch', root);
    const leaf = createView('leaf', root);
    root.addChild(branch);
    branch.addChild(leaf);
    fm.setFocus(branch);

    const branchBlur = vi.spyOn(branch, 'onBlur');
    const branchFocus = vi.spyOn(branch, 'onFocus');
    fm.setFocus(leaf);

    expect(branchBlur).not.toHaveBeenCalled();
    expect((branch as any)._isInFocusChain).toBe(true);

    branchBlur.mockClear();
    branchFocus.mockClear();
    const leafBlur = vi.spyOn(leaf, 'onBlur');
    fm.setFocus(branch);

    expect(leafBlur).toHaveBeenCalledTimes(1);
    expect(branchBlur).toHaveBeenCalledTimes(1);
    expect(branchFocus).toHaveBeenCalledTimes(1);
  });

  it('blurs the complete old hierarchy when moving between disjoint roots', () => {
    const oldLeaf = createView('old-leaf', root);
    root.addChild(oldLeaf);
    const otherRoot = createView('other-root');
    const newLeaf = createView('new-leaf', otherRoot);
    (otherRoot as any).viewOwner = otherRoot;
    otherRoot.addChild(newLeaf);
    fm.setFocus(oldLeaf);

    const oldLeafBlur = vi.spyOn(oldLeaf, 'onBlur');
    const rootBlur = vi.spyOn(root, 'onBlur');
    fm.setFocus(newLeaf);

    expect(oldLeafBlur).toHaveBeenCalledTimes(1);
    expect(rootBlur).toHaveBeenCalledTimes(1);
    expect(fm.focusedView).toBe(newLeaf);
  });

  it('treats a direct view owner as part of the focus hierarchy', () => {
    const owner = createView('owner');
    (owner as any).viewOwner = owner;
    const ownedView = createView('owned-view');
    owner.insertSubView(ownedView);
    fm.setFocus(owner);
    const ownerBlur = vi.spyOn(owner, 'onBlur');

    fm.setFocus(ownedView);

    expect(ownerBlur).not.toHaveBeenCalled();
    expect((owner as any)._isInFocusChain).toBe(true);
  });

  it('falls back to the view owner when direct parents differ', () => {
    const owner = createView('owner');
    (owner as any).viewOwner = owner;
    const oldFocus = createView('old-focus', owner);
    const ownedView = createView('owned-view');
    owner.addChild(oldFocus);
    owner.insertSubView(ownedView);
    fm.setFocus(oldFocus);
    const ownerBlur = vi.spyOn(owner, 'onBlur');

    fm.setFocus(ownedView);

    expect(ownerBlur).not.toHaveBeenCalled();
    expect((owner as any)._isInFocusChain).toBe(true);
  });

  it('uses both id and _hid when matching an ancestor', () => {
    const oldBranch = createView('duplicate', root);
    const targetBranch = createView('target-branch', root);
    const oldFocus = createView('old-focus', root);
    const actualAncestor = createView('duplicate', root);
    const target = createView('target', root);
    root.addChild(oldBranch);
    root.addChild(targetBranch);
    oldBranch.addChild(oldFocus);
    targetBranch.addChild(actualAncestor);
    actualAncestor.addChild(target);
    expect(oldBranch._hid).not.toBe(actualAncestor._hid);
    fm.setFocus(oldFocus);
    const oldBranchBlur = vi.spyOn(oldBranch, 'onBlur');

    fm.setFocus(target);

    expect(oldBranchBlur).toHaveBeenCalledTimes(1);
  });

  it('preserves blur, focus, parent, and owner notification order', () => {
    const left = createView('left', root);
    const right = createView('right', root);
    const oldFocus = createView('old-focus', root);
    const newFocus = createView('new-focus', root);
    root.addChild(left);
    root.addChild(right);
    left.addChild(oldFocus);
    right.addChild(newFocus);
    fm.setFocus(oldFocus);

    const calls: string[] = [];
    vi.spyOn(oldFocus, 'onBlur').mockImplementation(() => { calls.push('old-focus:blur'); });
    vi.spyOn(left, 'onBlur').mockImplementation(() => { calls.push('left:blur'); });
    vi.spyOn(newFocus, 'onFocus').mockImplementation(() => { calls.push('new-focus:focus'); });
    vi.spyOn(right, 'notifyOnFocusedChildChange').mockImplementation((event) => {
      calls.push(`right:${event.isOwner ? 'owner' : 'parent'}:${event.view.id}`);
    });
    vi.spyOn(root, 'notifyOnFocusedChildChange').mockImplementation((event) => {
      calls.push(`root:${event.isOwner ? 'owner' : 'parent'}:${event.view.id}`);
    });

    fm.setFocus(newFocus);

    expect(calls).toEqual([
      'old-focus:blur',
      'left:blur',
      'new-focus:focus',
      'right:parent:new-focus',
      'root:parent:right',
      'root:owner:root',
    ]);
  });

  it('notifies the current owner even when the parent stops propagation and changes the owner', () => {
    const nextOwner = createView('new-owner');
    const calls: string[] = [];
    vi.spyOn(root, 'notifyOnFocusedChildChange').mockImplementation(function (this: BaseView<ViewState>, event) {
      calls.push(this.id);
      expect(event.isOwner).toBe(false);
      expect(event.focusTarget).toBe(a);
      event.preventDefault = true;
      a.viewOwner = nextOwner;
    });
    vi.spyOn(nextOwner, 'notifyOnFocusedChildChange').mockImplementation(function (this: BaseView<ViewState>, event) {
      calls.push(this.id);
      expect(event.view).toBe(a);
      expect(event.isOwner).toBe(true);
    });

    fm.setFocus(a);

    expect(calls).toEqual(['root', 'new-owner']);
    expect(root._isInFocusChain).toBe(true);
  });

  it('reports a malformed owner callback after notifying the parent once', () => {
    const owner = createView('owner');
    Object.defineProperty(owner, 'notifyOnFocusedChildChange', { value: true });
    a.viewOwner = owner;
    const parent = vi.spyOn(root, 'notifyOnFocusedChildChange');

    expect(() => fm.setFocus(a)).toThrow(TypeError);
    expect(parent).toHaveBeenCalledOnce();
    expect(fm.focusedView).toBe(a);
  });

  it('skips the descendant check when forced and rejects a locked target without that method', () => {
    const target = {
      id: 'minimal',
      canReceiveFocus: true,
      isFocused: false,
      onBlur: vi.fn(),
      onFocus: vi.fn(),
    };
    fm._setFocusLocked(root);
    expect(() => fm.setFocus(target)).toThrow(TypeError);
    expect(target.onFocus).not.toHaveBeenCalled();
    fm.setFocus(target, true);
    expect(target.onFocus).toHaveBeenCalledOnce();
  });

  it('observes reparenting performed by a blur callback during the same transition', () => {
    const left = createView('left', root);
    const right = createView('right', root);
    const oldFocus = createView('old-focus', root);
    const newFocus = createView('new-focus', root);
    root.addChild(left);
    root.addChild(right);
    left.addChild(oldFocus);
    right.addChild(newFocus);
    fm.setFocus(oldFocus);

    vi.spyOn(oldFocus, 'onBlur').mockImplementation(() => {
      right.removeChild(newFocus);
      left.addChild(newFocus);
    });
    const leftBlur = vi.spyOn(left, 'onBlur');

    fm.setFocus(newFocus);

    expect(newFocus.parent).toBe(left);
    expect(leftBlur).not.toHaveBeenCalled();
    expect(fm.focusedView).toBe(newFocus);
  });

  it('does not use a stale shared parent after a blur callback reparents the target', () => {
    const left = createView('left', root);
    const right = createView('right', root);
    const oldFocus = createView('old-focus', root);
    const newFocus = createView('new-focus', root);
    root.addChild(left);
    root.addChild(right);
    left.addChild(oldFocus);
    left.addChild(newFocus);
    fm.setFocus(oldFocus);

    vi.spyOn(oldFocus, 'onBlur').mockImplementation(() => {
      left.removeChild(newFocus);
      right.addChild(newFocus);
    });
    const leftBlur = vi.spyOn(left, 'onBlur');

    fm.setFocus(newFocus);

    expect(newFocus.parent).toBe(right);
    expect(leftBlur).toHaveBeenCalledTimes(1);
    expect(fm.focusedView).toBe(newFocus);
  });

  it('preserves reentrant focus callback ordering', () => {
    const reentrantTarget = createView('reentrant-target', root);
    root.addChild(reentrantTarget);
    fm.setFocus(a);

    const calls: string[] = [];
    let didReenter = false;
    vi.spyOn(a, 'onBlur').mockImplementation(() => {
      calls.push('a:blur');
      if (!didReenter) {
        didReenter = true;
        fm.setFocus(reentrantTarget);
      }
    });
    vi.spyOn(reentrantTarget, 'onFocus').mockImplementation(() => {
      calls.push('reentrant-target:focus');
    });
    vi.spyOn(b, 'onFocus').mockImplementation(() => {
      calls.push('b:focus');
    });

    fm.setFocus(b);

    expect(calls).toEqual([
      'a:blur',
      'a:blur',
      'reentrant-target:focus',
      'b:focus',
    ]);
    expect(fm.focusedView).toBe(b);
  });

  it('limits containsChild to the focused view while changing focus', () => {
    fm.setFocus(a);
    const rootContainsChild = vi.spyOn(root, 'containsChild');
    const focusedContainsChild = vi.spyOn(a, 'containsChild');
    const targetContainsChild = vi.spyOn(b, 'containsChild');
    const ancestorMembership = vi.spyOn(
      fm as any,
      'containsFocusTarget'
    );

    fm.setFocus(b);

    expect(focusedContainsChild).toHaveBeenCalledOnce();
    expect(focusedContainsChild).toHaveBeenCalledWith(b);
    expect(rootContainsChild).not.toHaveBeenCalled();
    expect(targetContainsChild).not.toHaveBeenCalled();
    expect(ancestorMembership).not.toHaveBeenCalled();
  });
});
