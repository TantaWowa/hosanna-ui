import type { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { colorToRgba } from './color';
import { GameUiContext, GameUiNode, GameUiNodeProps } from './GameUiNode';
import { centerTextTopY, createGameUiFont } from './TextMetrics';

export interface TextInputProps extends GameUiNodeProps {
  text?: string;
  placeholder?: string;
  onChange?: (text: string) => void;
  backgroundColor?: string;
  focusedBackgroundColor?: string;
  color?: string | number;
  placeholderColor?: string | number;
  fontSize?: number;
}

export class TextInput extends GameUiNode<TextInputProps> {
  private value: string;

  constructor(props: TextInputProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.TextInput.default', ...props }, context);
    this.value = this.readString('text', props.text ?? '');
  }

  override get canFocus(): boolean {
    return true;
  }

  override measure() {
    if (this.width === 0) this.width = 420;
    if (this.height === 0) this.height = 54;
    return this.bounds;
  }

  draw(screen: GameScreen, isFocused = false): void {
    if (!this.visible) return;
    const background = isFocused
      ? this.readString('focusedBackgroundColor', this.props.focusedBackgroundColor ?? '#1e293b')
      : this.readString('backgroundColor', this.props.backgroundColor ?? '#0f172a');
    const border = isFocused ? '#facc15' : '#475569';
    screen.DrawRect(this.x, this.y, this.width, this.height, colorToRgba(background));
    screen.DrawRect(this.x, this.y, this.width, 2, colorToRgba(border));
    screen.DrawRect(this.x, this.y + this.height - 2, this.width, 2, colorToRgba(border));
    screen.DrawRect(this.x, this.y, 2, this.height, colorToRgba(border));
    screen.DrawRect(this.x + this.width - 2, this.y, 2, this.height, colorToRgba(border));
    const font = createGameUiFont({ size: this.readNumber('fontSize', this.props.fontSize ?? 26) });
    const text = this.value || this.readString('placeholder', this.props.placeholder ?? '');
    const color = this.value ? this.read('color', this.props.color ?? '#ffffff') : this.read('placeholderColor', this.props.placeholderColor ?? '#94a3b8');
    screen.DrawText(text, this.x + 16, centerTextTopY(this.y, this.height, font), colorToRgba(color), font);
  }

  override handleInput(input: GameInput): boolean {
    if (input.release) {
      return false;
    }
    if (input.isButton('back')) {
      this.value = this.value.slice(0, -1);
      this.props.onChange?.(this.value);
      return true;
    }
    return false;
  }

  setText(text: string): void {
    this.value = text;
    this.props.onChange?.(this.value);
  }

  insertText(text: string): void {
    this.value += text;
    this.props.onChange?.(this.value);
  }

  getText(): string {
    return this.value;
  }
}
