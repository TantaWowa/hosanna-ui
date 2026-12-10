import type { GameScreen } from '../core/types';
import { GameUiContext, GameUiNode, GameUiNodeProps } from './GameUiNode';

export interface GroupProps extends GameUiNodeProps {
  children?: GameUiNode[];
  spacing?: number;
  padding?: number;
}

abstract class LinearGroup extends GameUiNode<GroupProps> {
  protected readonly children: GameUiNode[];

  constructor(props: GroupProps, context: GameUiContext) {
    super(props, context);
    this.children = props.children ?? [];
    for (const child of this.children) {
      child.parent = this;
    }
  }

  override draw(screen: GameScreen, focused?: boolean): void {
    if (!this.visible) return;
    for (const child of this.children) {
      child.draw(screen, focused);
    }
  }

  override getFocusableNodes(): GameUiNode[] {
    if (!this.visible || this.disabled) return [];
    return this.children.flatMap((child) => child.getFocusableNodes());
  }

  getChildren(): GameUiNode[] {
    return this.children;
  }
}

export class VGroup extends LinearGroup {
  constructor(props: GroupProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.VGroup.default', ...props }, context);
  }

  override measure() {
    const spacing = this.readNumber('spacing', this.props.spacing ?? 12);
    const padding = this.readNumber('padding', this.props.padding ?? 0);
    let width = 0;
    let height = padding * 2;
    for (let index = 0; index < this.children.length; index++) {
      const child = this.children[index];
      const measured = child.measure();
      width = Math.max(width, measured.width);
      height += measured.height + (index === 0 ? 0 : spacing);
    }
    if (this.width === 0) this.width = width + padding * 2;
    if (this.height === 0) this.height = height;
    return this.bounds;
  }

  override layout(x = this.x, y = this.y): void {
    super.layout(x, y);
    const spacing = this.readNumber('spacing', this.props.spacing ?? 12);
    const padding = this.readNumber('padding', this.props.padding ?? 0);
    let childY = y + padding;
    for (const child of this.children) {
      child.layout(x + padding, childY);
      childY += child.height + spacing;
    }
  }
}

export class HGroup extends LinearGroup {
  constructor(props: GroupProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.HGroup.default', ...props }, context);
  }

  override measure() {
    const spacing = this.readNumber('spacing', this.props.spacing ?? 12);
    const padding = this.readNumber('padding', this.props.padding ?? 0);
    let width = padding * 2;
    let height = 0;
    for (let index = 0; index < this.children.length; index++) {
      const child = this.children[index];
      const measured = child.measure();
      width += measured.width + (index === 0 ? 0 : spacing);
      height = Math.max(height, measured.height);
    }
    if (this.width === 0) this.width = width;
    if (this.height === 0) this.height = height + padding * 2;
    return this.bounds;
  }

  override layout(x = this.x, y = this.y): void {
    super.layout(x, y);
    const spacing = this.readNumber('spacing', this.props.spacing ?? 12);
    const padding = this.readNumber('padding', this.props.padding ?? 0);
    let childX = x + padding;
    for (const child of this.children) {
      child.layout(childX, y + padding);
      childX += child.width + spacing;
    }
  }
}
