import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { setCurrentWebLaunchSearch } from '../web-launch-state';

const findElementAtCoordinatesMock = vi.hoisted(() => vi.fn());
const getHighlightItemMock = vi.hoisted(() => vi.fn());
const stopHighlightingMock = vi.hoisted(() => vi.fn());

vi.mock('@hs-src/hosanna-ui/lib/debugger/remote-debug-api', () => ({
  findElementAtCoordinates: findElementAtCoordinatesMock,
  getHighlightItem: getHighlightItemMock,
  stopHighlighting: stopHighlightingMock,
}));

vi.mock('@hs-src/hosanna-ui/lib/debugger/remote-debug-utils', () => ({
  isNoDebugHoverQueryParamSet: () => false,
}));

import { WebDebugInputAdapter } from './WebDebugInputAdapter';

function createManager(): IInputAdapterManager {
  return {
    dispatchInputEvent: vi.fn(),
    registerAdapter: vi.fn(),
    unregisterAdapter: vi.fn(),
    getAdapter: vi.fn(),
    setAdapterEnabled: vi.fn(),
    _tick: vi.fn(),
  };
}

describe('WebDebugInputAdapter scene coordinates', () => {
  let previousGlobalAA: Record<string, unknown>;

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    findElementAtCoordinatesMock.mockReset();
    getHighlightItemMock.mockReset();
    stopHighlightingMock.mockReset();
    setCurrentWebLaunchSearch('');
  });

  afterEach(() => {
    SetGlobalAA(previousGlobalAA);
    vi.restoreAllMocks();
  });

  it('normalizes hover and debugger selection through a scaled, offset scene rectangle', () => {
    const sceneDiv = document.createElement('div');
    Object.defineProperty(sceneDiv, 'getBoundingClientRect', {
      value: () => ({ left: 100, top: 50, width: 960, height: 540 }),
    });
    SetGlobalAA({
      ...previousGlobalAA,
      __hs_design_width: 1920,
      __hs_design_height: 1080,
      __hs_container: previousGlobalAA.__hs_container ?? {},
      __hs_pre_init_commands: previousGlobalAA.__hs_pre_init_commands ?? [],
      scene: { div: sceneDiv },
    });
    const rootView = { _hid: 'root' } as unknown as IHosannaView<ViewState>;
    const hitView = { _hid: 'hit' } as unknown as IHosannaView<ViewState>;
    const processRemoteDebugCommand = vi.fn();
    findElementAtCoordinatesMock.mockReturnValue(hitView);
    const adapter = new WebDebugInputAdapter({
      getRootView: () => rootView,
      getRemoteDebugClient: () => ({ processRemoteDebugCommand }),
    });
    adapter.attach(createManager());

    sceneDiv.dispatchEvent(new MouseEvent('mousemove', {
      clientX: 340,
      clientY: 185,
      bubbles: true,
    }));
    sceneDiv.dispatchEvent(new MouseEvent('click', {
      clientX: 340,
      clientY: 185,
      bubbles: true,
    }));

    expect(getHighlightItemMock).toHaveBeenCalledWith(480, 270, rootView);
    expect(findElementAtCoordinatesMock).toHaveBeenCalledWith(480, 270, rootView);
    expect(processRemoteDebugCommand).toHaveBeenCalledTimes(2);
    expect(processRemoteDebugCommand.mock.calls.map(([command]) => JSON.parse(command.message)))
      .toEqual([
        { x: 480, y: 270, isParent: false },
        { _hid: 'hit', activeTab: 'unknown' },
      ]);

    adapter.detach();
  });
});
