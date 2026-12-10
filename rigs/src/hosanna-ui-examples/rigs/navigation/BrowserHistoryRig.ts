/* eslint-disable @hosanna-eslint/no-hosanna-generated-imports */
import {
  BrowserHistoryRigViewStruct,
  BrowserHistoryRig,
} from '@hs-generated/hosanna-ui-examples/rigs/navigation/BrowserHistoryRig-generated-struct';
import type { BrowserHistoryRigState } from '@hs-generated/hosanna-ui-examples/rigs/navigation/BrowserHistoryRig-generated-struct';
/* eslint-enable @hosanna-eslint/no-hosanna-generated-imports */
export { BrowserHistoryRigViewStruct, BrowserHistoryRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type {
  BrowserHistorySnapshot,
  IBrowserHistoryManager,
} from '@hs-src/hosanna-bridge-lib/browser-history';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ScrollVerticalAlignment, ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import type { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/** A tiny app-owned router: the bridge supplies history; the app renders each route. */
@view('BrowserHistoryRig')
export class BrowserHistoryRigView extends BaseExampleScreenView<BrowserHistoryRigState> {
  protected override showUniversalBackButton = false;
  @state private route = '/home';
  @state private historySummary = 'Browser history is unavailable on this target.';
  @state private counter = 0;
  @state private canGoBack = false;
  @state private canGoForward = false;
  @state private historyReady = false;

  private readonly session = Math.floor(Math.random() * 1000000000);
  private mountCount = 0;
  private browserHistoryManager?: IBrowserHistoryManager;
  private unsubscribeHistory?: () => void;

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.mountCount++;
    this.browserHistoryManager = AppUtils.resolveOptional<IBrowserHistoryManager>('browserHistoryManager');
    const subscription = this.browserHistoryManager?.addListener(snapshot => this.restoreRoute(snapshot));
    if (subscription?.ok) {
      this.unsubscribeHistory = subscription.value;
    }
    this.browserHistoryManager?.start({ route: '/home' });
  }

  override onUnmount(): void {
    this.unsubscribeHistory?.();
    this.unsubscribeHistory = undefined;
    super.onUnmount();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const contentWidth = Math.max(240, width - 48);
    const buttonWidth = Math.floor((contentWidth - 16) / 3);
    const title = this.route === '/details' ? 'Details' : this.route === '/more' ? 'More' : 'Home';
    const accent = this.route === '/details' ? '#C4B5FD' : this.route === '/more' ? '#6EE7B7' : '#93C5FD';

    return [
      Rectangle({ width, height, color: '#0B162A' }),
      ScrollView([
        VGroup([
          Label({
            text: 'Browser navigation', width: contentWidth, height: 34,
            fontKey: '~theme.fonts.text-bold-24', color: '#F8FAFC',
          }),
          Label({
            text: 'Home → Details → More. Use the browser or app history controls, then zoom and resize.',
            width: contentWidth, height: 48, wrap: true, maxLines: 3,
            fontKey: '~theme.fonts.text-regular-14', color: '#CBD5E1',
          }),
          HGroup([
            this.routeButton('Home', '/home', buttonWidth).isInitialFocus(),
            this.routeButton('Details', '/details', buttonWidth),
            this.routeButton('More', '/more', buttonWidth),
          ]).itemSpacing(8),
          Label({
            id: 'browserHistoryPage', text: title, width: contentWidth, height: 48,
            fontKey: '~theme.fonts.text-bold-32', color: accent,
          }),
          Label({
            id: 'browserHistorySummary', text: this.historySummary,
            width: contentWidth, height: 144, wrap: true, maxLines: 5,
            fontKey: '~theme.fonts.text-regular-14', color: '#CBD5E1',
          }),
          HGroup([
            Button({
              id: 'browserHistoryBack', text: 'Back', width: buttonWidth, height: 44,
              titleFontKey: '~theme.fonts.text-bold-14', isActive: this.canGoBack,
            }).styleKey('controls.Button.browserHistory').onClick(() => this.browserHistoryManager?.back()),
            Button({
              id: 'browserHistoryForward', text: 'Forward', width: buttonWidth, height: 44,
              titleFontKey: '~theme.fonts.text-bold-14', isActive: this.canGoForward,
            }).styleKey('controls.Button.browserHistory').onClick(() => this.browserHistoryManager?.forward()),
            Button({
              id: 'browserHistoryReplace', text: 'Replace → Details', width: buttonWidth, height: 44,
              titleFontKey: '~theme.fonts.text-bold-14', isActive: this.historyReady,
            }).styleKey('controls.Button.browserHistory').onClick(() => this.replaceWithDetails()),
          ]).itemSpacing(8),
          Label({
            id: 'browserHistoryCounter', text: `App counter: ${this.counter}`,
            width: contentWidth, height: 28, fontKey: '~theme.fonts.text-bold-20', color: '#F8FAFC',
          }),
          Button({
            id: 'browserHistoryIncrement', text: 'Increment app counter',
            width: Math.min(contentWidth, 260), height: 44, titleFontKey: '~theme.fonts.text-bold-14',
          }).styleKey('controls.Button.browserHistory').onClick(() => { this.counter++; }),
          Label({
            id: 'browserHistoryViewport', text: `Logical viewport: ${width} × ${height}`,
            width: contentWidth, height: 28, fontKey: '~theme.fonts.text-regular-14', color: '#CBD5E1',
          }),
          Label({
            id: 'browserHistorySession', text: `Session: ${this.session} · mounts=${this.mountCount}`,
            width: contentWidth, height: 28, fontKey: '~theme.fonts.text-regular-14', color: '#CBD5E1',
          }),
          Label({
            text: 'The counter and session stay unchanged across history, zoom, and resizing. The app decides how each route is displayed.',
            width: contentWidth, height: 48, wrap: true, maxLines: 3,
            fontKey: '~theme.fonts.text-regular-14', color: '#94A3B8',
          }),
        ]).itemSpacing(10),
      ])
        .verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportWidth(contentWidth)
        .viewportHeight(Math.max(160, height - 48))
        .translation([24, 24]),
    ];
  }

  private routeButton(title: string, route: string, width: number): ReturnType<typeof Button> {
    return Button({
      id: `browserHistory${title}`, text: title, width, height: 44,
      titleFontKey: '~theme.fonts.text-bold-14', isActive: this.historyReady,
    }).styleKey('controls.Button.browserHistory').onClick(() => this.browserHistoryManager?.push({ route }));
  }

  private restoreRoute(snapshot: BrowserHistorySnapshot): void {
    this.historyReady = snapshot.started;
    this.canGoBack = snapshot.canGoBack && !snapshot.pending;
    this.canGoForward = snapshot.canGoForward && !snapshot.pending;
    if (!snapshot.started || !snapshot.entry) return;
    this.route = snapshot.entry.route;
    this.historySummary = `Route: ${snapshot.entry.route}\n` +
      `History: ${snapshot.index + 1} / ${snapshot.length}\n` +
      `canBack=${snapshot.canGoBack} canForward=${snapshot.canGoForward} pending=${snapshot.pending}\n` +
      `Event: ${snapshot.action}`;
  }

  private replaceWithDetails(): void {
    // This is the public history operation, not String.replace.
    // eslint-disable-next-line @hosanna-eslint/no-string-method-on-non-string
    this.browserHistoryManager?.replace({ route: '/details' });
  }
}
