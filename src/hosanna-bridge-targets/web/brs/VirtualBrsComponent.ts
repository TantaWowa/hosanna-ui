import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';

/**
 * `VirtualBrsComponent` serves as the base class for all web versions of RoXXX components.
 * It provides a common structure and shared functionality for these components.
 */
export class VirtualBrsComponent {
  /**
   * The type of the component.
   */
  type: string;

  /**
   * Injected device instance, providing access to device-specific functionality.
   */
  @inject()
  protected hosannaDevice!: IHosannaDevice;

  /**
   * Creates a new instance of `VirtualBrsComponent`.
   * @param type - The type of the component.
   */
  constructor(type: string) {
    this.type = type;
  }

  /**
   * Renders the component.
   * This method can be overridden by subclasses to provide specific rendering logic.
   */
  render(): void {
    // No default implementation
  }
}
