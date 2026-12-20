import type {
  AnNodeRef, InternStringApi, StructuredDataApi, TmArrayRef, TmNodeRef, TmStringRef, TreeManipulationApi,
} from '@hs-platform/RokuTree';
import { NativeServices } from './NativeServices.mts';
import type { Send } from './Task.mts';
import type { FontMeasure } from '@hs-platform/RokuSdk';
import { NODE_POOL_REQUIRED_FIELD_FALLBACKS } from '@hs-src/hosanna-ui/lib/node-pool-pristine-schema';
import { measureLabel } from './TextMetrics.mts';

declare const roku: {
  InternStringApi: InternStringApi;
  StructuredDataApi: StructuredDataApi;
  TreeManipulationApi: TreeManipulationApi;
};

type NativeChild = NativeFields & { subType: string };
type NativeFields = { [field: string]: Field | NativeChild[] | undefined; children?: NativeChild[] };
// FontManager assigns a system name to a scratch Label, reads back its Font
// and caches that object. Keep the name and requested pixel size together.
class SystemFont {
  readonly uri = '';
  size = 0;
  metricFont?: SceneNode;
  constructor(readonly token: string) {}
  isSameNode(other: unknown) { return this === other; }
}

type Field = number | boolean | string | (number | string)[] | SceneNode | SystemFont | Record<string, unknown> | undefined;
type Listener = (event: { getData(): unknown; getField(): string; getRoSGNode(): SceneNode }) => void;
type Subscription = ((value: unknown) => void) & { listeners: Listener[] };
const defaults: Record<string, Field> = {
  id: '', translation: [0, 0], opacity: 1, visible: true, scale: [1, 1], rotation: 0,
  scaleRotateCenter: [0, 0], clippingRect: [0, 0, 0, 0],
};
const fields: Record<string, Record<string, Field>> = {
  Group: defaults,
  MaskGroup: { ...defaults, maskUri: '', maskSize: [0, 0], maskOffset: [0, 0] },
  Rectangle: { ...defaults, width: 0, height: 0, color: '#FFFFFF', effect: undefined },
  Effect: {
    ...defaults, supported: true, borderRadius: [], borderWidth: 0, borderPadding: 0,
    borderColor: '#FFFFFFFF', gradientColors: [], gradientStops: [], gradientAngle: 0,
    gradientCentre: [0.5, 0.5], gradientRadius: [0.5, 0.5], gradientStyle: 'none',
    gradientFillContent: true, gradientFillBorder: false,
  },
  // The Ultra returns 0xFEFEFEFF for an untouched label. A style that
  // explicitly requests white needs a native write.
  Label: {
    ...defaults, width: 0, height: 0, color: '#FEFEFE', text: '', horizAlign: 'left', vertAlign: 'top',
    // Roku starts at 12. An explicit zero must reach the Label for the
    // measured multi-line height to match the rendered height.
    wrap: false, numLines: 0, maxLines: 0, lineSpacing: 12, ellipsizeOnBoundary: false, font: '',
  },
  Font: { id: '', uri: '', size: 0 },
  ChannelStore: { id: '', request: undefined, requestStatus: undefined, command: '', userData: undefined },
  ContentNode: {
    id: '', url: '', streamFormat: '', title: '', description: '', live: false, contentType: '',
    playStart: 0, hdPosterUrl: '', sdPosterUrl: '',
  },
  Video: {
    ...defaults, width: 0, height: 0, content: undefined, control: 'none', state: 'none', seek: 0,
    position: 0, duration: 0, enableUI: true, enableTrickPlay: true, enableScreensaver: false,
    notificationInterval: 0.5, mute: false, loop: false, globalCaptionMode: '', playbackSpeed: 1,
    audioTrack: '', subtitleTrack: '', contentIsPlaylist: false, enableDecoderStats: false,
  },
  Poster: {
    effect: undefined, shaderCompatible: false,
    ...defaults, width: 0, height: 0, blendColor: '#FFFFFF', uri: '',
    loadSync: false, loadWidth: 0, loadHeight: 0, loadDisplayMode: 'noScale', loadStatus: 'none',
    loadingBitmapUri: '', failedBitmapUri: '', loadingBitmapOpacity: 1, failedBitmapOpacity: 1,
  },
};
const subtypes = new Map(Object.keys(fields).map(kind => [kind.toLowerCase(), kind]));
const strings = new Map<string, TmStringRef>();
// Shared VideoPlayer also observes optional host extensions. Stock Roku Video
// does not expose these fields. SG observeField returns false for absent fields.
const unsupportedVideoFields = new Set(['contentUri', 'castAvailable', 'castActive', 'castKind']);
export function intern(name: string) {
  let key = strings.get(name);
  if (!key) {
    key = roku.InternStringApi.internString(name);
    strings.set(name, key);
  }
  return key;
}
function equal(a: Field, b: Field) {
  return a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));
}

function rgba(color: number | string): number {
  if (typeof color === 'number') return color >>> 0;
  const hex = color.replace(/^(#|0x)/, '');
  return parseInt(hex.length === 6 ? hex + 'FF' : hex, 16) >>> 0;
}

// A logical node belongs to Hosanna's NodePool / fragment pool for its entire
// lifetime. Its native ref survives release and reacquisition. Getters read the
// JS-side state synchronously. Only actual changes cross the asynchronous ABI.
export class SceneNode {
  readonly children: SceneNode[] = [];
  readonly attached: SceneNode[] = [];
  readonly values: Record<string, Field>;
  readonly sent: Record<string, Field>;
  readonly dirty = new Set<string>();
  readonly ref: TmNodeRef;
  readonly _hid: string;
  private parent?: SceneNode;
  private defaultFontOwner?: SceneNode;
  declare id: string;
  readonly kind: string;
  constructor(readonly tree: DirectTree, subtype: string, ref?: TmNodeRef) {
    // SceneGraph accepts lower-case names from dynamic fragment definitions.
    const kind = subtypes.get(subtype.toLowerCase());
    if (!kind) throw new Error('Unsupported SceneGraph subtype ' + subtype);
    this.kind = kind;
    this.values = { ...fields[kind] };
    this.sent = { ...this.values };
    this._hid = 'sg_' + (++tree.created);
    const nativeKind = kind === 'Label' ? 'HosannaLabel' : kind;
    this.ref = ref ?? roku.TreeManipulationApi.createNode(tree.anchor, intern(nativeKind));
  }
  getParent() { return this.parent; }
  getChildCount() { return this.children.length; }
  getChild(i: number) { return this.children[i]; }
  getChildren(n = -1, start = 0) { return this.children.slice(start, n < 0 ? undefined : start + n); }
  findNode(id: string): SceneNode | undefined {
    if (id === this.id) return this;
    for (const child of this.children) {
      const found = child.findNode(id);
      if (found) return found;
    }
    return undefined;
  }
  getScene() { return this.tree.scene; }
  // A fresh Label already owns a native Font. Reading it must not install
  // an unsized standalone Font (which defaults to one pixel on the Ultra).
  readDefaultFont() {
    const font = new SceneNode(this.tree, 'Font');
    if (this.tree.defaultFontSize) font.setField('size', this.tree.defaultFontSize);
    font.defaultFontOwner = this;
    this.values.font = font;
    return font;
  }
  get global() { return this.tree.services.global; }
  signalBeacon(name: string) { this.tree.send({ beacon: name }); }
  set mainCommand(command: unknown) { this.tree.send({ mainCommand: command }); }
  rememberFont() {
    this.tree.measuredFonts.set(this.fontKey(), this.ref);
    this.tree.pendingFonts.add(this.ref);
  }
  forgetFont() {
    const key = this.fontKey();
    if (this.tree.measuredFonts.get(key) === this.ref) this.tree.measuredFonts.delete(key);
    this.tree.pendingFonts.delete(this.ref);
  }
  private fontKey() {
    return this.values.uri + ',' + this.values.size;
  }
  localBoundingRect(): { x: number; y: number; width: number; height: number } {
    // Fragment constraints pin overlays to the bounds of a Group. The TM
    // transaction may still be open, so measure the current logical children.
    if (this.kind === 'Group' || this.kind === 'MaskGroup') {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const child of this.children) {
        if (child.values.visible === false) continue;
        const rect = child.localBoundingRect();
        if (!rect.width && !rect.height) continue;
        const position = child.values.translation as number[];
        const scale = child.values.scale as number[];
        const center = child.values.scaleRotateCenter as number[];
        const x = position[0] + center[0] + (rect.x - center[0]) * scale[0];
        const y = position[1] + center[1] + (rect.y - center[1]) * scale[1];
        const endX = x + rect.width * scale[0];
        const endY = y + rect.height * scale[1];
        left = Math.min(left, x, endX);
        top = Math.min(top, y, endY);
        right = Math.max(right, x, endX);
        bottom = Math.max(bottom, y, endY);
      }
      if (left !== Infinity) return { x: left, y: top, width: right - left, height: bottom - top };
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    const font = this.values.font;
    let node: SceneNode;
    if (font instanceof SceneNode) {
      node = font;
    } else if (font instanceof SystemFont) {
      // The visible Label owns its system Font. Load the same face and
      // size on the scratch Label before measuring this separate reference.
      node = font.metricFont ??= new SceneNode(this.tree, 'Font');
      node.setField('uri', font.token);
      if (font.size) node.setField('size', font.size);
      if (node.dirty.size) this.tree.pendingFonts.add(node.ref);
    } else {
      return { x: 0, y: 0, width: Number(this.values.width ?? 0), height: Number(this.values.height ?? 0) };
    }
    this.tree.flushFonts();
    const fontRef = this.tree.measuredFonts.get(node.fontKey()) ?? node.ref;
    return measureLabel(this.tree.metrics, fontRef, this.values as unknown as Parameters<typeof measureLabel>[2],
      this.tree.onPendingFont);
  }
  subtype() { return this.kind; }
  Keys() { return Object.keys(this.values); }
  hasField(name: string) {
    if (name === 'effect' && !this.tree.effects) return false;
    return Object.prototype.hasOwnProperty.call(this.values, name);
  }
  isSameNode(other: SceneNode) { return this === other; }
  observeField(field: string, listener: Listener) { return this.observeFieldScoped(field, listener); }
  unobserveField(field: string) { this.unobserveFieldScoped(field); }
  observeFieldScoped(field: string, listener: Listener) {
    if (this.kind === 'Video' && unsupportedVideoFields.has(field)) return false;
    const name = intern(field);
    let subscriptions = this.tree.subscriptions.get(this.ref);
    if (!subscriptions) {
      subscriptions = new Map();
      this.tree.subscriptions.set(this.ref, subscriptions);
    }
    // Image and its retry handler share a single native loadStatus subscription.
    const existing = subscriptions.get(name);
    if (existing) {
      existing.listeners.push(listener);
      return true;
    }
    roku.TreeManipulationApi.registerFieldChangeHandler(this.tree.anchor, this.ref, name);
    const notify = (value: unknown) => {
      this.values[field] = value as Field;
      const event = { getData: () => value, getField: () => field, getRoSGNode: () => this };
      notify.listeners.forEach(callback => callback(event));
    };
    notify.listeners = [listener];
    subscriptions.set(name, notify);
    return true;
  }
  unobserveFieldScoped(field: string) {
    const name = intern(field);
    const subscriptions = this.tree.subscriptions.get(this.ref);
    if (subscriptions?.delete(name)) {
      roku.TreeManipulationApi.unregisterFieldHandler(this.tree.anchor, this.ref, name);
      if (field === 'loadStatus') this.tree.posterRetries.delete(this);
      if (!subscriptions.size) this.tree.subscriptions.delete(this.ref);
    }
  }
  // BaseView calls these hooks for JS renderers. TM owns the backing node.
  mount() {}
  unmount() {}
  setFocus(on: boolean) {
    if (this === this.tree.scene) this.tree.send({ focus: on });
    else roku.TreeManipulationApi.setFocus(this.tree.anchor, this.ref, on);
    return on;
  }
  setFields(values: NativeFields) { return this.update(values); }
  update(input: NativeFields) {
    if (input.children) {
      for (const child of input.children) this.createChild(child.subType).update(child);
    }
    for (const key in input) this.setField(key, input[key] as Field);
    return true;
  }
  setField(name: string, value: Field) {
    // Optional boolean bindings can disappear on the next pooled item.
    // An explicit empty visible field hides the child. Omitting it entirely
    // preserves the native default of true.
    if (name === 'visible' && value === undefined) value = false;
    if (!this.hasField(name) || (value === undefined && name !== 'effect')) return;
    if (typeof value === 'string' && typeof fields[this.kind][name] === 'number') value = Number(value);
    if (name === 'font' && typeof value === 'string' && value.startsWith('font:')) {
      value = new SystemFont(value);
    }
    if (equal(value, this.values[name])) return;
    if (name === 'uri' && this.kind === 'Poster') {
      // image-retry-utils briefly assigns a broken URI before restoring the source
      // from a timeout. Keep both writes for this retry, even when the UI is idle.
      const previous = this.values.uri;
      if (value === this.sent.uri && typeof previous === 'string' && previous.startsWith(value + '__hs_image_retry_broken_')) {
        this.tree.posterRetries.set(this, previous);
        GetGlobalAA().frameClock.requestFrame();
      } else this.tree.posterRetries.delete(this);
    }
    const owner = this.defaultFontOwner;
    if (owner) {
      this.defaultFontOwner = undefined;
      if (owner.values.font === this) {
        owner.dirty.add('font');
        this.tree.updated.add(owner);
      }
    }
    this.values[name] = Array.isArray(value) ? value.slice() : value;
    this.dirty.add(name);
    if (this.kind === 'Font') this.tree.fonts.add(this);
    else this.tree.updated.add(this);
  }
  createChild(kind: string) {
    const child = new SceneNode(this.tree, kind);
    this.appendChild(child);
    return child;
  }
  appendChild(child: SceneNode) { return this.insertChild(child, this.children.length); }
  insertChild(child: SceneNode, index: number) {
    if (child.parent === this && this.children[Math.min(index, this.children.length - 1)] === child) return true;
    child.parent?.removeChild(child);
    this.children.splice(index, 0, child);
    child.parent = this;
    this.tree.edited.add(this);
    return true;
  }
  removeChild(child: SceneNode) {
    const index = this.children.indexOf(child);
    if (index < 0) return false;
    this.children.splice(index, 1);
    child.parent = undefined;
    this.tree.edited.add(this);
    return true;
  }
  removeChildIndex(index: number) { return this.removeChild(this.children[index]); }
  removeChildren(children: SceneNode[]) {
    for (const child of children) this.removeChild(child);
    return true;
  }
  removeChildrenIndex(n: number, start: number) { return this.removeChildren(this.getChildren(n, start)); }
  reparent(parent: SceneNode) { return parent.appendChild(this); }
}

// Hermes 16.0.4 reuses the loop binding for accessor closures. Give each
// property its own activation so id and translation cannot alias clippingRect.
function installField(key: string) {
  if (Object.prototype.hasOwnProperty.call(SceneNode.prototype, key)) return;
  Object.defineProperty(SceneNode.prototype, key, {
    get(this: SceneNode) {
      if (key === 'font' && this.kind === 'Label' && !this.values.font) {
        return this.readDefaultFont();
      }
      const value = this.values[key];
      return Array.isArray(value) ? value.slice() : value;
    },
    set(this: SceneNode, value: Field) { this.setField(key, value); },
  });
}

for (const kind of Object.keys(fields)) Object.keys(fields[kind]).forEach(installField);

// Only needed when existing siblings cross. Keep the longest increasing
// subsequence of their native positions so raising one view costs one move.
function stableSiblings(current: SceneNode[], desired: SceneNode[], start: number) {
  const positions = new Map<SceneNode, number>();
  for (let i = start; i < current.length; i++) positions.set(current[i], i);
  const tails: number[] = [];
  const previous: number[] = [];
  for (let i = start; i < desired.length; i++) {
    const position = positions.get(desired[i]);
    if (position === undefined) continue;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (tails[mid] < position) low = mid + 1;
      else high = mid;
    }
    previous[position] = low ? tails[low - 1] : -1;
    tails[low] = position;
  }
  const keep = new Set<SceneNode>();
  for (let i = tails[tails.length - 1]; i >= 0; i = previous[i]) keep.add(current[i]);
  return keep;
}

export class DirectTree {
  defaultFontSize = 0;
  onPendingFont?: (font: TmNodeRef) => void;
  created = 0;
  writes = 0;
  translations = 0;
  moves = 0;
  orders = 0;
  readonly fonts = new Set<SceneNode>();
  readonly measuredFonts = new Map<string, TmNodeRef>();
  readonly pendingFonts = new Set<TmNodeRef>();
  readonly updated = new Set<SceneNode>();
  readonly edited = new Set<SceneNode>();
  readonly subscriptions = new Map<TmNodeRef, Map<TmStringRef, Subscription>>();
  readonly posterRetries = new Map<SceneNode, string>();
  readonly scene: SceneNode;
  readonly services: NativeServices;
  constructor(readonly anchor: AnNodeRef, readonly send: Send, readonly metrics: FontMeasure, readonly effects = false) {
    this.services = new NativeServices(send);
    this.scene = new SceneNode(this, 'Group', anchor);
  }

  flushFonts() {
    const tm = roku.TreeManipulationApi;
    const anchor = this.anchor;
    // Initialise a cached font before assigning its ref to any label.
    for (const node of this.fonts) {
      for (const key of node.dirty) {
        const value = node.values[key];
        if (value === node.sent[key]) continue;
        if (typeof value === 'string') tm.setNodePropString(anchor, node.ref, intern(key), value);
        else if (typeof value === 'number') tm.setNodePropInt(anchor, node.ref, intern(key), value);
        else throw new Error('Unsupported font field ' + key);
        node.sent[key] = value;
        this.writes++;
      }
      node.dirty.clear();
    }
    this.fonts.clear();
    if (this.pendingFonts.size) {
      const scratch = tm.createNode(anchor, intern('HosannaLabel'));
      const field = intern('measureFont');
      for (const ref of this.pendingFonts) tm.setNodePropNodeRef(anchor, scratch, field, ref);
      this.pendingFonts.clear();
    }
  }

  flush() {
    const tm = roku.TreeManipulationApi;
    const anchor = this.anchor;
    const data = roku.StructuredDataApi;
    this.flushFonts();
    for (const [node, uri] of this.posterRetries) {
      tm.setNodePropString(anchor, node.ref, intern('uri'), uri);
      node.sent.uri = uri;
      this.writes++;
    }
    this.posterRetries.clear();
    for (const node of this.updated) {
      for (const key of node.dirty) {
        const value = node.values[key];
        if (equal(value, node.sent[key])) continue;
        const prop = intern(key);
        if (value === undefined) {
          tm.setNodePropNull(anchor, node.ref, prop);
        } else if (Array.isArray(value)) {
          const array = data.createArray() as TmArrayRef;
          if (key === 'gradientColors') {
            for (const item of value) data.appendString(array, '0x' + rgba(item).toString(16).padStart(8, '0'));
          } else {
            // BaseView and NodePool use four zeros for no clip. Writing those zeros
            // to Roku would hide the next view to borrow a previously clipped Group.
            const numbers = key === 'clippingRect' && equal(value, defaults.clippingRect)
              ? NODE_POOL_REQUIRED_FIELD_FALLBACKS['*'].clippingRect as number[] : value;
            for (const item of numbers) data.appendFloat(array, Number(item));
          }
          tm.setNodePropArray(anchor, node.ref, prop, array);
        } else if (value instanceof SystemFont) {
          if (value.size > 0) {
            tm.setNodePropString(anchor, node.ref, intern('systemFontSpec'), value.token + ',' + value.size);
          } else {
            tm.setNodePropString(anchor, node.ref, prop, value.token);
          }
        } else if (typeof value === 'object') {
          if (!(value instanceof SceneNode)) throw new Error('Expected a node for ' + key);
          tm.setNodePropNodeRef(anchor, node.ref, prop, value.ref);
        } else if (key === 'color' || key === 'blendColor' || key === 'borderColor') {
          tm.setNodePropInt(anchor, node.ref, prop, rgba(value as string | number) | 0);
        } else if (typeof value === 'string') tm.setNodePropString(anchor, node.ref, prop, value);
        else if (typeof value === 'boolean') tm.setNodePropBool(anchor, node.ref, prop, value);
        else if (key === 'numLines' || key === 'maxLines' || key === 'loadWidth' || key === 'loadHeight') {
          tm.setNodePropInt(anchor, node.ref, prop, value);
        }
        else tm.setNodePropFloat(anchor, node.ref, prop, value);
        node.sent[key] = value;
        if (key === 'translation' && node.kind === 'Group') this.translations++;
        this.writes++;
      }
      node.dirty.clear();
    }
    this.updated.clear();

    // A release and reacquisition in the same tick often cancel out. Apply
    // only final membership and order, never intermediate pool-holder moves.
    for (const parent of this.edited) {
      const current = parent.attached;
      for (let i = current.length - 1; i >= 0; --i) {
        const child = current[i];
        if (child.getParent() === parent) continue;
        tm.removeNode(anchor, parent.ref, child.ref);
        current.splice(i, 1);
        if (child.getParent()) this.moves++;
      }
    }
    for (const parent of this.edited) {
      const current = parent.attached;
      for (let i = 0; i < parent.children.length; i++) {
        const child = parent.children[i];
        if (current[i] === child) continue;
        if (current.indexOf(child, i + 1) >= 0) {
          const keep = stableSiblings(current, parent.children, i);
          for (let j = current.length - 1; j >= i; j--) {
            if (keep.has(current[j])) continue;
            tm.removeNode(anchor, parent.ref, current[j].ref);
            current.splice(j, 1);
            this.orders++;
          }
          if (current[i] === child) continue;
        }
        if (current[i]) tm.insertNodeBefore(anchor, parent.ref, child.ref, current[i].ref);
        else tm.appendNode(anchor, parent.ref, child.ref);
        current.splice(i, 0, child);
      }
    }
    this.edited.clear();
  }
}
