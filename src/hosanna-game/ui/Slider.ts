/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { colorToRgba } from './color';
import { type GameUiContext, GameUiNode, type GameUiNodeProps } from './GameUiNode';
import { centerTextTopY, createGameUiFont, measureText } from './TextMetrics';

export interface SliderProps extends GameUiNodeProps {
  label?: string;
  minimum?: number;
  maximum?: number;
  step?: number;
  value?: number;
  valueLabels?: string[];
  suffix?: string;
  trackColor?: string | number;
  fillColor?: string | number;
  focusedFillColor?: string | number;
  textColor?: string | number;
  fontSize?: number;
}

/** Remote-friendly scalar slider. Left/right adjust; up/down remain focus navigation. */
export class Slider extends GameUiNode<SliderProps> {
  private value: number;
  private changed = false;

  constructor(props: SliderProps, context: GameUiContext) {
    super({ defaultStyleKey: 'game.ui.Slider.default', ...props }, context);
    this.value = this.clampAndSnap(this.readNumber('value', props.value ?? this.minimum));
  }

  override get canFocus(): boolean {
    return true;
  }

  override measure() {
    if (this.width === 0) this.width = 460;
    if (this.height === 0) this.height = 52;
    return this.bounds;
  }

  draw(screen: GameScreen, isFocused = false): void {
    if (!this.visible) return;
    const font = createGameUiFont({ size: this.readNumber('fontSize', this.props.fontSize ?? 22), bold: isFocused });
    const text = this.displayText();
    const textWidth = measureText(text, font).width;
    const trackX = this.x + Math.min(this.width * 0.58, textWidth + 20);
    const trackWidth = Math.max(30, this.width - (trackX - this.x));
    const trackHeight = 10;
    const trackY = this.y + (this.height - trackHeight) * 0.5;
    const range = this.maximum - this.minimum;
    const ratio = range > 0 ? (this.value - this.minimum) / range : 0;
    screen.DrawText(text, this.x, centerTextTopY(this.y, this.height, font), colorToRgba(this.read('textColor', this.props.textColor ?? '#f8fafc')), font);
    screen.DrawRect(trackX, trackY, trackWidth, trackHeight, colorToRgba(this.read('trackColor', this.props.trackColor ?? '#334155')));
    screen.DrawRect(trackX, trackY, Math.max(2, trackWidth * ratio), trackHeight, colorToRgba(isFocused
      ? this.read('focusedFillColor', this.props.focusedFillColor ?? '#facc15')
      : this.read('fillColor', this.props.fillColor ?? '#38bdf8')));
    const thumbSize = isFocused ? 18 : 14;
    screen.DrawRect(trackX + trackWidth * ratio - thumbSize * 0.5, trackY + trackHeight * 0.5 - thumbSize * 0.5, thumbSize, thumbSize, colorToRgba(isFocused ? '#ffffff' : '#cbd5e1'));
  }

  override handleInput(input: GameInput): boolean {
    if (input.release) return false;
    if (input.isButton('left')) {
      this.setValue(this.value - this.step);
      return true;
    }
    if (input.isButton('right')) {
      this.setValue(this.value + this.step);
      return true;
    }
    return false;
  }

  getValue(): number {
    return this.value;
  }

  setValue(value: number): void {
    const nextValue = this.clampAndSnap(value);
    if (nextValue !== this.value) {
      this.value = nextValue;
      this.changed = true;
    }
  }

  consumeChanged(): boolean {
    const result = this.changed;
    this.changed = false;
    return result;
  }

  private displayText(): string {
    const labels = this.props.valueLabels;
    const labelIndex = Math.round((this.value - this.minimum) / this.step);
    const valueText = labels && labels[labelIndex] !== undefined ? labels[labelIndex] : String(this.value) + (this.props.suffix ?? '');
    return (this.props.label ?? '') + ': ' + valueText;
  }

  private clampAndSnap(value: number): number {
    const clamped = value < this.minimum ? this.minimum : (value > this.maximum ? this.maximum : value);
    const snapped = this.minimum + Math.round((clamped - this.minimum) / this.step) * this.step;
    return snapped < this.minimum ? this.minimum : (snapped > this.maximum ? this.maximum : snapped);
  }

  private get minimum(): number { return this.readNumber('minimum', this.props.minimum ?? 0); }
  private get maximum(): number { return Math.max(this.minimum, this.readNumber('maximum', this.props.maximum ?? 100)); }
  private get step(): number { return Math.max(0.0001, this.readNumber('step', this.props.step ?? 1)); }
}
