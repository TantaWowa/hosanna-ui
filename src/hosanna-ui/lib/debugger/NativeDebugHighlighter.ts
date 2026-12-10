import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNRectangle, ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface NativeDebugHighlighterOptions {
  backgroundColor?: string;
  opacity?: number;
}

export class NativeDebugHighlighter {
  private scene?: ISGNScene;
  private backgroundRect?: ISGNRectangle;
  private borderLines?: {
    top: ISGNRectangle;
    right: ISGNRectangle;
    bottom: ISGNRectangle;
    left: ISGNRectangle;
  };
  private centerMarker?: ISGNRectangle;
  private crossLines?: {
    vertical: ISGNRectangle;
    horizontal: ISGNRectangle;
  };
  private options: NativeDebugHighlighterOptions;
  private isVisible: boolean = false;

  private static readonly HIGHLIGHT_COLOR = '#007acc';
  private static readonly HIGHLIGHT_OPACITY = 0.9;
  private static readonly CENTER_OPACITY = 1.0;
  private static readonly BLENDING_ENABLED = true;

  constructor(options: NativeDebugHighlighterOptions = {}) {
    this.options = {
      backgroundColor: options.backgroundColor || 'transparent', 
      opacity: options.opacity || 1.0,
      ...options
    };
  }

  /**
   * Gets the scene reference, initializing it if necessary
   */
  private getScene(): ISGNScene | undefined {
    if (!this.scene) {
      try {
          const globalAA = GetGlobalAA();
          this.scene = globalAA?.scene;
      } catch (error) {
        console.warn('NativeDebugHighlighter: GetGlobalAA not available yet', error);
        return undefined;
      }
    }
    return this.scene;
  }

  /** Container for highlight elements; use debug overlay when available so highlight draws above dialogs. */
  private getHighlightContainer(): ISGNScene | { createChild: ISGNScene['createChild'] } | undefined {
    const scene = this.getScene();
    if (!scene) return undefined;
    const overlay = (scene as { getDebugOverlayGroup?: () => { createChild: ISGNScene['createChild'] } }).getDebugOverlayGroup?.();
    return overlay ?? scene;
  }

  /**
   * Creates a rectangle with common highlight styling
   */
  private createHighlightRect(opacity: number = NativeDebugHighlighter.HIGHLIGHT_OPACITY): ISGNRectangle {
    const container = this.getHighlightContainer()!;
    const rect = container.createChild('Rectangle') as ISGNRectangle;
    rect.update({
      color: NativeDebugHighlighter.HIGHLIGHT_COLOR,
      opacity,
      blendingEnabled: NativeDebugHighlighter.BLENDING_ENABLED
    });
    return rect;
  }

  /**
   * Updates styling for all highlight elements
   */
  private updateElementStyling(): void {
    if (this.borderLines) {
      Object.values(this.borderLines).forEach(line => {
        line.update({
          color: NativeDebugHighlighter.HIGHLIGHT_COLOR,
          opacity: NativeDebugHighlighter.HIGHLIGHT_OPACITY
        });
      });
    }

    if (this.centerMarker) {
      this.centerMarker.update({
        color: NativeDebugHighlighter.HIGHLIGHT_COLOR,
        opacity: NativeDebugHighlighter.CENTER_OPACITY
      });
    }

    if (this.crossLines) {
      Object.values(this.crossLines).forEach(line => {
        line.update({
          color: NativeDebugHighlighter.HIGHLIGHT_COLOR,
          opacity: NativeDebugHighlighter.HIGHLIGHT_OPACITY
        });
      });
    }
  }

  /**
   * Creates the native highlight elements if they don't exist
   */
  private ensureElements(): void {
    const container = this.getHighlightContainer();
    if (!container) {
      console.warn('NativeDebugHighlighter: Scene not available');
      return;
    }

    // Create background rectangle if background color is not transparent
    if (!this.backgroundRect && this.options.backgroundColor !== 'transparent') {
      this.backgroundRect = container.createChild('Rectangle') as ISGNRectangle;
      this.backgroundRect.update({
        color: this.options.backgroundColor,
        opacity: this.options.opacity || 0.5,
        blendingEnabled: true
      });
    }

    if (!this.borderLines) {
      // Create 4 border lines 
      const topLine = this.createHighlightRect();
      topLine.update({ height: 2 }); 

      const rightLine = this.createHighlightRect();
      rightLine.update({ width: 2 }); 

      const bottomLine = this.createHighlightRect();
      bottomLine.update({ height: 2 }); 

      const leftLine = this.createHighlightRect();
      leftLine.update({ width: 2 }); 

      this.borderLines = { top: topLine, right: rightLine, bottom: bottomLine, left: leftLine };
    }

    if (!this.centerMarker) {
      // Create a small square center marker (circle-like appearance)
      this.centerMarker = this.createHighlightRect(NativeDebugHighlighter.CENTER_OPACITY);
      this.centerMarker.update({
        width: 8, // Small square that looks like a circle
        height: 8
      });
    }

    if (!this.crossLines) {
      // Create cross lines - thinner lines
      const verticalLine = this.createHighlightRect();
      verticalLine.update({
        width: 2,
        height: 30
      });

      const horizontalLine = this.createHighlightRect();
      horizontalLine.update({
        width: 30,
        height: 2
      });

      this.crossLines = { vertical: verticalLine, horizontal: horizontalLine };
    }

  }

  /**
   * Updates the highlighter position and size based on bounds
   */
  update(bounds: I2DRectangle | undefined): void {
    if (!bounds) {
      this.hide();
      return;
    }

    this.ensureElements();

    // Position background rectangle if it exists
    if (this.backgroundRect) {
      this.backgroundRect.update({
        translation: [bounds.x, bounds.y],
        width: bounds.width,
        height: bounds.height
      });
    }

    // Create outline using 4 border lines 
    if (this.borderLines) {
      this.borderLines.top.update({
        translation: [bounds.x - 1, bounds.y - 1],
        width: bounds.width + 2
      });

      this.borderLines.right.update({
        translation: [bounds.x + bounds.width - 1, bounds.y - 1],
        height: bounds.height + 2
      });

      this.borderLines.bottom.update({
        translation: [bounds.x - 1, bounds.y + bounds.height - 1],
        width: bounds.width + 2
      });

      this.borderLines.left.update({
        translation: [bounds.x - 1, bounds.y - 1],
        height: bounds.height + 2
      });
    }

    if (this.centerMarker) {
      // Position center marker in the center of the bounds
      const centerX = bounds.x + bounds.width / 2 - 4; // offset for 8x8 square
      const centerY = bounds.y + bounds.height / 2 - 4;
      this.centerMarker.update({
        translation: [centerX, centerY]
      });
    }

    if (this.crossLines) {
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;

      this.crossLines.vertical.update({
        translation: [centerX - 0.5, centerY - bounds.height / 2 - 10], 
        height: bounds.height + 20 
      });

      this.crossLines.horizontal.update({
        translation: [centerX - bounds.width / 2 - 10, centerY - 0.5], 
        width: bounds.width + 20 
      });
    }
  }

  /**
   * Sets visibility for all elements
   */
  private setElementsVisibility(visible: boolean): void {
    if (this.backgroundRect) {
      this.backgroundRect.visible = visible;
    }
    if (this.borderLines) {
      Object.values(this.borderLines).forEach(line => line.visible = visible);
      if (visible) this.isVisible = true;
      else this.isVisible = false;
    }
    if (this.centerMarker) {
      this.centerMarker.visible = visible;
    }
    if (this.crossLines) {
      Object.values(this.crossLines).forEach(line => line.visible = visible);
    }
  }

  /**
   * Shows the highlighter
   */
  show(): void {
    this.ensureElements();
    this.setElementsVisibility(true);
  }

  /**
   * Hides the highlighter
   */
  hide(): void {
    this.setElementsVisibility(false);
  }

  /**
   * Checks if the highlighter is currently visible
   */
  isShown(): boolean {
    return this.isVisible;
  }

  /**
   * Updates the highlighter options
   */
  updateOptions(options: Partial<NativeDebugHighlighterOptions>): void {
    this.options = { ...this.options, ...options };

    // Update background rectangle if it exists and color changed
    if (this.backgroundRect && this.options.backgroundColor !== 'transparent') {
      this.backgroundRect.update({
        color: this.options.backgroundColor,
        opacity: this.options.opacity || 0.5
      });
    }

    // Update styling for all highlight elements
    this.updateElementStyling();
  }

  /**
   * Destroys the highlighter and removes it from the scene
   */
  destroy(): void {
    if (this.backgroundRect) {
      this.backgroundRect = undefined;
    }
    if (this.borderLines) {
      this.borderLines = undefined;
    }
    if (this.centerMarker) {
      this.centerMarker = undefined;
    }
    if (this.crossLines) {
      this.crossLines = undefined;
    }
  }
}