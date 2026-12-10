import { WebBrsComponent } from './WebBrsComponent';

export class WebRoList extends WebBrsComponent {
  private values: unknown[] = [];
  private index = -1;

  constructor() {
    super('roList');
  }

  AddHead(value: unknown): void { this.values.unshift(value); }
  AddTail(value: unknown): void { this.values.push(value); }
  Append(values: unknown[]): void { this.values.push(...values); }
  Clear(): void { this.values = []; this.index = -1; }
  Count(): number { return this.values.length; }
  Delete(index: number): boolean {
    if (index < 0 || index >= this.values.length) return false;
    this.values.splice(index, 1);
    return true;
  }
  GetEntry(index: number): unknown { return this.values[index]; }
  GetHead(): unknown { this.index = 0; return this.values[0]; }
  GetIndex(): number { return this.index; }
  GetTail(): unknown { this.index = this.values.length - 1; return this.values[this.index]; }
  Peek(): unknown { return this.values[this.values.length - 1]; }
  Pop(): unknown { return this.values.pop(); }
  Push(value: unknown): void { this.values.push(value); }
  RemoveHead(): unknown { return this.values.shift(); }
  RemoveIndex(): unknown { return this.index >= 0 ? this.values.splice(this.index, 1)[0] : undefined; }
  RemoveTail(): unknown { return this.values.pop(); }
  ResetIndex(): boolean { this.index = -1; return true; }
  SetEntry(index: number, value: unknown): void { this.values[index] = value; }
  Shift(): unknown { return this.values.shift(); }
  ToArray(): unknown[] { return this.values.slice(); }
  Unshift(value: unknown): void { this.values.unshift(value); }
  getElements(): unknown[] { return this.ToArray(); }
}
