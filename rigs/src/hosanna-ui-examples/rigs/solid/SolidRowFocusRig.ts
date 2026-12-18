// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidRowFocusRig, SolidRowFocusRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidRowFocusRig-generated-struct';
export { SolidRowFocusRig, SolidRowFocusRigViewStruct };

import { RowFocus } from '@hs-generated/solid/RowFocus';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { CollectionView, type CollectionViewState } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionViewRowFocusStrategy, type ICollectionViewDataSourceRow, type ICollectionViewRowSettings,
  RowFocusAnimationStrategy, VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { mountSolidCollection, type SolidCellTemplate, type SolidRowFocus, withSolidRowFocus } from '@hs-src/hosanna-solid/SolidCollectionView';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

type Card = { id: string; title: string; imageUrl: string };
type Choices = { posters: SolidRowFocus; landscapes: SolidRowFocus; nearest: SolidRowFocus };

function rowSettings(
  shape: 'poster' | 'landscape',
  focusStrategy?: CollectionViewRowFocusStrategy,
  horizAnimSettings?: RowFocusAnimationStrategy,
): ICollectionViewRowSettings {
  const cellSize: [number, number] = shape === 'poster' ? [160, 216] : [240, 134];
  return {
    rowType: 'HorizontalRow', cellSettingsKey: 'cells.rowFocus', cellSize, height: cellSize[1], spacing: 20,
    contentOffset: [100, 0], screenPosition: [0, 0], viewportWidth: 1100, floatingFocusAreaWidth: 1000,
    focusStrategy, focusSettings: {
      horizAnimSettings, feedbackOffsets: [0, 0, 0, 0], indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
    },
  };
}

function shelf(id: string, settings: ICollectionViewRowSettings): ICollectionViewDataSourceRow<unknown, Card> {
  const items: Card[] = [];
  for (let i = 1; i <= 8; i++) {
    const city = i % 2 === 0 ? 'london' : 'paris';
    items.push({ id: id + i, title: id + i, imageUrl: 'pkg:/assets/images/rigs/' + city + '.jpg' });
  }
  return { id, data: {}, items, settings };
}

function collection(posters: ICollectionViewRowSettings, landscapes: ICollectionViewRowSettings, nearest: ICollectionViewRowSettings): CollectionViewState {
  const defaults = shelf('D', rowSettings('landscape'));
  const dataSource = new CollectionViewDataSource([
    shelf('P', posters), shelf('L', landscapes), shelf('C', nearest), defaults,
  ]);
  return {
    id: 'rowReturns', dataSource, rowSpacing: 28, viewportWidth: 1100, viewportHeight: 800,
    floatingFocusAreaHeight: 800, verticalFocusAnimationType: VerticalFocusAnimationType.Hybrid,
    translation: [600, 160], clippingRect: [0, 0, 1100, 800],
    onItemSelected: () => {
      const refreshed = { ...defaults.items[0], title: 'D1 new' };
      dataSource.updateItem('D', 0, refreshed, true);
    },
  };
}

@view('SolidRowFocusRig')
export class SolidRowFocusRigView extends BaseExampleScreenView<ViewState> {
  private timer?: number;

  private get standard(): boolean {
    return AppUtils.resolve<{ launchArgs?: Record<string, string> }>('app', false)?.launchArgs?.rowRenderer === 'standard';
  }

  override onFirstAppear(): void {
    super.onFirstAppear();
    if (!this.standard) this.timer = AppUtils.setTimer(() => { if (this.isPresented) this.open(); }, 1);
  }

  override onUnmount(): void {
    if (this.timer !== undefined) AppUtils.clearInterval(this.timer);
    super.onUnmount();
  }

  private open(): void {
    this.present(SolidScreen({
      id: 'rowFocusScreen',
      component: ({ onKey, dismiss }) => {
        onKey((key, down) => {
          if (!down || key !== 'back') return false;
          dismiss({ animated: false });
          return true;
        });
        return RowFocus({
          mount: (card: SolidCellTemplate<Card>, options: Choices) => mountSolidCollection<Card>(collection(
            withSolidRowFocus(rowSettings('poster'), options.posters),
            withSolidRowFocus(rowSettings('landscape'), options.landscapes),
            withSolidRowFocus(rowSettings('poster'), options.nearest),
          ), { 'cells.rowFocus': card }),
        });
      },
    }), { animated: false });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    if (!this.standard) {
      return [Button({ text: 'Open Solid shelves', width: 440, height: 80, onClick: () => this.open() })
        .translation([740, 500]).isInitialFocus()];
    }
    // Independent reference using only the standard Hosanna row API and fragment renderer.
    const state = collection(
      rowSettings('poster', CollectionViewRowFocusStrategy.FocusOnPreviousItem, RowFocusAnimationStrategy.Hybrid),
      rowSettings('landscape', CollectionViewRowFocusStrategy.FocusOnLeadingEdgeItem, RowFocusAnimationStrategy.Hybrid),
      rowSettings('poster', CollectionViewRowFocusStrategy.FocusOnClosestItem, RowFocusAnimationStrategy.Floating),
    );
    return [
      Rectangle({ width: 1920, height: 1080, color: '#091521' }),
      Label({ text: 'ROW FOCUS    /    COLLECTIONVIEW', color: '#83F2C9' }).translation([170, 72]),
      Label({ text: 'Previous card' }).translation([170, 246]),
      Label({ text: 'First full card' }).translation([170, 449]),
      Label({ text: 'Closest card' }).translation([170, 652]),
      Label({ text: 'Default' }).translation([170, 855]),
      Label({ text: 'Right   Scroll       Up / Down   Change row       OK   Refresh D1', color: '#A5BCD1' }).translation([170, 978]),
      Rectangle({ width: 3, height: 800, color: '#83F2C9' }).translation([695, 152]),
      CollectionView(state).isInitialFocus(),
    ];
  }
}
