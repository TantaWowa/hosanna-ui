/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { colorToRgba } from './color';
import { GameUiContext, GameUiNode, GameUiNodeProps } from './GameUiNode';
import { centerTextTopY, createGameUiFont, measureText } from './TextMetrics';

export interface ButtonProps extends GameUiNodeProps {
  text?: string;
  backgroundColor?: string;
  focusedBackgroundColor?: string;
  color?: string | number;
  focusedColor?: string | number;
  borderColor?: string;
  focusedBorderColor?: string;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  paddingX?: number;
}

export class Button extends GameUiNode<ButtonProps> {
  constructor(props: ButtonProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.Button.default', ...props }, context);
  }

  override get canFocus(): boolean {
    return true;
  }

  override measure() {
    const font = this.font;
    const measured = measureText(this.text, font);
    const paddingX = this.readNumber('paddingX', this.props.paddingX ?? 28);
    if (this.width === 0) this.width = measured.width + paddingX * 2;
    if (this.height === 0) this.height = Math.max(48, measured.height + 20);
    return this.bounds;
  }

  draw(screen: GameScreen, isFocused = false): void {
    if (!this.visible) return;
    const background = isFocused
      ? this.readString('focusedBackgroundColor', this.props.focusedBackgroundColor ?? '#ffffff')
      : this.readString('backgroundColor', this.props.backgroundColor ?? '#1f2937');
    const border = isFocused
      ? this.readString('focusedBorderColor', this.props.focusedBorderColor ?? '#facc15')
      : this.readString('borderColor', this.props.borderColor ?? '#475569');
    screen.DrawRect(this.x, this.y, this.width, this.height, colorToRgba(background));
    screen.DrawRect(this.x, this.y, this.width, 3, colorToRgba(border));
    screen.DrawRect(this.x, this.y + this.height - 3, this.width, 3, colorToRgba(border));
    screen.DrawRect(this.x, this.y, 3, this.height, colorToRgba(border));
    screen.DrawRect(this.x + this.width - 3, this.y, 3, this.height, colorToRgba(border));

    const font = this.font;
    const measured = measureText(this.text, font);
    const color = isFocused
      ? this.read('focusedColor', this.props.focusedColor ?? '#0f172a')
      : this.read('color', this.props.color ?? '#ffffff');
    screen.DrawText(
      this.text,
      this.x + Math.max(0, (this.width - measured.width) / 2),
      centerTextTopY(this.y, this.height, font),
      colorToRgba(color, 0xffffffff),
      font
    );
  }

  override handleInput(input: GameInput): boolean {
    if (input.release || !input.isButton('ok')) {
      return false;
    }
    return true;
  }

  private get text(): string {
    return this.readString('text', this.props.text ?? '');
  }

  private get font() {
    return createGameUiFont({
      family: this.readString('fontFamily', this.props.fontFamily ?? 'Arial'),
      size: this.readNumber('fontSize', this.props.fontSize ?? 30),
      bold: this.read('bold', this.props.bold ?? true) === true,
    });
  }
}
