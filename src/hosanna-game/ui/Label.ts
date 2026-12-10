/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '../core/types';
import { colorToRgba } from './color';
import { GameUiContext, GameUiNode, GameUiNodeProps } from './GameUiNode';
import { centerTextTopY, createGameUiFont, measureText } from './TextMetrics';

export interface LabelProps extends GameUiNodeProps {
  text?: string;
  color?: string | number;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  horizontalAlignment?: 'left' | 'center' | 'right';
}

export class Label extends GameUiNode<LabelProps> {
  constructor(props: LabelProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.Label.default', ...props }, context);
  }

  override measure() {
    const text = this.text;
    const size = measureText(text, this.font);
    if (this.width === 0) this.width = size.width;
    if (this.height === 0) this.height = size.height;
    return this.bounds;
  }

  draw(screen: GameScreen, _isFocused = false): void {
    if (!this.visible) return;
    const font = this.font;
    const text = this.text;
    const measured = measureText(text, font);
    const align = this.readString('horizontalAlignment', this.props.horizontalAlignment ?? 'left');
    const x = align === 'center'
      ? this.x + Math.max(0, (this.width - measured.width) / 2)
      : align === 'right'
        ? this.x + Math.max(0, this.width - measured.width)
        : this.x;
    const y = centerTextTopY(this.y, this.height, font);
    screen.DrawText(text, x, y, colorToRgba(this.read('color', this.props.color), 0xffffffff), font);
  }

  private get text(): string {
    return this.readString('text', this.props.text ?? '');
  }

  private get font() {
    return createGameUiFont({
      family: this.readString('fontFamily', this.props.fontFamily ?? 'Arial'),
      size: this.readNumber('fontSize', this.props.fontSize ?? 28),
      bold: this.read('bold', this.props.bold ?? false) === true,
      italic: this.read('italic', this.props.italic ?? false) === true,
    });
  }
}
