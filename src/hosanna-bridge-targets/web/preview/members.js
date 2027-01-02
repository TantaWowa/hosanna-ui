// Measured on 4850X, OS 16.0.4. Keep interface names separate from
// component names: Integer exposes ifInt, and a node has several interfaces.
// Search in dispatch order (notably ifIntOps before ifToStr).
const interfaces = {
  Invalid: ['ifToStr'],
  String: ['ifString', 'ifStringOps', 'ifToStr'],
  Integer: ['ifInt', 'ifIntOps', 'ifToStr'],
  LongInteger: ['ifLongInt', 'ifToStr'],
  Double: ['ifDouble', 'ifToStr'],
  Float: ['ifFloat', 'ifToStr'],
  Boolean: ['ifBoolean', 'ifToStr'],
  roArray: ['ifArray', 'ifArrayJoin', 'ifArraySlice', 'ifArraySort', 'ifEnum'],
  roByteArray: ['ifByteArray', 'ifArray', 'ifArraySlice', 'ifEnum'],
  roAssociativeArray: ['ifAssociativeArray', 'ifEnum'],
  roSGNode: [
    'ifSGNodeField',
    'ifSGNodeChildren',
    'ifSGNodeFocus',
    'ifSGNodeDict',
    'ifSGNodeBoundingRect',
    'ifAssociativeArray',
  ],
  roSGNodeEvent: ['ifSGNodeEvent'],
  roSGScreen: ['ifSGScreen'],
  roScreen: ['ifScreen'],
  roRegion: ['ifRegion'],
  roFont: ['ifFont'],
  roFontRegistry: ['ifFontRegistry'],
  roCompositor: ['ifCompositor'],
  roSprite: ['ifSprite'],
  roAppInfo: ['ifAppInfo'],
  roTimespan: ['ifTimespan'],
  roUtils: ['ifUtils'],
  roRegex: ['ifRegex'],
  roPath: ['ifPath'],
  roXMLElement: ['ifXMLElement'],
  roInput: ['ifInput'],
  roInputEvent: ['ifroInputEvent'],
  roRegistry: ['ifRegistry'],
  roRegistrySection: ['ifRegistrySection'],
  roList: ['ifList'],
  roMessagePort: ['ifMessagePort', 'ifEnum'],
  roDateTime: ['ifDateTime'],
  roDeviceInfoEvent: ['ifroDeviceInfoEvent'],
  roAudioGuide: ['ifAudioGuide'],
  roTextToSpeech: ['ifTextToSpeech'],
  roDeviceInfo: ['ifDeviceInfo'],
  roHdmiStatus: ['ifHdmiStatus'],
  roAppMemoryMonitor: ['ifAppMemoryMonitor', 'ifSetMessagePort', 'ifGetMessagePort'],
};

// Native methods the preview supports. A number is the BrightScript
// argument count, a pair is [minimum, maximum]. An interface handle has
// the member signatures but no bound receiver.
const methods = {
  ifSGNodeField: {
    addfield: 3,
    addfields: 1,
    getfield: 1,
    getfields: 0,
    getfieldtypes: 0,
    hasfield: 1,
    observefield: [2, 3],
    unobservefield: 1,
    observefieldscoped: [2, 3],
    observefieldscopedex: [2, 3],
    unobservefieldscoped: 1,
    removefields: 1,
    setfield: 2,
    setfields: 1,
    moveintofield: 2,
    movefromfield: 1,
    setref: 2,
    cangetref: 1,
    getref: 1,
  },
  ifSGNodeChildren: {
    update: [1, 2],
    appendchild: 1,
    getchildcount: 0,
    getchildren: 2,
    removechild: 1,
    getparent: 0,
    createchild: 1,
    replacechild: 2,
    removechildren: 1,
    appendchildren: 1,
    getchild: 1,
    insertchild: 2,
    removechildrenindex: 2,
    removechildindex: 1,
    reparent: 2,
    createchildren: 2,
    replacechildren: 2,
    insertchildren: 2,
    getscene: 0,
  },
  ifSGNodeFocus: { hasfocus: 0, setfocus: 1, isinfocuschain: 0 },
  ifSGNodeDict: {
    findnode: 1,
    issamenode: 1,
    signalbeacon: 1,
    subtype: 0,
    callfunc: [1, Infinity],
    issubtype: 1,
    parentsubtype: 1,
    clone: 1,
  },
  ifSGNodeBoundingRect: {
    boundingrect: 0,
    localboundingrect: 0,
    sceneboundingrect: 0,
    subboundingrect: 1,
    localsubboundingrect: 1,
    scenesubboundingrect: 1,
    ancestorboundingrect: 1,
    ancestorsubboundingrect: 2,
  },
  ifSGNodeEvent: { getdata: 0, getinfo: 0, getfield: 0, getnode: 0, getrosgnode: 0 },
  ifroDeviceInfoEvent: { getinfo: 0 },
  ifInput: { setmessageport: 1, getmessageport: 0 },
  ifroInputEvent: { isinput: 0, getinfo: 0 },
  ifHdmiStatus: { isconnected: 0, ishdcpactive: 1, gethdcpversion: 0, setmessageport: 1, getmessageport: 0 },
  ifAssociativeArray: {
    count: 0,
    doesexist: 1,
    append: 1,
    keys: 0,
    items: 0,
    addreplace: 2,
    clear: 0,
    delete: 1,
    lookup: 1,
    lookupci: 1,
    setmodecasesensitive: 0,
  },
  ifAppInfo: { getid: 0, isdev: 0, getdevid: 0, getversion: 0, gettitle: 0, getsubtitle: 0, getvalue: 1 },
  ifTimespan: { mark: 0, totalmilliseconds: 0, totalseconds: 0 },
  ifUtils: { issameobject: 2, deepcopy: 1 },
  ifRegex: { ismatch: 1, match: 1, matchall: 1, split: 1, replace: 2, replaceall: 2 },
  ifPath: { split: 0 },
  ifSGScreen: { show: 0, close: 0, createscene: 1, getglobalnode: 0, setmessageport: 1, getmessageport: 0 },
  ifSetMessagePort: { setmessageport: 1 },
  ifGetMessagePort: { getmessageport: 0 },
  ifMessagePort: { getmessage: 0, peekmessage: 0, waitmessage: 1 },
  ifArray: { append: 1, clear: 0, count: 0, delete: 1, peek: 0, pop: 0, push: 1, shift: 0, unshift: 1 },
  ifByteArray: { readfile: [1, 3], tohexstring: 0, fromasciistring: 1, toasciistring: 0 },
  ifArraySlice: { slice: [0, 2] },
  ifArraySort: { reverse: 0, sort: [0, 1], sortby: [1, 2] },
  ifArrayJoin: { join: 1 },
  ifStringOps: {
    len: 0,
    toint: 0,
    tofloat: 0,
    trim: 0,
    encodeuricomponent: 0,
    decodeuricomponent: 0,
    instr: [1, 2],
    mid: [1, 2],
    left: 1,
    right: 1,
    startswith: [1, 2],
    endswith: [1, 2],
    replace: 2,
    split: 1,
    tokenize: 1,
  },
  ifIntOps: { tostr: 0 },
  ifToStr: { tostr: [0, 1] },
  ifBoolean: { getboolean: 0 },
  ifFloat: { getfloat: 0 },
};

// Bitmap.GetPng returns a bridge buffer. draw.js exposes only Count and
// ToHexString on that buffer, unlike CreateObject("roByteArray").
const imageBuffer = ['ifArray', 'ifByteArray'];

export function interfaceName(value, kind, name) {
  const key = name.toLowerCase();
  if (kind.startsWith('if')) return kind.toLowerCase() === key ? kind : undefined;
  const available = kind === 'roByteArray' && !Array.isArray(value) ? imageBuffer : interfaces[kind];
  return available?.find(item => item.toLowerCase() === key);
}

function signature(kind, key) {
  const api = methods[kind];
  if (api && Object.hasOwn(api, key)) return api[key];
}

export function interfaceCallError(kind, key, count, first) {
  const arity = signature(kind, key);
  if (Array.isArray(arity) ? count < arity[0] || count > arity[1] : count !== arity) return 244;
  if (
    kind === 'ifSGNodeField' &&
    count &&
    typeof first !== 'string' &&
    !['addfields', 'removefields', 'setfields'].includes(key)
  )
    return 24;
  return 237;
}

// Never search a JavaScript prototype, a renderer or an app's field values.
export function memberInterface(value, kind, name) {
  if (typeof name !== 'string') return;
  const key = name.toLowerCase();
  if (kind.startsWith('if')) return signature(kind, key) !== undefined ? kind : undefined;
  if (kind === 'roByteArray' && !Array.isArray(value) && key !== 'count' && key !== 'tohexstring') return;
  if (kind === 'roSGNode' && !['lookup', 'lookupci', 'addreplace'].includes(key)) {
    const method = Object.getOwnPropertyDescriptor(value, key)?.value;
    if (typeof method !== 'function' || method.brs) return;
  }
  if (['roAudioGuide', 'roTextToSpeech', 'roDeviceInfo', 'roAppMemoryMonitor'].includes(kind)) {
    const method = Object.getOwnPropertyDescriptor(value, key)?.value;
    if (typeof method !== 'function' || method.brs) return;
    if (kind === 'roAppMemoryMonitor') {
      if (key === 'setmessageport') return 'ifSetMessagePort';
      if (key === 'getmessageport') return 'ifGetMessagePort';
    }
    return interfaces[kind][0];
  }
  return interfaces[kind]?.find(item => signature(item, key) !== undefined);
}
