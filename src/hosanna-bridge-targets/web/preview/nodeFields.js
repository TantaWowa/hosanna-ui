import { SGAssociativeField } from '../sg/SGAssociativeField';
import { fieldStorage } from '../sg/SGFieldStorage';
import { SGNodeUpdate, recordSubtype } from '../sg/SGNodeUpdate';
import { aa, clearRecord, nativeList, ro, type as valueType } from './values.js';
import { copyTypes, fieldType, memberType, nodeHandle, nodeState, setType, sgType } from './valueTypes.js';
import {
  boxed,
  convertField,
  copyField,
  defaultValue,
  equalField,
  fieldMembers,
  inferredType,
  rejected,
} from './nodeValues.js';

const builtins = {
  id: 'string',
  focusable: 'boolean',
  focusedchild: 'node',
  change: 'assocarray',
  visible: 'boolean',
  opacity: 'float',
  translation: 'vector2d',
  scale: 'vector2d',
  scalerotatecenter: 'vector2d',
  rotation: 'float',
  width: 'float',
  height: 'float',
  text: 'string',
  title: 'string',
  color: 'color',
  bitmapwidth: 'float',
  bitmapheight: 'float',
  currfocusitemindex: 'float',
  uri: 'uri',
  failedbitmapuri: 'uri',
  horizalign: 'string',
  vertalign: 'string',
  clippingrect: 'rect2d',
};
const contentMetadata = new Set([
  'title',
  'url',
  'description',
  'shortdescriptionline1',
  'shortdescriptionline2',
  'hdgridposterurl',
  'sdgridposterurl',
  'hdposterurl',
  'sdposterurl',
  'posterurl',
  'streamformat',
  'contenttype',
  'length',
  'playstart',
  'playduration',
]);
const always = new Set(['change', 'fire', 'selected', 'itemselected', 'buttonselected', 'wasclosed']);
const lower = name => name.toLowerCase();

// Use the same storage for XML declarations, script field APIs and direct
// assignments. A view-backed field retains its existing renderer accessor.
export function nodeFields(state, target, create, nodes, rendering, afterWrite) {
  const declarations = new Map();
  const metadata = state.base === 'contentnode';
  let bound = false;
  const storage = key => declarations.get(key)?.storage ?? target;
  const isField = key => {
    const field = Object.getOwnPropertyDescriptor(storage(key), key);
    return field !== undefined && typeof field.value !== 'function';
  };
  function touch(key) {
    if (metadata && !Object.hasOwn(target, key) && contentMetadata.has(key)) {
      add(key, ['length', 'contenttype', 'playstart', 'playduration'].includes(key) ? 'integer' : 'string');
    }
    return isField(key);
  }
  function kind(key) {
    return declarations.get(key)?.type ?? (Object.hasOwn(builtins, key) ? builtins[key] : undefined);
  }
  function declare(key, field) {
    if (field.type === 'assocarray') {
      field.transfer = new SGAssociativeField(
        () => read(key),
        (value, mode) => write(key, value, false, undefined, mode),
        clearRecord
      );
    }
    declarations.set(key, field);
  }
  const transfer = name => declarations.get(lower(name))?.transfer;
  function add(key, type, alwaysNotify = false, spelling = key) {
    if (!key || isField(key)) return false;
    const name = type.toLowerCase();
    const value = defaultValue(name);
    if (value === rejected) return false;
    const fields = fieldStorage(target, key);
    declare(key, { type: name, alwaysNotify, dynamic: true, spelling, storage: fields });
    fields[key] = value;
    return true;
  }
  function read(key) {
    if (state.beforeShow)
      throw Error('Cannot read scene field ' + key + ' before roSGScreen.show(). On Roku this can block Main.');
    return copyValue(key, storage(key)[key]);
  }
  function copyValue(key, value) {
    const copy = copyField(value);
    // Generic bridge events snapshot arrays without our script metadata.
    // At synchronous dispatch the stored value still owns those slot types.
    if (kind(key) === 'array' && value && value !== storage(key)[key]) copyTypes(storage(key)[key], copy);
    return fieldMembers(kind(key), copy);
  }
  function write(key, value, update = false, tag, mode) {
    if (bound && !touch(key)) return false;
    if (state.beforeShow) {
      // Freeze mutable containers now, preserving references to SG nodes.
      const snapshot = copyField(value);
      if (mode === 'move') transfer(key).commit(value, mode);
      state.beforeShow.push(() => write(key, snapshot, update, tag));
      return true;
    }
    const field = declarations.get(key);
    const alias = field?.alias;
    if (alias) return alias.node.setfield(alias.key, value, tag);
    const fields = field?.storage ?? target;
    const descriptor = Object.getOwnPropertyDescriptor(fields, key);
    if (descriptor && !descriptor.set && !descriptor.writable) return false;
    const type = kind(key);
    const before = fields[key];
    if (update && type === 'node' && value !== undefined && !value?.[ro]) {
      if (Array.isArray(value)) return false;
      value = update.node(value, state.top.subtype());
    }
    if (
      key === 'font' &&
      ['label', 'monospacelabel', 'scrollinglabel'].includes(state.base) &&
      (typeof value === 'number' || typeof value === 'boolean')
    )
      return false;
    if (key === 'vertfocusanimationstyle' && (state.base === 'checklist' || state.base === 'radiobuttonlist')) {
      if (typeof value !== 'string') return false;
      value = value.toLowerCase();
    }
    if (key === 'horizalign' || key === 'vertalign') {
      if (typeof value === 'boolean' || value === undefined) return false;
      const allowed = key === 'horizalign' ? ['left', 'center', 'right'] : ['top', 'center', 'bottom'];
      value = allowed.includes(String(value).toLowerCase()) ? String(value).toLowerCase() : '';
    }
    const source = value;
    if (mode !== 'reference') value = convertField(type, value, field?.subtype, tag);
    // Keep canonical nodes in the renderer. Script handles are transient.
    if (value && typeof value === 'object' && value[nodeState]) value = value[nodeState].top;
    if (value === rejected) return false;
    const notify = always.has(key) || field?.alwaysNotify || !equalField(type, before, value);
    fields[key] = value;
    field?.transfer?.commit(source, mode);
    afterWrite(key, value, notify);
    return true;
  }
  function keys() {
    return Object.getOwnPropertyNames(target).filter(
      key =>
        isField(key) && !(state.base === 'group' && !declarations.has(key) && (key === 'width' || key === 'height'))
    );
  }
  function getFields(names = keys()) {
    const result = aa();
    for (const name of names) {
      const key = lower(name);
      if (touch(key)) {
        result[key] = read(key);
        setType(result, key, target[fieldType](key, result[key]));
      }
    }
    return result;
  }
  function populateNode(node, fields, update) {
    nodes.get(node).fields.update(fields, update);
  }
  function setFields(values, update) {
    for (const [name, value] of Object.entries(values)) {
      const key = lower(name);
      if (update && key === 'children') {
        if (!Array.isArray(value)) continue;
        for (const item of value) {
          const child = nodes.has(item) ? item : update.node(item, state.top.subtype());
          if (child) state.top.appendchild(child);
        }
        continue;
      }
      if (update && key === 'subtype') continue;
      const tag = memberType(values, name, value);
      if (update?.addFields && !touch(key)) {
        const type = inferredType(value, tag);
        const node = type === 'assocarray' && typeof recordSubtype(value) === 'string';
        add(key, node ? 'node' : type);
      }
      write(key, value, update, tag);
    }
    return true;
  }
  function addFields(values) {
    if (!values || values[ro] || Array.isArray(values) || typeof values !== 'object') return false;
    for (const [name, value] of Object.entries(values)) {
      const key = lower(name);
      const tag = memberType(values, name, value);
      if (value !== undefined && add(key, inferredType(value, tag))) write(key, value, false, tag);
    }
    return true;
  }
  Object.assign(target, {
    [fieldType](key, value) {
      const type = kind(key);
      if (value === undefined) return type === 'node' ? 'roInvalid' : undefined;
      return type === 'float' || type === 'boolean' ? sgType(value, boxed[type]) : boxed[type];
    },
    hasfield: name => touch(lower(name)),
    doesexist: name => touch(lower(name)),
    getfield: name => (touch(lower(name)) ? read(lower(name)) : undefined),
    getfields: getFields,
    setref: (name, value) =>
      rendering() && valueType(value) === 'roAssociativeArray' && !!transfer(name)?.setRef(value),
    cangetref: name => rendering() && !!transfer(name)?.reference,
    getref: name => (rendering() ? transfer(name)?.reference : undefined),
    moveintofield: (name, value, external) =>
      valueType(value) === 'roAssociativeArray' ? (transfer(name)?.moveInto(value, external) ?? -1) : -1,
    movefromfield: name => transfer(name)?.moveFrom(),
    getfieldtypes: () => aa(Object.fromEntries(keys().map(key => [key, kind(key) ?? inferredType(storage(key)[key])]))),
    keys: () => nativeList(keys().sort().map(key => declarations.get(key)?.spelling ?? key)),
    count: () => keys().length,
    items: () => keys().map(key => aa({ key, value: read(key) })),
    addfield: (name, type, alwaysNotify) => isField(lower(name)) || add(lower(name), type, alwaysNotify, name),
    addfields: addFields,
    append: values => {
      addFields(values);
    },
    removefields(names) {
      for (const name of names) {
        const key = lower(name);
        if (!declarations.get(key)?.dynamic) continue;
        state.removeFieldObservers(key);
        delete storage(key)[key];
        declarations.delete(key);
      }
      return true;
    },
    setfield: (name, value, tag) => write(lower(name), value, false, tag),
    setfields: values => setFields(values),
    update: (values, addFields = false) => setFields(values, new SGNodeUpdate(addFields, create, populateNode)),
  });
  state.fields = {
    update: setFields,
    copyValue,
    transfer,
    declare(field) {
      const key = field.name;
      const declared = field.type?.toLowerCase();
      const type = declared === 'int' ? 'integer' : declared === 'bool' ? 'boolean' : declared;
      const fields = fieldStorage(target, key);
      if (!Object.hasOwn(fields, key)) {
        const value = defaultValue(type);
        fields[key] = value === rejected ? undefined : value;
      }
      declare(key, { type, subtype: field.subtype, alwaysNotify: field.alwaysNotify, storage: fields });
      if (!field.alias && field.value !== undefined) write(key, field.value);
    },
    bindAlias(field, nodes, clone) {
      const { name, alias, value } = field;
      const [id, key] = alias.split('.');
      const node = state.top.findnode(id);
      if (!key || !node?.hasfield(key)) throw Error('Missing alias target ' + alias + ' for ' + name);
      const targetKey = lower(key);
      const declaration = declarations.get(name);
      declaration.alias = { node, key: targetKey };
      declaration.transfer = nodes.get(node).fields.transfer(targetKey);
      Object.defineProperty(declaration.storage, name, { get: () => node.getfield(targetKey) });
      if (!clone && value !== undefined) node.setfield(targetKey, value);
      nodes.get(node).observers.observeField(targetKey, event => {
        if (!state.disposed) state.observers.notifyChange(name, event.getData());
      });
    },
    finish() {
      bound = true;
    },
    copyTo(other, bare) {
      for (const key of keys()) {
        if (key === 'change' || key === 'focusedchild' || key === 'control') continue;
        const field = declarations.get(key);
        if (!bare && field?.dynamic) other.top.addfield(field.spelling, field.type, field.alwaysNotify);
        if (field?.transfer?.reference) other.fields.transfer(key)?.setRef(field.transfer.reference);
        else if (other.top.hasfield(key)) other.top.setfield(key, copyField(storage(key)[key]));
      }
    },
  };
  const handler = {
    get(obj, key) {
      if (key === nodeState) return state;
      if (metadata && !Object.hasOwn(obj, key)) touch(key);
      // Internal bridge calls and compiled method dispatch still use the
      // native member. Script field reads go through getField for this case.
      const field = declarations.get(key);
      if (field?.storage && field.storage !== target) return obj[key];
      if (state.beforeShow && typeof key === 'string' && isField(key)) return read(key);
      return field || ['translation', 'scale', 'scalerotatecenter', 'clippingrect'].includes(key)
        ? read(key)
        : nodeHandle(obj[key]);
    },
    set(obj, key, value) {
      // A rejected BRS assignment is a no-op, not a JS strict-mode error.
      write(key, value);
      return true;
    },
  };
  state.handle = () => {
    const handle = new Proxy(target, handler);
    nodes.set(handle, state);
    return handle;
  };
  return state.handle();
}
