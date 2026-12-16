import type {
  AnNodeRef, InternStringApi, StructuredDataApi, TmArrayRef, TmNodeRef, TmStringRef, TreeManipulationApi,
} from '@roku-sdk/interfaces/tm/v1';

declare const roku: {
  InternStringApi: InternStringApi;
  StructuredDataApi: StructuredDataApi;
  TreeManipulationApi: TreeManipulationApi;
};

type NativeChild = NativeFields & { subType: string };
type NativeFields = { [field: string]: Field | NativeChild[] | undefined; children?: NativeChild[] };
type Field = number | boolean | string | number[];
const defaults: Record<string, Field> = {
  id: '', translation: [0, 0], opacity: 1, visible: true, scale: [1, 1], rotation: 0,
  scaleRotateCenter: [0, 0], clippingRect: [0, 0, 0, 0],
};
const fields: Record<string, Record<string, Field>> = {
  Group: defaults,
  Rectangle: { ...defaults, width: 0, height: 0, color: '#FFFFFF' },
  Label: {
    ...defaults, width: 0, height: 0, color: '#FFFFFF', text: '', horizAlign: 'left', vertAlign: 'center',
    wrap: false, numLines: 0, maxLines: 0, lineSpacing: 0, ellipsizeOnBoundary: false,
  },
  Poster: { ...defaults, width: 0, height: 0, blendColor: '#FFFFFF', uri: '' },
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
    this.ref = ref ?? roku.TreeManipulationApi.createNode(tree.anchor, intern(kind));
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
  subtype() { return this.kind; }
  Keys() { return Object.keys(this.values); }
  hasField(name: string) { return Object.prototype.hasOwnProperty.call(this.values, name); }
  isSameNode(other: LiveNode) { return this === other; }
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
    if (!this.hasField(name) || value === undefined || equal(value, this.values[name])) return;
    this.values[name] = Array.isArray(value) ? value.slice() : value;
    this.dirty.add(name);
    this.tree.updated.add(this);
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
  readonly updated = new Set<LiveNode>();
  readonly edited = new Set<LiveNode>();
  readonly scene: LiveNode;
  constructor(readonly anchor: AnNodeRef) {
    this.scene = new LiveNode(this, 'Group', anchor);
  }

  flush() {
    const tm = roku.TreeManipulationApi;
    const anchor = this.anchor;
    const data = roku.StructuredDataApi;
    for (const node of this.updated) {
      for (const key of node.dirty) {
        const value = node.values[key];
        if (equal(value, node.sent[key])) continue;
        const prop = intern(key);
        if (Array.isArray(value)) {
          const array = data.createArray() as TmArrayRef;
          for (const item of value) data.appendFloat(array, item);
          tm.setNodePropArray(anchor, node.ref, prop, array);
        } else if (key === 'color' || key === 'blendColor') {
          const hex = String(value).replace(/^(#|0x)/, '');
          const rgba = typeof value === 'number' ? value : parseInt(hex.length === 6 ? hex + 'FF' : hex, 16);
          tm.setNodePropInt(anchor, node.ref, prop, rgba | 0);
        } else if (typeof value === 'string') tm.setNodePropString(anchor, node.ref, prop, value);
        else if (typeof value === 'boolean') tm.setNodePropBool(anchor, node.ref, prop, value);
        else if (key === 'numLines' || key === 'maxLines') tm.setNodePropInt(anchor, node.ref, prop, value);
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
