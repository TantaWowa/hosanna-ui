// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageParityLabRigViewStruct, ImageParityLabRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageParityLabRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ImageParityLabRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageParityLabRig-generated-struct';
export { ImageParityLabRigViewStruct, ImageParityLabRig };

import { SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const PHOTO_URI = 'pkg:/assets/images/rigs/london.jpg';
const MISSING_URI = 'pkg:/assets/images/does-not-exist-parity-lab.png';
const SLOW_REMOTE_URI = 'https://picsum.photos/seed/hosanna-parity/4000/2500.jpg';
const FAILED_BITMAP_URI = 'pkg:/assets/images/icons/close@res.png';
const LOADING_BITMAP_URI = 'pkg:/assets/images/icons/information-solid@res.png';
const INTRINSIC_URI = 'pkg:/assets/images/icons/eye@res.png';

/**
 * Roku/web verification rig for PARITY.md items 6-8:
 * - blendColor must MULTIPLY per pixel on a photo (not replace it with a flat
 *   silhouette), including the blend alpha channel
 * - failedBitmapUri/loadingBitmapUri must display, with their opacity
 *   multiplying the node opacity
 * - a poster with no width/height must size itself from the bitmap's
 *   intrinsic dimensions once reported by native
 */
@view('ImageParityLabRig')
export class ImageParityLabRigView extends BaseExampleScreenView<ImageParityLabRigState> {
  @state failedStatus = 'None';
  @state slowStatus = 'None';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Image parity lab — blend multiply / placeholders / intrinsic size',
          fontKey: 'LargeBold,34',
          color: '#ffffff',
          width: 1500,
          height: 46,
        }),

        // Section A: blendColor on a photo. Multiply keeps the photo detail
        // (red-tinted photo), replacement semantics would render a flat
        // silhouette. The half-alpha white blend must fade the image itself.
        Label({ text: 'A: photo blend — none | #ff0000 (red multiply, detail must survive) | #ffffff80 (half-alpha white)', color: '#dddddd', width: 1700, height: 34 }),
        HGroup([
          this.photoCell('none'),
          this.photoCell('#ff0000'),
          this.photoCell('#ffffff80'),
        ]).itemSpacing(40),

        // Section B: failed placeholder. Bad uri => failedBitmapUri must show;
        // its opacity multiplies node opacity; no failedBitmapUri => nothing.
        Label({ text: 'B: failed bitmap (bad uri) — opacity 1 | opacity 0.35 | none set  —  status: ' + this.failedStatus, color: this.failedStatus === 'Failed' ? '#ffb3b3' : '#dddddd', width: 1700, height: 34 }),
        HGroup([
          this.failedCell(1, true),
          this.failedCell(0.35, false),
          this.noFailedCell(),
        ]).itemSpacing(40),

        // Section C: loading placeholder for a slow remote + intrinsic sizing.
        HGroup([
          VGroup([
            Label({ text: 'C: loading bitmap (slow 4000px remote) — status: ' + this.slowStatus, color: '#dddddd', width: 860, height: 34 }),
            Group([
              Rectangle({ width: 320, height: 200, color: '#333344ff' }),
              Image({
                imageUri: SLOW_REMOTE_URI,
                width: 320,
                height: 200,
                loadingBitmapUri: LOADING_BITMAP_URI,
                loadingBitmapOpacity: 1,
                onLoadStatusChange: (event) => { this.slowStatus = this.statusText(event.status); },
              }),
            ]),
          ]).itemSpacing(8),
          VGroup([
            Label({ text: 'D: no w/h — must render at bitmap size (yellow 36x36 reference)', color: '#dddddd', width: 760, height: 34 }),
            HGroup([
              Rectangle({ width: 36, height: 36, color: '#ffff00ff' }),
              Image({ imageUri: INTRINSIC_URI }),
            ]).itemSpacing(24),
          ]).itemSpacing(8),
        ]).itemSpacing(60),
      ])
        .itemSpacing(14)
        .translation([100, 60]),
    ];
  }

  private photoCell(blend: string): ViewStruct<ViewState> {
    return Group([
      Rectangle({ width: 300, height: 200, color: '#222222ff' }),
      blend === 'none'
        ? Image({ imageUri: PHOTO_URI, width: 300, height: 200 })
        : Image({ imageUri: PHOTO_URI, width: 300, height: 200, color: blend }),
    ]);
  }

  private failedCell(opacity: number, reportStatus: boolean): ViewStruct<ViewState> {
    return Group([
      Rectangle({ width: 200, height: 120, color: '#333344ff' }),
      Image({
        imageUri: MISSING_URI,
        width: 200,
        height: 120,
        failedBitmapUri: FAILED_BITMAP_URI,
        failedBitmapOpacity: opacity,
        onLoadStatusChange: reportStatus ? (event) => { this.failedStatus = this.statusText(event.status); } : undefined,
      }),
    ]);
  }

  private noFailedCell(): ViewStruct<ViewState> {
    return Group([
      Rectangle({ width: 200, height: 120, color: '#333344ff' }),
      Image({ imageUri: MISSING_URI, width: 200, height: 120 }),
    ]);
  }

  private statusText(status: SGImageLoadStatus): string {
    switch (status) {
      case SGImageLoadStatus.None: return 'None';
      case SGImageLoadStatus.Loading: return 'Loading';
      case SGImageLoadStatus.Ready: return 'Ready';
      case SGImageLoadStatus.Failed: return 'Failed';
      default: return String(status);
    }
  }
}
