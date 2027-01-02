import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNLayoutGroup, ISGNNode, SGHorizontalAlignment, SGLayoutDirection, SGVerticalAlignment } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';
import { bounds } from './WebSGNodeBounds';

export class WebSGLayoutGroup extends WebSGGroup implements ISGNLayoutGroup {
  @sgField addItemSpacingAfterChild?: boolean;
  @sgField horizAlignment = SGHorizontalAlignment.Left;
  @sgField itemSpacings = [0];
  @sgField layoutDirection = SGLayoutDirection.Vertical;
  @sgField vertAlignment = SGVerticalAlignment.Top;

  override get _subType(): string {
    return 'LayoutGroup';
  }

  override render(): void {
    super.render();
    this._style.gap = (this.itemSpacings[0] ?? 0) * this.getDpiScale() + 'px';
    this.arrange();
  }

  override appendChild(child: ISGNNode): boolean {
    const added = super.appendChild(child);
    if (added) this.arrange();
    return added;
  }

  override appendChildren(children: ISGNNode[]): boolean {
    const added = super.appendChildren(children);
    this.arrange();
    return added;
  }

  override insertChild(child: ISGNNode, index: number): boolean {
    const inserted = super.insertChild(child, index);
    this.arrange();
    return inserted;
  }

  override removeChild(child: ISGNNode): boolean {
    const removed = super.removeChild(child);
    if (removed) this.arrange();
    return removed;
  }

  arrange(): void {
    const items = this.children.filter((child): child is WebSGGroup =>
      child instanceof WebSGGroup && !!child.div && child.visible
    );
    if (!items.length) return;
    const horizontal = this.layoutDirection.toLowerCase().startsWith('horiz');
    const boxes = items.map(child => bounds(child, true));
    const cross = horizontal ? 'height' : 'width';
    const align = horizontal ? this.vertAlignment : this.horizAlignment;
    const size = Math.max(...boxes.map(box => box[cross]));
    const factor = align === 'center' ? 0.5 : ['right', 'bottom'].includes(align) ? 1 : 0;
    const gaps = this.itemSpacings;
    const gap = (i: number) => gaps[i] ?? gaps[gaps.length - 1] ?? 0;
    // On a vertical stack the origin anchors the entire run, including
    // inter-item spacing. The gap after the last item does not move the run.
    let position = 0;
    if (!horizontal && this.vertAlignment !== 'top') {
      const height = boxes.reduce((sum, box, i) => sum + box.height + (i ? gap(i - 1) : 0), 0);
      if (this.vertAlignment === 'center') position = -height / 2;
      if (this.vertAlignment === 'bottom') position = -height;
    }
    for (const [i, child] of items.entries()) {
      const box = boxes[i];
      const origin = horizontal ? box.y : box.x;
      // Leading alignment cancels the child's own origin. Preserve a
      // signed zero when moving a node, and leave unchanged nodes alone.
      const offset = factor ? (size - box[cross]) * factor - origin : -origin;
      const x = horizontal ? position - box.x : offset;
      const y = horizontal ? offset : position - box.y;
      const [left, top] = child.translation;
      if (left !== x || top !== y) child.translation = [x, y];
      position += (horizontal ? box.width : box.height) + gap(i);
    }
  }
}
