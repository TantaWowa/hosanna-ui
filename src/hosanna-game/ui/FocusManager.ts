import type { GameInput } from '../core/GameInput';
import { GameUiNode } from './GameUiNode';

export class GameUiFocusManager {
  private focusedIndex = 0;
  private focusables: GameUiNode[] = [];

  setRoot(root: GameUiNode): void {
    this.focusables = root.getFocusableNodes();
    if (this.focusedIndex >= this.focusables.length) {
      this.focusedIndex = Math.max(0, this.focusables.length - 1);
    }
  }

  getFocusedNode(): GameUiNode | undefined {
    return this.focusables[this.focusedIndex];
  }

  focusById(id: string): boolean {
    for (let i = 0; i < this.focusables.length; i++) {
      if (this.focusables[i].id === id) {
        this.focusedIndex = i;
        return true;
      }
    }
    return false;
  }

  handleInput(input: GameInput): boolean {
    if (input.release) {
      return false;
    }
    if (input.press && input.isControl('pointer')) {
      for (let index = this.focusables.length - 1; index >= 0; index--) {
        const node = this.focusables[index];
        if (input.x < node.x || input.y < node.y || input.x >= node.x + node.width || input.y >= node.y + node.height) continue;
        this.focusedIndex = index;
        node.handleInput(input);
        return true;
      }
      return false;
    }
    const focused = this.getFocusedNode();
    if (focused?.handleInput(input)) {
      return true;
    }
    if (input.isButton('down') || input.isButton('right')) {
      this.move(1);
      return true;
    }
    if (input.isButton('up') || input.isButton('left')) {
      this.move(-1);
      return true;
    }
    return false;
  }

  private move(delta: number): void {
    if (this.focusables.length === 0) {
      return;
    }
    this.focusedIndex = (this.focusedIndex + delta + this.focusables.length) % this.focusables.length;
  }
}
