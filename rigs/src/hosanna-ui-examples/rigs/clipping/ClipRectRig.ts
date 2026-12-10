// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ClipRectRigViewStruct, ClipRectRig } from '@hs-generated/hosanna-ui-examples/rigs/clipping/ClipRectRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ClipRectRigState } from '@hs-generated/hosanna-ui-examples/rigs/clipping/ClipRectRig-generated-struct';
export { ClipRectRigViewStruct, ClipRectRig };
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

function clippingFrame(x: number, y: number, width: number, height: number): ViewStruct<ViewState> {
  return Group([
    Rectangle({ color: '#1E6BFFFF', width, height: 4 }).translation([x, y]),
    Rectangle({ color: '#1E6BFFFF', width, height: 4 }).translation([x, y + height - 4]),
    Rectangle({ color: '#1E6BFFFF', width: 4, height }).translation([x, y]),
    Rectangle({ color: '#1E6BFFFF', width: 4, height }).translation([x + width - 4, y]),
  ]);
}

function clippingCaseShell(
  title: string,
  rectText: string,
  expectedFrame: ViewStruct<ViewState>,
  content: ViewStruct<ViewState>[],
  x: number,
  y: number,
  cardWidth: number,
  cardHeight: number,
  titleFont: string,
  metaFont: string,
): ViewStruct<ViewState> {
  return Group([
    Rectangle({ color: '#101827FF', width: cardWidth, height: cardHeight }),
    Label({ text: title, color: '#FFFFFFFF', width: cardWidth - 20, height: 28, fontKey: titleFont }).translation([12, 10]),
    Label({ text: rectText, color: '#9CC2FFFF', width: cardWidth - 20, height: 24, fontKey: metaFont }).translation([12, 42]),
    Rectangle({ color: '#2A3345FF', width: cardWidth - 20, height: 1 }).translation([10, 68]),
    ...content,
    expectedFrame,
  ]).translation([x, y]);
}

@view('ClipRectRig')
export class ClipRectRigView extends BaseExampleScreenView<ClipRectRigState> {

/**
 * Visual rig for validating `clippingRect` behaviour on the SG node itself.
 * Every visual SG node extends SGGroup, so each node type must clip itself.
 */
  protected override getViews(): ViewStruct<ViewState>[] {
    const clipWidth = 260;
    const clipHeight = 126;
    const cardWidth = 360;
    const cardHeight = 254;
    const left = 82;
    const top = 104;
    const gapX = 22;
    const gapY = 36;

    const clipRect: [number, number, number, number] = [0, 0, clipWidth, clipHeight];
    const offsetClipRect: [number, number, number, number] = [40, 24, clipWidth, clipHeight];
    const negativeClipRect: [number, number, number, number] = [-28, -18, clipWidth, clipHeight];
    const titleFont = 'pkg:/assets/fonts/Poppins-Medium.ttf,22';
    const metaFont = 'pkg:/assets/fonts/Poppins-Regular.ttf,16';
    const contentFont = 'pkg:/assets/fonts/Poppins-Medium.ttf,24';

    const rows = [top, top + cardHeight + gapY];
    const columns = [
      left,
      left + cardWidth + gapX,
      left + 2 * (cardWidth + gapX),
      left + 3 * (cardWidth + gapX),
    ];

    return [
      Group([
        Label({
          text: 'Native clippingRect diagnostic rig',
          color: '#ffffff',
          width: 1200,
          height: 48,
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,30',
        }).translation([left, 30]),

        clippingCaseShell(
          'Group clips children',
          'clippingRect [0, 0, 260, 126]',
          clippingFrame(0, 78, clipWidth, clipHeight),
          [
            Group([
              Rectangle({ color: '#D24545FF', width: 460, height: 190 }).translation([-72, -24]),
              Label({
                text: 'GROUP CHILD CONTENT MUST NOT ESCAPE THE BLUE BOX',
                color: '#FFFFFFFF',
                width: 640,
                height: 90,
                fontKey: contentFont,
                wrap: true,
              }).translation([-50, 22]),
            ]).translation([0, 78]).clippingRect(clipRect),
          ],
          columns[0]!,
          rows[0]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Rectangle clips itself',
          'clippingRect [0, 0, 260, 126]',
          clippingFrame(0, 78, clipWidth, clipHeight),
          [
            Rectangle({ color: '#2EC971FF', width: 470, height: 210 })
              .translation([0, 78])
              .clippingRect(clipRect),
          ],
          columns[1]!,
          rows[0]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Poster clips itself',
          'clippingRect [0, 0, 260, 126]',
          clippingFrame(0, 78, clipWidth, clipHeight),
          [
            Image({
              id: 'tvClipRectPoster',
              imageUri: 'pkg:/assets/images/video/thumbnail-background-fhd.png',
              width: 520,
              height: 220,
              loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
            }).translation([0, 78]).clippingRect(clipRect),
          ],
          columns[2]!,
          rows[0]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Label clips itself',
          'clippingRect [0, 0, 260, 126]',
          clippingFrame(0, 78, clipWidth, clipHeight),
          [
            Label({
              text: 'LABEL NODE HAS ITS OWN CLIPPING RECT. THIS TEXT SHOULD BE CUT AT THE BLUE FRAME.',
              color: '#FFFFFFFF',
              width: 620,
              height: 180,
              fontKey: contentFont,
              wrap: true,
            }).translation([0, 78]).clippingRect(clipRect),
          ],
          columns[3]!,
          rows[0]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Nested group clips subtree',
          'outer [0, 0, 260, 126], inner unclipped',
          clippingFrame(0, 78, clipWidth, clipHeight),
          [
            Group([
              Group([
                Rectangle({ color: '#7C3AEDFF', width: 520, height: 210 }).translation([-90, -28]),
                Label({
                  text: 'NESTED CHILDREN SHOULD BE CLIPPED BY THE OUTER GROUP ONLY',
                  color: '#FFFFFFFF',
                  width: 560,
                  height: 100,
                  fontKey: contentFont,
                  wrap: true,
                }).translation([-64, 30]),
              ]),
            ]).translation([0, 78]).clippingRect(clipRect),
          ],
          columns[0]!,
          rows[1]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Offset clip origin',
          'clippingRect [40, 24, 260, 126]',
          clippingFrame(40, 102, clipWidth, clipHeight),
          [
            Group([
              Rectangle({ color: '#00A3A3FF', width: 500, height: 220 }).translation([0, 0]),
              Label({
                text: 'ONLY THE REGION STARTING AT LOCAL X40 Y24 SHOULD BE VISIBLE',
                color: '#FFFFFFFF',
                width: 520,
                height: 88,
                fontKey: contentFont,
                wrap: true,
              }).translation([18, 38]),
            ]).translation([0, 78]).clippingRect(offsetClipRect),
          ],
          columns[1]!,
          rows[1]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Negative clip origin',
          'clippingRect [-28, -18, 260, 126]',
          clippingFrame(-28, 60, clipWidth, clipHeight),
          [
            Group([
              Rectangle({ color: '#F97316FF', width: 420, height: 190 }).translation([-58, -34]),
              Label({
                text: 'NEGATIVE ORIGIN SHOULD EXTEND CLIP ABOVE AND LEFT OF NODE ORIGIN',
                color: '#FFFFFFFF',
                width: 480,
                height: 92,
                fontKey: contentFont,
                wrap: true,
              }).translation([-36, 18]),
            ]).translation([0, 78]).clippingRect(negativeClipRect),
          ],
          columns[2]!,
          rows[1]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),

        clippingCaseShell(
          'Child clip inside parent clip',
          'parent [0, 0, 260, 126], child [16, 10, 150, 80]',
          clippingFrame(0, 78, clipWidth, clipHeight),
          [
            Group([
              Rectangle({ color: '#374151FF', width: 420, height: 190 }).translation([-40, -20]),
              Rectangle({ color: '#FF3B7CFF', width: 310, height: 150 })
                .translation([20, 24])
                .clippingRect([16, 10, 150, 80]),
              Label({
                text: 'INNER RECT SHOULD ALSO CLIP',
                color: '#FFFFFFFF',
                width: 360,
                height: 52,
                fontKey: contentFont,
                wrap: true,
              }).translation([24, 34]),
            ]).translation([0, 78]).clippingRect(clipRect),
          ],
          columns[3]!,
          rows[1]!,
          cardWidth,
          cardHeight,
          titleFont,
          metaFont,
        ),
      ]).id('tvClipRectRoot')
    ];
  }
}
