import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IDeviceRegistry } from '@hs-src/hosanna-bridge-core/api';
import type { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import type { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { WebPersistentStore } from '../device/WebPersistentStore';
import { WebAsyncManagerTask } from '@hs-src/hosanna-ui/targets/web/app/WebAsyncManagerTask';
import { WebRoAppInfo } from '../brs/WebRoAppInfo';
import { WebRoAppManager } from '../brs/WebRoAppManager';
import { WebRoByteArray } from '../brs/WebRoByteArray';
import { WebRoDateTime } from '../brs/WebRoDateTime';
import { WebRoDeviceCrypto } from '../brs/WebRoDeviceCrypto';
import { PlatformRoDeviceInfo } from '@hs-platform/PlatformRoDeviceInfo';
import { WebRoFont } from '../brs/WebRoFont';
import { WebRoFontRegistry } from '../brs/WebRoFontRegistry';
import { WebRoInput } from '../brs/WebRoInput';
import { WebRoInputEvent } from '../brs/WebRoInputEvent';
import { WebRoMessagePort } from '../brs/WebRoMessagePort';
import { WebRoRegex } from '../brs/WebRoRegex';
import { WebRoRegistry } from '../brs/WebRoRegistry';
import { WebRoRegistrySection } from '../brs/WebRoRegistrySection';
import { WebRoTimespan } from '../brs/WebRoTimespan';
import { WebRoUrlEvent } from '../brs/WebRoUrlEvent';
import { WebRoUrlTransfer } from '../brs/WebRoUrlTransfer';
import { WebSGComponentLibrary } from './WebSGComponentLibrary';
import { WebSGFont } from './WebSGFont';
import { WebSGLabel } from './WebSGLabel';
import { WebSGMonoSpaceLabel } from './WebSGMonoSpaceLabel';
import { WebSGMultiStyleLabel } from './WebSGMultiStyleLabel';
import { WebSGSimpleLabel } from './WebSGSimpleLabel';
import { WebSGNode } from './WebSGNode';
import { HsShape } from './HsShape';
import { WebSGScene } from './WebSGScene';
import { PlatformSGVideo } from '@hs-platform/PlatformSGVideo';
import { WebSGAudio } from './WebSGAudio';
import { nativeNodeRegistry, type WebSgNodeConstructor } from './WebSGNativeRegistry';
import { WebBrsComponent } from '../brs/WebBrsComponent';
import { WebSGStandardKeyboardDialog } from './WebSGStandardKeyboardDialog';
import { WebSGDynamicKeyboard } from './WebSGDynamicKeyboard';
import { WebSGDynamicPinPad } from './WebSGDynamicPinPad';
import { WebSGDynamicMiniKeyboard } from './WebSGDynamicMiniKeyboard';
import { WebSGChannelStore } from './WebSGChannelStore';
import { WebSgYBPluginRokuVideo } from '../sg-custom/analytics/npaw/WebSgYBPluginRokuVideo';
import { WebRoEVPCipher } from '../brs/WebRoEVPCipher';
import { PlatformRoAudioGuide } from '@hs-platform/PlatformRoAudioGuide';
import { WebSocketClient } from './WebSocketClient';
import { WebRoEVPDigest } from '../brs/WebRoEVPDigest';
import { WebRoFileSystem } from '../brs/WebRoFilesystem';
import { WebRoHttpAgent } from '../brs/WebRoHttpAgent';
import { WebRoHdmiStatus } from '../brs/WebRoHdmiStatus';
import { WebRoUtils } from '../brs/WebRoUtils';
import { WebRenderThreadQueue } from '../brs/WebRenderThreadQueue';
import { WebSGTextEditBox } from './WebSGTextEditBox';
import { WebSGVoiceTextEditBox } from './WebSGVoiceTextEditBox';
import { WebRoPerfetto } from '../brs/WebRoPerfetto';
import { WebSGAnimatedImage } from './WebSGAnimatedImage';
import { WebSGSoundEffect } from './WebSGSoundEffect';
import { WebRoScreen } from '../brs/WebRoScreen';
import { WebRoBitmap } from '../brs/WebRoBitmap';
import { WebRoCompositor } from '../brs/WebRoCompositor';
import { WebRoRegion } from '../brs/WebRoRegion';
import { WebRoUniversalControlEvent } from '../brs/WebRoUniversalControlEvent';
import { WebRoAudioResource } from '../brs/WebRoAudioResource';
import { WebRoAudioPlayer } from '../brs/WebRoAudioPlayer';
import { WebRoChannelStore } from '../brs/WebRoChannelStore';
import { WebRoList } from '../brs/WebRoList';

export type { WebSgNodeConstructor } from './WebSGNativeRegistry';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RoObjectConstructor = new (...args: any[]) => WebBrsComponent | any;

WebSGAnimatedImage.loadPlayer = async () => (await import('lottie-web')).default;
WebSGChannelStore.resolveHostServices = () => ({
  developerUtils: AppUtils.resolve<IDeveloperUtils>('developerUtils', false),
  deviceRegistry: AppUtils.resolve<IDeviceRegistry>('deviceRegistry', false),
  readStorePackages: () => {
    const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
    const store = appConfig?.get<{ packages?: Array<Record<string, unknown>> }>('store');
    const packages = store?.packages;
    return Array.isArray(packages) ? packages : [];
  },
  readPersistentPurchases: () => {
    try {
      const value = AppUtils.resolve<WebPersistentStore>('persistentStore', false)?.read('hsWebChannelStore', 'purchases');
      const parsed = value ? JSON.parse(value) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
});

// These owners depend on the JS app host or have a separate package adapter.
// Common virtual classes are registered in WebSGNativeRegistry.
const native = nativeNodeRegistry({
  WebSGScene,
  WebSGComponentLibrary,
  WebSGLabel,
  WebSGMonoSpaceLabel,
  WebSGMultiStyleLabel,
  WebSGSimpleLabel,
  WebSGFont,
  PlatformSGVideo,
  WebSGAudio,
  WebSGSoundEffect,
  WebSGStandardKeyboardDialog: WebSGStandardKeyboardDialog.bind(undefined, true),
  WebSGTextEditBox,
});

export const createWebSgNode = native.create;

// Overrides are local to the JS app. A registration must never replace the
// native owner used by a ZIP, or accidentally inherit Object.prototype.
export const SGFactoryFunctions: Record<string, WebSgNodeConstructor> = Object.assign(
  Object.create(null),
  native.constructors,
  {
    '': WebSGNode,
    // Augment the shared controls with the JS host's manual editing affordances.
    dynamickeyboard: WebSGDynamicKeyboard,
    dynamicminikeyboard: WebSGDynamicMiniKeyboard,
    voicetexteditbox: WebSGVoiceTextEditBox,
    dynamicminipinpad: WebSGDynamicPinPad,
    hs_shape: HsShape,
    asyncmanagertask: WebAsyncManagerTask,
    websocketclient: WebSocketClient,
    ybpluginrokuvideo: WebSgYBPluginRokuVideo,
  }
);

/**
 * Register an SG node constructor for web CreateObject('roSGNode', '<Subtype>', ...).
 * App code should call this for product-specific nodes.
 */
export function registerWebSgNodeFactory(sgNodeSubtype: string, ctor: WebSgNodeConstructor): void {
  const key = sgNodeSubtype.toLowerCase();
  if (SGFactoryFunctions[key]) {
    console.warn(`registerWebSgNodeFactory: replacing existing factory entry for "${key}"`);
  }
  SGFactoryFunctions[key] = ctor;
}

// Factory functions for Ro objects
export const RoFactoryFunctions: Record<string, RoObjectConstructor> = {
  roappinfo: WebRoAppInfo,
  roappmanager: WebRoAppManager,
  robytearray: WebRoByteArray,
  rochannelstore: WebRoChannelStore,
  // 'rochannelstoreevent': WebRoChannelStoreEvent,
  rodatetime: WebRoDateTime,
  rodevicecrypto: WebRoDeviceCrypto,
  rodeviceinfo: PlatformRoDeviceInfo,
  roevpcipher: WebRoEVPCipher,
  roevpdigest: WebRoEVPDigest,
  rofilesystem: WebRoFileSystem,
  rofont: WebRoFont,
  rofontregistry: WebRoFontRegistry,
  roinput: WebRoInput,
  roinputevent: WebRoInputEvent,
  romessageport: WebRoMessagePort,
  rolist: WebRoList,
  roregex: WebRoRegex,
  roregistry: WebRoRegistry,
  roregistrysection: WebRoRegistrySection,
  rotimespan: WebRoTimespan,
  rourlevent: WebRoUrlEvent,
  rourltransfer: WebRoUrlTransfer,
  roaudioguide: PlatformRoAudioGuide,
  rohttpagent: WebRoHttpAgent,
  rohdmistatus: WebRoHdmiStatus,
  roperfetto: WebRoPerfetto,
  routils: WebRoUtils,
  rorenderthreadqueue: WebRenderThreadQueue,
  roscreen: WebRoScreen,
  robitmap: WebRoBitmap,
  rocompositor: WebRoCompositor,
  roregion: WebRoRegion,
  rouniversalcontrolevent: WebRoUniversalControlEvent,
  roaudioresource: WebRoAudioResource,
  roaudioplayer: WebRoAudioPlayer
};
