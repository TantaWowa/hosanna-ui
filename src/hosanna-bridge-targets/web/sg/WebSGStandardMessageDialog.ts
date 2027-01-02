import { WebSGStandardModal } from './WebSGStandardModal';

export class WebSGStandardMessageDialog extends WebSGStandardModal {
  declare message: string[];

  constructor() {
    super('standardmessagedialog');
  }
}
