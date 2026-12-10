import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNYBPluginRokuVideo } from '../../../../common/sg-custom-api';
import { WebSgYBPluginGeneric } from './WebSgYBPluginGeneric';

export class WebSgYBPluginRokuVideo extends WebSgYBPluginGeneric implements ISGNYBPluginRokuVideo {
  @sgField taskState: string | undefined = undefined;

  override get _subType(): string {
    return 'YBPluginRokuVideo';
  }

  constructor() {
    super();
  }

  override render(): void { }
  override mount(): void { }
  override unmount(): void { }
}
