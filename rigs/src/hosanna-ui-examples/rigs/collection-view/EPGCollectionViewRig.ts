// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { EPGCollectionViewRigViewStruct, EPGCollectionViewRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/EPGCollectionViewRig-generated-struct';

export { EPGCollectionViewRigViewStruct, EPGCollectionViewRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { EPGProgramRow } from '@hs-src/hosanna-list/EPGProgramRow';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISpecificViewFragmentCallbackHandler, ViewFragmentCallbackType } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { EPGView } from '@hs-src/hosanna-list/EPGView';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { IChannel, IEPGProgramItem } from '@hs-src/hosanna-list/EPGViewApi';
import { CollectionViewEvent } from '@hs-src/hosanna-list/CollectionView';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';

/**
 * EPGCollectionViewRig - Test rig for Electronic Program Guide (EPG) implementation
 *
 * Goal: Demonstrate and test EPG functionality using CollectionView, including timeline-based
 * program scheduling, channel rows, program width calculation, and EPG-specific interactions.
 *
 * Examined Features:
 * - EPGProgramRow and EPGHeaderTimeRow row types
 * - Timeline-based program width calculation (seconds to pixels conversion)
 * - Channel column layout with fixed width
 * - Program item rendering with dynamic widths based on duration
 * - EPG-specific ViewFragment callbacks (getEPGProgramWidth)
 * - Program selection and focus tracking
 * - Shared timeline reference for synchronized scrolling
 * - EPGView integration with CollectionView
 *
 * Expected Behavior:
 * - Programs should render with widths proportional to their duration
 * - Timeline should scroll horizontally across channels
 * - Channel rows should display programs at correct time positions
 * - Focus should navigate correctly through programs and channels
 * - Program selection should update selectedItem state
 * - Timeline reference should keep all rows synchronized
 * - EPG-specific callbacks should calculate widths correctly
 */
@view('EPGCollectionViewRig')
export class EPGCollectionViewRigView extends BaseExampleScreenView<ViewState> {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;
  @state dataSource = new CollectionViewDataSource([]);

  @state selectedItem?: IEPGProgramItem;
  @state focusedItem?: IEPGProgramItem;
  @state activeSchedule = 'tv';

  // Shared timeline
  private timelineRef = { x: 0 };

  private readonly secondsToPixels = 200 / (30 * 60); // 200px per 30 minutes
  private readonly channelColumnWidth = 260;
  private readonly rowHeight = 120;
  private readonly epgStartTimeInSeconds = Math.floor(HsDate.now() / 1000) - 2 * 3600; // start 2 hours earlier
  private readonly channelOverlayWidth = 240;
  private readonly headerHeight = 39;

  constructor() {
    super();
    // Ensure the row class is registered in the instance pool for string lookup
    const instancePool = AppUtils.resolve<IInstancePool>('instancePool');
    instancePool.prepopulate('EPGProgramRow', EPGProgramRow, 0);
    instancePool.prepopulate('EPGHeaderTimeRow', HorizontalRow, 1);

    this.viewFragmentProvider.registerViewFragmentCallback<ISpecificViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnSpecificViewDataChange,
      'getEPGProgramWidth',
      (content: JsonData, child: unknown, field: string, args: unknown[]) => {
        const defaultWidth = args[0] as unknown as number;
        // Calculate width based on program duration
        const program = content as IEPGProgramItem;
        if (program && typeof program.startSec === 'number' && typeof program.endSec === 'number') {
          const durationSec = program.endSec - program.startSec;
          return durationSec * this.secondsToPixels;
        }
        return defaultWidth;
      }
    );

    this.dataSource.appendRows(this.createRows('tv'), undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        VGroup([
          Label({ text: 'EPG data refresh regression rig' }),
          HGroup([
            Button({ id: 'epgScheduleTv', text: 'TV' })
              .isInitialFocus()
              .nextFocusMap({ down: 'epgCV' })
              .onClick(() => this.setSchedule('tv')),
            Button({ id: 'epgScheduleRadio', text: 'Radio' })
              .nextFocusMap({ down: 'epgCV' })
              .onClick(() => this.setSchedule('radio')),
            Button({ id: 'epgScheduleAdoration', text: 'Adoration' })
              .nextFocusMap({ down: 'epgCV' })
              .onClick(() => this.setSchedule('adoration')),
          ]).itemSpacing(20),
          Label({ id: 'epgActiveScheduleLabel', text: `Active schedule: ${this.activeSchedule}` }),
          Label({ id: 'epgSelectedItemLabel', text: 'Selected item: ' + (this.selectedItem?.id ?? 'none') }),
          Label({ id: 'epgFocusedItemLabel', text: 'Focused item: ' + (this.focusedItem?.id ?? 'none') }),
        ])
          .translation([100, 70])
          .itemSpacing(12),
        EPGView({
          id: 'epgCV',
          channelOverlayWidth: this.channelOverlayWidth,
          secondsToPixels: this.secondsToPixels,
          headerHeight: this.headerHeight
        })
          .translation([0, 300])
          .nextFocusMap({ up: this.getActiveScheduleButtonId() })
          .dataSource(this.dataSource)
          .onItemSelected((event: CollectionViewEvent) => {
            const item = event.view.getFocusedDataSourceItem();
            this.selectedItem = item as IEPGProgramItem;
          })
          .onItemFocus((event: CollectionViewEvent) => {
            const item = event.view.getFocusedDataSourceItem();
            this.focusedItem = item as IEPGProgramItem;
          }),
      ])
    ];
  }

  private setSchedule(schedule: string): void {
    this.activeSchedule = schedule;
    this.selectedItem = undefined;
    this.focusedItem = undefined;
    this.timelineRef.x = 0;
    this.dataSource.setInitialData(this.createRows(schedule));
    this.dataSource.applyUpdates();
  }

  private getActiveScheduleButtonId(): string {
    if (this.activeSchedule === 'radio') return 'epgScheduleRadio';
    if (this.activeSchedule === 'adoration') return 'epgScheduleAdoration';
    return 'epgScheduleTv';
  }

  private createRows(schedule: string): ICollectionViewDataSourceRow<IChannel, IEPGProgramItem>[] {
    const channels = this.createMockEPG(schedule, 100, 24, [15, 30, 60, 90]);
    return channels.map((ch) => {
      return {
        id: ch.id,
        data: { id: ch.id, label: ch.label, programs: ch.programs } as IChannel,
        items: ch.programs,
        settings: {
          rowType: 'EPGProgramRow',
          height: this.rowHeight,
          contentOffset: [this.channelColumnWidth, 0],
          spacing: 0,
          cellSize: [150, this.rowHeight], // height used; width adjusted per program in layout
          cellSettingsKey: 'cells.epgProgram',
          headerSettings: { headerAppearance: 'none', height: 0 },
          focusSettings: {
            hideFocusIndicator: true
          },
          // EPG-specific settings consumed by EPGProgramLayout/Row
          epgStartTimeInSeconds: this.epgStartTimeInSeconds as roLongInteger,
          secondsToPixels: this.secondsToPixels,
          channelColumnWidth: this.channelColumnWidth,
          timelineRef: this.timelineRef,
        }
      };
    });
  }

  private createMockEPG(schedule: string, channelCount: number, hours: number, durationsMins: number[]): IChannel[] {
    const channels: IChannel[] = [];
    const startSec = this.epgStartTimeInSeconds;
    const endSec = startSec + hours * 3600;
    for (let c = 0; c < channelCount; c++) {
      const programs: IEPGProgramItem[] = [];
      const ch: IChannel = { id: `${schedule}-ch-${c}`, label: `${schedule.toUpperCase()} Channel ${c + 1}`, programs };
      let cursor = startSec + (c % 3) * 1800; // staggered late starts up to 1.5h
      let i = 0;
      while (cursor < endSec && i < 60) {
        const durMin = durationsMins[(c + i) % durationsMins.length];
        const durSec = durMin * 60;
        const longEndSec = Math.min(cursor + durSec, endSec) as roLongInteger;
        const prog: IEPGProgramItem = {
          id: `${schedule}-ch${c}-p${i}`,
          startSec: cursor as roLongInteger,
          originalStartSec: cursor as roLongInteger,
          endSec: longEndSec,
          title: `${schedule.toUpperCase()} P${i}`,
          newLabelUri: '',
          isContentVisible: true,
          isNewLabelVisible: false,
          status: '',
          backgroundUri: 'pkg:/images/pixel.png'
        };
        programs.push(prog);
        cursor = prog.endSec + 60; // 1-minute gap
        i++;
      }
      channels.push(ch);
    }
    console.info('channels', channels);
    return channels;
  }
}
