import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { IEvent } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNStandardDialog } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';

export class WebSGStandardDialog extends WebSGGroup implements ISGNStandardDialog {
  @sgField buttonFocused: number = 0;
  @sgField buttonSelected: number = 0;
  @sgField close: boolean = false;
  @sgField height: number = 0;
  @sgField palette: unknown = {};
  @sgField wasClosed: IEvent = { addHandler: () => {}, removeHandler: () => {} };
  @sgField width: number = 0;
}
