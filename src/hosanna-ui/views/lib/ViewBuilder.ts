import { BaseView } from './BaseView';
import { InstancePool } from '../../lib/InstancePool';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewState } from './view-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';

/**
 * The `ViewBuilder` class is responsible for creating and releasing views.
 * It uses an `InstancePool` to manage reusable instances of views.
 */
export class ViewBuilder {
  @inject({ eager: true }) instancePool!: InstancePool;

  constructor() {
    console.info('Created ViewBuilder');
  }

  /**
   * Creates a view of the specified class and initializes it with the given state.
   * @template T - The type of the view.
   * @param {new () => T} viewClass - The class of the view to create.
   * @param {any} initialState - The initial state to set on the view.
   * @returns {T} The created view.
   */
  createView<T extends BaseView<ViewState, ISGNGroup>>(viewClass: new () => T, initialState: ViewState): T {
    const view = this.instancePool.get<T>(viewClass.name, viewClass);
    view.recycle(initialState);
    return view as T;
  }

  /**
   * Releases the specified view back into the instance pool.
   * @param {BaseView<ViewState, ISGNGroup>} view - The view to release.
   */
  release(view: BaseView<ViewState, ISGNGroup>) {
    this.instancePool.release(view);
  }
}
