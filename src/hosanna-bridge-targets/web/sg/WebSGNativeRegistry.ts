import type { ISGNNode } from '../../common/sg-api';
import { nativeTypes, type NativeOwner } from './VirtualNodeUtils';
import { WebSGChannelStore } from './WebSGChannelStore';
import { WebSGCollection } from './WebSGCollection';
import { WebSGColorFieldInterpolator } from './WebSGColorFieldInterpolator';
import { WebSGContentNode } from './WebSGContentNode';
import { WebSGStandardModal } from './WebSGStandardModal';
import { WebSGDialogPart } from './WebSGDialogPart';
import { WebSGDialog } from './WebSGDialog';
import { WebSGAnimatedImage } from './WebSGAnimatedImage';
import { WebSGAudio } from './WebSGAudio';
import { WebSGSoundEffect } from './WebSGSoundEffect';
import { WebSGEffect } from './WebSGEffect';
import { WebSGFloatArrayFieldInterpolator } from './WebSGFloatArrayFieldInterpolator';
import { WebSGDynamicEntry } from './WebSGDynamicEntry';
import { WebSGDynamicKeyGrid } from './WebSGDynamicKeyGrid';
import { WebSGParentalControlPinPad } from './WebSGParentalControlPinPad';
import { WebSGVoiceEntry } from './WebSGVoiceEntry';
import { WebSGGroup } from './WebSGGroup';
import { WebSGLabelList } from './WebSGLabelList';
import { WebSGLayoutGroup } from './WebSGLayoutGroup';
import { WebSGMaskGroup } from './WebSGMaskGroup';
import { WebSGNode } from './WebSGNode';
import { WebSGPoster } from './WebSGPoster';
import { WebSGRectangle } from './WebSGRectangle';
import { WebSGRSGPalette } from './WebSGRSGPalette';
import { WebSGRowList } from './WebSGRowList';
import { WebSGTargetGroup, WebSGTargetList } from './WebSGTargetGroup';
import { WebSGTargetSet } from './WebSGTargetSet';
import { WebSGTask } from './WebSGTask';
import { WebSGProgressBar, WebSGTrickPlayBar } from './WebSGTransportBars';
import { WebSGTimer } from './WebSGTimer';
import { WebSGZoomRowList } from './WebSGZoomRowList';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type WebSgNodeConstructor = new (...args: any[]) => ISGNNode;

// A family shares a renderer that needs the lower-case native kind.
// Bind only that argument, leaving ordinary and custom constructors untouched.
type Owner = WebSgNodeConstructor | { byKind: WebSgNodeConstructor };

const shared = {
  WebSGNode,
  WebSGChannelStore,
  WebSGAnimatedImage,
  WebSGAudio,
  WebSGSoundEffect,
  WebSGEffect,
  WebSGFloatArrayFieldInterpolator,
  WebSGGroup,
  WebSGRenderableNode: WebSGGroup.bind(undefined, 'RenderableNode'),
  WebSGColorFieldInterpolator,
  WebSGContentNode,
  WebSGDialog: { byKind: WebSGDialog },
  WebSGStandardModal: { byKind: WebSGStandardModal },
  WebSGDialogPart: { byKind: WebSGDialogPart },
  WebSGDynamicEntry: { byKind: WebSGDynamicEntry },
  WebSGDynamicKeyGrid,
  WebSGParentalControlPinPad,
  WebSGVoiceEntry,
  WebSGTask,
  WebSGTimer,
  WebSGProgressBar,
  WebSGTrickPlayBar,
  WebSGLayoutGroup,
  WebSGMaskGroup,
  WebSGRectangle,
  WebSGPoster,
  WebSGCollection: { byKind: WebSGCollection },
  WebSGLabelList,
  WebSGRSGPalette,
  WebSGRowList,
  WebSGZoomRowList,
  WebSGTargetGroup,
  WebSGTargetList,
  WebSGTargetSet,
} satisfies Partial<Record<NativeOwner, Owner>>;

type Adapters = Partial<Record<Exclude<NativeOwner, keyof typeof shared>, Owner>> & {
  baseFallback?: WebSgNodeConstructor;
};

// Resolve once per host. Keep the synchronous JS constructor API, including
// direct new SGFactoryFunctions[key](), without loading the other host.
export function nativeNodeRegistry(adapters: Adapters) {
  const owners: Partial<Record<NativeOwner, Owner>> = { ...adapters, ...shared };
  const constructors: Record<string, WebSgNodeConstructor> = Object.create(null);
  for (const [key, type] of nativeTypes) {
    const owner = type.owner && owners[type.owner];
    if (owner) constructors[key] = typeof owner === 'function' ? owner : owner.byKind.bind(undefined, key);
  }

  function create(key: string, Constructor = constructors[key]) {
    const type = nativeTypes.get(key);
    if (!Constructor) {
      if (!adapters.baseFallback || !type?.base) return undefined;
      console.warn('Only base SceneGraph behavior is available for ' + type.name);
      return new adapters.baseFallback();
    }
    const node = new Constructor();
    if (Constructor === constructors[key] && type?.focusable !== undefined) node.focusable = type.focusable;
    return node;
  }

  return { constructors, create };
}
