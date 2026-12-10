// hs:exclude-from-platform roku
import { EmulatedKeyRef } from './EmulatedKeyboardView';
import { EmulatedKeyDef } from './keyboard-layout-types';

export type TvFocusDirection = 'up' | 'down' | 'left' | 'right';

export interface TvFocusCallbacks {
  onSelectKey(def: EmulatedKeyDef): void;
  onSelectButton(index: number): void;
  /** Focus moved above the top grid row — caller refocuses the text field. */
  onExitTop(): void;
}

const FOCUS_CLASS = 'hsk-focused';

/**
 * Remote-arrow focus model for TV keyboard skins: a key grid (row-major, ragged rows allowed)
 * stacked above a vertical button list. Up from the first row exits to the input field.
 */
export class TvKeyboardFocusController {
  private zone: 'grid' | 'buttons' = 'grid';
  private row = 0;
  private col = 0;
  private buttonIndex = 0;

  constructor(
    private getRows: () => EmulatedKeyRef[][],
    private buttons: HTMLElement[],
    private callbacks: TvFocusCallbacks
  ) {}

  get activeZone(): 'grid' | 'buttons' {
    return this.zone;
  }

  enterFromTop(): void {
    this.zone = 'grid';
    this.row = 0;
    this.col = 0;
    this.applyFocus();
  }

  clearFocus(): void {
    for (const rowRefs of this.getRows()) {
      for (const ref of rowRefs) {
        ref.element.classList.remove(FOCUS_CLASS);
      }
    }
    for (const button of this.buttons) {
      button.classList.remove(FOCUS_CLASS);
    }
  }

  /** Re-clamps and re-applies focus after the active page changed. */
  refresh(): void {
    const rows = this.getRows();
    if (this.zone === 'grid') {
      this.row = Math.min(this.row, Math.max(0, rows.length - 1));
      this.clampCol(rows);
    }
    this.applyFocus();
  }

  move(direction: TvFocusDirection): void {
    const rows = this.getRows();
    if (this.zone === 'grid') {
      if (direction === 'left') {
        this.col = Math.max(0, this.col - 1);
      } else if (direction === 'right') {
        this.col = Math.min(this.rowLength(rows, this.row) - 1, this.col + 1);
      } else if (direction === 'up') {
        if (this.row === 0) {
          this.clearFocus();
          this.callbacks.onExitTop();
          return;
        }
        this.row--;
        this.clampCol(rows);
      } else {
        if (this.row >= rows.length - 1) {
          if (this.buttons.length > 0) {
            this.zone = 'buttons';
            this.buttonIndex = Math.min(this.buttonIndex, this.buttons.length - 1);
          }
        } else {
          this.row++;
          this.clampCol(rows);
        }
      }
      this.applyFocus();
      return;
    }
    // buttons zone — vertical list
    if (direction === 'up') {
      if (this.buttonIndex === 0) {
        this.zone = 'grid';
        this.row = Math.max(0, rows.length - 1);
        this.clampCol(rows);
      } else {
        this.buttonIndex--;
      }
    } else if (direction === 'down') {
      this.buttonIndex = Math.min(this.buttons.length - 1, this.buttonIndex + 1);
    }
    this.applyFocus();
  }

  select(): void {
    if (this.zone === 'grid') {
      const rows = this.getRows();
      const ref = rows[this.row]?.[this.col];
      if (ref) {
        this.callbacks.onSelectKey(ref.def);
      }
      return;
    }
    this.callbacks.onSelectButton(this.buttonIndex);
  }

  private rowLength(rows: EmulatedKeyRef[][], row: number): number {
    return rows[row]?.length ?? 0;
  }

  private clampCol(rows: EmulatedKeyRef[][]): void {
    this.col = Math.min(this.col, Math.max(0, this.rowLength(rows, this.row) - 1));
  }

  private applyFocus(): void {
    this.clearFocus();
    if (this.zone === 'grid') {
      const ref = this.getRows()[this.row]?.[this.col];
      ref?.element.classList.add(FOCUS_CLASS);
      return;
    }
    this.buttons[this.buttonIndex]?.classList.add(FOCUS_CLASS);
  }
}
