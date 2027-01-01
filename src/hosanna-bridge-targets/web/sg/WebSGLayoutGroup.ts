import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNLayoutGroup, SGHorizontalAlignment, SGLayoutDirection, SGVerticalAlignment } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';

export class WebSGLayoutGroup extends WebSGGroup implements ISGNLayoutGroup {
  @sgField addItemSpacingAfterChild?: boolean;
  @sgField horizAlignment = SGHorizontalAlignment.Left;
  @sgField itemSpacings = [0];
  @sgField layoutDirection = SGLayoutDirection.Vertical;
  @sgField vertAlignment = SGVerticalAlignment.Top;


  override get _subType(): string {
    return 'LayoutGroup';
  }

  constructor() {
    super();
    console.info('created layout group');
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    if (this.div) {
      const d = this.getDpiScale();
      //this div should be laying it's children out using flex direction
      this.div.style.left = this.translation[0] * d + 'px';
      this.div.style.top = this.translation[1] * d + 'px';
      this.div.style.position = 'absolute';
      this.div.style.width = `${this.width * d}px`;
      this.div.style.height = `${this.height * d}px`;
      this.div.style.display = 'flex';
      this.div.style.flexDirection = 'row'; // Or 'column' for VGroup
      this.div.style.justifyContent = this.horizAlignment;
      this.div.style.alignItems = this.vertAlignment;
      this.div.style.gap = (this.itemSpacings[0] ?? 0) * d + 'px';
      // Ensure the container itself is positioned correctly if needed
      this.div.style.position = 'relative';
    }
  }
}
