import type { TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IAsyncCommand, IAsyncEvent } from '@hs-src/hosanna-ui/async/AsyncApi';

type Observer = (event: { getData: () => IAsyncEvent<unknown> }) => void;

/** SceneGraph field surface used by AsyncCommandQueue for the single default Task. */
export class TaskBridge {
  id = '';
  functionName = '';
  private observer?: Observer;
  private created = false;

  constructor(private readonly send: (command: string) => void) {}

  createTask() {
    if (this.created) throw new Error('This host supports one AsyncManagerTask');
    this.created = true;
    return this;
  }

  observeFieldScoped(field: string, callback: Observer) {
    if (field === 'event') this.observer = callback;
  }

  unobserveFieldScoped(field: string) {
    if (field === 'event') this.observer = undefined;
  }

  set control(control: TaskControl) {
    this.send(JSON.stringify({ control, id: this.id }));
  }

  set command(command: IAsyncCommand<unknown>) {
    this.send(JSON.stringify(command));
  }

  receive(raw: string) {
    if (!this.observer || !raw) return;
    const event: IAsyncEvent<unknown> = JSON.parse(raw);
    this.observer({ getData: () => event });
  }

  dispose() {
    this.observer = undefined;
  }
}
