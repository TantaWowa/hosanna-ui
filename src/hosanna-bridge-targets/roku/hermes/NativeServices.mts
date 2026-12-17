import type { Send } from './Task.mts';

type Listener = (event: { getData: () => unknown }) => void;

/** Nonvisual, app-owned XML services keep their original BrightScript implementation.
 * CallFunc is fire-and-forget. Use an observed field for asynchronous results. */
export class NativeService {
  private readonly observers = new Map<string, Listener>();
  constructor(readonly handle: number, kind: string, private readonly send: Send) {
    send({ service: handle, create: kind });
  }

  CallFunc(method: string, arg?: unknown) {
    this.send({ service: this.handle, method, arg });
  }

  observeFieldScoped(field: string, callback: Listener) {
    this.observers.set(field.toLowerCase(), callback);
    this.send({ service: this.handle, observe: field });
    return true;
  }

  unobserveFieldScoped(field: string) {
    this.observers.delete(field.toLowerCase());
    this.send({ service: this.handle, unobserve: field });
  }

  notify(field: string, data: unknown) {
    this.observers.get(field.toLowerCase())?.({ getData: () => data });
  }
}

export class NativeServices {
  private readonly nodes = new Map<number, NativeService>();
  readonly global = {
    update: (values: Record<string, unknown>) => {
      for (const key in values) {
        const value = values[key];
        Object.assign(this.global, { [key]: value });
        if (value instanceof NativeService) this.send({ service: value.handle, global: key });
      }
      return true;
    },
  };

  constructor(private readonly send: Send) {}

  create(kind: string) {
    const handle = this.nodes.size + 1;
    const service = new NativeService(handle, kind, this.send);
    this.nodes.set(handle, service);
    return service;
  }

  notify(handle: number, field: string, value: unknown) {
    this.nodes.get(handle)?.notify(field, value);
  }
}
