// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { SolidScreen, SolidScreenViewStruct, type SolidScreenState } from '@hs-generated/hosanna-solid/SolidScreen-generated-struct';
export { SolidScreen, SolidScreenViewStruct };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import type { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { hsSetTimeout, mountHostedSolid, type SolidKeyHandler, type SolidScreenComponent } from './host';
import { contextValue, onCleanup, untrack } from './solid';

interface ScreenMount {
  group: ISGNGroup;
  active: boolean;
  revision: number;
  released?: boolean;
  onKey?: SolidKeyHandler;
  dispose?: () => void;
}

/** A Hosanna screen whose contents and local state belong to one Solid root. */
@view('SolidScreen')
export class SolidScreenView extends BaseView<SolidScreenState> {
  @state component?: SolidScreenComponent;
  override compositeView = false;
  private mount?: ScreenMount;

  override onAppear(): void {
    super.onAppear();
    if (this.mount) {
      this.mount.active = true;
      return;
    }
    const component = this.component;
    if (!this.renderer || !component) return;
    const app = AppUtils.resolve<BaseApp>('app');
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    const mount: ScreenMount = { group, active: true, revision: 0 };
    this.mount = mount;
    this.renderer.appendChild(group);
    const dispose = mountHostedSolid(group, component, {
      owner: this,
      screen: {
        launchArgs: app.launchArgs,
        onKey: handler => { if (!mount.released) mount.onKey = handler; },
        dismiss: options => { if (mount.active && this.isFocused) this.dismiss(options); },
      },
      requestFocus: node => this.deferFocus(mount, node),
    });
    // A component can close synchronously while mounting.
    if (mount.released) dispose();
    else mount.dispose = dispose;
  }

  private deferFocus(mount: ScreenMount, node: ISGNNode): void {
    const pageActive = contextValue<() => boolean>('page-active');
    if (!mount.active || (pageActive && !untrack(pageActive))) return;
    const revision = mount.revision;
    const pending = { active: true };
    onCleanup(() => { pending.active = false; });
    hsSetTimeout(() => {
      if (pending.active && mount.active && mount.revision === revision && this.visible && this.isFocused
        && (!pageActive || pageActive())) node.setFocus(true);
    }, 1);
  }

  override onInputEvent(event: HsInputEvent): void {
    const handler = this.mount?.onKey;
    if (this.mount?.active && this.isFocused && handler && (event.isKeyPress || event.isKeyRelease) && handler(event.key, event.isKeyPress === true)) {
      event.preventDefault = true;
      return;
    }
    super.onInputEvent(event);
  }

  override onWillRemoveFromAggregateView(view: IAggregateView): void {
    if (this.mount) this.mount.active = false;
    super.onWillRemoveFromAggregateView(view);
  }

  override onDisappear(): void {
    if (this.mount) {
      this.mount.active = false;
      this.mount.revision++;
    }
    super.onDisappear();
  }

  // Hibernation returns the outer renderer to the pool. Keep the Solid tree
  // detached until wake, so showing the screen again never remounts it.
  protected override onReleaseRenderer(renderer: ISGNGroup): void {
    if (this.mount) renderer.removeChild(this.mount.group);
    super.onReleaseRenderer(renderer);
  }

  protected override createRenderer(): ISGNGroup {
    const renderer = super.createRenderer();
    if (this.mount) renderer.appendChild(this.mount.group);
    return renderer;
  }

  override onUnmount(): void {
    if (this.mount && !this.mount.released) {
      this.mount.released = true;
      this.mount.active = false;
      this.mount.onKey = undefined;
      const dispose = this.mount.dispose;
      dispose?.();
    }
    super.onUnmount();
    this.mount = undefined;
  }
}
