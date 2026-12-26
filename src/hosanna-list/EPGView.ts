// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { EPGViewViewStruct, EPGView } from '@hs-generated/hosanna-list/EPGView-generated-struct';
export { EPGViewViewStruct, EPGView };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { CollectionViewView, CollectionViewPointerPoint, CollectionViewPointerTarget, CollectionViewPointerRowTarget } from './CollectionView';
import { RenderEvent, RenderEventReason, ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { getNowTimeInSeconds } from '@hs-src/hosanna-bridge-core/date-time-utils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { IEPGView, IEPGTimeHeaderItem } from './EPGViewApi';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { getUniqueViewId } from '@hs-src/hosanna-ui/views/lib/view-api';
import { findNode } from '@hs-src/hosanna-ui/views/lib/utils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { applyFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { applyFragmentConstraints } from '@hs-src/hosanna-ui/lib/FragmentConstraints';
import { HorizontalRow } from './HorizontalRow';


@view('EPGView')
export class EPGViewView extends CollectionViewView implements IEPGView {

  @inject({ eager: true }) viewFragmentProvider!: IViewFragmentProvider;

  // renderOnlyOnscreenRows is enabled ONLY around the per-frame timeline-scroll render (see
  // onTimelineXChanged), not for reload/jump/vertical renders. Skipping warmed-up off-screen rows
  // every timeline frame is the EPG perf win, but skipping them on a content reload left stale cells
  // on rows that were off-screen mid-scroll (overlapping the new tab's data). Default off; scoped on.

  timeOverlay!: ISGNGroup;
  channelOverlay!: ISGNGroup;
  timeHeaderRow!: BaseCollectionViewRow<BaseCollectionViewLayout>;

  @state channelOverlayWidth = 100;
  @state secondsToPixels = 30;
  @state headerHeight = 300;
  @state epgStartTimeInSeconds = 0 as roLongInteger;
  @state nowIndicatorSettingsKey?: string;
  @state nowIndicatorData?: JsonData;
  @state timeHeaderIntervalMinutes?: number;
  @state timeHeaderUse24Hours?: boolean;
  @state timeOverlayBgColor = '#262626';
  @state timeOverlayOpacity = 0.6;

  private currentScrollX = 0;
  private timerId: ReturnType<typeof setInterval> | undefined = undefined;
  private readonly sharedDate = new HsDate();
  private nowIndicatorFragment?: IViewFragment;
  private nowIndicatorFragmentSettingsKey = '';

  // styles
  private timeOverlayIndicatorColor = '#c20f0fed';
  private timeOverlayIndicatorWidth = 3;
  private gapBetweenTimeOverlayAndChannelOverlay = 10;

  protected override createRenderer(): ISGNGroup {
    const renderer = super.createRenderer();

    this.timeOverlay = this.createTimeOverlay();
    this.channelOverlay = this.createChannelOverlay();
    renderer.appendChild(this.timeOverlay);
    renderer.appendChild(this.channelOverlay);
    renderer.clippingRect = [0, 0, this.viewportWidth, this.viewportHeight];

    const contentContainer: ISGNGroup = renderer.getChild(0);
    contentContainer.id = `epg_content_container_${getUniqueViewId()}`;
    contentContainer.clippingRect = [this.channelOverlayWidth, 0, this.viewportWidth - this.channelOverlayWidth, this.viewportHeight];
    contentContainer.translation = [0, this.headerHeight + 10];

    this.createRowForTimeHeader();

    return renderer;
  }

  protected override updateContainerClippingRect(): void {
    if (this.container) {
      this.container.clippingRect = [this.channelOverlayWidth, 0, this.viewportWidth - this.channelOverlayWidth, this.viewportHeight];
    }
    console.debug('[EPGView] updateContainerClippingRect: applied EPG content clip');
  }

  private createTimeOverlay(): ISGNGroup {
    console.debug('[EPGView] create time overlay');
    this.timeOverlay = CreateObject<ISGNGroup>('roSGNode', 'Group');
    this.timeOverlay.id = `epg_time_overlay`;
    this.timeOverlay.clippingRect = [this.channelOverlayWidth, 0, this.viewportWidth - this.channelOverlayWidth, this.viewportHeight];

    const timeRectIndicator = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    timeRectIndicator.id = `epg_time_indicator`;
    timeRectIndicator.color = this.timeOverlayIndicatorColor;
    timeRectIndicator.width = this.timeOverlayIndicatorWidth;
    timeRectIndicator.height = this.viewportHeight;
    timeRectIndicator.translation = [this.getTimeIndicatorPositionX(), 39];

    const timeRectBackground = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    timeRectBackground.id = `epg_time_background`;
    timeRectBackground.color = this.timeOverlayBgColor;
    timeRectBackground.width = timeRectIndicator.translation[0];
    timeRectBackground.height = this.viewportHeight;
    timeRectBackground.translation = [0, this.headerHeight + this.gapBetweenTimeOverlayAndChannelOverlay];
    timeRectBackground.opacity = this.timeOverlayOpacity;

    this.timeOverlay.insertChild(timeRectBackground, 0);
    this.timeOverlay.insertChild(timeRectIndicator, 1);
    this.configureNowIndicator();

    return this.timeOverlay;
  }

  private createChannelOverlay(): ISGNGroup {
    console.debug('[EPGView] create channel overlay');
    this.channelOverlay = CreateObject<ISGNGroup>('roSGNode', 'Group');
    this.channelOverlay.id = `epg_channel_overlay`;
    this.channelOverlay.translation = [0, this.headerHeight + this.gapBetweenTimeOverlayAndChannelOverlay];
    this.channelOverlay.clippingRect = [0, 0, this.channelOverlayWidth, this.viewportHeight];

    return this.channelOverlay;
  }

  private createRowForTimeHeader() {
    console.debug('[EPGView] creating time header row');
    const row = this.instancePool.get<BaseCollectionViewRow<BaseCollectionViewLayout>>('EPGHeaderTimeRow', HorizontalRow);

    if (!row) {
      console.error('[EPGView] createRowForTimeHeader: row not found');
      return;
    }

    const timeHeaderData = this.getTimeHeaderRow();

    this.timeHeaderRow = row;

    const timeHeaderContainer = CreateObject<ISGNGroup>('roSGNode', 'Group');
    timeHeaderContainer.id = `epg_time_header_container_${getUniqueViewId()}`;
    this.timeOverlay.insertChild(timeHeaderContainer, 1);

    row.mount(this, timeHeaderData);
    row.container = timeHeaderContainer;

    row.viewportWidth = this.viewportWidth;
    row.calculatedHeight = this.headerHeight;
    row.renderedListPosition = this.headerHeight;
    row.lastRenderedY = this.headerHeight;

    row.onEnterScreen();

    row.layout.calculateVisibleCells(this.currentScrollX, 0, true);

    const renderEvent: RenderEvent = {
      reason: RenderEventReason.None,
      delta: 0,
      isForced: true,
      position: 0,
      virtualX: this.currentScrollX,
    };
    row.render(renderEvent);
  }

  /**
   * Detaches the pooled time-header row and returns it to the instance pool before EPG view reuse.
   */
  private releaseTimeHeaderRow(): void {
    const row = this.timeHeaderRow;
    if (!row) {
      return;
    }
    if (row.isOnScreen) {
      row.onExitScreen();
    }
    const container = row.container;
    if (container && this.timeOverlay) {
      this.timeOverlay.removeChild(container);
    }
    row.container = undefined!;
    this.instancePool.release(row);
    this.timeHeaderRow = undefined!;
  }

  private getTimeIndicatorPositionX(): number {
    return this.channelOverlayWidth + (getNowTimeInSeconds() - this.epgStartTimeInSeconds) * this.secondsToPixels;
  }

  private getTimeHeaderRow(): ICollectionViewDataSourceRow<{ label: string }, IEPGTimeHeaderItem> {
    console.debug('[EPGView] getting time header row');
    const requestedInterval = this.timeHeaderIntervalMinutes;
    const interval = typeof requestedInterval === 'number' && isFinite(requestedInterval)
      && requestedInterval > 0 && Math.floor(requestedInterval) === requestedInterval ? requestedInterval : 30;
    const timeItems = this.createTimeHeaderDataItems(72, interval);
    const tickWidth = this.secondsToPixels * interval * 60;

    const timeHeaderData: ICollectionViewDataSourceRow<{ label: string }, IEPGTimeHeaderItem> = {
      id: `time-header-row_${getUniqueViewId()}`,
      items: timeItems,
      data: { label: 'Time Header' },
      settings: {
        rowType: 'HorizontalRow',
        height: this.headerHeight,
        cellSize: [tickWidth, this.headerHeight],
        spacing: 0,
        contentOffset: [this.channelOverlayWidth, 0], // Position after channel overlay
        cellSettingsKey: 'cells.epgTimeHeader',
        focusSettings: {
          hideFocusIndicator: true,
        },
        headerSettings: {
          headerAppearance: 'none',
          height: 0
        }
      }
    };

    return timeHeaderData;
  }

  public onTimelineXChanged(x: number) {
    console.debug('[EPGView] onTimelineXChanged');

    this.currentScrollX = x;
    this.updateTimeIndicator(x);
    this.updateTimeHeaderRow(x);

    if (this && 'refreshVisibleRows' in this) {
      // Scope the off-screen row skip to this per-frame timeline scroll only. Reload/jump/vertical
      // renders must render all visible rows so a content change never leaves stale cells behind.
      this.renderOnlyOnscreenRows = true;
      this.refreshVisibleRows();
      this.renderOnlyOnscreenRows = false;
    }
  }

  private updateTimeHeaderRow(x: number) {
    console.debug('[EPGView] update timeHeaderRow');
    if (this.timeHeaderRow) {
      const renderEvent: RenderEvent = {
        reason: RenderEventReason.None,
        delta: 0,
        isForced: true,
        position: 0,
        virtualX: x,
      };
      this.timeHeaderRow.render(renderEvent);
    } else {
      console.error('[EPGView] timeHeaderRow not found');
    }
  }

  private updateTimeIndicator(x: number) {
    console.debug('[EPGView] update time indicator');
    const timeIndicator = this.nowIndicatorFragment?.view ?? findNode(this.timeOverlay, 'epg_time_indicator');

    if (timeIndicator) {
      const translation = timeIndicator.translation;
      const scrollOffset = x !== 0 ? x : this.currentScrollX;
      const timeIndicatorPositionX = this.getTimeIndicatorPositionX() - scrollOffset;
      timeIndicator.translation = [timeIndicatorPositionX, translation[1]];
      this.updateTimeOverlaySize(timeIndicatorPositionX);
    } else {
      console.warn('[EPGView] time indicator not found');
    }
  }

  private updateTimeOverlaySize(timeIndicatorPositionX: number) {
    console.debug('[EPGView] update time overlay size');
    const timeOverlay = this.timeOverlay;

    if (!timeOverlay) {
      console.warn('[EPGView] time overlay not found');
      return;
    }

    const timeOverlayBackground = findNode<ISGNRectangle>(timeOverlay, 'epg_time_background');

    if (!timeOverlayBackground) {
      console.warn('[EPGView] time overlay background not found');
      return;
    }

    timeOverlayBackground.width = Math.max(0, Math.min(this.viewportWidth, timeIndicatorPositionX));
  }

  private configureNowIndicator(): void {
    const settingsKey = this.nowIndicatorSettingsKey ?? '';
    if (settingsKey !== this.nowIndicatorFragmentSettingsKey) {
      this.releaseNowIndicatorFragment();
      this.nowIndicatorFragmentSettingsKey = settingsKey;
    }
    const line = findNode<ISGNRectangle>(this.timeOverlay, 'epg_time_indicator');
    if (line) {
      line.visible = !settingsKey;
      line.height = this.viewportHeight;
    }
    if (!settingsKey) {
      return;
    }
    if (!this.nowIndicatorFragment) {
      this.nowIndicatorFragment = this.viewFragmentProvider.getViewFragmentByStyleKey(settingsKey);
      if (this.nowIndicatorFragment) {
        this.viewFragmentProvider.appendChild(this.timeOverlay, this.nowIndicatorFragment.view);
      }
    }
    const fragment = this.nowIndicatorFragment;
    if (!fragment) {
      return;
    }
    const data = this.nowIndicatorData ?? {};
    if (fragment.$supportsDataMap) {
      applyDataMap(fragment, data);
    }
    const computed = applyFragmentComputed(fragment, data, { cellWidth: this.viewportWidth, cellHeight: this.viewportHeight });
    applyFragmentConstraints(fragment, { cellWidth: this.viewportWidth, cellHeight: this.viewportHeight, computed: computed });
    fragment.view.translation = [this.getTimeIndicatorPositionX() - this.currentScrollX, 0];
    fragment.view.visible = true;
  }

  private releaseNowIndicatorFragment(): void {
    if (this.nowIndicatorFragment) {
      this.nowIndicatorFragment.view.visible = false;
      this.viewFragmentProvider.markFragmentForRemoval(this.nowIndicatorFragment);
      this.viewFragmentProvider.releaseFragment(this.nowIndicatorFragment);
      this.nowIndicatorFragment = undefined;
    }
    this.nowIndicatorFragmentSettingsKey = '';
  }

  private createTimeHeaderDataItems(numberOfHours: number, minutesPerUnit: number = 30): { id: string; text: string }[] {
    console.debug('[EPGView] creating time header data items');
    const items = [];
    let seconds = this.epgStartTimeInSeconds as roLongInteger;
    let i = 0;
    while (i < numberOfHours * (60 / minutesPerUnit)) {
      const formattedTime = this.getFormattedTimeForTimeHeader(seconds);
      items.push({
        id: `${formattedTime}-${seconds}`,
        text: formattedTime,
      });
      seconds = seconds + minutesPerUnit * 60 as roLongInteger; // increment by 30 minutes
      i++;
    }
    return items;
  }

  private getFormattedTimeForTimeHeader(seconds: roLongInteger): string {
    this.sharedDate.setTime(this.convertSecondsToHsDateMs(seconds));
    let hours = this.sharedDate.getHours();
    let minutes = this.sharedDate.getMinutes();

    if (this.timeHeaderIntervalMinutes === undefined && this.timeHeaderUse24Hours === undefined) {
      minutes = Math.round(minutes / 30) * 30;
    }

    if (minutes >= 60) {
      minutes = 0;
      hours = (hours + 1) % 24;
    }
    if (this.timeHeaderUse24Hours) {
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }
    const period = hours >= 12 ? 'PM' : 'AM';
    const formattedHours = hours % 12 === 0 ? 12 : hours % 12;
    return `${String(formattedHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
  }

  convertSecondsToHsDateMs(seconds: roLongInteger): roLongInteger {

    if (typeof seconds !== 'number' || isNaN(seconds)) {
      return 0 as roLongInteger;
    }
    hs_native_roku(` temp& = seconds& * 1000&
    return temp&`);

    return seconds * 1000 as roLongInteger; // Convert seconds to milliseconds
  }

  override onWillReuse(): void {
    this.releaseTimeHeaderRow();
    this.releaseNowIndicatorFragment();
    this.stopTimer();
    this.currentScrollX = 0;
    super.onWillReuse();
  }

  protected override onReleaseRenderer(renderer: ISGNGroup): void {
    this.stopTimer();
    this.hibernateVisibleRows();
    this.releaseTimeHeaderRow();
    this.releaseNowIndicatorFragment();
    // Remove EPG-specific overlay children before the base class strips the renderer
    if (this.timeOverlay) {
      renderer.removeChild(this.timeOverlay);
      this.timeOverlay = undefined!;
    }
    if (this.channelOverlay) {
      renderer.removeChild(this.channelOverlay);
      this.channelOverlay = undefined!;
    }
    super.onReleaseRenderer(renderer);
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    if (phase === ViewPhase.Mounted) {
      console.debug('[EPGView] onViewPhaseChange: mounted');
      this.stopTimer();
      this.startTimer();
    } else if (phase === ViewPhase.Unmounted) {
      console.debug('[EPGView] onViewPhaseChange: unmounted');
      this.stopTimer();
      this.releaseTimeHeaderRow();
      this.releaseNowIndicatorFragment();
    }
  }

  private startTimer(): void {
    console.info('[EPGView] start timer');
    this.timerId = setInterval(() => {
      console.info('[EPGView] timer tick');
      this.updateTimeIndicator(this.currentScrollX);
    }, 60000);
  }

  private stopTimer(): void {
    if (this.timerId) {
      console.info('[EPGView] stop timer');
      clearInterval(this.timerId);
      this.timerId = undefined;
    }
  }


  override getPointInLocalCoordinates(point: { x: number; y: number }): { x: number; y: number } {
    const local = super.getPointInLocalCoordinates(point);
    return { x: local.x, y: local.y - this.headerHeight - this.gapBetweenTimeOverlayAndChannelOverlay };
  }

  override resolvePointerTarget(point: CollectionViewPointerPoint): CollectionViewPointerTarget | undefined {
    return this.isProgramPoint(point) ? super.resolvePointerTarget(point) : undefined;
  }

  override resolvePointerRowTarget(point: CollectionViewPointerPoint): CollectionViewPointerRowTarget | undefined {
    return this.isProgramPoint(point) ? super.resolvePointerRowTarget(point) : undefined;
  }

  private isProgramPoint(point: CollectionViewPointerPoint): boolean {
    const local = super.getPointInLocalCoordinates(point);
    return local.x >= this.channelOverlayWidth && local.x < this.viewportWidth
      && local.y >= this.headerHeight + this.gapBetweenTimeOverlayAndChannelOverlay && local.y < this.viewportHeight;
  }

  override getNextItemIndicesWhenMovingVertically(direction: number): [number, number] {
    // we know the direction, we need to ask the row for the next item index, and if not, move to next row

    let nextRowIndex = this.focusedIndices[0];
    let nextItemIndex = this.getNextItemIndexWhenMovingVerticallyWithinRow(nextRowIndex, direction);
    if (nextItemIndex === -1) {
      // move to next row, try to get focused index from there
      nextRowIndex = this.getNextValidRowIndex(nextRowIndex, direction);
      const nextRow = this.rows[nextRowIndex];
      if (nextRow) {
        // valid row, get focused index from there
        console.debug('getNextItemIndicesWhenMovingVertically: Focus on closest item');
        nextItemIndex = nextRow.getItemIndexWhenEnteringRowVertically(direction);
      } else {
        // we are out of bounds, stay where we are
        nextRowIndex = this.focusedIndices[0];
        nextItemIndex = this.focusedIndices[1];
      }
    }

    return [nextRowIndex, nextItemIndex];
  }

  protected override handleVerticalKeyPress(direction: number, isLongPress: boolean, isLongPressEnd: boolean): boolean {
    this.requestedDirectionToMove = Direction.Vertical;
    this.direction = direction;
    let targetIndices: [number, number];
    if (isLongPress) {
      console.debug('Long press - CollectionView is handling DOWN key press');
      targetIndices = this.getVerticalBoundaryTargetIndices(direction);
    } else {
      console.debug('Short press - checking if Row is handling DOWN key press');
      // This block was simplified to avoid unnecessary complexity
      // Let's assume that EPG contains rows which aren'r GridRow or ListRPw type but of type EPGProgramRow ('one row per channel')
      const currentRowIndex = this.focusedIndices[0];
      const nextRowIndex = this.getNextValidRowIndex(currentRowIndex, direction);
      if (nextRowIndex === currentRowIndex) {
        console.debug('No movement needed, stay on the same row');
        return false;
      } else {
        console.debug('Moving to next row');
        const nextRow = this.rows[nextRowIndex];
        targetIndices = [nextRowIndex, nextRow.getItemIndexWhenEnteringRowVertically(direction)];
      }
    }

    const isSameRow = targetIndices[0] === this.focusedIndices[0];
    const isSameItem = targetIndices[1] === this.focusedIndices[1];
    const isInvalidRow = targetIndices[0] === -1;
    const isInvalidItem = targetIndices[1] === -1;
    if ((isSameRow && isSameItem) || isInvalidRow || isInvalidItem) {
      //! Here we can also define some additional flag to indicate globally that we don't need to move (like this.needToAnimate = false)
      // It could be useful for _tick to know that we don't need to move
      console.debug('No movement needed or invalid target indices', targetIndices);
      return false;
    }
    // We have valid target indices and they are different from the current focus
    const speedIndex = isLongPress || isLongPressEnd ? 1 : 0;
    this.startAnimatingBetweenIndices(targetIndices[0], targetIndices[1], speedIndex, isLongPressEnd);
    return true;
  }

}
