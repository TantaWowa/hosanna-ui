// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewInlineConstraintsRigViewStruct, CollectionViewInlineConstraintsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewInlineConstraintsRig-generated-struct';
export { CollectionViewInlineConstraintsRigViewStruct, CollectionViewInlineConstraintsRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { CollectionViewDeviceFragmentConstraintsRigView } from './CollectionViewDeviceFragmentConstraintsRig';

@view('CollectionViewInlineConstraintsRig')
export class CollectionViewInlineConstraintsRigView extends CollectionViewDeviceFragmentConstraintsRigView {
  protected override getRigTitle(): string {
    return 'CollectionView Inline Constraints';
  }

  protected override createFragmentCellStyle(): Record<string, unknown> {
    return {
      $supportsDataMap: true,
      views: {
        base: [
          {
            id: 'backgroundPoster',
            subType: 'Poster',
            uri: '${data.imageUrl}',
            loadDisplayMode: 'scaleToFill',
            width: '{{constraint.fillX(cell.left, cell.right, 0, 0, 0)}}',
            height: '{{constraint.fillY(cell.top, cell.bottom, 0, 0, 0)}}',
          },
          {
            id: 'titleLabel',
            subType: 'Label',
            text: '${data.title}',
            width: '{{constraint.fillX(cell.left, cell.right, 18, 18, { priority: 10, min: 120 })}}',
            height: 40,
            translation: [
              '{{constraint.pin(left, cell.left, 18, 10)}}',
              '{{constraint.pin(top, cell.top, 18, 10)}}',
            ],
            fontKey: '~theme.fonts.text-bold-16',
            color: '#ffffff',
            wrap: false,
            maxLines: 1,
          },
          {
            id: 'bottomPanel',
            subType: 'Rectangle',
            color: '#000000',
            opacity: 0.5,
            width: '{{constraint.fillX(cell.left, cell.right, 0, 0, 20)}}',
            height: 132,
            translation: [0, '{{constraint.pin(bottom, cell.bottom, 0, 20)}}'],
          },
          {
            id: 'descriptionLabel',
            subType: 'Label',
            text: '${data.description}',
            width: '{{constraint.fillX(bottomPanel.left, icon1.left, 18, 14, { priority: 60, max: 360 })}}',
            height: 72,
            translation: [
              '{{constraint.pin(left, bottomPanel.left, 18, 50)}}',
              '{{constraint.pin(top, bottomPanel.top, 18, 50)}}',
            ],
            fontKey: '~theme.fonts.text-regular-16',
            color: '#ffffff',
            wrap: true,
            maxLines: 3,
          },
          {
            id: 'icon1',
            subType: 'Rectangle',
            color: '#f5c84b',
            width: 28,
            height: 28,
            translation: [
              '{{constraint.pin(right, icon2.left, -10, 40)}}',
              '{{constraint.pin(centerY, icon2.centerY, 0, 40)}}',
            ],
          },
          {
            id: 'icon2',
            subType: 'Rectangle',
            color: '#6be675',
            width: 28,
            height: 28,
            translation: [
              '{{constraint.pin(right, icon3.left, -10, 30)}}',
              '{{constraint.pin(centerY, icon3.centerY, 0, 30)}}',
            ],
          },
          {
            id: 'icon3',
            subType: 'Rectangle',
            color: '#6ea8ff',
            width: 28,
            height: 28,
            translation: [
              '{{constraint.pin(right, bottomPanel.right, -18, 25)}}',
              '{{constraint.pin(top, bottomPanel.top, 22, 25)}}',
            ],
          },
          {
            id: 'cellBorder',
            subType: 'Poster',
            uri: 'pkg:/assets/images/focus/border_3_rad_12_all@res.9.png',
            loadSync: true,
            loadDisplayMode: 'scaleToFill',
            blendColor: '#ffffffff',
            width: '{{constraint.fillX(cell.left, cell.right, 0, 0, 100)}}',
            height: '{{constraint.fillY(cell.top, cell.bottom, 0, 0, 100)}}',
          },
        ],
        normal: {},
      },
    };
  }
}
