import type { IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';
import { findElementAtCoordinates, getHighlightItem, stopHighlighting } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-api';
import { isNoDebugHoverQueryParamSet } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-utils';
import { RemoteDebugCommand } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-types';
import type { IRemoteDebugCommand } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-types';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { getWebSceneDesignCoordinates } from '../web-design-resolution';
import { getCurrentWebLaunchSearch } from '../web-launch-state';

interface IDebugInputAdapterConfig {
  getRootView: () => IHosannaView<ViewState> | undefined;
  getRemoteDebugClient: () => { processRemoteDebugCommand(cmd: IRemoteDebugCommand): void } | undefined;
}

export class WebDebugInputAdapter implements IUIInputAdapter {
  readonly name = 'webDebug';
  enabled = true;
  private manager: IInputAdapterManager | undefined;
  private config: IDebugInputAdapterConfig;
  private cleanupFunctions: (() => void)[] = [];

  constructor(config: IDebugInputAdapterConfig) {
    this.config = config;
  }

  attach(manager: IInputAdapterManager): void {
    this.manager = manager;
    if (typeof window === 'undefined') return;

    const mainScene = GetGlobalAA().scene;
    if (!mainScene?.div) return;

    const hoverHighlightDisabled = isNoDebugHoverQueryParamSet(getCurrentWebLaunchSearch() ?? window.location.search);

    if (!hoverHighlightDisabled) {
      const onClearHoverHighlight = (): void => {
        stopHighlighting();
      };

      mainScene.div.addEventListener('pointerleave', onClearHoverHighlight);
      document.documentElement.addEventListener('pointerleave', onClearHoverHighlight);
      this.cleanupFunctions.push(() => {
        mainScene.div!.removeEventListener('pointerleave', onClearHoverHighlight);
        document.documentElement.removeEventListener('pointerleave', onClearHoverHighlight);
      });

      const onEscapeClearHoverHighlight = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') {
          stopHighlighting();
        }
      };
      window.addEventListener('keydown', onEscapeClearHoverHighlight, true);
      this.cleanupFunctions.push(() => {
        window.removeEventListener('keydown', onEscapeClearHoverHighlight, true);
      });

      const onMouseMove = (e: MouseEvent): void => {
        if (!this.enabled) return;
        const rootView = this.config.getRootView();
        if (!rootView) return;
        const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
        getHighlightItem(x, y, rootView as BaseView<ViewState>);
      };
      mainScene.div.addEventListener('mousemove', onMouseMove);
      this.cleanupFunctions.push(() => {
        mainScene.div!.removeEventListener('mousemove', onMouseMove);
      });
    }

    const onClick = (e: MouseEvent): void => {
      if (!this.enabled) return;
      e.preventDefault();
      const rootView = this.config.getRootView();
      if (!rootView) return;
      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);

      const foundView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>);
      const hid = foundView?._hid || null;
      const remoteDebugClient = this.config.getRemoteDebugClient();

      if (hid && remoteDebugClient) {
        if (e.shiftKey) {
          remoteDebugClient.processRemoteDebugCommand({
            command: RemoteDebugCommand.HighlightItemSelect,
            message: JSON.stringify({ x, y, isParent: true })
          });
        } else {
          remoteDebugClient.processRemoteDebugCommand({
            command: RemoteDebugCommand.HighlightItemSelect,
            message: JSON.stringify({ x, y, isParent: false })
          });
          remoteDebugClient.processRemoteDebugCommand({
            command: RemoteDebugCommand.HighlightElementByHid,
            message: JSON.stringify({ _hid: hid, activeTab: 'unknown' })
          });
        }
      }
    };
    mainScene.div.addEventListener('click', onClick, true);
    this.cleanupFunctions.push(() => {
      mainScene.div!.removeEventListener('click', onClick, true);
    });
  }

  detach(): void {
    for (const cleanup of this.cleanupFunctions) {
      cleanup();
    }
    this.cleanupFunctions = [];
    this.manager = undefined;
  }
}
