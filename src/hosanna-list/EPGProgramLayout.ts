import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { ICollectionViewRowSettings, RenderEvent } from './CollectionViewAPI';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNLabel, ISGNPoster, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IEPGProgramItem, IEPGView } from './EPGViewApi';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { AppConfig, IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { BaseCell } from './BaseCell';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { applyFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { applyFragmentConstraints } from '@hs-src/hosanna-ui/lib/FragmentConstraints';
import { shapeRokuRtlText } from '@hs-src/hosanna-ui/lib/text/RokuRtlTextShaper';

export class EPGProgramLayout extends BaseCollectionViewLayout {

  @inject({ eager: true }) fontManager!: FontManager;
  @inject({ eager: true }) appConfig!: AppConfig;

  enabled = true;

  private secondsToPixels = 1;
  private epgStartSec: roLongInteger = 0 as roLongInteger;
  private channelColumnWidth = 0;

  startXs: number[] = [];
  widths: number[] = [];

  private channelLabel?: ISGNLabel;
  private channelBackgroundImage?: ISGNPoster;
  private channelLabelGroup?: ISGNGroup;
  private channelLabelGroupNormalSettings?: JsonData;
  private channelFragment?: IViewFragment;
  private channelFragmentSettingsKey = '';
  private channelFragmentNeedsBinding = true;

  override assignRow(row: Parameters<BaseCollectionViewLayout['assignRow']>[0]) {
    super.assignRow(row);
    console.debug('[EPGProgramLayout] assignRow');
    const rowContent = this.row.content;
    const settings: ICollectionViewRowSettings = rowContent.settings ?? {};
    this.channelFragmentNeedsBinding = true;
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    this.secondsToPixels = Number(settings.secondsToPixels ?? 1);
    this.epgStartSec = (settings.epgStartTimeInSeconds ?? 0) as roLongInteger;

    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    this.channelColumnWidth = Number(settings.channelColumnWidth ?? 0);

    this.row.xOffset = this.channelColumnWidth;

    const items = (rowContent.items ?? []) as IEPGProgramItem[];
    this.startXs = [];
    this.widths = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const startSec = it.startSec as roLongInteger;
      const endSec = it.endSec as roLongInteger;
      const startX = (startSec - this.epgStartSec) * this.secondsToPixels;
      const width = Math.max(0, (endSec - startSec) * this.secondsToPixels);
      this.startXs[i] = startX;
      this.widths[i] = width;
    }

    this.channelLabelGroupNormalSettings = this.appConfig.get<JsonData>('controls.EPGProgramLayout.channelLabelGroup.normal');
  }

  override getHorizontalVirtualPositionForIndex(index: number): number {
    console.debug('[EPGProgramLayout] getVirtualPositionForIndex', index);
    if (index < 0 || index >= this.numberOfItems) return 0;
    return this.startXs[index] || 0;
  }

  override getCellWidth(index: number): number {
    return this.row.isVariableWidth ? this.widths[index] ?? this.row.cellSize[0] : super.getCellWidth(index);
  }

  override getCellIndexAtVirtualPosition(virtualPosition: number): number {
    if (!this.row.isVariableWidth) {
      return super.getCellIndexAtVirtualPosition(virtualPosition);
    }
    const startXs = this.startXs;
    const widths = this.widths;
    const count = startXs.length;
    for (let index = 0; index < count; index++) {
      if (virtualPosition < startXs[index] + widths[index]) {
        return index;
      }
    }
    return Math.max(0, count - 1);
  }

  override isIndexInModifiedFloatingFocusAreaAtPosition(index: number, virtualPosition: number): boolean {
    if (!this.row.isVariableWidth) {
      return super.isIndexInModifiedFloatingFocusAreaAtPosition(index, virtualPosition);
    }
    const row = this.row;
    const start = this.getHorizontalVirtualPositionForIndex(index) - virtualPosition + row.xOffset;
    const focusAreaLeft = row.getFocusAreaLeft?.() ?? row.xOffset;
    const focusAreaRight = row.getFocusAreaRight?.() ?? row.floatingFocusAreaWidth;
    return start >= focusAreaLeft && start + this.getCellWidth(index) <= focusAreaRight;
  }

  override render(event: RenderEvent): void {
    console.debug('[EPGProgramLayout] render');
    if (!this.enabled) {
      console.debug('[EPGProgramLayout] render: not enabled');
      return;
    };
    const row = this.row;
    if (row.isHidden) {
      if (event.isForced) this.renderAsHiddenRow();
      return;
    }

    let y = event.position || 0;
    row.lastRenderedY = y;

    this.renderHeader(y);
    y += row.headerHeight;

    const virtualX = event.virtualX !== undefined ? event.virtualX : this.virtualPosition;
    this.virtualPosition = virtualX;

    this.createChannelLabelGroup(y);

    for (const cell of this.renderedCells) {
      const x = this.getCellXPosition(cell.index, virtualX);
      cell.renderAt(x, y);
    }

    if (this.hasFooter) {
      this.renderFooter(row.lastRenderedY);
    }
    this.setSupplementaryViewsVisible(this.renderedCells.length > 0);
  }

  private getCellXPosition(idx: number, virtualX: number): number {
    const xFloat = this.row.xOffset + (this.startXs[idx] ?? 0) - virtualX;
    console.debug('[EPGProgramLayout] getCellXPosition: xFloat', xFloat);
    return xFloat > 0 ? (xFloat + 0.5) | 0 : ((xFloat - 0.5) | 0);
  }

  override onExitScreen() {
    super.onExitScreen();
    this.cleanupChannelLabelGroup();
  }

  override onWillRelease(): void {
    super.onWillRelease();
    this.cleanupChannelLabelGroup();
  }

  private cleanupChannelLabelGroup(): void {
    console.debug('[EPGProgramLayout] cleanupChannelLabelGroup ');
    if (this.channelFragment) {
      this.channelFragment.view.visible = false;
      this.viewFragmentProvider.markFragmentForRemoval(this.channelFragment);
      this.viewFragmentProvider.releaseFragment(this.channelFragment);
      this.channelFragment = undefined;
    }
    this.channelFragmentSettingsKey = '';
    this.channelFragmentNeedsBinding = true;
    if (this.channelLabelGroup) {
      if (this.channelBackgroundImage) {
        this.nodePool.release(this.channelBackgroundImage);
        this.channelBackgroundImage = undefined;
      }
      if (this.channelLabel) {
        this.nodePool.release(this.channelLabel);
        this.channelLabel = undefined;
      }
      this.nodePool.release(this.channelLabelGroup);
      this.channelLabelGroup = undefined;
    } else {
      console.warn('[EPGProgramLayout] cleanupChannelLabelGroup: channel label group not found');
    }
  }

  private createChannelLabelGroup(y: number): void {
    const settingsKey = this.row.content.settings?.channelSettingsKey ?? '';
    if (settingsKey !== this.channelFragmentSettingsKey) {
      this.cleanupChannelLabelGroup();
      this.channelFragmentSettingsKey = settingsKey;
    }
    if (settingsKey) {
      this.renderChannelFragment(y, settingsKey);
      return;
    }
    const rowHeight = 120;
    const gapBetweenChannelOverlayAndContent = 30;

    if (!this.channelLabelGroup) {
      console.debug('[EPGProgramLayout] createChannelLabelGroup');
      this.channelLabelGroup = this.nodePool.get<ISGNGroup>('Group');
      (this.row.parent as IEPGView).channelOverlay.appendChild(this.channelLabelGroup);
    }

    if (!this.channelBackgroundImage) {
      console.debug('[EPGProgramLayout] render: channel background image not found / creating new one');
      this.channelBackgroundImage = this.nodePool.get<ISGNPoster>('Poster');
      this.channelBackgroundImage.uri = this.channelLabelGroupNormalSettings?.backgroundImageUri ?? '';
      this.channelBackgroundImage.blendColor = this.channelLabelGroupNormalSettings?.backgroundColor ?? '#ffffff';
      this.channelBackgroundImage.width = this.channelColumnWidth - gapBetweenChannelOverlayAndContent;
      this.channelBackgroundImage.height = rowHeight;
      this.channelBackgroundImage.visible = this.row.isOnScreen;
      this.channelLabelGroup.appendChild(this.channelBackgroundImage);
    }

    if (!this.channelLabel) {
      console.debug('[EPGProgramLayout] render: channel label not found / creating new one');
      this.channelLabel = this.nodePool.get<ISGNLabel>('Label');
      this.channelLabelGroup.appendChild(this.channelLabel);
    }

    const labelFont = this.fontManager.getFontWithKey(this.channelLabelGroupNormalSettings?.fontKey ?? '');
    if (labelFont) {
      this.channelLabel.font = labelFont;
    }

    const labelColor = this.channelLabelGroupNormalSettings?.textColor ?? '#000000';
    if (labelColor) {
      this.channelLabel.color = labelColor;
    }

    let channelName = (this.row.content?.data as { label?: string } | undefined)?.label ?? '';
    if (__ROKU__) {
      channelName = shapeRokuRtlText(channelName, this.appConfig?.getReadingDirection?.());
    }
    this.channelLabel.text = channelName;
    this.channelLabel.horizAlign = SGHorizontalAlignment.Center;
    this.channelLabel.vertAlign = SGVerticalAlignment.Center;

    this.channelLabel.height = rowHeight;
    this.channelLabel.width = this.channelColumnWidth - gapBetweenChannelOverlayAndContent;
    this.channelLabel.visible = this.row.isOnScreen;

    this.channelLabelGroup.translation = [0, y];
    this.channelLabelGroup.visible = this.row.isOnScreen;
  }

  private renderChannelFragment(y: number, settingsKey: string): void {
    if (!this.channelFragment) {
      this.channelFragment = this.viewFragmentProvider.getViewFragmentByStyleKey(settingsKey);
      if (this.channelFragment) {
        this.viewFragmentProvider.appendChild((this.row.parent as IEPGView).channelOverlay, this.channelFragment.view);
        this.channelFragmentNeedsBinding = true;
      }
    }
    const fragment = this.channelFragment;
    if (!fragment) {
      return;
    }
    if (this.channelFragmentNeedsBinding) {
      const data = this.row.content.data ?? {};
      const height = this.row.cellSize[1];
      if (fragment.$supportsDataMap) {
        applyDataMap(fragment, data);
      }
      const computed = applyFragmentComputed(fragment, data, { cellWidth: this.channelColumnWidth, cellHeight: height });
      applyFragmentConstraints(fragment, { cellWidth: this.channelColumnWidth, cellHeight: height, computed: computed });
      this.channelFragmentNeedsBinding = false;
    }
    fragment.view.translation = [0, y];
    fragment.view.visible = this.row.isOnScreen;
  }

  override calculateVisibleCells(virtualPosition: number, _yPosition: number, useBufferCells = true) {
    const row = this.row;
    const items = (row.content.items ?? []) as IEPGProgramItem[];
    if (!items || items.length === 0) {
      this.releaseAllCells();
      return;
    }

    this.lastUpdatedVisibleCellsVirtualPosition = virtualPosition;

    const viewportStart = virtualPosition;
    const viewportEnd = virtualPosition + (row.viewportWidth - row.xOffset);

    // Find visible items (simple linear scan; acceptable for typical EPG sizes)
    let visibleIndices: number[] = [];
    const itemCount = items.length;
    const startXs = this.startXs;
    const widths = this.widths;
    for (let i = 0; i < itemCount; i++) {
      const start = startXs[i];
      const endIndex = start + (widths[i] ?? 0);
      if (endIndex >= viewportStart && start <= viewportEnd) {
        visibleIndices.push(i);
      }
    }

    if (useBufferCells) {
      const buffer = 2;
      if (visibleIndices.length) {
        const first = Math.max(0, visibleIndices[0] - buffer);
        const last = Math.min(itemCount - 1, visibleIndices[visibleIndices.length - 1] + buffer);
        visibleIndices = [];
        //NOT SUPPORTED
        // visibleIndices.length = 0;
        for (let i = first; i <= last; i++) {
          visibleIndices.push(i);
        }
      }
    }

    // Horizontal-scroll throttle (see BaseCollectionViewLayout.calculateVisibleCells): during a
    // scroll pass (useBufferCells=true), if the visible program window is unchanged since the last
    // configure, skip re-configuring every cell. render() still repositions the already-configured
    // cells each frame via renderAt. This is the dominant EPG win: the timeline scroll drives every
    // channel row's calculateVisibleCells every frame, so without this each frame reconfigured
    // ~(rows x programs) cells. Content changes call with useBufferCells=false and are never skipped.
    const visibleRangeKey = visibleIndices.length
      ? visibleIndices[0] + '_' + visibleIndices[visibleIndices.length - 1]
      : '';
    if (useBufferCells && visibleRangeKey !== '' && visibleRangeKey === this.lastConfiguredVisibleRangeKey) {
      return;
    }
    this.lastConfiguredVisibleRangeKey = useBufferCells ? visibleRangeKey : '';

    // Prepare to track and render cells
    const cellsToRemoveById: Record<string, BaseCell> = { ...this.cellsByIndex };
    const rendered: typeof this.renderedCells = [];

    for (const i of visibleIndices) {
      const cell = this.configureCell(i, items[i]);
      // HSC converts delete keys to strings. An explicit conversion would run twice.
      // hs:disable-next-line HS-1043
      delete cellsToRemoveById[i];
      rendered.push(cell);
    }

    this.renderedCells = rendered;

    // Remove and release cells that are no longer visible
    for (const key in cellsToRemoveById) {
      const cell = cellsToRemoveById[key];
      delete this.cellsByIndex[key];
      cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
      cell.setVisible(false);
      this.instancePool.release(cell);
    }
  }

  correctHorizontalPositionWhenEnteringRowVertically(itemIndex: number): void {
    const virtualX = this.virtualPosition;
    const itemStartX = this.startXs[itemIndex];

    if (this.row.isVariableWidth && itemStartX + this.widths[itemIndex] > virtualX) {
      return;
    }

    const timelineRef = this.row.content.settings?.timelineRef;
    if (itemStartX < virtualX && timelineRef) {
      console.debug('[EPGProgramLayout] correctHorizontalPositionWhenEnteringRowVertically, X:', itemStartX);
      (timelineRef as { x: number }).x = this.startXs[itemIndex];
      (this.row.parent as IEPGView).onTimelineXChanged(this.startXs[itemIndex]);
    }
  }
}
