import { AggregateViewTransition } from './AggregateViewTransition';
import { TransitionState } from './TransitionState';

/**
 * Represents a simple transition for an aggregate view.
 * This transition immediately completes without any animation.
 *
 * @remarks
 * This class extends the `AggregateViewTransition` and overrides
 * the `begin` and `transitionWithoutAnimation` methods to provide
 * a simple transition that completes instantly.
 *
 * @example
 * ```typescript
 * const transition = new SimpleTransition();
 * transition.begin();
 * ```
 *
 * @public
 */
export class SimpleTransition extends AggregateViewTransition {
  constructor() {
    super();
  }

  protected begin() {
    console.info('SimpleTransition: begin');
    this.state = TransitionState.InProgress;
    this.progress = 1.0;
    this.transitionWithoutAnimation();
  }
}
