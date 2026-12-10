// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { TagViewStruct, Tag } from '@hs-generated/hosanna-ui/views/controls/Tag-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { TagState } from '@hs-generated/hosanna-ui/views/controls/Tag-generated-struct';
export { TagViewStruct, Tag };

import { view, state } from '../../lib/decorators';
 
import { ViewStruct, ViewState } from '../lib/view-api';

import { BaseView } from '../lib/BaseView';
import { Label } from '../primitives/Label';
import { Image } from '../primitives/Image';
import { ISGNGroup, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AnimationFieldBinding } from '../../lib/animation';

/**
 * TagView is a composite view for displaying a tag with a background and label.
 *
 * @remarks
 * - Renders a background image and a centered label.
 * - Supports custom text, background image, and background color.
 */
@view('Tag')
export class TagView<T extends TagState = TagState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The text to display inside the tag. */
  @state text = 'Tag';

  /** The URI for the tag's background image. */
  @state backgroundUri = 'assets/images/tag-background.png';

  /** The background color for the tag. */
  @state backgroundColor = '#ffffff';

  /** Indicates this is not a composite view. */
  compositeView = false;

  /**
   * Returns the view structure for rendering the tag.
   * @returns An array containing the background image and label.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Image({ id: 'backgroundImage', imageUri: this.backgroundUri, color: this.backgroundColor })
        .size(200, 50),
      Label({ id: 'label', text: this.text })
        .translation([10, 10])
        .fontKey(this.activeStyle?.normal.titleFontKey as string ?? 'theme.fonts.text-bold-16')
        .size(180, 30)
        .horizontalAlignment(SGHorizontalAlignment.Center)
        .verticalAlignment(SGVerticalAlignment.Center)
    ];
  }

  override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (prop === 'backgroundColor') {
      return [{ view: this.getSubView('backgroundImage')!, field: 'color' }];
    }
    return super.getAnimationPropsForStateProperty(prop);
  }
}
