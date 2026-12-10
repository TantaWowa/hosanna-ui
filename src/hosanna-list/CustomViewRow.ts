import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { ChildFocusTarget, IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { findNode } from '@hs-src/hosanna-ui/views/lib/utils';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { ICollectionView, ICollectionViewDataSourceRow, IFocusInfo, RenderEvent, createFocusInfoForRowItem } from './CollectionViewAPI';
import { CustomViewRowLayout } from './CustomViewRowLayout';

/**
 * `CustomViewRow` is a specialized implementation of `BaseCollectionViewRow` that supports custom views.
 * It manages the lifecycle of a custom view, including mounting, configuration, and focus handling.
 */
export class CustomViewRow extends BaseCollectionViewRow<CustomViewRowLayout> {
  /**
   * The custom view instance associated with this row.
   */
  customView!: IHosannaView<ViewState>;

  /**
   * Indicates whether this row can receive focus.
   */
  canReceiveFocus = true;

  /** Whether the row can peek into the next item. */
  override canPeekInto = true;

  /**
   * Injected instance pool for managing reusable views.
   */
  @inject({ eager: true }) instancePool!: IInstancePool;

  /** Global focus owner used to hand focus away before releasing a mounted custom view. */
  @inject('focusManager', { eager: true }) private appFocusManager!: IFocusManager;

  /**
   * Creates the layout for this row.
   * Overrides the base implementation to use `CustomViewRowLayout`.
   */
  protected override createLayout() {
    this.layout = new CustomViewRowLayout();
  }

  override onWillReuse(): void {
    this.releaseCustomView();
    super.onWillReuse();
  }

  override onWillRelease(): void {
    this.releaseCustomView();
    super.onWillRelease();
  }

  private releaseCustomView(): void {
    const customView = this.customView as BaseView<ViewState> | undefined;
    if (customView) {
      const shouldHandoffFocus = customView.isInFocusChain();
      this.focusTarget = undefined;
      if (shouldHandoffFocus && this.parent) {
        this.parent.requestFocusedChild(ChildFocusTarget.Default);
        this.appFocusManager.setFocus(this.parent, true);
      }
      customView.release();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.customView = undefined as any;
    }
    this.focusTarget = undefined;
  }

  /**
   * Mounts the row into the collection view and configures its content and custom view.
   * @param view - The parent collection view.
   * @param content - The data source row content.
   */
  override mount(view: ICollectionView, content: ICollectionViewDataSourceRow) {
    super.mount(view, content);
  }

  override onEnterScreen() {
    this.mountHosannaView();
    this.wakeCustomViewIfHibernating();
    this.reattachCustomViewIfNeeded();
    super.onEnterScreen();
  }


  override onExitScreen() {
    // Park custom view renderer under the scene-owned invisible holder instead of
    // leaving it detached as an independent SceneGraph root on Roku.
    // reattachCustomViewIfNeeded() in onEnterScreen() handles re-insertion.
    if (this.customView?.renderer) {
      const renderer = this.customView.renderer;
      const cv = this.parent as ICollectionView;
      try {
        const scene = renderer.getScene?.();
        if (scene) {
          let holder = findNode<ISGNGroup>(scene, '__hosannaCollectionViewRendererHolder');
          if (!holder) {
            holder = CreateObject<ISGNGroup>('roSGNode', 'Group');
            holder.id = '__hosannaCollectionViewRendererHolder';
            holder.visible = false;
            scene.appendChild(holder);
          }
          holder.appendChild(renderer);
        } else {
          cv?.container?.removeChild(renderer);
        }
      } catch {
        // Container may already be released
      }
    }
    super.onExitScreen();
  }

  /**
   * After scrolling back on-screen, BaseView.wakeView() reattaches to `parent.renderer`, but
   * CustomViewRow mounts the SG under CollectionView.container — reinsert there to match initial mount.
   */
  private wakeCustomViewIfHibernating(): void {
    if (!this.customView || !this.content.settings?.customViewType) {
      return;
    }
    const bv = this.customView as BaseView<ViewState>;
    if (bv.viewPhase !== ViewPhase.Hibernating) {
      return;
    }
    bv.wakeView();
  }

  private reattachCustomViewIfNeeded(): void {
    if (!this.customView?.renderer || !this.parent) {
      return;
    }
    const cv = this.parent as ICollectionView;
    if (!cv.container) {
      return;
    }
    const renderer = this.customView.renderer;
    // mountHosannaView() already inserts at 0 on first enter; avoid redundant insertChild
    // (same parent can duplicate/reorder depending on platform SG implementation).
    if (cv.container.isSameNode(renderer.getParent())) {
      return;
    }
    cv.container.insertChild(renderer, 0);
  }

  /**
   * Mounts the custom view associated with this row.
   * Retrieves the custom view from the instance pool based on the `customViewType` specified in the row settings.
   * Configures the custom view and attaches it to the parent renderer.
   */
  private mountHosannaView() {
    if (!this.customView && this.content.settings?.customViewType) {
      //TODO get the actual class from the settings
      try {
        // Retrieve the custom view from the instance pool
        this.customView = this.instancePool.get<IHosannaView<ViewState>>(this.content.settings.customViewType);
        if (!this.customView) {
          console.error(`Custom view not found: ${this.content.settings.customViewType}. Ensure that you have registered at least one with the instance pool.`);
        }

        // Configure the custom view with the row content
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.customView.setState({ row: this.content } as any);
        this.customView.id = `${this.content.settings.customViewType}-${hs_GetRandomUUID()}`;

        this.customView.parent = this.parent;
        // onMount runs after parent is wired (same ordering as BaseView)
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          this.customView.onMount((this.parent as any), 0);
          this.customView.renderer!.visible = false;
        } catch (e) {
          console.error('[CustomViewRow] customView.onMount failed:', (e as Error)?.message ?? String(e), 'row:', this.content?.id);
          console.error(e);
        }

        const cv = this.parent as ICollectionView;
        if (!cv.container) {
          console.warn(`[CustomViewRow] container not ready for '${this.content.settings.customViewType}' row '${this.content.id}'; reattachCustomViewIfNeeded will insert later`);
        } else {
          cv.container.insertChild(this.customView.renderer!, 0);
          this.customView.renderer!.visible = false;
        }

        this.focusTarget = this.customView;
      } catch (e) {
        console.error(`[CustomViewRow] Error mounting custom view '${this.content.settings.customViewType}' for row '${this.content.id}':`, (e as Error)?.message ?? String(e));
        console.error(e);
      }
    } else if (!this.content.settings?.customViewType) {
      console.error(`Custom view incorrectly configured for row ${this.content.id}. Ensure that you have set the customViewType in the settings.`);
    }
  }

  getHeight() {
    return this.isHidden ? 0 : this.calculatedHeight;
  }

  override jumpToItemIndex(index: number) {
    console.debug('jumpToItemIndex ', index);
    this.isAnimating = false;
    const focusInfo = this.getFocusInfo(index);
    this.currentTime = 0;
    this.focusManager.setNextFocusInfo(focusInfo);
    this.parent?.updateFocusedCellXPosition();
  }

  /**
  * Gets the boundary item index when moving vertically. Override this function
  * if your row has more than one item per sub-row, and you want to move to the first or last item when moving vertically.
  * @param direction -1 for up, 1 for down
  * @returns
  */
  override getBoundaryItemIndexWhenMovingVertically(direction: number): number {
    return 0;
  }

  override animateBetweenIndexesUsingTime(event: RenderEvent) {
    // No horizontal animation needed for CustomViewRow
  }

  override getFocusInfo(index: number): IFocusInfo {
    index = 0
    const offset: [number, number] = [this.xOffset, this.screenYPosition + this.headerHeight];
    const info = createFocusInfoForRowItem(this, index, offset, this.cellSize);
    info.targetTranslation = offset;

    return info;
  }
}
