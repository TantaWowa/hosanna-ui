// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ComponentLibraryRigViewStruct, ComponentLibraryRig } from '@hs-generated/hosanna-ui-examples/rigs/node-library/ComponentLibraryRig-generated-struct';
export { ComponentLibraryRigViewStruct, ComponentLibraryRig };

import type { ISGNComponentLibrary, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

interface RigTracker extends ISGNNode {
  writeKey: string;
  eventCount: number;
  lastEvent: string;
}

@view('ComponentLibraryRig')
export class ComponentLibraryRigView extends BaseExampleScreenView<ViewState> {
  @state status = 'none';
  @state history = 'none';
  @state namespaceStatus = 'unavailable';
  @state eventCount = 0;
  @state lastEvent = 'No events';
  private library?: ISGNComponentLibrary;
  private tracker?: RigTracker;

  override onAppear(): void {
    super.onAppear();
    this.status = 'none';
    this.history = 'none';
    this.namespaceStatus = 'unavailable';
    this.eventCount = 0;
    this.lastEvent = 'No events';
    const library = CreateObject<ISGNComponentLibrary>('roSGNode', 'ComponentLibrary');
    this.library = library;
    library.id = 'RigAnalytics';
    library.observeFieldScoped('loadStatus', () => this.onLibraryStatus());
  }

  override onDisappear(): void {
    this.releaseLibrary();
    super.onDisappear();
  }

  override onUnmount(): void {
    this.releaseLibrary();
    super.onUnmount();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Component libraries / Browser proof', width: 1640 }),
        Label({ text: 'Load a mock analytics SDK, send events, then try a failed load and retry.', width: 1640 }),
        Label({ id: 'componentLibraryStatus', text: `Library: ${this.status}`, width: 1640 }),
        Label({ id: 'componentLibraryHistory', text: `History: ${this.history}`, width: 1640, wrap: true, height: 100 }),
        Label({ id: 'componentLibraryNamespace', text: `RigAnalytics:Tracker: ${this.namespaceStatus}`, width: 1640 }),
        HGroup([
          Button({ id: 'componentLibraryLoad', text: 'Load library', width: 300, height: 64 })
            .isInitialFocus().onClick(() => this.loadLibrary('mock://rig-analytics')),
          Button({ id: 'componentLibraryFail', text: 'Fail load', width: 300, height: 64 })
            .onClick(() => this.loadLibrary('mock://missing-library')),
          Button({ id: 'componentLibraryRetry', text: 'Retry', width: 300, height: 64 })
            .onClick(() => this.loadLibrary('mock://rig-analytics')),
        ]).itemSpacing(24),
        HGroup([
          Button({ id: 'componentLibraryTrack', text: 'Track event', width: 300, height: 64 })
            .nextFocusMap({ up: 'componentLibraryLoad' })
            .onClick(() => this.tracker?.CallFunc('track', 'screen_view')),
          Button({ id: 'componentLibraryUnload', text: 'Unload library', width: 300, height: 64 })
            .nextFocusMap({ up: 'componentLibraryLoad' })
            .onClick(() => this.loadLibrary('')),
        ]).itemSpacing(24),
        Label({ id: 'componentLibraryEventCount', text: `Events: ${this.eventCount}`, width: 1640 }),
        Label({ id: 'componentLibraryLastEvent', text: this.lastEvent, width: 1640 }),
      ]).translation([120, 100]).itemSpacing(24),
    ];
  }

  private loadLibrary(uri: string): void {
    if (this.library) this.library.uri = uri;
  }

  private onLibraryStatus(): void {
    this.status = this.library?.loadStatus ?? 'none';
    this.history = `${this.history} > ${this.status}`;
    this.releaseTracker();
    if (this.status === 'ready') {
      const tracker = CreateObject<RigTracker>('roSGNode', 'RigAnalytics:Tracker');
      this.tracker = tracker;
      tracker.writeKey = 'rig-key';
      tracker.observeFieldScoped('eventCount', () => {
        this.eventCount = tracker.eventCount;
        this.lastEvent = tracker.lastEvent;
      });
      this.namespaceStatus = 'available';
      this.eventCount = 0;
      this.lastEvent = 'No events';
    } else {
      // Verify the public creation path is actually gated, not just the label.
      try {
        const unexpected = CreateObject<ISGNNode>('roSGNode', 'RigAnalytics:Tracker');
        unexpected.getParent()?.removeChild(unexpected);
        this.namespaceStatus = 'unexpectedly available';
      } catch {
        this.namespaceStatus = 'unavailable';
      }
    }
  }

  private releaseTracker(): void {
    if (this.tracker) {
      this.tracker.unobserveFieldScoped('eventCount');
      this.tracker.getParent()?.removeChild(this.tracker);
      this.tracker = undefined;
    }
  }

  private releaseLibrary(): void {
    this.releaseTracker();
    if (this.library) {
      this.library.unobserveFieldScoped('loadStatus');
      this.library.uri = '';
      this.library.getParent()?.removeChild(this.library);
      this.library = undefined;
    }
  }
}
