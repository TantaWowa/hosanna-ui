// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewFragmentAnimationRigViewStruct, CollectionViewFragmentAnimationRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFragmentAnimationRig-generated-struct';
export { CollectionViewFragmentAnimationRigViewStruct, CollectionViewFragmentAnimationRig };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import { CollectionView, type CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { RowFocusAnimationStrategy, VerticalFocusAnimationType, type ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ViewFragmentCallbackType, type ViewFragmentFocusPercentCallbackHandler } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import type { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  CreateFocusPercentRigRows,
  FOCUS_PERCENT_RIG_COLLECTION_ID,
  GetFocusPercentRigTiming,
  RegisterFocusPercentRigCallbacks,
  RegisterFragmentSurfaceCallbacks,
} from './CollectionViewFocusPercentRig';

import { createReviewRows, reviewCheckNames, runFragmentReviewCheck } from './FragmentAnimationReviewChecks';

const MODE_IDS = ['fragmentConfigured', 'fragmentCallbacks', 'fragmentDataDriven', 'fragmentReview'];
const MODE_LABELS = ['Configured styles', 'Callbacks', 'Data-driven callback', 'Review checks'];

@view('CollectionViewFragmentAnimationRig')
export class CollectionViewFragmentAnimationRigView extends BaseExampleScreenView<ViewState> {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;
  @state private mode = 0;
  private reviewStep = -1;
  private reviewVersion = 0;
  @state private reviewTitle = 'Press OK on Review checks to begin';
  @state private reviewAction = '';
  @state private reviewExpected = '';
  @state private reviewActual = '';
  @state private dataSource = new CollectionViewDataSource(CreateFocusPercentRigRows(true, false, true));

  constructor() {
    super();
    RegisterFocusPercentRigCallbacks(this.viewFragmentProvider);
    RegisterFragmentSurfaceCallbacks(this.viewFragmentProvider);
    this.viewFragmentProvider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
      ViewFragmentCallbackType.OnFocusPercentChanged,
      'updateDataDrivenFocusBar',
      (fragment, percent) => {
        const track = fragment.viewsById.focusTrack as ISGNRectangle;
        const fill = fragment.viewsById.focusFill as ISGNRectangle;
        fill.width = track.width * percent;
      },
    );
  }

  private selectMode(mode: number): void {
    if (mode === this.mode) {
      if (mode === 3) this.advanceReview();
      return;
    }
    this.mode = mode;
    if (mode === 3) {
      this.reviewStep = -1;
      this.reviewTitle = 'Press OK on Review checks to begin';
      this.reviewAction = '';
      this.reviewExpected = '';
      this.reviewActual = '';
      this.dataSource = new CollectionViewDataSource(createReviewRows());
      return;
    }
    const rows = mode === 2 ? this.createDataDrivenRows() : CreateFocusPercentRigRows(true, false, mode === 0, mode === 1);
    this.dataSource = new CollectionViewDataSource(rows);
  }

  private advanceReview(): void {
    const list = this.getSubView<CollectionViewView>(FOCUS_PERCENT_RIG_COLLECTION_ID);
    const cell = list?.getCellForIndex(0, 0) as DynamicCell | undefined;
    if (!cell?.viewFragment) {
      this.reviewTitle = 'Waiting for the review card. Press OK to retry.';
      return;
    }
    this.reviewStep = (this.reviewStep + 1) % reviewCheckNames.length;
    this.reviewVersion++;
    const reading = runFragmentReviewCheck(this.reviewStep, cell, this.reviewVersion, this.viewFragmentProvider, this.appConfig);
    const result = reading.expected === reading.actual ? 'PASS' : 'FAIL';
    this.reviewTitle = `${result}  ${this.reviewStep + 1}/${reviewCheckNames.length}  ${reviewCheckNames[this.reviewStep]}`;
    this.reviewAction = reading.action;
    this.reviewExpected = `Expected   ${reading.expected}`;
    this.reviewActual = `Actual       ${reading.actual}`;
  }

  private createDataDrivenRows(): ICollectionViewDataSourceRow[] {
    const rowStyles = [
      { id: 'ocean', label: 'Ocean', surfaceColor: '#17354A', trackColor: '#345E77', fillColor: '#66E3FF', widths: [80, 160, 240, 120, 200, 100] },
      { id: 'ember', label: 'Ember', surfaceColor: '#492C24', trackColor: '#80513F', fillColor: '#FFAB70', widths: [200, 96, 144, 240, 112, 176] },
      { id: 'orchid', label: 'Orchid', surfaceColor: '#382A4E', trackColor: '#654C83', fillColor: '#D6A5FF', widths: [112, 224, 160, 80, 192, 136] },
    ];
    const rows: ICollectionViewDataSourceRow[] = [];
    for (const rowStyle of rowStyles) {
      const items = rowStyle.widths.map((maxBarWidth, index) => ({
        id: `${rowStyle.id}-${index + 1}`,
        title: `${maxBarWidth} px`,
        maxBarWidth,
        surfaceColor: rowStyle.surfaceColor,
        trackColor: rowStyle.trackColor,
        fillColor: rowStyle.fillColor,
      }));
      rows.push({
        id: rowStyle.id,
        data: { label: rowStyle.label },
        settings: {
          rowType: 'HorizontalRow',
          cellSettingsKey: 'cells.dataDrivenFocusBar',
          cellSize: [280, 144],
          height: 188,
          spacing: 16,
          viewportWidth: 1760,
          headerSettings: {
            headerAppearance: 'onTop',
            height: 38,
            fontKey: '~theme.fonts.text-regular-24',
            textColor: rowStyle.fillColor,
          },
          focusSettings: {
            horizAnimSettings: RowFocusAnimationStrategy.Floating,
            indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
            indicatorBlendColor: rowStyle.fillColor,
          },
        },
        items,
      });
    }
    return rows;
  }

  private modeButton(mode: number) {
    return Button({ id: MODE_IDS[mode], text: MODE_LABELS[mode], isSelected: mode === this.mode })
      .width(328)
      .height(52);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const dataDriven = this.mode === 2;
    const collectionWidth = dataDriven ? 1760 : 1920;
    const review = this.mode === 3;
    const collectionHeight = review ? 200 : (dataDriven ? 700 : 816);
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111F' }),
        Label({ id: 'fragmentAnimationMode', text: `Fragment animation · ${MODE_LABELS[this.mode]}`, fontKey: '~theme.fonts.heading-40', width: 1400, height: 54 })
          .translation([80, 28]),
        Label({
          text: review ? 'Keep focus on Review checks and press OK for each case.' : dataDriven
            ? 'Each bar fills to the width supplied by its item data.'
            : 'Move focus to animate each card. Select a card to see its selected style.',
          fontKey: '~theme.fonts.text-regular-24',
          width: 1450,
          height: 45,
        }).translation([80, 88]),
        this.modeButton(0)
          .translation([80, 145])
          .nextFocusMap({ right: MODE_IDS[1], down: FOCUS_PERCENT_RIG_COLLECTION_ID })
          .onClick(() => this.selectMode(0)),
        this.modeButton(1)
          .translation([430, 145])
          .nextFocusMap({ left: MODE_IDS[0], right: MODE_IDS[2], down: FOCUS_PERCENT_RIG_COLLECTION_ID })
          .onClick(() => this.selectMode(1)),
        this.modeButton(2)
          .translation([780, 145])
          .nextFocusMap({ left: MODE_IDS[1], right: MODE_IDS[3], down: FOCUS_PERCENT_RIG_COLLECTION_ID })
          .onClick(() => this.selectMode(2)),
        this.modeButton(3)
          .translation([1130, 145])
          .nextFocusMap({ left: MODE_IDS[2], down: FOCUS_PERCENT_RIG_COLLECTION_ID })
          .onClick(() => this.selectMode(3)),
        Group([
          CollectionView({
            ...GetFocusPercentRigTiming(),
            id: FOCUS_PERCENT_RIG_COLLECTION_ID,
            dataSource: this.dataSource,
            viewportWidth: collectionWidth,
            viewportHeight: collectionHeight,
            rowSpacing: dataDriven ? 24 : 28,
            verticalFocusAnimationType: dataDriven ? VerticalFocusAnimationType.Floating : VerticalFocusAnimationType.Fixed,
          })
            .width(collectionWidth)
            .height(collectionHeight)
            .nextFocusMap({ up: MODE_IDS[this.mode] })
            .isInitialFocus(),
        ])
          .translation([dataDriven || review ? 80 : 0, 240])
          .width(collectionWidth)
          .height(collectionHeight)
          .clippingRect([0, 0, collectionWidth, collectionHeight]),
        Group([
          Label({ id: 'reviewResult', text: this.reviewTitle, width: 1740, height: 56, fontKey: '~theme.fonts.heading-40' }),
          Label({ text: this.reviewAction, width: 1740, height: 48, fontKey: '~theme.fonts.text-regular-24' }).translation([0, 76]),
          Label({ id: 'reviewExpected', text: this.reviewExpected, width: 1740, height: 48, fontKey: '~theme.fonts.text-regular-24' }).translation([0, 142]),
          Label({ id: 'reviewActual', text: this.reviewActual, width: 1740, height: 48, fontKey: '~theme.fonts.text-regular-24' }).translation([0, 196]),
        ]).translation([80, 485]).visible(review),
      ]),
    ];
  }
}
