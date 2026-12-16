import type {
  AnNodeRef, InternStringApi, StructuredDataApi, TmArrayRef, TmNodeRef, TmStringRef, TreeManipulationApi,
} from '@roku-sdk/interfaces/tm/v1';

declare const roku: {
  InternStringApi: InternStringApi;
  StructuredDataApi: StructuredDataApi;
  TreeManipulationApi: TreeManipulationApi;
};
declare const __LIVE_SYSTEM_FONT_SIZES__: boolean;

type NativeChild = NativeFields & { subType: string };
type NativeFields = { [field: string]: Field | NativeChild[] | undefined; children?: NativeChild[] };
// FontManager assigns a system name to a scratch Label, reads back its Font
// and caches that object. Keep the name and requested pixel size together.
class SystemFont {
  readonly uri = '';
  size = 0;
  constructor(readonly token: string) {}
  isSameNode(other: unknown) { return this === other; }
}

type Field = number | boolean | string | number[] | LiveNode | SystemFont;
type PosterObserver = (event: { getData(): string }) => void;
const defaults: Record<string, Field> = {
  id: '', translation: [0, 0], opacity: 1, visible: true, scale: [1, 1], rotation: 0,
  scaleRotateCenter: [0, 0], clippingRect: [0, 0, 0, 0],
};
const fields: Record<string, Record<string, Field>> = {
  Group: defaults,
  Rectangle: { ...defaults, width: 0, height: 0, color: '#FFFFFF' },
  // The Ultra returns 0xFEFEFEFF for an untouched label. A style that
  // explicitly requests white needs a native write.
  Label: {
    ...defaults, width: 0, height: 0, color: '#FEFEFE', text: '', horizAlign: 'left', vertAlign: 'top',
    wrap: false, numLines: 0, maxLines: 0, lineSpacing: 0, ellipsizeOnBoundary: false, font: '',
  },
  Font: { id: '', uri: '', size: 0 },
  Poster: {
    ...defaults, width: 0, height: 0, blendColor: '#FFFFFF', uri: '',
    loadSync: false, loadWidth: 0, loadHeight: 0, loadDisplayMode: 'noScale',
    loadingBitmapUri: '', failedBitmapUri: '', loadingBitmapOpacity: 1, failedBitmapOpacity: 1,
  },
};
const strings = new Map<string, TmStringRef>();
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

// A logical node belongs to Hosanna's NodePool / fragment pool for its entire
// lifetime. Its native ref survives release and reacquisition. Getters read the
// JS-side state synchronously. Only actual changes cross the asynchronous ABI.
export class LiveNode {
  readonly children: LiveNode[] = [];
  readonly attached: LiveNode[] = [];
  readonly values: Record<string, Field>;
  readonly sent: Record<string, Field>;
  readonly dirty = new Set<string>();
  readonly ref: TmNodeRef;
  readonly _hid: string;
  private parent?: LiveNode;
  declare id: string;
  constructor(readonly tree: DirectTree, readonly kind: string, ref?: TmNodeRef) {
    if (!fields[kind]) throw new Error('Unsupported live subtype ' + kind);
    this.values = { ...fields[kind] };
    this.sent = { ...this.values };
    this._hid = 'live_' + (++tree.created);
    let nativeKind = kind;
    if (__LIVE_SYSTEM_FONT_SIZES__) {
      if (kind === 'Label') nativeKind = 'LiveLabel';
    }
    this.ref = ref ?? roku.TreeManipulationApi.createNode(tree.anchor, intern(nativeKind));
  }
  getParent() { return this.parent; }
  getChildCount() { return this.children.length; }
  getChild(i: number) { return this.children[i]; }
  getChildren(n = -1, start = 0) { return this.children.slice(start, n < 0 ? undefined : start + n); }
  findNode(id: string): LiveNode | undefined {
    if (id === this.id) return this;
    for (const child of this.children) {
      const found = child.findNode(id);
      if (found) return found;
    }
    return undefined;
  }
  getScene() { return this.tree.scene; }
  localBoundingRect() {
    // The mixed sample's introductory label has a fixed width, no dependent
    // layout and native auto height. Leave height at zero so SG wraps it.
    // TM can't read an intrinsic size before the pending transaction commits.
    if (this.kind === 'Label' && this.values.wrap && this.values.width && this.values.height === 0) {
      return { x: 0, y: 0, width: this.values.width, height: 0 };
    }
    throw new Error('Synchronous intrinsic layout is unavailable in the live host');
  }
  subtype() { return this.kind; }
  Keys() { return Object.keys(this.values); }
  hasField(name: string) { return Object.prototype.hasOwnProperty.call(this.values, name); }
  isSameNode(other: LiveNode) { return this === other; }
  observeFieldScoped(field: string, listener: PosterObserver) {
    if (this.kind !== 'Poster' || field !== 'loadStatus') throw new Error('Unsupported observer ' + field);
    if (!this.tree.posters.has(this.ref)) {
      roku.TreeManipulationApi.registerFieldChangeHandler(this.tree.anchor, this.ref, intern(field));
    }
    this.tree.posters.set(this.ref, listener);
    return true;
  }
  unobserveFieldScoped(field: string) {
    if (field === 'loadStatus' && this.tree.posters.delete(this.ref)) {
      roku.TreeManipulationApi.unregisterFieldHandler(this.tree.anchor, this.ref, intern(field));
    }
  }
  // BaseView calls these hooks for JS renderers. TM owns the backing node.
  mount() {}
  unmount() {}
  setFocus(on: boolean) {
    if (this !== this.tree.scene) throw new Error('This screen uses scene-level remote input');
    return on;
  }
  update(input: NativeFields) {
    if (input.children) {
      for (const child of input.children) this.createChild(child.subType).update(child);
    }
    for (const key in input) this.setField(key, input[key] as Field);
    return true;
  }
  setField(name: string, value: Field) {
    if (!this.hasField(name) || value === undefined) return;
    if (typeof value === 'string' && typeof fields[this.kind][name] === 'number') value = Number(value);
    if (name === 'font' && typeof value === 'string' && value.startsWith('font:')) {
      value = new SystemFont(value);
    }
    if (equal(value, this.values[name])) return;
    this.values[name] = Array.isArray(value) ? value.slice() : value;
    this.dirty.add(name);
    if (this.kind === 'Font') this.tree.fonts.add(this);
    else this.tree.updated.add(this);
  }
  createChild(kind: string) {
    const child = new LiveNode(this.tree, kind);
    this.appendChild(child);
    return child;
  }
  appendChild(child: LiveNode) { return this.insertChild(child, this.children.length); }
  insertChild(child: LiveNode, index: number) {
    if (child.parent === this && this.children[Math.min(index, this.children.length - 1)] === child) return true;
    child.parent?.removeChild(child);
    this.children.splice(index, 0, child);
    child.parent = this;
    this.tree.edited.add(this);
    return true;
  }
  removeChild(child: LiveNode) {
    const index = this.children.indexOf(child);
    if (index < 0) return false;
    this.children.splice(index, 1);
    child.parent = undefined;
    this.tree.edited.add(this);
    return true;
  }
  removeChildIndex(index: number) { return this.removeChild(this.children[index]); }
  removeChildren(children: LiveNode[]) {
    for (const child of children) this.removeChild(child);
    return true;
  }
  removeChildrenIndex(n: number, start: number) { return this.removeChildren(this.getChildren(n, start)); }
  reparent(parent: LiveNode) { return parent.appendChild(this); }
}

// Hermes 16.0.4 reuses the loop binding for accessor closures. Give each
// property its own activation so id and translation cannot alias clippingRect.
function installField(key: string) {
  if (Object.prototype.hasOwnProperty.call(LiveNode.prototype, key)) return;
  Object.defineProperty(LiveNode.prototype, key, {
    get(this: LiveNode) {
      const value = this.values[key];
      return Array.isArray(value) ? value.slice() : value;
    },
    set(this: LiveNode, value: Field) { this.setField(key, value); },
  });
}

for (const kind of Object.keys(fields)) Object.keys(fields[kind]).forEach(installField);

export class DirectTree {
  created = 0;
  writes = 0;
  translations = 0;
  moves = 0;
  orders = 0;
  readonly fonts = new Set<LiveNode>();
  readonly updated = new Set<LiveNode>();
  readonly edited = new Set<LiveNode>();
  readonly posters = new Map<TmNodeRef, PosterObserver>();
  readonly scene: LiveNode;
  constructor(readonly anchor: AnNodeRef) {
    this.scene = new LiveNode(this, 'Group', anchor);
  }

  flush() {
    const tm = roku.TreeManipulationApi;
    const anchor = this.anchor;
    const data = roku.StructuredDataApi;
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
    for (const node of this.updated) {
      for (const key of node.dirty) {
        const value = node.values[key];
        if (equal(value, node.sent[key])) continue;
        const prop = intern(key);
        if (Array.isArray(value)) {
          const array = data.createArray() as TmArrayRef;
          for (const item of value) data.appendFloat(array, item);
          tm.setNodePropArray(anchor, node.ref, prop, array);
        } else if (value instanceof SystemFont) {
          if (value.size > 0) {
            if (!__LIVE_SYSTEM_FONT_SIZES__) throw new Error('This host needs sized system fonts');
            tm.setNodePropString(anchor, node.ref, intern('systemFontSpec'), value.token + ',' + value.size);
          } else {
            tm.setNodePropString(anchor, node.ref, prop, value.token);
          }
        } else if (typeof value === 'object') {
          if (!(value instanceof LiveNode)) throw new Error('Expected a node for ' + key);
          tm.setNodePropNodeRef(anchor, node.ref, prop, value.ref);
        } else if (key === 'color' || key === 'blendColor') {
          const hex = String(value).replace(/^(#|0x)/, '');
          const rgba = typeof value === 'number' ? value : parseInt(hex.length === 6 ? hex + 'FF' : hex, 16);
          tm.setNodePropInt(anchor, node.ref, prop, rgba | 0);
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
        const oldIndex = current.indexOf(child, i + 1);
        if (oldIndex >= 0) {
          tm.removeNode(anchor, parent.ref, child.ref);
          current.splice(oldIndex, 1);
          this.orders++;
        }
        if (current[i]) tm.insertNodeBefore(anchor, parent.ref, child.ref, current[i].ref);
        else tm.appendNode(anchor, parent.ref, child.ref);
        current.splice(i, 0, child);
      }
    }
    this.edited.clear();
  }
}
