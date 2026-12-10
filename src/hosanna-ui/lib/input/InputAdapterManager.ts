import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { HsInputEventType } from './input-api';
import type { HsAnyInputEvent, HsSystemKeyHandler, IInputAdapterManager, IUIInputAdapter } from './input-api';

export class InputAdapterManager implements IInputAdapterManager {
  private adapters = new Map<string, IUIInputAdapter>();
  private systemKeyHandler: HsSystemKeyHandler | undefined;
  private systemKeyHandlerRegistrationId = 0;
  private nextSystemKeyHandlerRegistrationId = 1;
  private systemKeyCaptureActive = false;

  registerAdapter(adapter: IUIInputAdapter): void {
    if (this.adapters.has(adapter.name)) {
      console.warn(`InputAdapterManager: adapter '${adapter.name}' already registered, replacing`);
      this.adapters.get(adapter.name)!.detach();
    }
    this.adapters.set(adapter.name, adapter);
    adapter.attach(this);
    console.info(`InputAdapterManager: registered adapter '${adapter.name}'`);
  }

  unregisterAdapter(name: string): void {
    const adapter = this.adapters.get(name);
    if (adapter) {
      adapter.detach();
      this.adapters.delete(name);
      console.info(`InputAdapterManager: unregistered adapter '${name}'`);
    }
  }

  getAdapter<T extends IUIInputAdapter>(name: string): T | undefined {
    return this.adapters.get(name) as T | undefined;
  }

  setAdapterEnabled(name: string, enabled: boolean): void {
    const adapter = this.adapters.get(name);
    if (!adapter || adapter.enabled === enabled) return;
    adapter.onEnabledChanged?.(enabled);
    adapter.enabled = enabled;
  }

  setSystemKeyHandler(handler: HsSystemKeyHandler | undefined): number | undefined {
    this.systemKeyHandler = handler;
    if (!handler) {
      this.systemKeyHandlerRegistrationId = 0;
      this.systemKeyCaptureActive = false;
      return undefined;
    }
    const registrationId = this.nextSystemKeyHandlerRegistrationId;
    this.nextSystemKeyHandlerRegistrationId = registrationId + 1;
    this.systemKeyHandlerRegistrationId = registrationId;
    return registrationId;
  }

  removeSystemKeyHandler(registrationId: number): void {
    if (this.systemKeyHandlerRegistrationId === registrationId) {
      this.systemKeyHandler = undefined;
      this.systemKeyHandlerRegistrationId = 0;
      this.systemKeyCaptureActive = false;
    }
  }

  setSystemKeyCaptureActive(active: boolean): void {
    this.systemKeyCaptureActive = active && this.systemKeyHandler !== undefined;
  }

  isSystemKeyCaptureActive(): boolean {
    return this.systemKeyCaptureActive;
  }

  dispatchInputEvent(event: HsAnyInputEvent): void {
    if (event.consumed) return;
    if (event.type === HsInputEventType.Key) {
      if (this.systemKeyHandler?.(event)) {
        event.preventDefault = true;
        event.consumed = true;
        return;
      }
      const focusManager = AppUtils.resolve<IFocusManager>('focusManager', false);
      focusManager?.handleInputEvent(event);
      return;
    }
    if (event.type === HsInputEventType.Click) {
      const targetView = 'targetView' in event ? event.targetView : undefined;
      targetView?.onInputEvent?.(event as never);
    }
  }

  _tick(delta: number): void {
    for (const adapter of this.adapters.values()) {
      if (adapter.enabled && adapter._tick) {
        adapter._tick(delta);
      }
    }
  }
}
