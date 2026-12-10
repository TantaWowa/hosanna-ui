/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ViewStruct, ViewState } from '../lib/view-api';
import { ToastDisplayMode, ToastManagerView, ToastScreenPosition } from './ToastManager';
import { HosannaViewAnimator } from '../../lib/animation';
import { prepareUITestEnv } from '../../lib/test-utils';

beforeEach(() => {
  prepareUITestEnv({
    __hs_container: {
      deviceLayout: {
        designWidth: 1000,
        designHeight: 600,
        safeAreaTop: 20,
        safeAreaRight: 40,
        safeAreaBottom: 30,
        safeAreaLeft: 40,
      },
      timerService: {
        setTimeout: vi.fn(),
        clearTimeout: vi.fn(),
      },
    },
  });
});

function makeView(width: number, height: number) {
  return {
    id: '',
    calculatedWidth: width,
    calculatedHeight: height,
    width,
    height,
    visible: false,
    opacity: 0,
    translation: [0, 0],
    applyStateChanges: vi.fn(),
    performViewManagerLayoutChildren: vi.fn(),
    layoutAt: vi.fn(function (this: any, x: number, y: number) {
      this.translation = [x, y];
    }),
    release: vi.fn(),
  } as any;
}

function makeManager(views: any[] = []) {
  const manager = new ToastManagerView() as any;
  const timers: Array<{ callback: () => void; timeout: number }> = [];
  manager.deviceLayout = {
    designWidth: 1000,
    designHeight: 600,
    safeAreaTop: 20,
    safeAreaRight: 40,
    safeAreaBottom: 30,
    safeAreaLeft: 40,
  };
  manager.appConfig = {
    get: vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 0, dismissalDurationMs: 0, repositionDurationMs: 0 };
      }
      return undefined;
    }),
  };
  manager.instancePool = { release: vi.fn() };
  manager.timerService = {
    setTimeout: vi.fn((callback: () => void, timeout: number) => {
      timers.push({ callback, timeout });
      return timers.length;
    }),
    clearTimeout: vi.fn(),
  };
  manager.removeChild = vi.fn();
  manager.buildView = vi.fn((struct: ViewStruct<ViewState>) => {
    const view = views.shift();
    if (view) view.id = struct.state.id;
    return view;
  });
  return { manager, timers };
}

function toastStruct(): ViewStruct<ViewState> {
  return new ViewStruct<ViewState>({ width: 300, height: 80 });
}

describe('ToastManager', () => {
  it('defaults to one visible Bottom toast and keeps later work FIFO', () => {
    const first = makeView(300, 80);
    const second = makeView(300, 80);
    const { manager } = makeManager([first, second]);

    expect(manager.canReceiveFocus).toBe(false);
    expect(manager.includeInLayout).toBe(true);

    const firstHandle = manager.present(toastStruct(), { autoDismissEnabled: false });
    const secondHandle = manager.present(toastStruct(), { autoDismissEnabled: false });

    expect(manager.visibleHandles).toEqual([firstHandle]);
    expect(manager.pendingHandles).toEqual([secondHandle]);
    expect(first.translation).toEqual([350, 480]);

    expect(manager.dismiss(firstHandle, false)).toBe(true);
    expect(manager.visibleHandles).toEqual([secondHandle]);
    expect(second.translation).toEqual([350, 480]);
  });

  it('keeps an unbounded Stack queue and promotes in order', () => {
    const views = [makeView(300, 80), makeView(300, 80), makeView(300, 80), makeView(300, 80), makeView(300, 80)];
    const { manager } = makeManager(views);
    expect(manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 2 })).toBe(true);

    const handles = [];
    for (let i = 0; i < 5; i++) {
      handles.push(manager.present(toastStruct(), { autoDismissEnabled: false }));
    }

    expect(manager.visibleHandles).toEqual(handles.slice(0, 2));
    expect(manager.pendingHandles).toEqual(handles.slice(2));
    expect(manager.dismiss(handles[0], false)).toBe(true);
    expect(manager.visibleHandles).toEqual([handles[1], handles[2]]);
    expect(manager.pendingHandles).toEqual(handles.slice(3));
  });

  it('keeps an exiting toast in its slot until the fade-and-slide dismissal completes', () => {
    const first = makeView(300, 80);
    const second = makeView(300, 80);
    const { manager } = makeManager([first, second]);
    manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 1 });
    manager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 0, dismissalDurationMs: 200, repositionDurationMs: 0 };
      }
      return undefined;
    });
    const completions: Array<() => void> = [];
    const animate = vi.spyOn(HosannaViewAnimator, 'animateViews').mockImplementation(
      (_root, _spec, _duration, onCompleted) => {
        completions.push(onCompleted!);
        return { stop: vi.fn() } as never;
      },
    );

    try {
      const firstHandle = manager.present(toastStruct(), { autoDismissEnabled: false });
      expect(manager.dismiss(firstHandle, true)).toBe(true);
      expect(manager.visibleHandles).toEqual([firstHandle]);
      expect(animate.mock.calls[0][1][first.id]).toEqual({
        opacity: 0,
        translation: [350, 560],
      });

      const secondHandle = manager.present(toastStruct(), { autoDismissEnabled: false });
      expect(manager.visibleHandles).toEqual([firstHandle]);
      expect(manager.pendingHandles).toEqual([secondHandle]);

      completions[0]();

      expect(manager.visibleHandles).toEqual([secondHandle]);
      expect(manager.pendingHandles).toEqual([]);
    } finally {
      animate.mockRestore();
    }
  });

  it('repositions surviving toasts while the queued replacement enters after a middle dismissal', () => {
    const first = makeView(300, 80);
    const second = makeView(300, 80);
    const third = makeView(300, 80);
    const fourth = makeView(300, 80);
    const { manager } = makeManager([first, second, third, fourth]);
    manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 3 });
    manager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 250, dismissalDurationMs: 200, repositionDurationMs: 200 };
      }
      return undefined;
    });
    const completions: Array<() => void> = [];
    const animate = vi.spyOn(HosannaViewAnimator, 'animateViews').mockImplementation(
      (_root, _spec, _duration, onCompleted) => {
        completions.push(onCompleted!);
        return { stop: vi.fn() } as never;
      },
    );

    try {
      const handles = [
        manager.present(toastStruct(), { autoDismissEnabled: false }),
        manager.present(toastStruct(), { autoDismissEnabled: false }),
        manager.present(toastStruct(), { autoDismissEnabled: false }),
      ];
      for (let i = 0; i < handles.length; i++) {
        manager.entries[handles[i]].state = 'Visible';
        manager.entries[handles[i]].animator = undefined;
      }
      handles.push(manager.present(toastStruct(), { autoDismissEnabled: false }));
      animate.mockClear();
      completions.length = 0;

      expect(manager.dismiss(handles[1], true)).toBe(true);
      expect(animate).toHaveBeenCalledTimes(1);
      completions[0]();

      expect(manager.visibleHandles).toEqual([handles[0], handles[2], handles[3]]);
      expect(manager.pendingHandles).toEqual([]);
      expect(animate.mock.calls.map(call => call[1])).toEqual([
        { [second.id]: { opacity: 0, translation: [350, 640] } },
        { [third.id]: { translation: [350, 390] } },
        { [first.id]: { translation: [350, 300] } },
        { [fourth.id]: { opacity: 1, translation: [350, 480] } },
      ]);

      const thirdStartTranslation = third.translation.slice();
      const fourthStartTranslation = fourth.translation.slice();
      manager.layoutChildren();

      expect(third.translation).toEqual(thirdStartTranslation);
      expect(fourth.translation).toEqual(fourthStartTranslation);
      expect(animate).toHaveBeenCalledTimes(4);
    } finally {
      animate.mockRestore();
    }
  });

  it('reanchors the remaining stack at the bottom after a middle dismissal without queued work', () => {
    const first = makeView(300, 80);
    const second = makeView(300, 80);
    const third = makeView(300, 80);
    const { manager } = makeManager([first, second, third]);
    manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 3 });
    manager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 250, dismissalDurationMs: 200, repositionDurationMs: 200 };
      }
      return undefined;
    });
    const completions: Array<() => void> = [];
    const animate = vi.spyOn(HosannaViewAnimator, 'animateViews').mockImplementation(
      (_root, _spec, _duration, onCompleted) => {
        completions.push(onCompleted!);
        return { stop: vi.fn() } as never;
      },
    );

    try {
      const handles = [
        manager.present(toastStruct(), { autoDismissEnabled: false }),
        manager.present(toastStruct(), { autoDismissEnabled: false }),
        manager.present(toastStruct(), { autoDismissEnabled: false }),
      ];
      for (let i = 0; i < handles.length; i++) {
        manager.entries[handles[i]].state = 'Visible';
        manager.entries[handles[i]].animator = undefined;
      }
      animate.mockClear();
      completions.length = 0;

      expect(manager.dismiss(handles[1], true)).toBe(true);
      completions[0]();

      expect(manager.visibleHandles).toEqual([handles[0], handles[2]]);
      expect(manager.pendingHandles).toEqual([]);
      expect(animate.mock.calls.map(call => call[1])).toEqual([
        { [second.id]: { opacity: 0, translation: [350, 640] } },
        { [third.id]: { translation: [350, 480] } },
        { [first.id]: { translation: [350, 390] } },
      ]);
    } finally {
      animate.mockRestore();
    }
  });

  it('normalizes Stack capacity and rejects configuration while busy', () => {
    const { manager } = makeManager([makeView(300, 80)]);
    expect(manager.configure({
      displayMode: ToastDisplayMode.Stack,
      maxVisibleToasts: 0,
      screenPosition: ToastScreenPosition.Top,
    })).toBe(true);
    expect(manager.maxVisibleToasts).toBe(1);
    manager.present(toastStruct(), { autoDismissEnabled: false });

    expect(manager.configure({ screenPosition: ToastScreenPosition.Center })).toBe(false);
    expect(manager.screenPosition).toBe(ToastScreenPosition.Top);
  });

  it('lays newest Top, Bottom, and Center toasts at the anchor and shifts older toasts away', () => {
    const cases = [
      { position: ToastScreenPosition.Top, newestY: 30, olderY: 120 },
      { position: ToastScreenPosition.Bottom, newestY: 480, olderY: 390 },
      { position: ToastScreenPosition.Center, newestY: 255, olderY: 165 },
    ];

    for (const testCase of cases) {
      const first = makeView(300, 80);
      const second = makeView(300, 80);
      const { manager } = makeManager([first, second]);
      manager.configure({
        displayMode: ToastDisplayMode.Stack,
        maxVisibleToasts: 2,
        screenPosition: testCase.position,
      });
      manager.present(toastStruct(), { autoDismissEnabled: false });
      manager.present(toastStruct(), { autoDismissEnabled: false });

      expect(second.translation[1]).toBe(testCase.newestY);
      expect(first.translation[1]).toBe(testCase.olderY);
    }
  });

  it('dismisses the sole Center toast without calculating a target for an invalid handle', () => {
    const view = makeView(300, 80);
    const { manager } = makeManager([view]);
    manager.configure({ screenPosition: ToastScreenPosition.Center });
    const handle = manager.present(toastStruct(), { autoDismissEnabled: false });

    expect(manager.dismiss(handle, false)).toBe(true);
    expect(manager.visibleHandles).toEqual([]);
    expect(manager.entries).toEqual({});
  });

  it('configures Top and Bottom edge insets independently', () => {
    const topView = makeView(300, 80);
    const { manager: topManager } = makeManager([topView]);
    topManager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 12;
      if (key.endsWith('.bottomEdgeInset')) return 18;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 0, dismissalDurationMs: 0, repositionDurationMs: 0 };
      }
      return undefined;
    });
    topManager.configure({ screenPosition: ToastScreenPosition.Top });
    topManager.present(toastStruct(), { autoDismissEnabled: false });

    const bottomView = makeView(300, 80);
    const { manager: bottomManager } = makeManager([bottomView]);
    bottomManager.appConfig.get = topManager.appConfig.get;
    bottomManager.configure({ screenPosition: ToastScreenPosition.Bottom });
    bottomManager.present(toastStruct(), { autoDismissEnabled: false });

    expect(topView.translation[1]).toBe(32);
    expect(bottomView.translation[1]).toBe(472);
  });

  it('measures only the FIFO head and pauses promotion when the safe region cannot fit it', () => {
    const first = makeView(300, 400);
    const blocked = makeView(300, 200);
    const later = makeView(300, 40);
    const { manager } = makeManager([first, blocked, later]);
    manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 3 });

    const firstHandle = manager.present(toastStruct(), { autoDismissEnabled: false });
    const blockedHandle = manager.present(toastStruct(), { autoDismissEnabled: false });
    manager.present(toastStruct(), { autoDismissEnabled: false });

    expect(manager.visibleHandles).toEqual([firstHandle]);
    expect(manager.pendingHandles[0]).toBe(blockedHandle);
    expect(manager.buildView).toHaveBeenCalledTimes(2);
  });

  it('starts the independent default timeout only after entry completes', () => {
    const { manager, timers } = makeManager([makeView(300, 80), makeView(300, 80)]);
    manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 2 });

    manager.present(toastStruct());
    manager.present(toastStruct(), { autoDismissTimeMs: 9000 });

    expect(timers.map(timer => timer.timeout)).toEqual([5000, 9000]);
  });

  it('completes an entering toast when rapid Stack presentation repositions it', () => {
    const first = makeView(300, 80);
    const second = makeView(300, 80);
    const { manager, timers } = makeManager([first, second]);
    manager.configure({ displayMode: ToastDisplayMode.Stack, maxVisibleToasts: 2 });
    manager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 300, dismissalDurationMs: 200, repositionDurationMs: 120 };
      }
      return undefined;
    });
    const completions: Array<() => void> = [];
    const animators: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
    const animate = vi.spyOn(HosannaViewAnimator, 'animateViews').mockImplementation(
      (_root, _spec, _duration, onCompleted) => {
        completions.push(onCompleted!);
        const animator = { stop: vi.fn() };
        animators.push(animator);
        return animator as never;
      },
    );

    try {
      const firstHandle = manager.present(toastStruct());
      const secondHandle = manager.present(toastStruct());

      expect(manager.entries[firstHandle].state).toBe('Entering');
      expect(manager.entries[secondHandle].state).toBe('Entering');
      expect(animators[0].stop).toHaveBeenCalledTimes(1);
      expect(animate.mock.calls[1][1][first.id]).toEqual({
        opacity: 1,
        translation: [350, 390],
      });

      completions[0]();
      expect(manager.entries[firstHandle].state).toBe('Entering');
      expect(timers).toHaveLength(0);

      completions[1]();
      completions[2]();
      expect(manager.entries[firstHandle].state).toBe('Visible');
      expect(manager.entries[secondHandle].state).toBe('Visible');
      expect(timers.map(timer => timer.timeout)).toEqual([5000, 5000]);
    } finally {
      animate.mockRestore();
    }
  });

  it('selects transition durations by style key and never invokes focus APIs', () => {
    const { manager } = makeManager([makeView(300, 80)]);
    const focusManager = { setFocus: vi.fn(), _setFocusLocked: vi.fn(), _setFocusUnlocked: vi.fn() };
    manager.focusManager = focusManager;
    manager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key === 'controls.ToastManager.transition.slow') {
        return { presentationDurationMs: 321, dismissalDurationMs: 222, repositionDurationMs: 111 };
      }
      return undefined;
    });
    const animate = vi.spyOn(HosannaViewAnimator, 'animateViews').mockReturnValue({ stop: vi.fn() } as never);
    let selectedDuration: number | undefined;

    try {
      manager.present(toastStruct(), {
        autoDismissEnabled: false,
        transitionStyleKey: 'controls.ToastManager.transition.slow',
      });
      selectedDuration = animate.mock.calls[0]?.[2];
    } finally {
      animate.mockRestore();
    }

    expect(selectedDuration).toBe(321);
    expect(focusManager.setFocus).not.toHaveBeenCalled();
    expect(focusManager._setFocusLocked).not.toHaveBeenCalled();
    expect(focusManager._setFocusUnlocked).not.toHaveBeenCalled();
  });

  it('removes pending work without inflation and makes dismissal idempotent', () => {
    const visibleView = makeView(300, 80);
    const rendererChildren = [{ id: 'background' }, { id: 'label' }];
    visibleView.renderer = {
      getChildCount: vi.fn(() => rendererChildren.length),
      getChild: vi.fn((index: number) => rendererChildren[index]),
      removeChild: vi.fn((child: { id: string }) => {
        const index = rendererChildren.indexOf(child);
        if (index !== -1) rendererChildren.splice(index, 1);
      }),
    };
    const { manager } = makeManager([visibleView]);
    const visible = manager.present(toastStruct(), { autoDismissEnabled: false });
    const pendingStruct = toastStruct();
    const pending = manager.present(pendingStruct, { autoDismissEnabled: false });

    expect(manager.dismiss(pending)).toBe(true);
    expect(manager.dismiss(pending)).toBe(false);
    expect(manager.buildView).toHaveBeenCalledTimes(1);
    expect(manager.instancePool.release).toHaveBeenCalledWith(pendingStruct);
    expect(manager.dismiss('missing')).toBe(false);
    expect(manager.dismiss(visible, false)).toBe(true);
    expect(manager.removeChild).toHaveBeenCalledWith(manager.buildView.mock.results[0].value);
    expect(manager.buildView.mock.results[0].value).toMatchObject({
      opacity: 0,
      visible: false,
    });
    expect(manager.buildView.mock.results[0].value.applyStateChanges).toHaveBeenCalled();
    expect(rendererChildren).toEqual([]);
  });

  it('cleans all records, timers, views, and structs during teardown', () => {
    const visibleView = makeView(300, 80);
    const { manager } = makeManager([visibleView]);
    manager.present(toastStruct());
    manager.present(toastStruct());
    const baseUnmount = vi.spyOn(Object.getPrototypeOf(ToastManagerView.prototype), 'onUnmount')
      .mockImplementation(() => undefined);

    try {
      manager.onUnmount();
    } finally {
      baseUnmount.mockRestore();
    }

    expect(manager.visibleHandles).toEqual([]);
    expect(manager.pendingHandles).toEqual([]);
    expect(manager.entries).toEqual({});
    expect(manager.timerService.clearTimeout).toHaveBeenCalled();
    expect(visibleView.release).toHaveBeenCalled();
  });

  it('forcibly stops and releases an exiting toast during unmount', () => {
    const exitingView = makeView(300, 80);
    const { manager } = makeManager([exitingView]);
    manager.appConfig.get = vi.fn((key: string) => {
      if (key.endsWith('.spacing')) return 10;
      if (key.endsWith('.topEdgeInset')) return 10;
      if (key.endsWith('.bottomEdgeInset')) return 10;
      if (key.includes('.transition.')) {
        return { presentationDurationMs: 0, dismissalDurationMs: 200, repositionDurationMs: 0 };
      }
      return undefined;
    });
    const dismissalAnimator = { stop: vi.fn() };
    const animate = vi.spyOn(HosannaViewAnimator, 'animateViews').mockReturnValue(dismissalAnimator as never);
    const baseUnmount = vi.spyOn(Object.getPrototypeOf(ToastManagerView.prototype), 'onUnmount')
      .mockImplementation(() => undefined);

    try {
      const handle = manager.present(toastStruct(), { autoDismissEnabled: false });
      expect(manager.dismiss(handle, true)).toBe(true);
      expect(manager.entries[handle].state).toBe('Exiting');

      manager.onUnmount();
    } finally {
      baseUnmount.mockRestore();
      animate.mockRestore();
    }

    expect(dismissalAnimator.stop).toHaveBeenCalledTimes(1);
    expect(exitingView.release).toHaveBeenCalledTimes(1);
    expect(manager.entries).toEqual({});
    expect(manager.pendingHandles).toEqual([]);
    expect(manager.visibleHandles).toEqual([]);
  });
});
