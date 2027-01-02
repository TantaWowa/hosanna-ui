import { WebSGNode } from './WebSGNode';
import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup, ISGNNode, ISGROSGNode } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import {
  getWebDesignWidthFromGlobalAa,
  getWebDpiScaleFromGlobalAa,
  getWebRendererDesignMetricsFromGlobalAa,
} from '../lib/web-design-resolution';
// App fields may be named "alias". Keep native identity out of their namespace.
const nativeAlias = Symbol('nativeAlias');
const childOpacity = Symbol('childOpacity');
export const updateOpacity = Symbol('updateOpacity');
const watchesOrigin = Symbol('watchesOrigin');
const gridClip = Symbol('gridClip');
const GROUP_DIRTY_NONE = 0;
const GROUP_DIRTY_POSITION = 1 << 0;
const GROUP_DIRTY_TRANSFORM = 1 << 1;
const GROUP_DIRTY_ORIGIN = 1 << 2;
const GROUP_DIRTY_CLIPPING = 1 << 3;
const GROUP_DIRTY_OPACITY = 1 << 4;
const GROUP_DIRTY_SIZE = 1 << 5;
const GROUP_DIRTY_VISIBILITY = 1 << 6;
const GROUP_DIRTY_ALL =
  GROUP_DIRTY_POSITION |
  GROUP_DIRTY_TRANSFORM |
  GROUP_DIRTY_ORIGIN |
  GROUP_DIRTY_CLIPPING |
  GROUP_DIRTY_OPACITY |
  GROUP_DIRTY_SIZE |
  GROUP_DIRTY_VISIBILITY;

export function isHdSurface(): boolean {
  // A preset can advertise 720p while the app still draws on an FHD stage.
  if (getWebDesignWidthFromGlobalAa() !== 1280 || getWebDpiScaleFromGlobalAa() !== 1) return false;
  const metrics = getWebRendererDesignMetricsFromGlobalAa();
  return metrics.width === 1280 && metrics.height === 720;
}

function gridOffset(n: number): number {
  return (n * 1.5 - Math.trunc(n * 1.5)) / 1.5;
}

// On the 1080p Ultra, HD positions and sizes are truncated separately at
// display resolution. Apply the correction in local units to paint alone.
export function hdPaintBox(node: WebSGGroup, left: number, top: number, width: number, height: number) {
  let x = left;
  let y = top;
  let sx = 1;
  let sy = 1;
  for (
    let view: ISGNNode | undefined = node;
    view instanceof WebSGGroup && view._subType !== 'Scene';
    view = view.getParent()
  ) {
    const [ax, ay] = view.scale;
    if (view.rotation !== 0 || ax <= 0 || ay <= 0) {
      // Keep the ordinary CSS transform for rotated or mirrored shapes.
      sx = 0;
      break;
    }
    if (ax !== 1 || ay !== 1) {
      const [cx, cy] = view.scaleRotateCenter;
      x = cx + (x - cx) * ax;
      y = cy + (y - cy) * ay;
      sx *= ax;
      sy *= ay;
    }
    const [dx, dy] = view.translation;
    x += dx;
    y += dy;
  }
  // One local pixel of padding covers one display pixel at this scale.
  if (sx >= 2 / 3 && sy >= 2 / 3) {
    left -= gridOffset(x) / sx;
    top -= gridOffset(y) / sy;
    width -= gridOffset(width * sx) / sx;
    height -= gridOffset(height * sy) / sy;
  }
  // Retain the integer display origin for unscaled sibling fills. Contact
  // must be tested before projecting a shared edge back onto the HD surface.
  const displayX = Math.trunc(x * 1.5);
  const displayY = Math.trunc(y * 1.5);
  return {
    x: left, y: top, width, height,
    unscaled: sx === 1 && sy === 1, displayX, displayY,
    displayRight: displayX + Math.round(width * 1.5),
    displayBottom: displayY + Math.round(height * 1.5),
  };
}

export function xywh({ x, y, width, height }: I2DRectangle, pad = 0): string {
  return `xywh(${pad + x}px ${pad + y}px ${width}px ${height}px)`;
}

export class WebSGGroup extends WebSGNode implements ISGNGroup {
  @sgField childRenderOrder = 'renderLast';
  @sgField clippingRect = [0, 0, 0, 0];
  @sgField enableRenderTracking = false;
  @sgField height = 0;
  @sgField inheritParentOpacity = true;
  @sgField inheritParentTransform = true;
  @sgField muteAudioGuide = false;
  @sgField opacity = 1;
  @sgField renderPass = -1;
  @sgField renderTracking = 'disabled';
  @sgField rotation = 0;
  @sgField scale: [number, number] = [1, 1];
  @sgField scaleRotateCenter: [number, number] = [0, 0];
  @sgField translation: [number, number] = [0, 0];
  @sgField visible = true;
  @sgField width = 0;

  protected _style: CSSStyleDeclaration = {} as CSSStyleDeclaration;

  private pendingVisualDomains = GROUP_DIRTY_NONE;
  private hasScheduledVisualCommit = false;
  private visualCommitVersion = 0;

  private [childOpacity] = 1;
  private [watchesOrigin]?: boolean;
  private [gridClip]?: boolean;
  private readonly [nativeAlias]?: 'RenderableNode';

  constructor(alias?: 'RenderableNode') {
    super();
    if (alias) this[nativeAlias] = alias;
  }

  override get _subType(): string {
    return this[nativeAlias] ?? 'Group';
  }

  override mount() {
    const createsVisualBacking = !this.div;
    if (!this.div) {
      this.div = document.createElement('div');
      this.div.id = this.id;
      this._style = this.div.style;
    }
    if (createsVisualBacking && this.constructor === WebSGGroup) {
      this.pendingVisualDomains |= GROUP_DIRTY_ALL;
    }
    //TODO - check if the parent.div is the parent or not..
    if (this.parent instanceof WebSGGroup) {
      this.parent.div?.appendChild(this.div);
    }
  }

  override setParent(parent: ISGNNode, index?: number): void {
    const old = this.parent;
    const previous = old instanceof WebSGGroup ? old[childOpacity] : 1;
    super.setParent(parent, index);
    if (this[watchesOrigin] && old !== parent) {
      if (parent instanceof WebSGGroup) parent.watchOrigin();
      this.refreshOrigin();
    }
    // Adding a first child or removing the last changes how a translucent
    // leaf paints, and whether a solid Rectangle is an uninterrupted draw.
    if (old instanceof WebSGGroup && !old.children.length && (previous !== 1 || old._subType === 'Rectangle')) {
      old[updateOpacity]();
    }
    if (parent instanceof WebSGGroup && parent.children.length === 1) {
      // A Poster placeholder may differ from its SG opacity in either direction.
      if (parent.opacity !== 1 || parent._style.opacity !== '1' || parent._subType === 'Rectangle') {
        parent[updateOpacity]();
      }
    }
    if (previous !== 1 || (parent instanceof WebSGGroup && parent[childOpacity] !== 1)) {
      this[updateOpacity]();
    }
  }

  override reparent(newParent: ISGNNode, _adjustTransform: boolean): boolean {
    if (!newParent) return false;
    for (let node: ISGNNode | undefined = newParent; node; node = node.getParent()) {
      if (node === this) return false;
    }
    // Use the same attach path as appendChild, including the DOM and opacity.
    return newParent.appendChild(this);
  }

  // CSS opacity flattens a subtree before blending it. Roku multiplies each
  // draw instead. Cache only what the next node must apply, never SG fields.
  [updateOpacity](): void {
    const inherited = this.inheritParentOpacity && this.parent instanceof WebSGGroup
      ? this.parent[childOpacity] : 1;
    const next = this.paintOpacity(this.opacity * inherited, inherited);
    if (next === this[childOpacity]) return;
    this[childOpacity] = next;
    for (const child of this.children) {
      if (child instanceof WebSGGroup && child.parent === this && child.inheritParentOpacity) child[updateOpacity]();
    }
  }

  protected paintOpacity(value: number, _inherited: number): number {
    // Subtypes with their own compound artwork remain a single draw unless
    // they isolate their paint from their SceneGraph children.
    const separate = this.constructor === WebSGGroup && this.children.length > 0;
    this.setStyleValue('opacity', separate ? '1' : String(value));
    return separate ? value : 1;
  }

  override unmount(): void {
    this.cancelScheduledVisualCommit();
    this.pendingVisualDomains = GROUP_DIRTY_NONE;
    if (this.div) {
      this.div.remove();
      this.div = undefined;
      this._style = {} as CSSStyleDeclaration;
    }
  }

  // An HD solid fill depends on the sum of translations above it. Mark
  // only paths to those draws, leaving ordinary Group motion on its fast path.
  protected watchOrigin(): void {
    if (this[watchesOrigin]) return;
    this[watchesOrigin] = true;
    if (this.parent instanceof WebSGGroup) this.parent.watchOrigin();
  }

  protected refreshOrigin(): void {
    if (this[gridClip]) this.applyClippingRect();
    for (const child of this.children) {
      if (child instanceof WebSGGroup && child[watchesOrigin]) child.refreshOrigin();
    }
  }

  protected getDpiScale(): number {
    return getWebDpiScaleFromGlobalAa();
  }

  protected toCssPx(value: number): number {
    return value * this.getDpiScale();
  }

  protected toDesignPx(value: number): number {
    const d = this.getDpiScale();
    return d > 0 ? value / d : value;
  }

  /**
   * Coalesce plain Group field writes until the current synchronous work is
   * complete. Subtypes retain immediate rendering because several of them use
   * render() for operational side effects in addition to visual styling.
   */
  protected override prepareRenderAfterFieldChange(fieldName?: string): void {
    if (
      this[watchesOrigin] && (this.children.length || this[gridClip]) &&
      (fieldName === 'translation' || fieldName === 'rotation' || fieldName === 'scale' || fieldName === 'scaleRotateCenter')
    ) {
      this.refreshOrigin();
    }
    if (this.constructor === WebSGGroup) {
      this.pendingVisualDomains |= this.dirtyDomainsForField(fieldName);
    }
  }

  protected override renderAfterFieldChange(): void {
    if (this.constructor !== WebSGGroup) {
      super.renderAfterFieldChange();
      return;
    }

    if (this.pendingVisualDomains !== GROUP_DIRTY_NONE) {
      this.scheduleVisualCommit();
    }
  }

  private scheduleVisualCommit(): void {
    if (
      this.pendingVisualDomains === GROUP_DIRTY_NONE ||
      this.hasScheduledVisualCommit
    ) {
      return;
    }

    this.hasScheduledVisualCommit = true;
    const version = ++this.visualCommitVersion;
    Promise.resolve().then(() => {
      if (
        this.pendingVisualDomains === GROUP_DIRTY_NONE ||
        !this.hasScheduledVisualCommit ||
        version !== this.visualCommitVersion
      ) {
        return;
      }
      this.render();
    });
  }

  private cancelScheduledVisualCommit(): void {
    if (!this.hasScheduledVisualCommit) {
      return;
    }

    this.hasScheduledVisualCommit = false;
    this.visualCommitVersion++;
  }

  private flushScheduledVisualCommit(): void {
    if (this.pendingVisualDomains !== GROUP_DIRTY_NONE) {
      this.render();
    }
  }

  private flushScheduledVisualCommitHierarchy(): void {
    const parent = this.parent;
    if (parent instanceof WebSGGroup && parent !== this) {
      parent.flushScheduledVisualCommitHierarchy();
    }
    this.flushScheduledVisualCommit();
  }

  render(): void {
    this.cancelScheduledVisualCommit();
    const isInitialRender = !this.div;
    if (!this.div) {
      this.mount();
    }
    if (this.div) {
      const domains = isInitialRender ||
        this.pendingVisualDomains === GROUP_DIRTY_NONE
        ? GROUP_DIRTY_ALL
        : this.pendingVisualDomains;
      if (domains & GROUP_DIRTY_ORIGIN) {
        this.setScaleRotateCenter();
      }
      if (domains & GROUP_DIRTY_TRANSFORM) {
        this.setRotationAndScale();
      }
      if (domains & GROUP_DIRTY_POSITION) {
        this.setPosition();
      }
      if (domains & GROUP_DIRTY_CLIPPING) {
        this.applyClippingRect();
      }
      if (domains & GROUP_DIRTY_OPACITY) {
        this[updateOpacity]();
      }
      if (domains & GROUP_DIRTY_SIZE) {
        const d = this.getDpiScale();
        this.setStyleValue('width', `${this.width * d}px`);
        this.setStyleValue('height', `${this.height * d}px`);
      }
      if (domains & GROUP_DIRTY_VISIBILITY) {
        this.setStyleValue('visibility', this.visible ? 'visible' : 'hidden');
        this.setStyleValue('display', this.visible ? 'block' : 'none');
      }
    }
    this.pendingVisualDomains = GROUP_DIRTY_NONE;
  }

  private dirtyDomainsForField(fieldName?: string): number {
    switch (fieldName) {
      case 'translation':
        return GROUP_DIRTY_POSITION;
      case 'rotation':
      case 'scale':
        return GROUP_DIRTY_TRANSFORM;
      case 'scaleRotateCenter':
        return GROUP_DIRTY_ORIGIN;
      case 'clippingRect':
        return GROUP_DIRTY_CLIPPING;
      case 'opacity':
      case 'inheritParentOpacity':
        return GROUP_DIRTY_OPACITY;
      case 'width':
      case 'height':
        return GROUP_DIRTY_SIZE;
      case 'visible':
        return GROUP_DIRTY_VISIBILITY;
      case 'childRenderOrder':
      case 'enableRenderTracking':
      case 'inheritParentTransform':
      case 'muteAudioGuide':
      case 'renderPass':
      case 'renderTracking':
        return GROUP_DIRTY_NONE;
      default:
        return GROUP_DIRTY_ALL;
    }
  }

  protected setPosition() {
    this.setStyleValue('left', this.toCssPx(this.translation[0]) + 'px');
    this.setStyleValue('top', this.toCssPx(this.translation[1]) + 'px');
    this.setStyleValue('position', 'absolute');
  }

  protected setScaleRotateCenter() {
    const d = this.getDpiScale();
    this.setStyleValue('transformOrigin', `${this.scaleRotateCenter[0] * d}px ${this.scaleRotateCenter[1] * d}px`);
  }

  protected setRotationAndScale() {
    this.applyTransform();
  }

  private applyTransform() {
    this.setStyleValue('transform', `rotate(${(-this.rotation * 180) / Math.PI}deg) scale(${this.scale[0]}, ${this.scale[1]})`);
  }

  protected setStyleValue(property: string, value: string): void {
    const style = this._style as unknown as Record<string, string>;
    // Edge serializes 47.99998px as "48px" before layout reaches the pixel.
    // Let the CSS setter compare the unrounded position on each axis.
    if (property === 'left' || property === 'top' || style[property] !== value) {
      style[property] = value;
    }
  }

  protected applyClippingRect() {
    const [x, y, width, height] = this.clippingRect;
    if (
      width > 0 && height > 0 && (this.constructor === WebSGGroup || this._subType === 'Rectangle') &&
      (this[gridClip] || !this._style.clipPath) && isHdSurface()
    ) {
      this.watchOrigin();
      this[gridClip] = true;
      this.setStyleValue('clip', 'auto');
      this.setStyleValue('clipPath', xywh(hdPaintBox(this, x, y, width, height)));
      return;
    }
    if (this[gridClip]) {
      this[gridClip] = false;
      this.setStyleValue('clipPath', '');
    }
    if (x === 0 && y === 0 && width === 0 && height === 0) {
      this.setStyleValue('clip', 'auto');
    } else {
      const d = this.getDpiScale();
      this.setStyleValue('clip', `rect(${y * d}px, ${(x + width) * d}px, ${(y + height) * d}px, ${x * d}px)`);
    }
  }

  /*******************************************************************
   * Bounds
   *******************************************************************/

  override localBoundingRect(): I2DRectangle {
    this.flushScheduledVisualCommit();
    if (this.div) {
      return {
        x: 0,
        y: 0,
        width: this.toDesignPx(this.div.clientWidth),
        height: this.toDesignPx(this.div.clientHeight),
      };
    } else {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
  }

  override boundingRect(): I2DRectangle {
    this.flushScheduledVisualCommitHierarchy();
    const localRect = this.localBoundingRect();
    const transform = this.div?.getBoundingClientRect();
    const parentTransform = this.parent?.div?.getBoundingClientRect();

    if (transform) {
      let x = transform.left;
      let y = transform.top;

      let width = transform.width;
      let height = transform.height;

      if (parentTransform) {
        const parentRotation = this.parent.rotation;
        const cos = Math.cos(parentRotation);
        const sin = Math.sin(parentRotation);

        const dx = transform.left - parentTransform.left;
        const dy = transform.top - parentTransform.top;

        x = dx * cos + dy * sin;
        y = dy * cos - dx * sin;

        const cos2 = cos * cos;
        const sin2 = sin * sin;

        width = Math.abs((transform.width * cos - transform.height * sin) / (cos2 - sin2));
        height = Math.abs((transform.height * cos - transform.width * sin) / (cos2 - sin2));
      }

      return {
        x: x,
        y: y,
        width: width,
        height: height,
      };
    } else {
      return localRect;
    }
  }

  override sceneBoundingRect(): I2DRectangle {
    this.flushScheduledVisualCommitHierarchy();
    const localRect = this.localBoundingRect();
    const transform = this.div?.getBoundingClientRect();

    if (transform) {
      return {
        x: transform.left,
        y: transform.top,
        width: transform.width,
        height: transform.height,
      };
    } else {
      return localRect;
    }
  }

  override ancestorBoundingRect(ancestor: ISGROSGNode | undefined | null): I2DRectangle {
    this.flushScheduledVisualCommitHierarchy();
    if (!this.div) {
      return this.boundingRect();
    }

    if (ancestor instanceof WebSGGroup) {
      ancestor.flushScheduledVisualCommitHierarchy();
    }

    const ancestorDiv = ancestor?.div;
    if (!ancestorDiv) {
      return this.boundingRect();
    }

    const ancestorRect = ancestorDiv.getBoundingClientRect();
    const sceneRect = this.div.getBoundingClientRect();

    let x = sceneRect.left - ancestorRect.left;
    let y = sceneRect.top - ancestorRect.top;

    let ancestorRotation = 0;
    if (ancestor instanceof WebSGGroup) {
      ancestorRotation = ancestor.rotation;
    }
    const cos = Math.cos(ancestorRotation);
    const sin = Math.sin(ancestorRotation);

    const dx = sceneRect.left - ancestorRect.left;
    const dy = sceneRect.top - ancestorRect.top;

    x = dx * cos + dy * sin;
    y = dy * cos - dx * sin;

    const cos2 = cos * cos;
    const sin2 = sin * sin;

    const width = Math.abs((sceneRect.width * cos - sceneRect.height * sin) / (cos2 - sin2));
    const height = Math.abs((sceneRect.height * cos - sceneRect.width * sin) / (cos2 - sin2));

    return {
      x: x,
      y: y,
      width: width,
      height: height,
    };
  }
}
