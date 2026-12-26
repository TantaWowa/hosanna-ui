import type { IAudioGuideItem } from '@hs-src/hosanna-ui/hosanna-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';

declare module '@hs-src/hosanna-bridge-core/AppUtils' {
  interface AppUtilsTypes {
    rootView: BaseApp;
    audioGuideItem: IAudioGuideItem;
    origin: IHosannaView<ViewState>;
  }
}
