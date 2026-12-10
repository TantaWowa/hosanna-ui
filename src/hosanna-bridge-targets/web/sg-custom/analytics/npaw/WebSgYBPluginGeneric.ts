import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGROAssociativeArray } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNNode } from '../../../../common/sg-api';
import { ISGNYBPluginGeneric } from '../../../../common/sg-custom-api';
import { WebSGTask } from '../../../sg/WebSGTask';

export class WebSgYBPluginGeneric extends WebSGTask implements ISGNYBPluginGeneric {
  @sgField videoplayer: ISGNNode | undefined = undefined;
  @sgField event: ISGROAssociativeArray | undefined = undefined;
  @sgField options: ISGROAssociativeArray | undefined = undefined;
  @sgField updateplayer: ISGROAssociativeArray | undefined = undefined;
  @sgField logging: boolean = false;
  @sgField adevent: ISGROAssociativeArray | undefined = undefined;
  @sgField imaadevent: ISGROAssociativeArray | undefined = undefined;
  @sgField session: ISGROAssociativeArray | undefined = undefined;
  @sgField productAnalytics: ISGROAssociativeArray | undefined = undefined;
  @sgField pingTime: number | undefined = undefined;
  @sgField monitoring: boolean = false;

  override get _subType(): string {
    return 'YBPluginGeneric';
  }

  constructor() {
    super();
  }

  override render(): void { }
  override mount(): void { }
  override unmount(): void { }
}
