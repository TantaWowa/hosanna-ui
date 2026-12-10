import { HsObservable } from '@hs-src/hosanna-ui/hosanna-api';
import { observableField } from '@hs-src/hosanna-ui/lib/decorators';

/**
 * Stands in for an app-level shared observable, such as shared video player
 * state, that a screen reflects but does not own.
 */
export class ViewModelRigPlayerState extends HsObservable {
  // A stable id lets struct reconciliation compare this by identity.
  id = 'viewModelRigPlayerState';

  @observableField
  position = 0;

  @observableField
  duration = 600;

  @observableField
  title = 'Morning Sessions 4';
}
