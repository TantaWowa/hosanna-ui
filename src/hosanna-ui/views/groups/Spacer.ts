// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { SpacerViewStruct, Spacer } from '@hs-generated/hosanna-ui/views/groups/Spacer-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { SpacerState } from '@hs-generated/hosanna-ui/views/groups/Spacer-generated-struct';
export { SpacerViewStruct, Spacer };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * SpacerView is a simple view used to add spacing between other views in a layout.
 *
 * @remarks
 * - Does not receive focus.
 * - Can be used to control layout spacing in groups.
 *
 * @example
 * Spacer({
 *   width: 0,
 *   height: 0
 * })
 *   .id('spacer')
 */
@view('Spacer')
export class SpacerView<T extends SpacerState = SpacerState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** Indicates whether the spacer can receive focus. */
  @state canReceiveFocus = false;
  /** Indicates this is not a composite view. */
  compositeView: boolean = false;

  /**
   * Creates the native renderer for this spacer view.
   * @returns The native group renderer instance.
   */
  protected override createRenderer(): R {
    return this.reserveRenderer('Group') as R;
  }
}

