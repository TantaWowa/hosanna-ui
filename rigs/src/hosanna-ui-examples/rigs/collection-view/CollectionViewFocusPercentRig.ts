// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewFocusPercentRig, CollectionViewFocusPercentRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFocusPercentRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewFocusPercentRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFocusPercentRig-generated-struct';
export { CollectionViewFocusPercentRig, CollectionViewFocusPercentRigViewStruct };

import { blendColors, colorToHex } from '@hs-src/hosanna-bridge-core/color';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNGroup, ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionViewFocusIndicatorTransitionType,
  ICollectionViewDataSourceRow,
  ICollectionViewRowSettings,
  RowFocusAnimationStrategy,
  VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { IInstancePool, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import {
  IViewFragment,
  IAppConfig,
  ViewFragmentCallbackHandler,
  IViewFragmentCallbackNameMap,
  ViewFragmentCallbackType,
  ViewFragmentFocusPercentCallbackHandler,
} from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { NextViewFocus, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export const FOCUS_PERCENT_RIG_COLLECTION_ID = 'focusPercentCollection';
export const FOCUS_PERCENT_RIG_BLUR_TARGET_ID = 'focusPercentBlurTarget';
export const FOCUS_PERCENT_RIG_SAME_ROW_JUMP_ID = 'focusPercentJumpSameRow';
export const FOCUS_PERCENT_RIG_STATUS_ID = 'focusPercentStatus';
export const FOCUS_PERCENT_RIG_ROW_COUNT = 16;
export const FOCUS_PERCENT_RIG_ITEM_COUNT = 14;
export const FOCUS_PERCENT_RIG_CELL_TRACK_WIDTH = 240;
export const FOCUS_PERCENT_RIG_HEADER_TRACK_WIDTH = 520;
export const FOCUS_PERCENT_RIG_CUSTOM_ROW_COUNT = 6;
export const FOCUS_PERCENT_RIG_CUSTOM_CELL_KEY = 'cells.focusPercentCustom';
export const FOCUS_PERCENT_RIG_CUSTOM_CONTROL_KEY = 'cells.focusPercentCustomControl';

/** Give bridge-based regression journeys time to observe an intermediate sample. */
export function GetFocusPercentRigTiming(): { baseAnimationDuration?: number } {
  const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
  return app?.launchArgs?.focusPercentSlowTransition === 'true' ? { baseAnimationDuration: 650 } : {};
}

interface FocusPercentRigItem {
  id: string;
  title: string;
  supportLabel: string;
  cellSettingsKey: string;
}

interface FocusPercentRigRowData {
  label: string;
}

export function ResolveFocusPercentRigTransition(value: unknown): CollectionViewFocusIndicatorTransitionType {
  if (value === 'instant') {
    return CollectionViewFocusIndicatorTransitionType.Instant;
  }
  if (value === 'startEnd') {
    return CollectionViewFocusIndicatorTransitionType.StartEnd;
  }
  return CollectionViewFocusIndicatorTransitionType.Continuous;
}

/** A bounded visible window over enough rows and items to exercise both pools. */
export function CreateFocusPercentRigRows(
  callbacksEnabled = true,
  modulePointers = false,
  configuredStyles = false,
  callbackStyles = false,
): ICollectionViewDataSourceRow<FocusPercentRigRowData, FocusPercentRigItem>[] {
  const rows: ICollectionViewDataSourceRow<FocusPercentRigRowData, FocusPercentRigItem>[] = [];
  const labels = [
    'Custom header and cells',
    'Second custom header and cells',
    'Plain label header stays unchanged',
    'Mixed cells: every third cell has no percentage callbacks',
    'Hidden focus indicator, percentage callbacks remain active',
  ];
  for (let rowIndex = 0; rowIndex < FOCUS_PERCENT_RIG_ROW_COUNT; rowIndex++) {
    const settings: ICollectionViewRowSettings = {
      rowType: 'HorizontalRow',
      cellSettingsKey: 'cells.focusPercentSupported',
      useMixedCellStyleKeys: true,
      cellSize: [280, 176],
      height: 268,
      spacing: 32,
      contentOffset: [160, 0],
      screenPosition: [0, 76],
      viewportWidth: 1760,
      clippingRect: [0, 0, 1920, 816],
      showSelectedStyles: true,
      showFocusFootprint: true,
      headerSettings: {
        headerAppearance: 'onTop',
        headerComponent: rowIndex === 2
          ? undefined
          : callbacksEnabled
            ? configuredStyles ? 'headerComponents.fragmentFocusAnimationHeader'
              : modulePointers ? 'headerComponents.focusPercentModule' : 'headerComponents.focusPercentRig'
            : 'headerComponents.focusPercentControl',
        height: 64,
        positionOffset: [160, 0],
        labelOffset: [160, 0],
        textColor: '#FFFFFF',
        fontKey: '~theme.fonts.heading-28',
      },
      focusSettings: {
        horizAnimSettings: RowFocusAnimationStrategy.Floating,
        indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
        indicatorBlendColor: '#66E3FF',
        feedbackOffsets: [-8, -8, 8, 8],
        focusedScale: 1.04,
        hideFocusIndicator: rowIndex === 4,
      },
    };
    const items: FocusPercentRigItem[] = [];
    for (let itemIndex = 0; itemIndex < FOCUS_PERCENT_RIG_ITEM_COUNT; itemIndex++) {
      const supported = callbacksEnabled && (rowIndex !== 3 || itemIndex % 3 !== 2);
      items.push({
        id: `focus-percent-${rowIndex}-${itemIndex}`,
        title: `Row ${rowIndex + 1} / Cell ${itemIndex + 1}`,
        supportLabel: supported ? (configuredStyles || callbackStyles ? 'Animated surface' : 'Item / row progress') : 'Control cell',
        cellSettingsKey: supported
          ? configuredStyles ? 'cells.fragmentFocusAnimationProof'
            : callbackStyles ? 'cells.fragmentFocusCallbackProof'
              : modulePointers ? 'cells.focusPercentModule' : 'cells.focusPercentSupported'
          : 'cells.focusPercentControl',
      });
    }
    rows.push({
      id: `focus-percent-row-${rowIndex}`,
      settings,
      data: { label: labels[rowIndex] ?? `Pool reuse row ${rowIndex + 1}` },
      items,
    });
  }
  return rows;
}

export function CreateFocusPercentRigCustomRows(): ICollectionViewDataSourceRow<FocusPercentRigRowData, FocusPercentRigItem>[] {
  const rows = CreateFocusPercentRigRows(false).slice(0, FOCUS_PERCENT_RIG_CUSTOM_ROW_COUNT);
  for (let rowIndex = 0; rowIndex < 2; rowIndex++) {
    const key = rowIndex === 0 ? FOCUS_PERCENT_RIG_CUSTOM_CELL_KEY : FOCUS_PERCENT_RIG_CUSTOM_CONTROL_KEY;
    rows[rowIndex].settings!.cellSettingsKey = key;
    rows[rowIndex].data.label = rowIndex === 0 ? 'Custom BaseCell with progress' : 'Custom BaseCell with omitted flags';
    for (const item of rows[rowIndex].items) {
      item.cellSettingsKey = key;
      item.supportLabel = rowIndex === 0 ? 'Custom progress consumer' : 'BaseCell flags omitted';
    }
  }
  return rows;
}

export function ConfigureFocusPercentRigModuleCallbacks(appConfig: IAppConfig): void {
  const cellFocus: AsyncFunctionPointer<ViewFragmentFocusPercentCallbackHandler> = ApplyFocusPercentRigCellFocus;
  const cellRowFocus: AsyncFunctionPointer<ViewFragmentFocusPercentCallbackHandler> = ApplyFocusPercentRigCellRowFocus;
  const headerRowFocus: AsyncFunctionPointer<ViewFragmentFocusPercentCallbackHandler> = ApplyFocusPercentRigHeaderRowFocus;
  const cellCallbacks: IViewFragmentCallbackNameMap = {
    onFocusPercentChanged: [cellFocus], onRowFocusPercentChanged: [cellRowFocus],
  };
  const headerCallbacks: IViewFragmentCallbackNameMap = {
    onRowFocusPercentChanged: [headerRowFocus],
  };
  appConfig.updateBranch('cells.focusPercentModule', { $extends: 'cells.focusPercentControl', callbacks: cellCallbacks });
  appConfig.updateBranch('headerComponents.focusPercentModule', { $extends: 'headerComponents.focusPercentControl', callbacks: headerCallbacks });
}

// Each callback owns a dedicated child field. Status styles and framework root scale keep
// their existing owners. No label formatting or screen state updates run on animation frames.
export function ApplyFocusPercentRigCellFocus(fragment: IViewFragment, percent: number): void {
  const fill = fragment.viewsById['itemFocusFill'] as ISGNRectangle | undefined;
  if (fill) {
    fill.width = FOCUS_PERCENT_RIG_CELL_TRACK_WIDTH * percent;
  }
}

export function ApplyFocusPercentRigCellRowFocus(fragment: IViewFragment, percent: number): void {
  const fill = fragment.viewsById['rowFocusFill'] as ISGNRectangle | undefined;
  if (fill) {
    fill.width = FOCUS_PERCENT_RIG_CELL_TRACK_WIDTH * percent;
  }
}

export function ApplyFocusPercentRigHeaderRowFocus(fragment: IViewFragment, percent: number): void {
  const fill = fragment.viewsById['rowFocusFill'] as ISGNRectangle | undefined;
  if (fill) {
    fill.width = FOCUS_PERCENT_RIG_HEADER_TRACK_WIDTH * percent;
  }
}

/** Public BaseCell extension with deliberately omitted percentage capability flags. */
export class FocusPercentRigCustomControlCell extends BaseCell {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;
  viewFragment?: IViewFragment;
  private visible = false;

  protected override changeRowHidden(item: IIdentifiable | undefined): void {
    if (!item) return;
    if (!this.viewFragment) {
      this.viewFragment = this.viewFragmentProvider.getViewFragmentByStyleKey('cells.focusPercentControl');
    }
    const fragment = this.viewFragment;
    if (!fragment) throw new Error('Expected the custom-cell proof fragment.');
    const parent = fragment.view.getParent();
    if (parent !== this.row.container) {
      parent?.removeChild(fragment.view);
      this.row.container.appendChild(fragment.view);
    }
    fragment.view.visible = this.visible;
    applyDataMap(fragment, item);
    this.applyViewStatus(this.viewStatus);
  }

  override setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.viewFragment) this.viewFragment.view.visible = visible;
  }

  override renderAt(x: number, y: number): void {
    if (this.viewFragment) this.viewFragment.view.translation = [x, y];
  }

  override applyViewStatus(status: ViewStatus): void {
    this.viewStatus = status;
    if (this.viewFragment) this.viewFragmentProvider.applyViewStatus(this.viewFragment, status);
  }

  override applyScale(scale: number): void {
    if (this.viewFragment) this.viewFragment.view.scale = [scale, scale];
  }

  override getFocusHolder(): ISGNGroup | undefined {
    return this.viewFragment?.view;
  }
}

/** This cell consumes progress; the layout owns registration and detachment. */
export class FocusPercentRigCustomCell extends FocusPercentRigCustomControlCell {
  supportsFocusPercent = true;
  supportsRowFocusPercent = true;
  focusPercent?: number;
  rowFocusPercent?: number;
  private deliveries = 0;

  setFocusPercents(focusPercent: number, rowFocusPercent: number, _force?: boolean): void {
    this.focusPercent = focusPercent;
    this.rowFocusPercent = rowFocusPercent;
    const fragment = this.viewFragment;
    if (!fragment) return;
    ApplyFocusPercentRigCellFocus(fragment, focusPercent);
    ApplyFocusPercentRigCellRowFocus(fragment, rowFocusPercent);
    this.deliveries++;
    const label = fragment.viewsById['progressDeliveryCount'] as ISGNLabel;
    label.text = `Progress deliveries: ${this.deliveries}`;
  }
}

/** Callback counterpart to cells.fragmentFocusAnimationProof: same two fields and endpoints. */
function ApplyFragmentSurfaceCallback(fragment: IViewFragment, percent: number): void {
  const surface = fragment.viewsById.surface as ISGNRectangle;
  const status = fragment.viewStatus;
  if (status === ViewStatus.Disabled || status === ViewStatus.Error || status === ViewStatus.Interacted) return;
  const selected = status === ViewStatus.Selected || status === ViewStatus.FocusSelected;
  const normalOpacity = selected ? 0.65 : 0.45;
  const normalColor = status === ViewStatus.FocusFootprint ? '#423B63' : selected ? '#704D2A' : '#1A2B3E';
  const focusedColor = selected ? '#BD641E' : '#12758C';
  surface.opacity = normalOpacity + (1 - normalOpacity) * percent;
  if (percent <= 0) surface.color = normalColor;
  else if (percent >= 1) surface.color = focusedColor;
  else surface.color = colorToHex(blendColors(normalColor, focusedColor, percent));
}

export function RegisterFocusPercentRigCallbacks(provider: IViewFragmentProvider): void {
  provider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
    ViewFragmentCallbackType.OnFocusPercentChanged,
    'focusPercentRigCellFocus',
    ApplyFocusPercentRigCellFocus,
  );
  provider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
    ViewFragmentCallbackType.OnRowFocusPercentChanged,
    'focusPercentRigCellRowFocus',
    ApplyFocusPercentRigCellRowFocus,
  );
  provider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
    ViewFragmentCallbackType.OnRowFocusPercentChanged,
    'focusPercentRigHeaderRowFocus',
    ApplyFocusPercentRigHeaderRowFocus,
  );
}

export function RegisterFragmentSurfaceCallbacks(provider: IViewFragmentProvider): void {
  provider.registerViewFragmentCallback(
    ViewFragmentCallbackType.OnFocusPercentChanged, 'fragmentSurfaceProgress', ApplyFragmentSurfaceCallback,
  );
  provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
    ViewFragmentCallbackType.OnApplyViewStatus, 'fragmentSurfaceStatus', (_host, fragment, _data, status) => {
      const focused = status === ViewStatus.Focused || status === ViewStatus.FocusSelected;
      ApplyFragmentSurfaceCallback(fragment, fragment.focusPercent ?? (focused ? 1 : 0));
    },
  );
}

@view('CollectionViewFocusPercentRig')
export class CollectionViewFocusPercentRigView extends BaseExampleScreenView<CollectionViewFocusPercentRigState> {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;
  @state private dataSource = new CollectionViewDataSource([]);
  @state private status = 'Collection focused. Select a cell to retain its selected style.';
  private transition = CollectionViewFocusIndicatorTransitionType.Continuous;
  private callbacksEnabled = true;
  private lastHandledInputTimestamp = -1;

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    this.transition = ResolveFocusPercentRigTransition(app?.launchArgs?.focusPercentTransition);
    this.callbacksEnabled = app?.launchArgs?.focusPercentCallbacks !== 'off';
    const modulePointers = app?.launchArgs?.focusPercentCallbacks === 'module';
    const customCells = app?.launchArgs?.focusPercentFixture === 'customCells';
    if (modulePointers) {
      ConfigureFocusPercentRigModuleCallbacks(AppUtils.resolve<IAppConfig>('appConfig'));
    }
    if (customCells) {
      const pool = AppUtils.resolve<IInstancePool>('instancePool');
      pool.prepopulate(FOCUS_PERCENT_RIG_CUSTOM_CELL_KEY, FocusPercentRigCustomCell, FOCUS_PERCENT_RIG_ITEM_COUNT);
      pool.prepopulate(FOCUS_PERCENT_RIG_CUSTOM_CONTROL_KEY, FocusPercentRigCustomControlCell, FOCUS_PERCENT_RIG_ITEM_COUNT);
    }
    if (this.callbacksEnabled && !modulePointers && !customCells) {
      RegisterFocusPercentRigCallbacks(this.viewFragmentProvider);
    }
    this.dataSource.appendRows(
      customCells ? CreateFocusPercentRigCustomRows() : CreateFocusPercentRigRows(this.callbacksEnabled, modulePointers),
      undefined,
      true,
    );
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111F' }),
        CollectionView({
          ...GetFocusPercentRigTiming(),
          id: FOCUS_PERCENT_RIG_COLLECTION_ID,
          dataSource: this.dataSource,
          viewportWidth: 1920,
          viewportHeight: 816,
          rowSpacing: 28,
          verticalFocusAnimationType: VerticalFocusAnimationType.Fixed,
          focusIndicatorTransitionType: this.transition,
          onItemSelected: (event) => {
            this.status = `Selected row ${event.rowIndex + 1}, cell ${(event.itemIndex ?? 0) + 1}. Move away to see the retained style.`;
          },
        })
          .translation([0, 240])
          .width(1920)
          .height(816)
          .nextFocusMap({ default: NextViewFocus.Maintain })
          .onInputEvent((event) => this.handleFocusToggle(event))
          .isInitialFocus(),
        Rectangle({ width: 1920, height: 240, color: '#07111F' }),
        Label({
          text: 'CollectionView focus percentages',
          fontKey: '~theme.fonts.heading-40',
          color: '#FFFFFF',
          width: 1400,
          height: 56,
        }).translation([240, 24]),
        Label({
          text: `Cyan: focusPercent. Green: rowFocusPercent. Indicator: ${this.transition}. Callbacks: ${this.callbacksEnabled ? 'on' : 'off'}.`,
          fontKey: '~theme.fonts.text-regular-24',
          color: '#C9D7E6',
          width: 1580,
          height: 38,
        }).translation([160, 92]),
        Label({
          text: 'Arrow keys move focus. Hold to recycle cells and rows. PLAY moves focus out and back. SELECT retains selection.',
          fontKey: '~theme.fonts.text-regular-20',
          color: '#9FB1C5',
          width: 1600,
          height: 34,
        }).translation([160, 136]),
        Label({
          id: FOCUS_PERCENT_RIG_STATUS_ID,
          text: this.status,
          fontKey: '~theme.fonts.text-regular-20',
          color: '#71E6A7',
          width: 1330,
          height: 32,
        }).translation([160, 182]),
        Button({
          id: FOCUS_PERCENT_RIG_BLUR_TARGET_ID,
          text: 'Return to list',
          width: 260,
          height: 52,
          onClick: () => this.restoreCollectionFocus(),
        })
          .translation([1510, 88])
          .nextFocusMap({
            down: FOCUS_PERCENT_RIG_SAME_ROW_JUMP_ID,
            default: FOCUS_PERCENT_RIG_COLLECTION_ID,
          })
          .onInputEvent((event) => this.handleFocusToggle(event)),
        Button({
          id: FOCUS_PERCENT_RIG_SAME_ROW_JUMP_ID,
          text: 'Jump row 1 -> 2',
          width: 260,
          height: 52,
          onClick: () => this.jumpSameRowWhileBlurred(),
        })
          .translation([1510, 152])
          .nextFocusMap({
            up: FOCUS_PERCENT_RIG_BLUR_TARGET_ID,
            default: FOCUS_PERCENT_RIG_COLLECTION_ID,
          })
          .onInputEvent((event) => this.handleFocusToggle(event)),
      ]),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (!this.handleFocusToggle(event)) {
      super.onInputEvent(event);
    }
  }

  private handleFocusToggle(event: HsInputEvent): boolean {
    if (!event.isKeyPress || event.key !== Key.Play) {
      return false;
    }
    event.consumed = true;
    if (event.timestamp === this.lastHandledInputTimestamp) {
      return true;
    }
    this.lastHandledInputTimestamp = event.timestamp;
    if (this.getSubView<CollectionViewView>(FOCUS_PERCENT_RIG_COLLECTION_ID)?.isInFocusChain()) {
      this.setFocusedSubview(FOCUS_PERCENT_RIG_BLUR_TARGET_ID);
      this.status = 'Collection blurred. Both progress bars should clear; existing footprint styles remain.';
    } else {
      this.restoreCollectionFocus();
    }
    return true;
  }

  private restoreCollectionFocus(): void {
    this.setFocusedSubview(FOCUS_PERCENT_RIG_COLLECTION_ID);
    this.status = 'Collection focused again. Its remembered cell and row regain progress.';
  }

  private jumpSameRowWhileBlurred(): void {
    const collection = this.getSubView<CollectionViewView>(FOCUS_PERCENT_RIG_COLLECTION_ID);
    if (!collection) {
      return;
    }
    const targetItem = collection.focusedIndices[0] === 0 && collection.focusedIndices[1] === 1 ? 0 : 1;
    collection.jumpToRow(0, targetItem);
    this.status = `Jumped row 1 to cell ${targetItem + 1} while blurred. Only cell ${targetItem + 1} should keep footprint.`;
  }
}
