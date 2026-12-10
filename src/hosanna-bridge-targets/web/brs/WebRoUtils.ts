/* eslint-disable @typescript-eslint/no-explicit-any */
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoUtils extends WebBrsComponent {
  constructor() {
    super('WebRoUtils');
  }
  DeepCopy<T>(obj: T): T {
    try {
      const sc: any = (globalThis as any).structuredClone;
      return sc ? sc(obj) : JSON.parse(JSON.stringify(obj));
    } catch {
      return JSON.parse(JSON.stringify(obj));
    }
  }

  IsSameObject(a: unknown, b: unknown): boolean {
    return a === b;
  }
}


