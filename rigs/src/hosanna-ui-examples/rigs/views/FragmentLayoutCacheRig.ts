// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentLayoutCacheRigViewStruct, FragmentLayoutCacheRig } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentLayoutCacheRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FragmentLayoutCacheRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentLayoutCacheRig-generated-struct';
export { FragmentLayoutCacheRigViewStruct, FragmentLayoutCacheRig };

import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ICollectionViewCell } from '@hs-src/hosanna-list/CollectionViewAPI';
import { ISGNLabel, ISGNPoster, ISGNRectangle, ISGNEffect } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { IViewFragment, ISpecificViewFragmentCallbackHandler, ViewFragmentCallbackHandler, ViewFragmentCallbackType } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

function badgeWidth(data: JsonData): number {
  const measurement = AppUtils.resolve<MeasurementUtils>('measurementUtils');
  return Math.ceil(measurement.getTextSize({
    text: data.duration,
    fontKey: 'pkg:/assets/fonts/Inter-Regular.ttf,24',
    fontStyleKey: '',
    wrap: false,
    maxLines: 1,
    numLines: 1,
    size: [0, 36],
    lineSpacing: 0,
    monospacedDigits: false,
  }).width) + 16;
}

@view('FragmentLayoutCacheRig')
export class FragmentLayoutCacheRigView extends BaseExampleScreenView<FragmentLayoutCacheRigState> {
  @state private report = 'Waiting for fragments';
  @state private measurements = '';
  private dataSource: CollectionViewDataSource;
  private fragments: { [slot: string]: IViewFragment } = {};
  private reportTimer?: ReturnType<typeof setTimeout>;
  private badgeEffectsSupported = false;
  private swapped = false;

  constructor() {
    super();
    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    if (rectangle.hasField('effect')) {
      this.badgeEffectsSupported = CreateObject<ISGNEffect>('roSGNode', 'Effect').supported;
    }
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    if (app?.launchArgs?.fragmentBadgeImages === 'true') this.badgeEffectsSupported = false;
    this.dataSource = this.createDataSource();
  }


  private content(slot: string, long: boolean): JsonData & IIdentifiable {
    return { id: slot, slot, title: long ? 'Day 13: Heaven Is Our Home' : 'Embracing Transitions', duration: long ? '01:19:03' : '28:31' };
  }

  static registerCallbacks(provider: IViewFragmentProvider): void {
    provider.registerViewFragmentCallback<ISpecificViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnSpecificViewDataChange, 'layoutCacheBadgeWidth', badgeWidth,
    );
    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnDataChange, 'layoutCacheBadgeMount', (host, fragment, data) => {
        const owner = (host as ICollectionViewCell).row.parent?.viewOwner as FragmentLayoutCacheRigView | undefined;
        if (owner && typeof data.slot === 'string') owner.recordBadge(data.slot, fragment);
      },
    );
  }

  private createDataSource(): CollectionViewDataSource {
    return new CollectionViewDataSource([{
      id: 'durationRow',
      settingsKey: 'rows.layoutCacheDuration',
      settings: { cellSettingsKey: this.badgeEffectsSupported ? 'fragmentLayoutCache' : 'fragmentLayoutCacheImage' },
      data: {},
      items: [this.content('left', false), this.content('right', true)],
    }]);
  }

  private recordBadge(slot: string, fragment: IViewFragment): void {
    this.fragments[slot] = fragment;
    if (this.reportTimer !== undefined) return;
    this.reportTimer = setTimeout(() => {
      this.reportTimer = undefined;
      this.updateReport();
    }, 0);
  }

  private rebind(): void {
    this.swapped = !this.swapped;
    this.dataSource.updateItem('durationRow', 0, { ...this.content('left', this.swapped), id: 'left' }, true);
    this.dataSource.updateItem('durationRow', 1, { ...this.content('right', !this.swapped), id: 'right' }, true);
    this.updateReport();
  }

  private matches(slot: string, long: boolean): boolean {
    const fragment = this.fragments[slot];
    if (!fragment) return false;
    const label = fragment.viewsById.duration as ISGNLabel;
    const badge = fragment.viewsById.badge as ISGNPoster;
    if (typeof badge.width !== 'number') return false;
    const expected = this.content(slot, long);
    const width = badgeWidth(expected);
    const measuredWidth = badge.width;
    const badgeX = badge.translation[0];
    return label.text === expected.duration && label.maxLines === 1 && Math.abs(label.width - width) < 1
      && Math.abs(measuredWidth - width) < 1
      && Math.abs(label.translation[0] + label.width - 592) < 1
      && Math.abs(badgeX + measuredWidth - 592) < 1;
  }

  private updateReport(): void {
    const passes = this.matches('left', this.swapped) && this.matches('right', !this.swapped);
    const left = this.fragments.left?.viewsById.duration as ISGNLabel | undefined;
    const right = this.fragments.right?.viewsById.duration as ISGNLabel | undefined;
    this.measurements = `Label width / required: left ${left?.width ?? 0} / ${badgeWidth(this.content('left', this.swapped))} px; right ${right?.width ?? 0} / ${badgeWidth(this.content('right', !this.swapped))} px`;
    this.report = `${passes ? 'PASS' : 'FAIL'} | ${this.swapped ? 'swapped' : 'original'} | cache enabled | 28:31 + 01:19:03`;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ width: 1920, height: 1080, color: '#CCD6E0FF' }),
      Label({ text: 'Fragment layout cache: bound badge widths', width: 1700, height: 70, color: '#10243AFF', fontKey: 'LargeBold,44' }).translation([120, 100]),
      Label({ text: 'Both cards share the same cached style. Each badge must fit its complete duration.', width: 1650, height: 90, wrap: true, color: '#32465AFF', fontKey: 'pkg:/assets/fonts/Inter-Regular.ttf,24' }).translation([120, 210]),
      Label({ id: 'fragmentBadgeRenderingMode', text: this.badgeEffectsSupported ? 'Badge rendering: Effect' : 'Badge rendering: generated-image fallback', width: 1600, height: 40, color: '#32465AFF', fontKey: 'Medium,24' }).translation([120, 265]),
      CollectionView({ id: 'layoutCacheCards', width: 1600, height: 440 }).translation([120, 310]).dataSource(this.dataSource),
      Label({ id: 'layoutCacheReport', text: this.report, width: 1700, height: 70, color: '#10243AFF', fontKey: 'MediumBold,30' }).translation([120, 770]),
      Label({ id: 'layoutCacheMeasurements', text: this.measurements, width: 1700, height: 70, color: '#10243AFF', fontKey: 'Medium,26' }).translation([120, 840]),
      Button({ id: 'layoutCacheRebind', text: 'Swap durations / rebind', width: 580, height: 80 }).translation([120, 920]).onClick(() => this.rebind()).isInitialFocus(),
      Label({ text: 'Swap twice to return to the original cache entries. Pinning must remain correct after every rebind.', width: 1650, height: 90, wrap: true, color: '#32465AFF', fontKey: 'Medium,26' }).translation([120, 1000]),
    ];
  }

  override onUnmount(): void {
    if (this.reportTimer !== undefined) clearTimeout(this.reportTimer);
    this.reportTimer = undefined;
    this.fragments = {};
    super.onUnmount();
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.swapped = false;
    this.dataSource = this.createDataSource();
  }
}
