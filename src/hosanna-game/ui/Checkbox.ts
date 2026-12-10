import type { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { colorToRgba } from './color';
import { GameUiContext, GameUiNode, GameUiNodeProps } from './GameUiNode';
import { centerTextTopY, createGameUiFont } from './TextMetrics';

export interface CheckboxProps extends GameUiNodeProps {
  text?: string;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  color?: string | number;
  boxColor?: string;
  focusedBoxColor?: string;
  checkColor?: string | number;
  fontSize?: number;
}

export class Checkbox extends GameUiNode<CheckboxProps> {
  private checked: boolean;

  constructor(props: CheckboxProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.Checkbox.default', ...props }, context);
    this.checked = this.read('checked', props.checked ?? false) === true;
  }

  override get canFocus(): boolean {
    return true;
  }

  override measure() {
    if (this.width === 0) this.width = 360;
    if (this.height === 0) this.height = 48;
    return this.bounds;
  }

  draw(screen: GameScreen, isFocused = false): void {
    if (!this.visible) return;
    const boxSize = Math.min(36, this.height);
    const boxColor = isFocused
      ? this.readString('focusedBoxColor', this.props.focusedBoxColor ?? '#facc15')
      : this.readString('boxColor', this.props.boxColor ?? '#334155');
    const boxY = this.y + (this.height - boxSize) / 2;
    screen.DrawRect(this.x, boxY, boxSize, boxSize, colorToRgba(boxColor));
    screen.DrawRect(this.x, boxY, boxSize, 2, colorToRgba('#94a3b8'));
    screen.DrawRect(this.x, boxY + boxSize - 2, boxSize, 2, colorToRgba('#94a3b8'));
    screen.DrawRect(this.x, boxY, 2, boxSize, colorToRgba('#94a3b8'));
    screen.DrawRect(this.x + boxSize - 2, boxY, 2, boxSize, colorToRgba('#94a3b8'));
    if (this.checked) {
      const font = createGameUiFont({ size: boxSize - 6, bold: true });
      screen.DrawText('X', this.x + 8, centerTextTopY(this.y, this.height, font), colorToRgba(this.read('checkColor', this.props.checkColor ?? '#0f172a')), font);
    }
    const font = createGameUiFont({ size: this.readNumber('fontSize', this.props.fontSize ?? 26) });
    screen.DrawText(this.readString('text', this.props.text ?? ''), this.x + boxSize + 14, centerTextTopY(this.y, this.height, font), colorToRgba(this.read('color', this.props.color ?? '#ffffff')), font);
  }

  override handleInput(input: GameInput): boolean {
    if (input.release || !input.isButton('ok')) {
      return false;
    }
    this.checked = !this.checked;
    this.props.onChange?.(this.checked);
    return true;
  }

  isChecked(): boolean {
    return this.checked;
  }
}
