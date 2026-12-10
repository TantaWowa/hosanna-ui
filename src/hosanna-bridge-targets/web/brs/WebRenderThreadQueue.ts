/* eslint-disable @typescript-eslint/no-explicit-any */
import { WebBrsComponent } from './WebBrsComponent';

export class WebRenderThreadQueue extends WebBrsComponent {
  constructor() {
    super('WebRenderThreadQueue');
  }
  private handlers: Record<string, string> = {};
  private queue: Array<{ id: string; data: object }> = [];

  AddMessageHandler(message_id: string, handler: string): object {
    this.handlers[message_id] = handler;
    return { message_id, handler };
  }

  PostMessage(message_id: string, data: object) {
    this.queue.push({ id: message_id, data });
    const scene = GetGlobalAA().scene as any;
    const handler = this.handlers[message_id];
    if (scene && typeof scene[handler] === 'function') {
      try {
        scene[handler](data);
      } catch (e) {
        console.error('WebRenderThreadQueue handler error', e);
      }
    }
  }

  CopyMessage(message_id: string, data: object) {
    const copy = (globalThis as any).roUtils.DeepCopy(data);
    this.PostMessage(message_id, copy);
  }

  NumCopies(): number {
    return this.queue.length;
  }
}


