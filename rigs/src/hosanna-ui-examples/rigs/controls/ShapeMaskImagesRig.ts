// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ShapeMaskImagesRigViewStruct, ShapeMaskImagesRig } from '@hs-generated/hosanna-ui-examples/rigs/controls/ShapeMaskImagesRig-generated-struct';

export { ShapeMaskImagesRigViewStruct, ShapeMaskImagesRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Mask } from '@hs-src/hosanna-ui/views/groups/Mask';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ShapeMaskImagesRigState extends ViewState {
}

/**
 * ShapeMaskImagesRig - real images clipped by theme.shapes mask styles.
 *
 * Photo examples use remote poster URLs (the local splash/logo jpgs are
 * excluded from the Roku package by hsconfig-roku.*), plus one packaged
 * local asset (video thumbnail background) so a pkg: image is covered too.
 *
 * Expected on all platforms (±1px AA parity contract):
 * - photo clipped to a 40px rounded rect
 * - photo clipped to a true circle (avatar)
 * - photo clipped to a pill banner
 * - packaged pkg: image clipped to a 40px rounded rect
 */
@view('ShapeMaskImagesRig')
export class ShapeMaskImagesRigView extends BaseExampleScreenView<ShapeMaskImagesRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        text: 'Images inside shape masks (rounded / circle / pill)',
        font: 'font:MediumSystemFont',
        color: '#ffffff',
        translation: [300, 60],
      }),

      // Photo inside rounded rect
      Mask([
        Image({
          imageUri: 'https://via.assets.so/movie.png?id=1&q=95&w=400&h=225',
          width: 400,
          height: 225,
        })
      ])
        .shapeStyle('maskRounded')
        .maskSize([400, 225])
        .translation([300, 140]),

      // Photo avatar: circle crop
      Mask([
        Image({
          imageUri: 'https://via.assets.so/movie.png?id=2&q=95&w=200&h=200',
          width: 200,
          height: 200,
        })
      ])
        .shapeStyle('maskCircle')
        .maskSize([200, 200])
        .translation([800, 140]),

      // Photo pill banner. The image exactly fills the mask rect: content
      // outside the rect keeps per-platform bitmap-mask semantics (Roku
      // extends edge pixels; web hides) — see DESIGN.md Boundaries.
      Mask([
        Image({
          imageUri: 'https://via.assets.so/movie.png?id=3&q=95&w=500&h=120',
          width: 500,
          height: 120,
        })
      ])
        .shapeStyle('maskPill')
        .maskSize([500, 120])
        .translation([700, 460]),

      // Packaged pkg: image inside rounded rect
      Mask([
        Image({
          imageUri: 'pkg:/assets/images/video/thumbnail-background-fhd.png',
          width: 300,
          height: 150,
        })
      ])
        .shapeStyle('maskRounded')
        .maskSize([300, 150])
        .translation([300, 460]),
    ];
  }
}
