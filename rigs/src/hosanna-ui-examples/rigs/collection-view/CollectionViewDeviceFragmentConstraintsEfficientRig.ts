// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewDeviceFragmentConstraintsEfficientRigViewStruct, CollectionViewDeviceFragmentConstraintsEfficientRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDeviceFragmentConstraintsEfficientRig-generated-struct';
export { CollectionViewDeviceFragmentConstraintsEfficientRigViewStruct, CollectionViewDeviceFragmentConstraintsEfficientRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ConstraintFunctionName, ConstraintProperty } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { CollectionViewDeviceFragmentConstraintsRigView } from './CollectionViewDeviceFragmentConstraintsRig';

@view('CollectionViewDeviceFragmentConstraintsEfficientRig')
export class CollectionViewDeviceFragmentConstraintsEfficientRigView extends CollectionViewDeviceFragmentConstraintsRigView {
  protected override getImageCellStyleId(): string {
    return 'constraintDevicePhoneImagesEfficient';
  }

  protected override getNoImageCellStyleId(): string {
    return 'constraintDevicePhoneNoImagesEfficient';
  }

  protected override getRigTitle(): string {
    return 'CollectionView Fragment Constraints Efficient';
  }

  protected override createFragmentCellStyle(imagesEnabled = true): Record<string, unknown> {
    const style = super.createFragmentCellStyle(imagesEnabled);
    const dataMap = style._dataMap as { constraints?: Array<{ viewId: string; property: ConstraintProperty; fn: ConstraintFunctionName; args: Array<number | string> }> } | undefined;
    if (!dataMap?.constraints) {
      return style;
    }
    dataMap.constraints = [
      { viewId: 'backgroundPoster', property: ConstraintProperty.X, fn: ConstraintFunctionName.MatchFrame, args: ['cell', 0, 0, 0, 0] },
      { viewId: 'titleLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['cell', 'left', 'left', 18] },
      { viewId: 'titleLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'top', 'top', 18] },
      { viewId: 'titleLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 18, 18] },
      { viewId: 'bottomPanel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
      { viewId: 'bottomPanel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['cell', 'bottom', 'bottom', 0] },
      { viewId: 'descriptionLabel', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'left', 'left', 18] },
      { viewId: 'descriptionLabel', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 18] },
      { viewId: 'icon3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'right', 'right', -18] },
      { viewId: 'icon3', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['bottomPanel', 'top', 'top', 22] },
      { viewId: 'icon2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon3', 'right', 'left', -10] },
      { viewId: 'icon2', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon3', 'centerY', 'centerY', 0] },
      { viewId: 'icon1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['icon2', 'right', 'left', -10] },
      { viewId: 'icon1', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['icon2', 'centerY', 'centerY', 0] },
      { viewId: 'descriptionLabel', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['bottomPanel', 'left', 'icon1', 'left', 18, 14] },
      { viewId: 'cellBorder', property: ConstraintProperty.X, fn: ConstraintFunctionName.MatchFrame, args: ['cell', 0, 0, 0, 0] },
    ];
    return style;
  }
}
