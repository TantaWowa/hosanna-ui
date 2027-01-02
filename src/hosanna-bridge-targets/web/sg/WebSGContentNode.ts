import { WebSGNode } from './WebSGNode';
import { ISGNContentNode } from '../../common/sg-api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';

export class WebSGContentNode extends WebSGNode implements ISGNContentNode {
  @sgField uri?: string;
  @sgField title?: string;
  @sgField hdPosterUrl?: string;
  @sgField hdGridPosterUrl?: string;

  override get _subType(): string {
    return 'ContentNode';
  }

  constructor() {
    super();
    console.info('created content node');
  }

  setUri(uri: string): void {
    this.uri = uri;
  }

  setTitle(title: string): void {
    this.title = title;
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
  }
  override mount(): void { }
  override unmount(): void { }
}
