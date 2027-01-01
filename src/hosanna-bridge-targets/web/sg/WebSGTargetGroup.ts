import { sgField, sgFieldReadOnly } from '@hs-src/hosanna-bridge-lib/decorators';
import { listFocus } from './sceneGraphMotion';
import { WebSGGroup } from './WebSGGroup';
import { TargetLayout, TargetRect, WebSGTargetSet } from './WebSGTargetSet';

export interface TargetItem {
  view: WebSGGroup;
  update(slot: number, rect: TargetRect, groupFocus: boolean, percent: number, focused: boolean): void;
  dispose(): void;
}

function blend(a: TargetRect, b: TargetRect, t: number): TargetRect {
  if (!t || a === b) return a;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    width: a.width + (b.width - a.width) * t,
    height: a.height + (b.height - a.height) * t,
  };
}

function modulo(index: number, length: number) {
  return ((index % length) + length) % length;
}

// The virtual node owns geometry, movement and the window of live components.
// The preview adapter supplies the XML instance for each entering content item.
export class WebSGTargetGroup extends WebSGGroup {
  @sgField itemComponentName = '';
  @sgField defaultTargetSetFocusIndex = 0;
  @sgField showTargetRects = false;
  @sgField wrap = false;
  @sgField duration = 0.3;
  @sgField easeFunction = 'inOutCubic';
  @sgField advancing = false;
  @sgField reversing = false;
  @sgFieldReadOnly currFocusItemIndex = -1;
  @sgFieldReadOnly currTargetSet?: WebSGTargetSet;
  @sgFieldReadOnly itemFocused = -1;
  @sgFieldReadOnly itemUnfocused = -1;
  @sgFieldReadOnly itemSelected = -1;

  private items = new Map<number, TargetItem>();
  private create?: (index: number, rect: TargetRect) => TargetItem;
  protected count = 0;
  private layout: TargetLayout = { focus: 0, rects: [], color: '' };
  private goal = this.layout;
  private debug?: HTMLDivElement;
  private unlisten?: () => void;
  private frame?: number;
  // Keep a continuous index across wraps; only public indices are reduced.
  private destination = 0;
  private position = 0;
  private moving = false;

  constructor() {
    super();
    this.observeField('defaultTargetSetFocusIndex', () => this.refresh());
    this.observeField('showTargetRects', () => this.drawTargets());
    this.observeField('wrap', () => this.jump(this.targetIndex));
  }

  override get _subType(): string {
    return 'TargetGroup';
  }

  protected get targetIndex(): number {
    return this.count ? modulo(this.destination, this.count) : -1;
  }

  setItems(count: number, create: (index: number, rect: TargetRect) => TargetItem) {
    this.cancelMotion();
    this.items.forEach(item => item.dispose());
    this.items.clear();
    this.create = create;
    this.count = count;
    this.destination = 0;
    this.moving = false;
    this.itemUnfocused = -1;
    this.itemFocused = count ? 0 : -1;
    this.place(0, this.goal);
  }

  setTargetSet(set?: WebSGTargetSet, animate = false) {
    this.unlisten?.();
    this.unlisten = set?.listen(() => this.refresh());
    this.currTargetSet = set;
    this.refresh(animate);
  }

  protected get fallbackFocus(): number {
    return this.defaultTargetSetFocusIndex;
  }

  private refresh(animate = false) {
    this.goal = this.currTargetSet?.layout(this.fallbackFocus) ?? { focus: 0, rects: [], color: '' };
    this.transition(animate);
  }

  override setFocus(on: boolean) {
    const result = super.setFocus(on);
    this.place(this.position, this.layout);
    return result;
  }

  handleKey(key: string): boolean {
    if (key !== 'OK' || this.targetIndex < 0) return false;
    this.itemSelected = this.targetIndex;
    return true;
  }

  jump(index: number, animate = false) {
    if (index < 0 || index >= this.count || !Number.isInteger(index)) return;
    let offset = index - this.targetIndex;
    if (animate && this.wrap) {
      if (this.advancing && offset < 0) offset += this.count;
      if (this.reversing && offset > 0) offset -= this.count;
    }
    this.move(offset, animate);
  }

  protected move(offset: number, animate: boolean, set = this.currTargetSet) {
    this.destination = (this.wrap ? this.destination : this.targetIndex) + offset;
    if (offset !== 0 && !this.moving) {
      this.moving = true;
      this.itemUnfocused = this.itemFocused;
    }
    if (set !== this.currTargetSet) this.setTargetSet(set, animate);
    else this.transition(animate);
  }

  private cancelMotion() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }

  private settle(to: number, end: TargetLayout) {
    this.frame = undefined;
    this.place(to, end);
    // A held-key script can start the next animation from itemFocused.
    // Notify after the final frame, when it is safe to re-enter movement.
    if (this.moving && this.frame === undefined && this.destination === to) {
      this.moving = false;
      this.itemFocused = this.targetIndex;
    }
  }

  private transition(animate: boolean) {
    this.cancelMotion();
    const start = this.position;
    const to = this.destination;
    const from = this.layout;
    // Input can arrive while a row is still expanding. Continue toward its
    // final targets from the last painted geometry when changing items.
    const end = this.goal;
    const duration = this.duration * 1000;
    if (
      !animate ||
      !(duration > 0) ||
      !from.rects.length ||
      from.rects.length !== end.rects.length ||
      (from === end && start === to)
    ) {
      this.settle(to, end);
      return;
    }

    const begin = performance.now();
    const ease = this.easeFunction.toLowerCase();
    const tick = (now: number) => {
      const t = Math.max(0, (now - begin) / duration);
      if (t >= 1) {
        this.settle(to, end);
        return;
      }
      const p =
        ease === 'linear'
          ? t
          : ease === 'outcubic'
            ? listFocus(t)
            : t < 0.5
              ? (1 - listFocus(1 - 2 * t)) / 2
              : (1 + listFocus(2 * t - 1)) / 2;
      const layout =
        from !== end
          ? {
              focus: from.focus + (end.focus - from.focus) * p,
              color: end.color,
              rects: from.rects.map((rect, i) => blend(rect, end.rects[i], p)),
            }
          : from;
      this.frame = requestAnimationFrame(tick);
      this.place(start + (to - start) * p, layout);
    };
    this.frame = requestAnimationFrame(tick);
    this.place(start, from);
  }

  private place(position: number, layout: TargetLayout) {
    this.position = position;
    if (this.layout !== layout) {
      this.layout = layout;
      this.drawTargets();
    }
    const { rects, focus } = layout;
    const first = Math.ceil(position - focus - 1e-8);
    const last = Math.floor(position - focus + rects.length - 1 + 1e-8);
    for (const [i, item] of this.items) {
      if (i < first || i > last || (!this.wrap && (i < 0 || i >= this.count))) {
        item.dispose();
        this.items.delete(i);
      }
    }
    if (this.count && this.create) {
      for (let i = first; i <= last; i++) {
        if (!this.wrap && (i < 0 || i >= this.count)) continue;
        const slot = Math.max(0, Math.min(rects.length - 1, i + focus - position));
        const left = Math.floor(slot);
        const rect = blend(rects[left], rects[Math.ceil(slot)], slot - left);
        let item = this.items.get(i);
        if (!item) {
          item = this.create(modulo(i, this.count), rect);
          this.items.set(i, item);
        }
        const percent = Math.max(0, 1 - Math.abs(position - i));
        item.view.translation = [rect.x, rect.y];
        item.update(slot, rect, this.isFocused, percent, this.isFocused && this.frame === undefined && i === position);
      }
    }
    const current = this.count ? modulo(position, this.count) : -1;
    if (current !== this.currFocusItemIndex) this.currFocusItemIndex = current;
  }

  private drawTargets() {
    if (!this.div || !this.showTargetRects) {
      this.debug?.remove();
      this.debug = undefined;
      return;
    }
    const layer = (this.debug ??= document.createElement('div'));
    if (!layer.parentNode) this.div.prepend(layer);
    const d = this.getDpiScale();
    const { rects, color } = this.layout;
    while (layer.children.length > rects.length) layer.lastElementChild?.remove();
    rects.forEach(({ x, y, width, height }, i) => {
      const box = (layer.children[i] as HTMLDivElement) ?? layer.appendChild(document.createElement('div'));
      Object.assign(box.style, {
        position: 'absolute',
        backgroundColor: color,
        left: x * d + 'px',
        top: y * d + 'px',
        width: width * d + 'px',
        height: height * d + 'px',
      });
    });
  }

  override unmount() {
    this.cancelMotion();
    this.unlisten?.();
    this.items.clear();
    this.debug = undefined;
    super.unmount();
  }
}

export class WebSGTargetList extends WebSGTargetGroup {
  @sgField advanceKey = 'down';
  @sgField reverseKey = 'up';
  focusedTargetSet: (WebSGTargetSet | undefined)[] = [];
  unfocusedTargetSet?: WebSGTargetSet;
  private slot = 0;

  override get _subType(): string {
    return 'TargetList';
  }

  protected override get fallbackFocus(): number {
    const last = this.focusedTargetSet[this.slot]?.focusIndex ?? -1;
    if (this.currTargetSet === this.unfocusedTargetSet && last >= 0) return last;
    return super.fallbackFocus;
  }

  override setFocus(on: boolean) {
    const changed = on !== this.isFocused;
    const result = super.setFocus(on);
    const set = on ? this.focusedTargetSet[this.slot] : this.unfocusedTargetSet;
    if (changed && set && set !== this.currTargetSet) this.setTargetSet(set, true);
    return result;
  }

  override handleKey(key: string): boolean {
    const forward = key.toLowerCase() === this.advanceKey.toLowerCase();
    if (!forward && key.toLowerCase() !== this.reverseKey.toLowerCase()) return super.handleKey(key);
    const step = forward ? 1 : -1;
    const next = this.targetIndex + step;
    if (this.count < 2 || (!this.wrap && (next < 0 || next >= this.count))) return false;
    this.slot = Math.max(0, Math.min(this.focusedTargetSet.length - 1, this.slot + step));
    this.move(step, true, this.focusedTargetSet[this.slot]);
    return true;
  }
}
