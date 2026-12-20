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
import type { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { hsSetTimeout, mountHostedSolid, type SolidKeyHandler, type SolidScreenComponent } from './host';
import { contextValue, createEffect, createSignal, onCleanup, untrack } from './solid';

interface HostedView {
  view: BaseView<ViewState>;
  slot: ISGNGroup;
}

interface ScreenMount {
  group: ISGNGroup;
  active: boolean;
  setVisible: (visible: boolean) => void;
  revision: number;
  released?: boolean;
  onKey?: SolidKeyHandler;
  children?: Record<string, HostedView>;
  focused?: HostedView;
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
      const setVisible = this.mount.setVisible;
      setVisible(true);
      return;
    }
    const component = this.component;
    if (!this.renderer || !component) return;
    const app = AppUtils.resolve<BaseApp>('app');
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    const [visible, setVisible] = createSignal(true);
    const mount: ScreenMount = { group, active: true, revision: 0, setVisible };
    this.mount = mount;
    this.renderer.appendChild(group);
    const dispose = mountHostedSolid(group, component, {
      owner: this,
      // Direct teardown can skip onDisappear. Cleanup still sees a hidden host.
      visible: () => !mount.released && visible(),
      screen: {
        launchArgs: app.launchArgs,
        onKey: handler => { if (!mount.released) mount.onKey = handler; },
        dismiss: options => { if (mount.active && (this.isFocused || this.isInFocusChain())) this.dismiss(options); },
      },
      requestFocus: node => this.deferFocus(mount, node),
      mountView: (struct, active, mounted) => this.mountView(mount, struct, active, mounted),
    });
    // A component can close synchronously while mounting.
    if (mount.released) dispose();
    else mount.dispose = dispose;
  }

  private mountView(mount: ScreenMount, struct: ViewStruct<ViewState>, active: () => boolean, mounted?: (view: IHosannaView<ViewState>) => void): ISGNGroup {
    const view = this.buildView(struct, this) as BaseView<ViewState>;
    this.instancePool.release(struct);
    const slot = CreateObject<ISGNGroup>('roSGNode', 'Group');
    const child = { view, slot };
    if (!mount.children) mount.children = {};
    const children = mount.children;
    children[view._hid] = child;
    if (view.renderer) slot.appendChild(view.renderer);
    // Only the active SDK focus branch should get first refusal on remote keys.
    createEffect(() => {
      const selected = active();
      untrack(() => {
        if (selected) {
          mount.focused = child;
          if (mount.active && this.isInFocusChain()) this.focusManager.setFocus(view);
        } else if (mount.focused?.view._hid === view._hid) {
          mount.focused = undefined;
          if (mount.active && view.isInFocusChain()) this.focusManager.setFocus(this);
        }
      });
    });
    onCleanup(() => {
      if (mount.focused?.view._hid === view._hid) mount.focused = undefined;
      delete children[view._hid];
      view.release();
    });
    mounted?.(view);
    return slot;
  }

  protected override onChildrenChanged(forced = false): void {
    // Removing the focused slot must not hand keys to the first (possibly covered) sibling.
    if (forced && this.mount?.active) this.focusManager.setFocus(this.mount.focused?.view ?? this);
  }

  protected override onDidFocus(): void {
    const focused = this.mount?.focused;
    if (focused && this.mount?.active) this.focusManager.setFocus(focused.view);
  }

  override wakeView(): void {
    super.wakeView();
    // The JSX slot survives hibernation but the child's pooled renderer changes.
    if (this.mount?.children) {
      for (const id in this.mount.children) {
        const child = this.mount.children[id];
        if (child.view.renderer) child.slot.appendChild(child.view.renderer);
      }
    }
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
    if (this.mount?.active && (this.isFocused || this.isInFocusChain()) && handler && (event.isKeyPress || event.isKeyRelease) && handler(event.key, event.isKeyPress === true)) {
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
      const setVisible = this.mount.setVisible;
      setVisible(false);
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
