import { ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ICollectionViewCell } from '@hs-src/hosanna-list/CollectionViewAPI';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

export function adjustFragmentLayout(host: ICollectionViewCell | IHosannaView<ViewState>, fragment: IViewFragment, data: JsonData, status: ViewStatus) {
  const views = fragment.viewsById;

  const rectangle = views['labelBackground'] as ISGNRectangle;
  const label = views['label'] as ISGNLabel;
  console.info('Adjusting fragment layout for fragment ', fragment.id, ' rectangle: ', rectangle !== undefined, ' label: ', label !== undefined);
  if (label && rectangle) {
    label.height = rectangle.height;
    label.width = 0;

    const labelRect = label.localBoundingRect();
    const labelBackgroundTranslation = rectangle.translation;

    const width = labelRect.width + 40;
    rectangle.width = width;
    label.update({
      width: width,
      translation: [labelBackgroundTranslation[0], labelBackgroundTranslation[1]]
    }, true);
  }
}
