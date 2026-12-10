// hs:exclude-from-platform roku

import { IHosannaView, ViewState } from '../views/lib/view-api';

/**
 * Interface for objects that can be rendered in the UI.
 */
export interface IRenderable {
  /** The root HTML div element for this renderable, if any. */
  div: HTMLDivElement | undefined;
  /** The view instance bound to this renderable. */
  boundView: IHosannaView<ViewState> | undefined;
  /**
   * Shows or hides debug bounds for this renderable.
   * @param show - Whether to show debug bounds.
   */
  showDebugBounds(show: boolean): void;
  /**
   * Renders the current state of the renderable.
   */
  render(): void;
  /**
   * Mounts the renderable to the DOM or parent node.
   */
  mount(): void;
  /**
   * Unmounts the renderable from the DOM or parent node.
   */
  unmount(): void;
}

/**
 * Interface for native renderers that manage mounting, updating, and unmounting.
 */
export interface INativeRenderer {
  /**
   * Mounts the renderer to a parent node with optional initial state.
   * @param parent - The parent node or element.
   * @param initialState - Optional initial state to apply.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mount(parent: any, initialState?: Record<string, any>): void;
  /**
   * Updates the renderer with a state delta.
   * @param stateDelta - The state changes to apply.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  update(stateDelta: Record<string, any>): void;
  /**
   * Unmounts the renderer from its parent.
   */
  unmount(): void;
}

/**
 * Enum representing the lifecycle phase of a view.
 */
export enum ViewPhase {
  /** The view is in its initial state. */
  Initial,
  /** The view is pending some operation or update. */
  Pending,
  /** The view is mounted and active. */
  Mounted,
  /** The view is unmounted and not active. */
  Unmounted,
  /** The view is hibernating (inactive but not destroyed). */
  Hibernating,
}

/**
 * Interface for a renderable font that can be converted to a font string.
 */
export interface IHosannaRenderableFont {
  /**
   * Converts the font to a string representation suitable for rendering.
   * @returns The font as a string.
   */
  toFontString(): string;
}
