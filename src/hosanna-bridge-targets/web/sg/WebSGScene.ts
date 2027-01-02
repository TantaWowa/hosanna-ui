import { ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import {
  getWebDesignOffsetXFromGlobalAa,
  getWebDesignOffsetYFromGlobalAa,
  getWebRendererDesignHeightFromGlobalAa,
  getWebRendererDesignWidthFromGlobalAa,
  getWebDpiScaleFromGlobalAa,
} from '../lib/web-design-resolution';
import { ISGNGroup, ISGNScene, ISGNStandardDialog, ISGNRectangle } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';
import { WebSGSceneSurface } from './WebSGSceneSurface';
import { WebSGStandardModal } from './WebSGStandardModal';
import { WebSGDialog } from './WebSGDialog';
import { closeAudio } from './audioResources';
import { WebSGTimer } from './WebSGTimer';
import { WebSGVideoSurface } from './WebSGVideoSurface';
import { sceneKeys } from './sceneKeys';
import { runWithGlobalAA } from './sg-global-functions-web';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { getCurrentWebLaunchParams } from '../lib/web-launch-state';

function sceneDialog(value?: ISGNStandardDialog): value is WebSGDialog | WebSGStandardModal {
  return value instanceof WebSGDialog || (value instanceof WebSGStandardModal && !value.usesHostInput);
}

interface WebDevelopmentPreviewOwner {
  refresh(): void;
  dispose(): void;
}

export class WebSGScene extends WebSGSceneSurface implements ISGNScene {
  backExitsScene = false;
  @sgField
  currentDesignResolution = {};
  private clearingDialog = false;
  private _dialog: ISGNStandardDialog | undefined = undefined;
  palete = undefined;

  private _dialogGroup?: ISGNGroup;
  private _dialogHolder?: ISGNGroup;
  /** Debug highlighter overlay; kept last so highlight draws above dialogs (Roku: dialogs are on scene). */
  private _debugOverlay?: ISGNGroup;
  /** Resize listener for scaling the scene to the browser viewport (non-TV expression). */
  private _webScaleResizeHandler?: () => void;
  private _developmentPreviewController?: WebDevelopmentPreviewOwner;
  private _developmentPreviewLoad?: Promise<void>;
  private _developmentPreviewLoadGeneration = 0;
  private _isUnmounted = false;

  private get dialogGroup(): ISGNGroup {
    if (this._dialogGroup) {
      return this._dialogGroup;
    }
    this.createDialogGroup();
    return this._dialogGroup!;
  }

  private get dialogHolder(): ISGNGroup {
    if (!this._dialogGroup) {
      this.createDialogGroup();
    }
    return this._dialogHolder!;
  }

  hs_onSystemEvent(event: ISystemEvent): unknown {
    const currentAA = GetGlobalAA() as Record<string, unknown>;
    const parentAA = currentAA.__hs_parent_aa as Record<string, unknown> | undefined;
    const container = (parentAA?.__hs_container ?? currentAA.__hs_container) as Record<string, unknown> | undefined;
    const app = (container?.rootView ?? container?.app) as { onSystemEvent?: (event: ISystemEvent) => unknown } | undefined;
    if (!app?.onSystemEvent) {
      return undefined;
    }
    if (parentAA) {
      return runWithGlobalAA(parentAA, () => app.onSystemEvent!(event));
    }
    return app.onSystemEvent(event);
  }

  override callFunc(funcName: string, ...args: unknown[]): unknown {
    const callable = (this as unknown as Record<string, unknown>)[funcName];
    if (typeof callable === 'function') {
      return callable.apply(this, args);
    }
    return super.callFunc(funcName, ...args);
  }

  private applyStagePositionFromGlobalAa(): void {
    if (!this.div) {
      return;
    }
    const ox = getWebDesignOffsetXFromGlobalAa();
    const oy = getWebDesignOffsetYFromGlobalAa();
    // x/y are viewport placement offsets for the fixed stage, not design-space coordinates.
    // DPI affects renderer density inside the stage; it does not move the stage in the browser viewport.
    this.div.style.left = ox + 'px';
    this.div.style.top = oy + 'px';
  }

  private applyUnframedWebSceneLayout(): void {
    if (!this.div) return;
    this.applyStagePositionFromGlobalAa();
    this.div.style.transform = '';
    this.div.style.transformOrigin = '';
  }

  private applyWebSceneScaleForExpression(): void {
    if (!this.div) {
      return;
    }
    if (this._developmentPreviewController) {
      this._developmentPreviewController.refresh();
      return;
    }
    this.applyUnframedWebSceneLayout();
    this.loadDevelopmentPreviewInDevelopment();
  }

  private loadDevelopmentPreviewInDevelopment(): void {
    if (!__DEV__) {
      return;
    }
    // Plain browser launches retain normal layout and native history, with no
    // device simulation, artwork, picker, or collapsed preview affordance.
    if (getCurrentWebLaunchParams().get('devicePreview') === 'off') {
      return;
    }
    if (this._developmentPreviewLoad || this._isUnmounted || !this.div) {
      return;
    }
    const generation = ++this._developmentPreviewLoadGeneration;
    this._developmentPreviewLoad = import('../lib/WebDevelopmentPreviewLoader')
      .then(({ createWebDevelopmentPreviewController }) => {
        if (this._isUnmounted || generation !== this._developmentPreviewLoadGeneration || !this.div) {
          return;
        }
        this._developmentPreviewController = createWebDevelopmentPreviewController(
          this.div,
          () => this.applyUnframedWebSceneLayout(),
        );
        this._developmentPreviewController.refresh();
      })
      .catch((error: unknown) => {
        if (!this._isUnmounted && generation === this._developmentPreviewLoadGeneration) {
          console.warn('Hosanna development preview controller could not be loaded.', error);
          this.applyUnframedWebSceneLayout();
        }
      });
  }

  private setupWebSceneScalingIfNeeded(): void {
    this.applyWebSceneScaleForExpression();
    if (this._webScaleResizeHandler) {
      window.removeEventListener('resize', this._webScaleResizeHandler);
    }
    this._webScaleResizeHandler = () => {
      this.applyWebSceneScaleForExpression();
    };
    window.addEventListener('resize', this._webScaleResizeHandler);
  }

  refreshWebDesignSurfaceFromGlobalAa(): void {
    if (!this.div) {
      return;
    }
    const designW = getWebRendererDesignWidthFromGlobalAa();
    const designH = getWebRendererDesignHeightFromGlobalAa();
    const d = getWebDpiScaleFromGlobalAa();
    console.info('[OrientationDebug] WebSGScene.refreshWebDesignSurfaceFromGlobalAa:start', {
      previousWidth: this.div.style.width,
      previousHeight: this.div.style.height,
      designW,
      designH,
      dpiScale: d,
    });
    this.div.style.width = designW * d + 'px';
    this.div.style.height = designH * d + 'px';
    this.applyWebSceneScaleForExpression();
    console.info('[OrientationDebug] WebSGScene.refreshWebDesignSurfaceFromGlobalAa:done', {
      width: this.div.style.width,
      height: this.div.style.height,
      transform: this.div.style.transform,
    });
    if (this._debugOverlay) {
      const overlayDiv = (this._debugOverlay as { div?: HTMLDivElement }).div;
      if (overlayDiv) {
        overlayDiv.style.width = designW * d + 'px';
        overlayDiv.style.height = designH * d + 'px';
      }
    }
    if (this._dialogGroup) {
      const background = this._dialogGroup.getChild(0) as ISGNRectangle | undefined;
      background?.update?.({ width: designW, height: designH });
    }
  }

  override mount() {
    this._isUnmounted = false;
    if (!this.div) {
      this.div = document.createElement('div');
      this.div.id = this.id;
      const designW = getWebRendererDesignWidthFromGlobalAa();
      const designH = getWebRendererDesignHeightFromGlobalAa();
      const d = getWebDpiScaleFromGlobalAa();
      this.div.style.width = designW * d + 'px';
      this.div.style.height = designH * d + 'px';
      this.div.style.overflow = 'hidden';
      this.div.style.position = 'fixed';
      this.applyStagePositionFromGlobalAa();
      this.mountBackground();
      // BaseApp.prepareScene hides the first Poster on Roku before mounting
      // app views. Only the app host registers its Scene in the global AA.
      if (GetGlobalAA().scene === this) this.hideDefaultPoster();
      document.body.appendChild(this.div);
      this.setupWebSceneScalingIfNeeded();
    }
  }

  override unmount(): void {
    closeAudio(this);
    WebSGTimer.close(this);
    WebSGVideoSurface.close(this);
    if (sceneDialog(this._dialog)) this.dialog = undefined;
    this._isUnmounted = true;
    this._developmentPreviewLoadGeneration += 1;
    if (this._webScaleResizeHandler) {
      window.removeEventListener('resize', this._webScaleResizeHandler);
      this._webScaleResizeHandler = undefined;
    }
    this._developmentPreviewController?.dispose();
    this._developmentPreviewController = undefined;
    this._developmentPreviewLoad = undefined;
    super.unmount();
  }

  private createDialogGroup() {
    this._dialogGroup = CreateObject<ISGNGroup>('roSGNode', 'Group');
    const background = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    background.update({
      width: getWebRendererDesignWidthFromGlobalAa(),  // logical points — DPI scaling handled by WebSGRectangle.render()
      height: getWebRendererDesignHeightFromGlobalAa(),
      color: '#000000',
      opacity: 0.4,
    });
    this._dialogGroup.appendChild(background);

    this._dialogHolder = CreateObject<ISGNGroup>('roSGNode', 'Group');
    this._dialogGroup.appendChild(this._dialogHolder);
    this._dialogGroup.visible = false;
    this.appendChild(this._dialogGroup);
    // Keep dialog group below debug overlay (z-index); overlay uses 9999
    const dgDiv = (this._dialogGroup as { div?: HTMLDivElement }).div;
    if (dgDiv) dgDiv.style.zIndex = '1000';
    if (this._debugOverlay) {
      this.removeChild(this._debugOverlay);
      this.appendChild(this._debugOverlay);
    }
  }

  getDebugOverlayGroup(): ISGNGroup | undefined {
    if (!this._debugOverlay) {
      this._debugOverlay = CreateObject<ISGNGroup>('roSGNode', 'Group');
      this.appendChild(this._debugOverlay);
      const overlayDiv = (this._debugOverlay as { div?: HTMLDivElement }).div;
      if (overlayDiv) {
        const d = getWebDpiScaleFromGlobalAa();
        overlayDiv.style.zIndex = '9999';
        overlayDiv.style.pointerEvents = 'none';
        overlayDiv.style.position = 'absolute';
        overlayDiv.style.left = '0';
        overlayDiv.style.top = '0';
        overlayDiv.style.width = getWebRendererDesignWidthFromGlobalAa() * d + 'px';
        overlayDiv.style.height = getWebRendererDesignHeightFromGlobalAa() * d + 'px';
      }
    } else {
      // Only re-append if not already last child (avoids unnecessary DOM churn)
      const childCount = this.getChildCount();
      if (childCount > 0) {
        const lastChild = this.getChild(childCount - 1);
        if (lastChild !== this._debugOverlay) {
          this.removeChild(this._debugOverlay);
          this.appendChild(this._debugOverlay);
        }
      }
    }
    return this._debugOverlay;
  }

  // Only a presented dialog can intercept the JS host's remote.
  // A detached constructor must not install a listener or steal focus.
  private readonly dialogKey = (event: KeyboardEvent) => {
    if (!sceneDialog(this._dialog) || event.metaKey || event.ctrlKey || event.altKey) return;
    const action = sceneKeys[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'keydown') this._dialog.handleKey(action, () => { this.dialog = undefined; });
  };

  set dialog(value: ISGNStandardDialog | undefined) {
    const previous = this._dialog;
    if (sceneDialog(previous)) {
      if (previous === value) return;
      window.removeEventListener('keydown', this.dialogKey, true);
      window.removeEventListener('keyup', this.dialogKey, true);
    }
    if (this._dialog && this._dialog !== value) {
      if (!sceneDialog(previous)) this._dialog.unobserveFieldScoped('close');
      this.dialogHolder.removeChild(this._dialog);
      if (this.dialogHolder.getChildCount() === 0) {
        this.dialogGroup.visible = false;
        if (this.dialogGroup instanceof WebSGGroup) {
          this.dialogGroup.render();
        }
      }
    }
    this._dialog = value;
    if (value) {
      this.dialogGroup.visible = true;
      if (this.dialogGroup instanceof WebSGGroup) {
        this.dialogGroup.render();
      }
      this.dialogHolder.appendChild(value);
      const shade = this.dialogGroup.getChild(0) as ISGNRectangle;
      shade.visible = !sceneDialog(value);
      if (sceneDialog(value)) {
        value.watchClose(() => {
          if (value.close && this._dialog === value) this.dialog = undefined;
        });
        window.addEventListener('keydown', this.dialogKey, true);
        window.addEventListener('keyup', this.dialogKey, true);
        if (value instanceof WebSGStandardModal) value.show(undefined, this);
        else value.show();
      } else value.observeFieldScoped('close', this.onDialogClose.bind(this, value));
    }
    if (sceneDialog(previous)) previous.hide(this.clearingDialog);
    // Roku clears Scene.dialog after wasClosed. A replacement assigned
    // synchronously in that callback is transient. A later one stays open.
    if (!value && previous instanceof WebSGStandardModal && this._dialog && !this.clearingDialog) {
      this.clearingDialog = true;
      try {
        this.dialog = undefined;
      } finally {
        this.clearingDialog = false;
      }
    }
  }

  get dialog(): ISGNStandardDialog | undefined {
    return this._dialog;
  }

  private onDialogClose(dialog: ISGNStandardDialog) {
    dialog.unobserveFieldScoped('close');
    this.dialogHolder.removeChild(dialog);
    if (this.dialogHolder.getChildCount() === 0) {
      this.dialogGroup.visible = false;
      if (this.dialogGroup instanceof WebSGGroup) {
        this.dialogGroup.render();
      }
    }
  }
}
