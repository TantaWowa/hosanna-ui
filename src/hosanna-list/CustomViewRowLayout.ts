import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { INodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { IBaseCollectionViewRow, RenderEvent } from './CollectionViewAPI';
import { CustomViewRow } from './CustomViewRow';

/**
 * `CustomViewRowLayout` is a specialized implementation of `BaseCollectionViewLayout`
 * designed to handle the layout for rows with custom views.
 * It manages the rendering and lifecycle of custom views within a collection view row.
 */
export class CustomViewRowLayout extends BaseCollectionViewLayout {
  /**
   * Indicates whether this layout is enabled.
   */
  enabled = true;

  /**
   * Injected node pool for managing reusable nodes.
   */
  @inject({ eager: true }) nodePool!: INodePool;

  override get numberOfItems(): number {
    //TODO - change this once we have a proper way to handle custom view items
    return 1;
  }
  /**
   * Assigns a row to this layout and configures its content and settings.
   * Overrides the base implementation to handle custom view rows.
   * @param row - The row to assign.
   */
  override assignRow(row: IBaseCollectionViewRow): void {
    super.assignRow(row);
  }

  /**
   * Custom-view rows do not render collection row headers.
   * Keep the base signature: BrightScript enforces arity during virtual dispatch.
   */
  override configureHeader(_refreshExistingContent = true): void {
    this.hasHeader = false;
  }

  /**
   * Renders the custom view row at the specified position.
   * Updates the translation of the custom view's renderer based on the render event.
   * @param event - The render event containing position and other details.
   */
  public override render(event: RenderEvent): void {
    const y = event.position || 0;
    //TODO - check view is valid
    const customView = (this.row as CustomViewRow).customView as IHosannaView<ViewState>;
    if (customView === undefined) {
      return;
    }

    const renderer = customView.renderer;
    if (renderer === undefined) {
      return;
    }

    renderer.translation = [0, y];
    if (this.hasFooter) {
      this.renderFooter(y);
    }
    this.setSupplementaryViewsVisible(true);
    //TODO - make further investigations and check if this is needed
    // ((this.row as CustomViewRow).customView as BaseView<ViewState>)!.translation = [0, y];
  }

  /**
   * Called when the row enters the screen.
   * Handles any necessary initialization or inflation of the custom view.
   */
  public override onEnterScreen(): void {
    const customView = (this.row as CustomViewRow).customView as IHosannaView<ViewState>;
    if (customView && customView.renderer) {
      customView.renderer.translation = [0, this.row.lastRenderedY];
      customView.renderer.visible = true;
    }
    this.configureFooter(false);
    this.setSupplementaryViewsVisible(true);
    this.row.isOnScreen = true;
  }

  /**
   * Called when the row exits the screen.
   * Handles any necessary cleanup or state updates for the custom view.
   */
  public override onExitScreen(): void {
    const customView = (this.row as CustomViewRow).customView as IHosannaView<ViewState>;
    if (customView && customView.renderer) {
      customView.renderer.visible = false;
    }
    this.setSupplementaryViewsVisible(false);
    this.row.isOnScreen = false;
  }

  /**
   * Gets the number of sub-rows to move when moving vertically to the target index.
   * @param targetIndex - The target index.
   * @param direction -1 for up, 1 for down
   * @returns The number of sub-rows to move.
   */
  getVirtualRowIndex(targetIndex: number): number {
    return 0;
  }

  /**
   * Gets the number of virtual rows in the layout.
   * @returns The number of virtual rows in the layout.
   */
  getVirtualRowsCount(): number {
    return 1;
  }
}
