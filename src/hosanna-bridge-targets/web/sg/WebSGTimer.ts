import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { ISGNTimer } from '../../common/sg-api';
import { WebSGNode } from './WebSGNode';

// Detached script timers still belong to the scene that created them.
// Only running timers need a strong reference until the host closes.
const active = new WeakMap<object, Set<WebSGTimer>>();

function timersFor(owner: object) {
  let timers = active.get(owner);
  if (!timers) active.set(owner, (timers = new Set()));
  return timers;
}

export class WebSGTimer extends WebSGNode implements ISGNTimer {
  @sgField duration = 1;
  @sgField repeat = false;
  override focusable = false;

  private readonly owner = this.getScene() ?? GetGlobalAA();
  private readonly timers = timersFor(this.owner);
  private frame?: number;
  private timeout?: ReturnType<typeof setTimeout>;
  private deadline = 0;

  constructor() {
    super();
    this.customFields.control = 'none';
    this.customFields.fire = undefined;
  }

  override get _subType(): string {
    return 'Timer';
  }

  // Ultra 4850X, OS 16.0.4: fire is a notification with invalid data.
  get fire(): undefined {
    return undefined;
  }

  get control(): string {
    return this.customFields.control;
  }

  set control(value: string) {
    // Main can retain a handle after its screen closes and another opens.
    if (active.get(this.owner) !== this.timers) return;
    const command = value.toLowerCase();
    this.cancel();
    this.customFields.control = ['start', 'stop', 'none'].includes(command) ? command : '';
    if (command === 'start') {
      this.timers.add(this);
      this.schedule();
    }
    this.nodeFieldObserverManager.notifyChange('control', this.control);
  }

  private schedule() {
    const delay = this.duration > 0 ? Math.max(1, Math.round(this.duration * 1000)) : 0;
    this.deadline = Math.floor(performance.now()) + delay;
    // A zero-duration timer still yields a frame. Longer intervals need
    // no animation loop, even when the scene has nothing else to draw.
    if (delay === 0) this.frame = requestAnimationFrame(this.tick);
    else this.timeout = setTimeout(this.tick, Math.min(delay, 0x7fffffff));
  }

  private readonly tick = () => {
    this.frame = undefined;
    this.timeout = undefined;
    const now = Math.floor(performance.now());
    if (now < this.deadline) {
      this.timeout = setTimeout(this.tick, Math.min(this.deadline - now, 0x7fffffff));
      return;
    }
    const repeat = this.repeat;
    this.nodeFieldObserverManager.notifyChange('fire', undefined);
    if (this.control !== 'start') return;
    // Fire sees start. A restart with a later deadline survives automatic
    // stop. A zero restart can fall in the same millisecond as this fire.
    if (!repeat && this.deadline <= now) this.control = 'stop';
    else if (this.frame === undefined && this.timeout === undefined) this.schedule();
  };

  private cancel() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    if (this.timeout !== undefined) clearTimeout(this.timeout);
    this.frame = undefined;
    this.timeout = undefined;
    this.timers.delete(this);
  }

  override unmount() {
    this.cancel();
    this.customFields.control = 'stop';
  }

  static close(owner: object) {
    active.get(owner)?.forEach(timer => timer.unmount());
    active.delete(owner);
  }
}
