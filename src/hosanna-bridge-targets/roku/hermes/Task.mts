import type { IAsyncCommand, IAsyncEvent } from '@hs-src/hosanna-ui/async/AsyncApi';

type Listener = (event: { getData(): IAsyncEvent<unknown> }) => void;
export type Send = (message: object) => void;

// Only the existing HSC AsyncManagerTask installs the generated command map.
export function __hosanna_integrateGeneratedInfo() {}

export class Task {
  id = '';
  functionName = '';
  private listener?: Listener;
  private state = '';

  constructor(private readonly pool: Map<string, Task>, private readonly send: Send) {}

  observeFieldScoped(field: string, callback: Listener) {
    if (field !== 'event') throw new Error('Unknown Task field ' + field);
    this.listener = callback;
    return true;
  }

  unobserveFieldScoped(field: string) {
    if (field === 'event') this.listener = undefined;
  }

  get control() { return this.state; }

  set control(value: string) {
    if (value === 'RUN') {
      if (this.pool.has(this.id)) throw new Error('Duplicate Task ' + this.id);
      this.pool.set(this.id, this);
    } else if (value === 'STOP') {
      this.pool.delete(this.id);
    }
    this.state = value;
    this.send({ task: this.id, control: value });
  }

  set command(command: IAsyncCommand<unknown>) {
    if (__HERMES_DIAGNOSTICS__) console.warn('HS_JS_SEND ' + command.id + ' ' + command.scope + '.' + command.handler);
    this.send({ task: this.id, command });
  }

  receive(data: IAsyncEvent<unknown>) {
    if (__HERMES_DIAGNOSTICS__) console.warn('HS_JS_RECV ' + data.id + ' ' + data.state);
    this.listener?.({ getData: () => data });
  }
}
