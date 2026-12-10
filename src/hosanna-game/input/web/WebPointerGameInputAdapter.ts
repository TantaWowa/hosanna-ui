import { GameInput, type GameInputDeviceType } from '../../core/GameInput';
import type { GameInputAdapterContext, GameInputAdapterManager, IGameInputAdapter } from '../GameInputAdapterManager';

interface PointerEventLike {
  button?: number;
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType?: string;
  preventDefault?(): void;
}

export interface WebPointerInputTarget {
  addEventListener(type: string, listener: (event: PointerEventLike) => void): void;
  removeEventListener(type: string, listener: (event: PointerEventLike) => void): void;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
}

/** Maps mouse and touch positions on the scaled canvas back to game coordinates. */
export class WebPointerGameInputAdapter implements IGameInputAdapter {
  readonly name = 'webPointerGameInput';
  enabled = true;
  private manager?: GameInputAdapterManager;
  private now: () => number = () => 0;
  private activePointerId = -1;
  private readonly down = (event: PointerEventLike): void => this.onPointerDown(event);
  private readonly move = (event: PointerEventLike): void => this.onPointerMove(event);
  private readonly up = (event: PointerEventLike): void => this.onPointerUp(event);

  constructor(
    private readonly target: WebPointerInputTarget,
    private readonly logicalWidth: number,
    private readonly logicalHeight: number,
  ) {}

  attach(manager: GameInputAdapterManager, context?: GameInputAdapterContext): void {
    this.manager = manager;
    this.now = context?.now ?? this.now;
    this.target.addEventListener('pointerdown', this.down);
    this.target.addEventListener('pointermove', this.move);
    this.target.addEventListener('pointerup', this.up);
    this.target.addEventListener('pointercancel', this.up);
  }

  detach(): void {
    this.target.removeEventListener('pointerdown', this.down);
    this.target.removeEventListener('pointermove', this.move);
    this.target.removeEventListener('pointerup', this.up);
    this.target.removeEventListener('pointercancel', this.up);
    this.manager = undefined;
    this.activePointerId = -1;
  }

  private onPointerDown(event: PointerEventLike): void {
    if (!this.enabled || this.activePointerId >= 0 || (event.button ?? 0) !== 0) return;
    this.activePointerId = event.pointerId;
    event.preventDefault?.();
    this.target.setPointerCapture?.(event.pointerId);
    this.dispatch(event, 'press');
  }

  private onPointerMove(event: PointerEventLike): void {
    if (!this.enabled || event.pointerId !== this.activePointerId) return;
    event.preventDefault?.();
    this.dispatch(event, 'held');
  }

  private onPointerUp(event: PointerEventLike): void {
    if (event.pointerId !== this.activePointerId) return;
    event.preventDefault?.();
    this.dispatch(event, 'release');
    this.target.releasePointerCapture?.(event.pointerId);
    this.activePointerId = -1;
  }

  private dispatch(event: PointerEventLike, kind: 'press' | 'held' | 'release'): void {
    const bounds = this.target.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const x = (event.clientX - bounds.left) * this.logicalWidth / bounds.width;
    const y = (event.clientY - bounds.top) * this.logicalHeight / bounds.height;
    const deviceType: GameInputDeviceType = event.pointerType === 'touch' ? 'touch' : 'mouse';
    this.manager?.dispatchInput(new GameInput({
      buttonCode: 6,
      button: 'ok',
      press: kind === 'press',
      held: kind === 'held',
      release: kind === 'release',
      x,
      y,
      sourceAdapter: this.name,
      deviceType,
      timestamp: this.now(),
      control: 'pointer',
    }));
  }
}
