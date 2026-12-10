// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { SpringboardScreenViewStruct, SpringboardScreen } from '@hs-generated/hosanna-ui/views/screens/SpringboardScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import type { SpringboardScreenState } from '@hs-generated/hosanna-ui/views/screens/SpringboardScreen-generated-struct';
export { SpringboardScreenViewStruct, SpringboardScreen };
import { reuseClosures, state, view } from '../../lib/decorators';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewStruct, ViewState, IHosannaView } from '../lib/view-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IDeviceRegistry } from '@hs-src/hosanna-bridge-core/api';
import type { BaseApp } from '../../lib/BaseApp';
import { GridGroup } from '../groups/GridGroup';
import { Button } from '../controls/Button';
import { VGroup } from '../groups/VGroup';
import { Label } from '../primitives/Label';
import { Group } from '../groups/Group';
import { Rectangle } from '../primitives/Rectangle';
import { Spacer } from '../groups/Spacer';
import { HGroup } from '../groups/HGroup';
import { CheckBox } from '../controls/CheckBox';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView } from '../controls/ScrollView';
import { ComboBox, ComboBoxEvent } from '../controls/ComboBox/ComboBox';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import {
  DeviceLayoutOrientation,
  Expression,
  IHosannaDeviceLayoutInfo,
  IHosannaScreenInfo,
  parseExpression,
} from '@hs-src/hosanna-bridge-core/api';
import { IComboBoxItem } from '../../hosanna-api';
import {
  HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
  HosannaDeviceMetricsChangeEvent,
} from '../../lib/device-metrics-api';
import { INotification, onNotification } from '../../lib/notification-api';
import { DEVICE_PRESETS } from '../../lib/device-presets';

export interface ISpringboardScreenButtonData {
  label: string;
  view: () => ViewStruct<ViewState>;
  beforePresent?: () => HsPromise<void>;
  expressions?: Expression[];
}

export interface ISpringboardScreenViewData {
  title: string;
  expressions?: Expression[];
  buttons: ISpringboardScreenButtonData[];
}

export interface SpringboardLayoutContext {
  allSections: ISpringboardScreenViewData[];
  selectedSection?: ISpringboardScreenViewData;
  expression: Expression;
  orientation: DeviceLayoutOrientation;
  width: number;
  height: number;
  safeAreaInsets: IHosannaScreenInfo['safeAreaInsets'];
}

const LAST_VISITED_SCREENS = 'lastVisitedScreens';
const AUTO_OPEN_KEY = 'autoOpenLastScreen';
const LAST_SECTION_INDEX = 'lastSectionIndex';
const SPRINGBOARD_BUTTON_STYLE_KEY = 'controls.Button.springboard';

interface HosannaWebDeviceSelectionApi {
  selectDevice(device: string): void;
}

@view('SpringboardScreen')
export class SpringboardScreenView<T extends SpringboardScreenState = SpringboardScreenState> extends BaseView<T> {

  @state private autoOpenLastScreen: boolean;
  @state private selectedSectionIndex: number = 0;
  @state private lastVisitedScreens: string[] = [];
  @state private version: number = 1;

  @inject({ eager: true }) protected deviceLayout!: IHosannaDeviceLayoutInfo;

  private registry = AppUtils.resolve<IDeviceRegistry>('deviceRegistry');
  private didAutoOpen = false;
  private readonly shouldRememberLastVisitedScreens = false;

  protected registrySectionName = 'springboardScreen'; //! override this in the subclass
  protected viewData: ISpringboardScreenViewData[] = [];

  constructor() {
    super();
    this.setField('selectedSectionIndex' as keyof T, 0 as T[keyof T]);
    this.setField('lastVisitedScreens' as keyof T, [] as T[keyof T]);
    this.setField('version' as keyof T, 1 as T[keyof T]);
    // Read autoOpenLastScreen from registry, default to true if not set
    const stored = this.registry.read<boolean>(this.registrySectionName, AUTO_OPEN_KEY);
    this.autoOpenLastScreen = this.shouldRememberLastVisitedScreens && (stored !== undefined ? stored : true);
    let lastVisitedScreens = this.registry.read<string[]>(this.registrySectionName, LAST_VISITED_SCREENS) || [];
    if (!Array.isArray(lastVisitedScreens)) {
      lastVisitedScreens = [];
    }
    this.lastVisitedScreens = this.shouldRememberLastVisitedScreens ? lastVisitedScreens : [];
    // Restore the last-viewed section so backing out of a rig returns to where
    // you were (e.g. Native CV) instead of resetting to the default section —
    // essential for side-by-side rig comparison. (Independent of the
    // auto-open-last-screen memory, which stays gated by the flag above.)
    const savedSection = this.registry.read<number>(this.registrySectionName, LAST_SECTION_INDEX);
    if (typeof savedSection === 'number' && savedSection >= 0) {
      this.selectedSectionIndex = savedSection;
    }
  }

  /** Persist the current section so it survives a return to the springboard. */
  protected persistSelectedSection(): void {
    this.registry.write(this.registrySectionName, LAST_SECTION_INDEX, this.selectedSectionIndex);
  }

  getLastOpenedScreen() {
    while (this.lastVisitedScreens.length > 0) {
      const label = this.lastVisitedScreens[this.lastVisitedScreens.length - 1];
      if (this.findButtonInfo(label)) {
        return label;
      }
      this.removeLastVisitedScreen(label);
    }
  }

  protected getLegacySpringboardLabelAliases(): Record<string, string> {
    return {};
  }

  @onNotification(HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION)
  protected onDeviceMetricsDidChange(notification: INotification<HosannaDeviceMetricsChangeEvent>): void {
    this.handleDeviceMetricsDidChange(notification.data);
  }

  protected handleDeviceMetricsDidChange(_event: HosannaDeviceMetricsChangeEvent): void {
    if (!this.isPresented) {
      return;
    }
    this.viewManager.forceInvalidateViewState(this);
    this.viewManager.invalidateViewLayout(this);
  }

  protected prepareData() {
    //! override this method to prepare the data for the springboardScreen
    this.viewData = []
  }


  protected getFilteredViewData(expression: Expression = this.getCurrentExpression()): ISpringboardScreenViewData[] {
    const filteredSections: ISpringboardScreenViewData[] = [];
    for (const section of this.viewData) {
      if (!this.isVisibleForExpression(section, expression)) {
        continue;
      }
      const buttons = section.buttons.filter(button => this.isVisibleForExpression(button, expression));
      if (buttons.length > 0) {
        filteredSections.push({ ...section, buttons });
      }
    }
    return filteredSections;
  }

  private isVisibleForExpression(item: { expressions?: Expression[] }, expression: Expression): boolean {
    return !item.expressions || item.expressions.length === 0 || item.expressions.includes(expression);
  }

  private getCurrentExpression(): Expression {
    return parseExpression(this.deviceLayout?.expression);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return this.getViewsTv(this.getSpringboardLayoutContext());
  }

  protected getViewsTv(context: SpringboardLayoutContext): ViewStruct<ViewState>[] {
    return this.getViewsDefault(context);
  }

  @reuseClosures
  protected getViewsDefault(context: SpringboardLayoutContext): ViewStruct<ViewState>[] {
    const allSections = context.allSections;
    const canSwitchDevice = this.canSwitchDevicePreset();
    const topControls: ViewStruct<ViewState>[] = [
      Label({
        text: 'Hosanna UI Example SpringboardScreen',
        fontStyleKey: 'theme.fonts.heading-36'
      }),
      Spacer({ height: 50 }),
    ];
    if (canSwitchDevice) {
      topControls.push(
        this.getDeviceComboBox(520, 52),
        Spacer({ height: 30 })
      );
    }
    topControls.push(
      //Auto open screen
      HGroup([
        CheckBox({
          text: 'Auto Open Last Screen',
          isChecked: this.autoOpenLastScreen,
          labelStyleKey: 'controls.Label.checkbox',
          height: 48,
        })
          .onCheckChange((event) => {
            this.autoOpenLastScreen = !this.autoOpenLastScreen;
            this.registry.write(this.registrySectionName, AUTO_OPEN_KEY, this.autoOpenLastScreen);
          }),
      ]).itemSpacing(30),

      Spacer({ height: 50 }),
      this.getLastopenedScreenButtons(),
      Spacer({ height: 30 }),

      Rectangle({
        width: 1380,
        height: 1,
        color: '#ffffff',
      }),
      Spacer({ height: 50 })
    );

    // Section menu (left)
    const sectionMenu = GridGroup(
      allSections.map((section, idx) =>
        Button({
          text: section.title,
          styleKey: SPRINGBOARD_BUTTON_STYLE_KEY,
        })
          .onClick(() => {
            this.selectedSectionIndex = idx;
          })
          .width(260)
          .height(48)
      )
    ).columns(allSections.length > 7 ? 2 : 1)
      .itemSpacing(10);

    // Make the left-side section menu scrollable
    const sectionMenuScroll = ScrollView([sectionMenu])
      .horizontalAlignment(ScrollHorizontalAlignment.None)
      .verticalAlignment(ScrollVerticalAlignment.Floating)
      .viewportHeight(540)
      .viewportWidth(260);

    // Section content (right)
    const selectedSection = context.selectedSection;
    const sectionButtons: ViewStruct<ViewState>[] = [];

    for (const button of selectedSection?.buttons ?? []) {
      sectionButtons.push(this.getSpringboardButton(button!));
    }

    const sectionContent = VGroup([
      Label({
        text: selectedSection?.title ?? '',
        fontStyleKey: 'theme.fonts.heading-36',
        height: 50,
      }),
      Group([
        ScrollView([GridGroup(sectionButtons).itemSpacing(30),])
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .verticalAlignment(ScrollVerticalAlignment.Floating)
          .viewportHeight(480)
      ])
        .clippingRect([0, 0, 1080, 900])
    ]);

    return [
      Rectangle({
        width: 1920,
        height: 1080,
        color: '#0000FF', // Blue background to make buttons easier to see
      }),
      Group([
        VGroup([
          ...topControls,

          //Main content area
          ScrollView([
            HGroup([
              sectionMenuScroll,
              Spacer({ width: 90 }),
              Rectangle({
                width: 1,
                height: 600,
                color: '#ffffff',
              }),
              Spacer({ width: 90 }),
              sectionContent,
            ]),
          ])
            .clippingRect([0, 0, 1920, 1080])
            .horizontalAlignment(ScrollHorizontalAlignment.None)
            .verticalAlignment(ScrollVerticalAlignment.Floating)
            .viewportHeight(700)
            .viewportWidth(1080),
        ]),
      ])
        .translation([150, 60]),
    ];
  }

  private getSpringboardLayoutContext(): SpringboardLayoutContext {
    const expression = this.getCurrentExpression();
    const allSections = this.shouldRememberLastVisitedScreens
      ? this.getLastVisitedSectionFirst(this.getFilteredViewData(expression))
      : this.getFilteredViewData(expression);
    if (this.selectedSectionIndex >= allSections.length) {
      this.selectedSectionIndex = Math.max(0, allSections.length - 1);
    }

    const layout = this.deviceLayout;
    const safeAreaInsets = layout?.safeAreaInsets ?? {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    };
    const designWidth = layout?.designWidth ?? 1920;
    const designHeight = layout?.designHeight ?? 1080;
    const visibleWidth = layout?.viewportWidth && layout.viewportWidth > 0
      ? Math.min(designWidth, layout.viewportWidth)
      : designWidth;
    const visibleHeight = layout?.viewportHeight && layout.viewportHeight > 0
      ? Math.min(designHeight, layout.viewportHeight)
      : designHeight;

    return {
      allSections,
      selectedSection: allSections[this.selectedSectionIndex] || allSections[0],
      expression,
      orientation: layout?.orientation ?? DeviceLayoutOrientation.Landscape,
      width: Math.max(1, visibleWidth),
      height: Math.max(1, visibleHeight),
      safeAreaInsets,
    };
  }

  private getSpringboardButton(button: ISpringboardScreenButtonData, width?: number, height?: number): ViewStruct<ViewState> {
    let result = Button({
      text: button.label,
      styleKey: SPRINGBOARD_BUTTON_STYLE_KEY,
    })
      .onClick(() => this.presentSpringboardButton(button));
    if (width !== undefined) {
      result = result.width(width);
    }
    if (height !== undefined) {
      result = result.height(height);
    }
    return result;
  }

  private presentSpringboardButton(button: ISpringboardScreenButtonData, shouldSaveSelection = true): void {
    if (shouldSaveSelection) {
      this.saveLastSelectedView(button.label);
    }
    // Remember the section we launched from so returning lands back here.
    this.persistSelectedSection();

    const present = (): void => {
      //FIXMETRANSPILER - this is a workaround for the transpiler
      const view = button.view;
      hs_native_roku(`
       m.present(view())
       return invalid
      `)
      this.present(view());
    };

    if (button.beforePresent) {
      button.beforePresent()
        .then(present)
        .catch((error) => {
          console.error(`[SpringboardScreen] beforePresent failed for ${button.label}:`, error);
          present();
        });
      return;
    }

    present();
  }

  private getDeviceComboBox(width: number, height: number): ViewStruct<ViewState> {
    const items = this.getDeviceComboBoxItems();
    return ComboBox({
      id: 'springboardDevicePicker',
      width,
      height,
      selectedIndex: this.getSelectedDeviceIndex(items),
      items,
      placeholder: 'Device',
      maxVisibleItems: this.getComboBoxMaxVisibleItems(height),
      styleKey: 'controls.ComboBox.default',
    }).onSelectionChange((event: ComboBoxEvent) => {
      const item = items[event.index];
      if (typeof item?.value === 'string') {
        this.applyDevicePreset(item.value);
      }
    });
  }

  private getDeviceComboBoxItems(): IComboBoxItem[] {
    return Object.values(DEVICE_PRESETS).map((preset) => ({ label: preset.label, value: preset.id }));
  }

  private getSelectedDeviceIndex(items: IComboBoxItem[]): number | undefined {
    const preset = this.deviceLayout?.devicePreset;
    if (!preset) {
      return undefined;
    }
    const index = items.findIndex((item) => item.value === preset);
    return index >= 0 ? index : undefined;
  }

  private applyDevicePreset(deviceId: string): void {
    const selector = (globalThis as {
      __hosannaWebDeviceSelection?: HosannaWebDeviceSelectionApi;
    }).__hosannaWebDeviceSelection;
    if (selector) {
      // Device selection must re-bootstrap the Web host so its one-time input
      // adapter and capability registrations match the selected preset. The
      // development host owns canonical URL preservation and navigation.
      selector.selectDevice(deviceId);
      return;
    }
    console.warn('[SpringboardScreen] Device switching is only available through the development Web preview host.');
  }

  private canSwitchDevicePreset(): boolean {
    hs_native_roku('return false');
    return !!(globalThis as {
      __hosannaWebDeviceSelection?: HosannaWebDeviceSelectionApi;
    }).__hosannaWebDeviceSelection;
  }

  private getComboBoxMaxVisibleItems(itemHeight: number): number {
    const height = Math.max(1, this.deviceLayout?.designHeight ?? 1080);
    return Math.max(3, Math.min(6, Math.floor((height - itemHeight * 3) / itemHeight)));
  }

  saveLastSelectedView(label: string) {
    if (!this.shouldRememberLastVisitedScreens) {
      this.lastVisitedScreens = [];
      this.registry.write(this.registrySectionName, LAST_VISITED_SCREENS, this.lastVisitedScreens);
      this.version++;
      return;
    }
    if (this.lastVisitedScreens.includes(label)) {
      //remove it
      this.lastVisitedScreens = this.lastVisitedScreens.filter(screen => screen !== label);
    }
    this.lastVisitedScreens.push(label);
    this.selectedSectionIndex = 0;
    // Limit to last 5 visited screens
    if (this.lastVisitedScreens.length > 5) {
      this.lastVisitedScreens.shift(); // Remove the oldest screen if we exceed 5
    }
    this.registry.write(this.registrySectionName, LAST_VISITED_SCREENS, this.lastVisitedScreens);
    this.version++;
  }

  getLastopenedScreenButtons(): ViewStruct<ViewState> {
    if (this.lastVisitedScreens.length === 0) {
      return Label({ text: 'Choose a rig...' });
    }
    const buttonInfos: ISpringboardScreenButtonData[] = [];
    for (const label of this.lastVisitedScreens) {
      const button = this.findButtonInfo(label);
      if (button) {
        buttonInfos.push(button);
      } else {
        this.removeLastVisitedScreen(label);
      }
    }
    if (buttonInfos.length === 0) {
      return Label({ text: 'Choose a rig...' });
    }

    const buttons = buttonInfos.reverse().map(buttonInfo => {
      return Button({
        text: buttonInfo.label,
        width: 400,
        styleKey: SPRINGBOARD_BUTTON_STYLE_KEY,
      })
        .onClick(() => {
          //FIXMETRANSPILER - this is a workaround for the transpiler
          try {
            this.presentSpringboardButton(buttonInfo);
          } catch (error) {
            console.error('Error presenting view:', error);
            this.removeLastVisitedScreen(buttonInfo.label);
          }
          // this.present(buttonInfo.view());
        });
    });
    return GridGroup(buttons).itemSpacing(30);
  }

  getShortcutSection() {
    if (!this.shouldRememberLastVisitedScreens) {
      return [];
    }
    // Read last 5 visited screens from registry

    if (Array.isArray(this.lastVisitedScreens) && this.lastVisitedScreens.length > 0) {
      // Find button objects for each label
      const buttons = this.lastVisitedScreens
        .map(label => this.findButtonInfo(label))
        .filter(Boolean);

      if (buttons.length > 0) {
        return [{
          title: 'Last Visited Screens',
          buttons,
        }];
      }
    }
    return [];
  }


  // FIXME: This is not correct, but it is a workaround for now.
  // the view must have a way to fire beacons after rendering
  // (the view must go through at least one rendering cycle)
  override onAppear() {
    super.onAppear();
    // Try to auto-open - will retry if viewData is not ready
    this.tryAutoOpen();
  }

  override onMount(parent: IHosannaView<ViewState>, childIndex = -1) {
    super.onMount(parent, childIndex);
    this.prepareData();
    // Do not auto-open while the navigation controller is still presenting the
    // springboard. onAppear runs after that transition completes and is the safe
    // point at which to push the requested rig.
  }

  /**
   * Reads the `defaultSpringboardRig` launch arg. Web query params, Roku
   * `launchArgs` both feed into the same
   * `BaseApp.launchArgs` bag, so a URL like `?defaultSpringboardRig=ButtonRig`
   * (web) or the equivalent launch arg on other platforms behaves identically.
   */
  protected getDefaultSpringboardRigFromLaunchArgs(): string | undefined {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const value = app?.launchArgs?.defaultSpringboardRig;
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  /**
   * URL/launch arg override for deterministic local testing.
   *
   * Supported web examples:
   * - `?noAutoOpenLastScreen=true`
   * - `?disableAutoOpenLastScreen=true`
   * - `?autoOpenLastScreen=false`
   */
  protected shouldDisableAutoOpenLastScreenFromLaunchArgs(): boolean {
    const app = AppUtils.resolve<BaseApp>('app', false);
    const args = app?.launchArgs as Record<string, unknown> | undefined;
    if (!args) {
      return false;
    }
    const truthy = (value: unknown): boolean => value === true || value === 'true' || value === '1';
    const falsey = (value: unknown): boolean => value === false || value === 'false' || value === '0';
    return truthy(args.noAutoOpenLastScreen) ||
      truthy(args.disableAutoOpenLastScreen) ||
      falsey(args.autoOpenLastScreen);
  }

  /**
   * Attempts to auto-open the last visited screen if enabled.
   * Retries if viewData is not yet populated (handles timing issues on some platforms).
   */
  protected tryAutoOpen(retryCount = 0, maxRetries = 10): void {
    const launchArgRig = this.getDefaultSpringboardRigFromLaunchArgs();
    const disableStoredAutoOpen = !this.shouldRememberLastVisitedScreens || this.shouldDisableAutoOpenLastScreenFromLaunchArgs();

    // Only attempt once per app launch.
    // Launch-arg override bypasses the autoOpenLastScreen setting so agents/tests
    // can deterministically launch a rig regardless of the stored preference.
    if (this.didAutoOpen || ((!this.autoOpenLastScreen || disableStoredAutoOpen) && !launchArgRig)) {
      return;
    }

    // Check if viewData is populated
    if (!this.viewData || this.viewData.length === 0) {
      // If not ready and we haven't exceeded retries, try again after a delay
      if (retryCount < maxRetries) {
        setTimeout(() => {
          this.tryAutoOpen(retryCount + 1, maxRetries);
        }, 100);
        return;
      } else {
        // Max retries exceeded, give up
        console.warn('[SpringboardScreen] Auto-open failed: viewData not populated after max retries');
        return;
      }
    }

    // Mark as attempted to prevent multiple tries
    this.didAutoOpen = true;

    // Small delay to ensure view is fully rendered
    setTimeout(() => {
      // Launch-arg override wins over stored last-visited screen.
      const target = launchArgRig ?? this.getLastOpenedScreen();
      if (target) {
        let lastLoadedButton;
        let sectionIdx = 0;
        let foundSectionIdx = 0;
        for (const section of this.getFilteredViewData()) {
          for (const button of section.buttons) {
            if (this.doesButtonMatchTarget(button, target, !!launchArgRig)) {
              lastLoadedButton = button;
              foundSectionIdx = sectionIdx;
              break;
            }
          }
          if (lastLoadedButton) break;
          sectionIdx++;
        }
        if (lastLoadedButton) {
          this.selectedSectionIndex = this.getReorderedSectionIndex(foundSectionIdx);
          this.presentSpringboardButton(lastLoadedButton, false);
        } else if (launchArgRig) {
          console.warn(`[SpringboardScreen] defaultSpringboardRig='${launchArgRig}' did not match any button label or view name`);
        } else if (target) {
          this.removeLastVisitedScreen(target);
        }
      }
    }, 300);
  }

  private findButtonInfo(target: string): ISpringboardScreenButtonData | undefined {
    for (const section of this.getFilteredViewData()) {
      for (const button of section.buttons) {
        if (this.doesButtonMatchTarget(button, target)) {
          return button;
        }
      }
    }
    return undefined;
  }

  private getLastVisitedSectionFirst(sections: ISpringboardScreenViewData[]): ISpringboardScreenViewData[] {
    if (!this.shouldRememberLastVisitedScreens) {
      return sections;
    }
    const target = this.peekLastOpenedScreen();
    if (!target) {
      return sections;
    }
    const sectionIndex = sections.findIndex(section =>
      section.buttons.some(button => this.doesButtonMatchTarget(button, target))
    );
    if (sectionIndex <= 0) {
      return sections;
    }
    return [
      sections[sectionIndex],
      ...sections.slice(0, sectionIndex),
      ...sections.slice(sectionIndex + 1),
    ];
  }

  private getReorderedSectionIndex(originalSectionIndex: number): number {
    const sections = this.getFilteredViewData();
    const reorderedSections = this.getLastVisitedSectionFirst(sections);
    const section = sections[originalSectionIndex];
    if (!section) {
      return 0;
    }
    const reorderedIndex = reorderedSections.indexOf(section);
    return reorderedIndex >= 0 ? reorderedIndex : 0;
  }

  private peekLastOpenedScreen(): string | undefined {
    for (let index = this.lastVisitedScreens.length - 1; index >= 0; index--) {
      const label = this.lastVisitedScreens[index];
      if (this.findButtonInfo(label)) {
        return label;
      }
    }
    return undefined;
  }

  private doesButtonMatchTarget(button: ISpringboardScreenButtonData, target: string, includeViewName = false): boolean {
    const aliases = this.getLegacySpringboardLabelAliases();
    const normalizedTarget = aliases[target] ?? target;
    if (button.label === normalizedTarget) {
      return true;
    }
    if (!includeViewName) {
      return false;
    }
    return this.getButtonViewName(button) === normalizedTarget;
  }

  private getButtonViewName(button: ISpringboardScreenButtonData): string | undefined {
    hs_native_roku('return invalid');
    return (button.view as unknown as { name?: string }).name;
  }

  private removeLastVisitedScreen(label: string): void {
    this.lastVisitedScreens = this.lastVisitedScreens.filter(screen => screen !== label);
    this.registry.write(this.registrySectionName, LAST_VISITED_SCREENS, this.lastVisitedScreens);
    this.version++;
  }
}
