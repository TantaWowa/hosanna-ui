import { WebSGStandardModal } from './WebSGStandardModal';

export class WebSGStandardPinPadDialog extends WebSGStandardModal {
  declare message: string[];

  constructor() {
    super('standardpinpaddialog');
  }
}
