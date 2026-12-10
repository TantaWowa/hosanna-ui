import { WebBrsComponent } from './WebBrsComponent';

export const WEB_RO_CONTROL_CODES: Record<string, number> = {
  Backspace: 0,
  Escape: 0,
  ArrowUp: 2,
  ArrowDown: 3,
  ArrowLeft: 4,
  ArrowRight: 5,
  Enter: 6,
  OK: 6,
  r: 7,
  R: 7,
  ',': 8,
  '<': 8,
  '[': 8,
  '.': 9,
  '>': 9,
  ']': 9,
  '*': 10,
  p: 13,
  P: 13,
  ' ': 13,
};

export class WebRoUniversalControlEvent extends WebBrsComponent {
  constructor(private readonly code: number) {
    super('roUniversalControlEvent');
  }

  GetInt(): number {
    return this.code;
  }

  GetKey(): number {
    if (this.IsHeld()) {
      return this.code - 1000;
    }
    if (this.IsRelease()) {
      return this.code - 100;
    }
    return this.code;
  }

  IsPress(): boolean {
    return !this.IsRelease() && !this.IsHeld();
  }

  IsRelease(): boolean {
    return this.code >= 100 && this.code < 1000;
  }

  IsHeld(): boolean {
    return this.code >= 1000;
  }
}
